import { expect, it } from "@effect/vitest";

import {
  hasOrchestrationOwnerServer,
  hiddenThreadsToggleLabel,
  orchestrationOwnerToolOverrides,
} from "./web.ts";

it("hiddenThreadsToggleLabel describes whether hidden threads are shown", () => {
  expect(hiddenThreadsToggleLabel(true)).toBe("Show hidden threads");
  expect(hiddenThreadsToggleLabel(false)).toBe("Hide tagged threads");
});

it("hasOrchestrationOwnerServer checks for the configured orchestration-owner server", () => {
  expect(hasOrchestrationOwnerServer(undefined)).toBe(false);
  expect(hasOrchestrationOwnerServer({})).toBe(false);
  expect(
    hasOrchestrationOwnerServer({
      other: {
        enabled: true,
        transport: { type: "http", url: "http://127.0.0.1:49999/mcp", headers: [] },
      },
    }),
  ).toBe(false);
  expect(
    hasOrchestrationOwnerServer({
      "orchestration-owner": {
        enabled: false,
        transport: { type: "http", url: "http://127.0.0.1:49999/mcp", headers: [] },
      },
    }),
  ).toBe(true);
});

it("orchestrationOwnerToolOverrides enables only orchestration-owner", () => {
  expect(orchestrationOwnerToolOverrides()).toEqual({
    mcpServers: { "orchestration-owner": true },
  });
});
