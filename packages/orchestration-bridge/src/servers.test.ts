import { expect, it } from "@effect/vitest";

import {
  evaluateOrchestrationServerEntitlement,
  filterOrchestrationMcpServers,
} from "./servers.ts";

it("enforces rule 1 for orchestration-owner: user-created and unmanaged only", () => {
  expect(
    evaluateOrchestrationServerEntitlement("orchestration-owner", {
      createdBy: "user",
      tags: [],
    }),
  ).toEqual({ allowed: true });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-owner", {
      createdBy: "agent",
      tags: [],
    }),
  ).toEqual({ allowed: false, reason: "owner_server_requires_user_thread" });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-owner", {
      createdBy: "user",
      tags: ["orchestration", "orchestration-role:owner"],
    }),
  ).toEqual({ allowed: false, reason: "owner_server_disallowed_on_managed_thread" });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-owner", {
      createdBy: undefined,
      tags: [],
    }),
  ).toEqual({ allowed: false, reason: "owner_server_requires_user_thread" });
});

it("enforces rule 2 and rule 3 for orchestration-<role> and other orchestration-* names", () => {
  const implementerThread = {
    createdBy: "agent" as const,
    tags: ["orchestration", "orchestration-role:implementer"],
  };
  expect(
    evaluateOrchestrationServerEntitlement("orchestration-implementer", implementerThread),
  ).toEqual({ allowed: true });
  expect(
    evaluateOrchestrationServerEntitlement("orchestration-watcher", implementerThread),
  ).toEqual({ allowed: false, reason: "role_mismatch" });
  expect(evaluateOrchestrationServerEntitlement("orchestration-foo", implementerThread)).toEqual({
    allowed: false,
    reason: "role_mismatch",
  });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-implementer", {
      createdBy: "agent",
      tags: ["orchestration"],
    }),
  ).toEqual({ allowed: false, reason: "missing_role_tag" });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-implementer", {
      createdBy: "agent",
      tags: ["orchestration", "orchestration-role:implementer", "orchestration-role:watcher"],
    }),
  ).toEqual({ allowed: false, reason: "multiple_role_tags" });

  expect(
    evaluateOrchestrationServerEntitlement("orchestration-owner-thread", {
      createdBy: "agent",
      tags: ["orchestration", "orchestration-role:owner-thread"],
    }),
  ).toEqual({ allowed: false, reason: "reserved_role_server" });

  expect(evaluateOrchestrationServerEntitlement("orchestration-", implementerThread)).toEqual({
    allowed: false,
    reason: "invalid_orchestration_server_name",
  });
});

it("preserves non-Orchestration server names and order", () => {
  const servers = [
    { name: "alpha" },
    { name: "orchestration" },
    { name: "orchestration-foo" },
    { name: "orchestration-implementer" },
    { name: "orchestration-owner" },
    { name: "orchestration-watcher" },
    { name: "zeta" },
  ];
  const filtered = filterOrchestrationMcpServers(servers, {
    createdBy: "agent",
    tags: ["orchestration", "orchestration-role:implementer"],
  });
  expect(filtered.servers.map((server) => server.name)).toEqual([
    "alpha",
    "orchestration",
    "orchestration-implementer",
    "zeta",
  ]);
  expect(filtered.dropped.map((entry) => [entry.server.name, entry.reason])).toEqual([
    ["orchestration-foo", "role_mismatch"],
    ["orchestration-owner", "owner_server_requires_user_thread"],
    ["orchestration-watcher", "role_mismatch"],
  ]);
});
