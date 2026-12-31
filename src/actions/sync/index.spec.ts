import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const definition = {
  description: "New flow",
  initial_state: "Trigger",
  flags: { allow_concurrent_calls: true },
  states: [
    {
      name: "Trigger",
      type: "trigger",
      transitions: [],
      properties: {},
    },
  ],
};

const loadSyncAction = async (flowPath: string, getFileContentIfExists: jest.Mock) => {
  const configuration = {
    flows: [{ name: "New flow", path: flowPath, sid: "FW123" }],
  };
  const commands = {
    getInput: jest.fn().mockReturnValue("github-token"),
    getOptionalInput: jest.fn((name: string) => (name === "DISABLE_CHECK" ? "true" : undefined)),
    startLogGroup: jest.fn(),
    endLogGroup: jest.fn(),
    logInfo: jest.fn(),
    setFailed: jest.fn(),
  };
  const flowService = {
    byName: jest.fn(),
    bySid: jest.fn().mockReturnValue({
      friendlyName: "New flow",
      sid: "FW123",
      revision: 1,
    }),
    getDefinition: jest.fn().mockResolvedValue(definition),
  };

  jest.resetModules();
  jest.doMock("../../lib/helpers/commands", () => ({ commands }));
  jest.doMock("../../lib/helpers/config", () => ({
    ...jest.requireActual("../../lib/helpers/config"),
    getConfiguration: jest.fn().mockResolvedValue(configuration),
  }));
  jest.doMock("../../lib/helpers/twilio-client", () => ({
    getTwilioClient: jest.fn().mockReturnValue({}),
  }));
  jest.doMock("../../lib/services/flow-service", () => ({
    FlowService: jest.fn().mockResolvedValue(flowService),
  }));
  jest.doMock("../../lib/services/github-service", () => ({
    GithubService: jest.fn().mockReturnValue({ getFileContentIfExists }),
  }));
  jest.doMock("src/lib/helpers/mermaid-diagram", () => ({}), { virtual: true });

  jest.requireActual("./index");
  await new Promise((resolve) => setImmediate(resolve));

  return { commands, flowService };
};

describe("sync action orchestration", () => {
  let temporaryDirectory: string;
  const originalEnvironment = {
    GITHUB_ACTIONS: process.env.GITHUB_ACTIONS,
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    GITHUB_SHA: process.env.GITHUB_SHA,
  };

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "studio-flow-sync-"));
    process.env.GITHUB_ACTIONS = "true";
    process.env.GITHUB_SHA = "base-sha";
    delete process.env.GITHUB_REPOSITORY;
  });

  afterEach(() => {
    rmSync(temporaryDirectory, { recursive: true, force: true });

    for (const [name, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it("fetches and writes the Twilio definition when no previous flow exists", async () => {
    const flowPath = join(temporaryDirectory, "flows", "new-flow.json");
    const getFileContentIfExists = jest.fn().mockResolvedValue(null);

    const { commands, flowService } = await loadSyncAction(flowPath, getFileContentIfExists);

    expect(getFileContentIfExists).toHaveBeenCalledWith(flowPath, "base-sha");
    expect(flowService.getDefinition).toHaveBeenCalledWith("FW123");
    expect(JSON.parse(readFileSync(flowPath, "utf8"))).toEqual(definition);
    expect(commands.setFailed).not.toHaveBeenCalled();
  });

  it("fails when reading the previous flow has an unexpected error", async () => {
    const flowPath = join(temporaryDirectory, "flows", "new-flow.json");
    const getFileContentIfExists = jest.fn().mockRejectedValue(new Error("GitHub request failed"));

    const { commands, flowService } = await loadSyncAction(flowPath, getFileContentIfExists);

    expect(commands.setFailed).toHaveBeenCalledWith("GitHub request failed");
    expect(flowService.getDefinition).not.toHaveBeenCalled();
  });
});
