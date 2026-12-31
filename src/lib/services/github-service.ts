import { getOctokit } from "@actions/github";
import { commands } from "../helpers/commands";
import { exit } from "process";

interface IGithubService {
  commitFiles: (
    files: Array<{ path: string; content: string }>,
    branch: string,
    message: string
  ) => Promise<void>;
  openPullRequest: (branch: string, title: string, body: string) => Promise<void>;
  getFileContent: (path: string, tag: string) => Promise<string>;
  getFileContentIfExists: (path: string, tag: string) => Promise<string | null>;
}

const GH_FILE_MODE = "100644" as const;

const isNotFoundError = (err: unknown) =>
  typeof err === "object" && err !== null && "status" in err && err.status === 404;

export const GithubService = (ghToken: string): IGithubService => {
  const octokit = getOctokit(ghToken).rest;

  const {
    GITHUB_REPOSITORY,
    GITHUB_ACTOR,
    GITHUB_SERVER_URL,
    GITHUB_REF_NAME,
    GITHUB_SHA,
    GITHUB_RUN_ID,
  } = process.env;
  const [owner, repo] = process.env.GITHUB_REPOSITORY!.split("/");

  const fetchFileContent = async (path: string, tag: string) => {
    const contentResponse = await octokit.repos.getContent({
      owner,
      repo,
      path,
      ref: tag,
    });
    return Buffer.from((contentResponse.data as any).content, "base64").toString();
  };

  return {
    commitFiles: async (files, branch, message) => {
      commands.logDebug(
        `GithubService: Commit files '${files.map((f) => f.path).join(",")}' to '${branch}'`
      );

      const fileListTree = files.map((f) => ({
        path: f.path,
        mode: GH_FILE_MODE,
        content: f.content,
      }));

      const latestCommit = await octokit.git.getCommit({
        owner,
        repo,
        commit_sha: GITHUB_SHA!,
      });
      const treeSha = latestCommit.data.tree.sha;

      commands.logDebug(`...Get tree ${treeSha} from commit ${GITHUB_SHA!}`);

      const newTree = await octokit.git.createTree({
        owner,
        repo,
        tree: fileListTree,
        base_tree: treeSha,
      });

      commands.logDebug(`...Created tree ${newTree.data.sha} under parent ${treeSha}`);

      const newCommit = await octokit.git.createCommit({
        owner,
        repo,
        tree: newTree.data.sha,
        message,
        parents: [GITHUB_SHA!],
        author: {
          name: `${GITHUB_ACTOR}`,
          email: `${GITHUB_ACTOR}@users.noreply.github.com`,
        },
      });

      commands.logDebug(`...Created commit ${newCommit.data.sha} under ${branch}`);

      await octokit.git.createRef({
        owner,
        repo,
        sha: newCommit.data.sha,
        ref: `refs/heads/${branch}`,
      });

      commands.logDebug(`...Created ref ${newCommit.data.sha} under refs/heads/${branch}`);
    },
    openPullRequest: async (branch, title, body) => {
      commands.logDebug(`GithubService: Open PR '${title}' at '${branch}'`);
      const pullRequest = await octokit.pulls.create({
        owner,
        repo,
        head: branch,
        base: GITHUB_REF_NAME!,
        title,
        body: `${body}\n\nGenerated from run: <${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}>`,
      });
      commands.logInfo(`Created Pull Request: ${pullRequest.data.html_url}`);
    },
    getFileContent: async (path, tag) => {
      commands.logDebug(`GithubService: Get File '${path}' at '${tag}'`);
      try {
        return await fetchFileContent(path, tag);
      } catch (err) {
        commands.logError(`GithubService: Failed to get file content - ${err}`);
        commands.setFailed(`Failed to retrieve file content for ${path}`);
        exit(1);
      }
    },
    getFileContentIfExists: async (path, tag) => {
      commands.logDebug(`GithubService: Get File '${path}' at '${tag}'`);
      try {
        return await fetchFileContent(path, tag);
      } catch (err) {
        if (isNotFoundError(err)) {
          return null;
        }
        throw err;
      }
    },
  };
};
