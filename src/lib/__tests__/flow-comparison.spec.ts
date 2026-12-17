/// <reference types="jest" />

import { hasOnlyLayoutOrSidChanges } from "../helpers/flow-comparison";
import { StudioFlow } from "../helpers/studio-schemas";

const SID_A = "WW" + "a".repeat(32);
const SID_B = "WW" + "b".repeat(32);

const flow = (properties: Record<string, unknown>, next = "send_to_agent"): StudioFlow => ({
  description: "Support",
  initial_state: "Trigger",
  flags: { allow_concurrent_calls: true },
  states: [
    {
      name: "Trigger",
      type: "trigger",
      transitions: [{ event: "incomingCall", next }],
      properties: { offset: { x: 0, y: 0 } },
    },
    {
      name: "send_to_agent",
      type: "send-to-flex",
      transitions: [],
      properties,
    },
  ],
});

describe("hasOnlyLayoutOrSidChanges", () => {
  it("ignores identical flows", () => {
    const props = { workflow: SID_A, offset: { x: 1, y: 2 } };
    expect(hasOnlyLayoutOrSidChanges(flow(props), flow(props))).toBe(true);
  });

  it("ignores offset changes", () => {
    expect(
      hasOnlyLayoutOrSidChanges(
        flow({ workflow: SID_A, offset: { x: 1, y: 2 } }),
        flow({ workflow: SID_A, offset: { x: 300, y: 400 } })
      )
    ).toBe(true);
  });

  it("ignores SID changes, including SIDs inside strings", () => {
    expect(
      hasOnlyLayoutOrSidChanges(
        flow({ workflow: SID_A, attributes: `{"sid":"${SID_A}"}` }),
        flow({ workflow: SID_B, attributes: `{"sid":"${SID_B}"}` })
      )
    ).toBe(true);
  });

  it("detects property changes", () => {
    expect(
      hasOnlyLayoutOrSidChanges(
        flow({ workflow: SID_A, timeout: "30" }),
        flow({ workflow: SID_B, timeout: "60" })
      )
    ).toBe(false);
  });

  it("detects transition changes", () => {
    const props = { workflow: SID_A };
    expect(hasOnlyLayoutOrSidChanges(flow(props), flow(props, "other_widget"))).toBe(false);
  });

  it("detects non-SID values that resemble SIDs", () => {
    expect(hasOnlyLayoutOrSidChanges(flow({ value: "WW123" }), flow({ value: "WW456" }))).toBe(
      false
    );
  });
});
