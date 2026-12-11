import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as Policy from "./policy.ts";

const loadedPolicy = Policy.parsePolicyJson(
  JSON.stringify({
    version: 1,
    roles: {
      implementer: { t3Tools: [] },
      watcher: { t3Tools: ["t3_thread_read"] },
    },
  }),
  "/tmp/policy.json",
  "abc123",
);

it("parses a valid v1 policy and rejects invalid JSON or wrong schema", () => {
  expect(loadedPolicy._tag).toBe("loaded");
  if (loadedPolicy._tag === "loaded") {
    expect(loadedPolicy.roles.get("implementer")?.size).toBe(0);
    expect([...(loadedPolicy.roles.get("watcher") ?? [])]).toEqual(["t3_thread_read"]);
  }

  expect(Policy.parsePolicyJson("{bad json", "/tmp/p.json", "h")._tag).toBe("invalid");
  expect(Policy.parsePolicyJson('{"version":2,"roles":{}}', "/tmp/p.json", "h")._tag).toBe(
    "invalid",
  );
  expect(
    Policy.parsePolicyJson('{"version":1,"roles":{"a":{"t3Tools":[42]}}}', "/tmp/p.json", "h")._tag,
  ).toBe("invalid");
  expect(
    Policy.parsePolicyJson('{"version":1,"roles":{"owner":{"t3Tools":[]}}}', "/tmp/p.json", "h")
      ._tag,
  ).toBe("invalid");
  expect(
    Policy.parsePolicyJson(
      '{"version":1,"roles":{"owner-thread":{"t3Tools":[]}}}',
      "/tmp/p.json",
      "h",
    )._tag,
  ).toBe("invalid");
});

it("evaluates unmanaged, allowlisted, and fail-closed managed thread tag cases", () => {
  expect(Policy.evaluateThreadToolPolicy(loadedPolicy, [])).toEqual({ kind: "unmanaged" });
  expect(Policy.evaluateThreadToolPolicy(loadedPolicy, ["other-tag"])).toEqual({
    kind: "unmanaged",
  });
  expect(Policy.evaluateThreadToolPolicy({ _tag: "unset" }, ["other-tag"])).toEqual({
    kind: "unmanaged",
  });

  const impl = Policy.evaluateThreadToolPolicy(loadedPolicy, [
    "orchestration",
    "orchestration-role:implementer",
    "orchestration-session:s1",
  ]);
  expect(impl.kind).toBe("allowlist");
  expect(Policy.isToolAllowedByDecision(impl, "t3_thread_read", { allowDeferredMeta: true })).toBe(
    false,
  );
  expect(Policy.isToolAllowedByDecision(impl, "tool_search", { allowDeferredMeta: true })).toBe(
    false,
  );
  expect(Policy.isToolAllowedByDecision(impl, "tool_call", { allowDeferredMeta: true })).toBe(
    false,
  );

  const watcher = Policy.evaluateThreadToolPolicy(loadedPolicy, [
    "orchestration",
    "orchestration-role:watcher",
  ]);
  expect(watcher.kind).toBe("allowlist");
  expect(
    Policy.isToolAllowedByDecision(watcher, "t3_thread_read", { allowDeferredMeta: true }),
  ).toBe(true);
  expect(
    Policy.isToolAllowedByDecision(watcher, "t3_thread_send", { allowDeferredMeta: true }),
  ).toBe(false);
  expect(Policy.isToolAllowedByDecision(watcher, "tool_search", { allowDeferredMeta: true })).toBe(
    true,
  );
  expect(Policy.isToolAllowedByDecision(watcher, "tool_call", { allowDeferredMeta: true })).toBe(
    true,
  );
  expect(Policy.isToolAllowedByDecision(watcher, "tool_search", { allowDeferredMeta: false })).toBe(
    false,
  );

  expect(Policy.evaluateThreadToolPolicy(loadedPolicy, undefined)).toEqual({
    kind: "deny_all",
    reason: "unreadable_thread_tags",
  });
  expect(Policy.evaluateThreadToolPolicy(loadedPolicy, ["orchestration"])).toEqual({
    kind: "deny_all",
    reason: "missing_role_tag",
  });
  expect(
    Policy.evaluateThreadToolPolicy(loadedPolicy, [
      "orchestration",
      "orchestration-role:implementer",
      "orchestration-role:watcher",
    ]),
  ).toEqual({
    kind: "deny_all",
    reason: "multiple_role_tags",
  });
  expect(
    Policy.evaluateThreadToolPolicy(loadedPolicy, [
      "orchestration",
      "orchestration-role:unknown-role",
    ]),
  ).toEqual({
    kind: "deny_all",
    reason: "unknown_role",
    role: "unknown-role",
  });
  expect(
    Policy.evaluateThreadToolPolicy({ _tag: "unset" }, [
      "orchestration",
      "orchestration-role:watcher",
    ]),
  ).toEqual({ kind: "deny_all", reason: "policy_unset" });
  expect(
    Policy.evaluateThreadToolPolicy({ _tag: "missing", path: "/nope" }, [
      "orchestration",
      "orchestration-role:watcher",
    ]),
  ).toEqual({ kind: "deny_all", reason: "policy_missing" });
  expect(
    Policy.evaluateThreadToolPolicy({ _tag: "invalid", path: "/bad", reason: "invalid JSON" }, [
      "orchestration",
      "orchestration-role:watcher",
    ]),
  ).toEqual({ kind: "deny_all", reason: "policy_invalid" });
});

it.effect("loads policy from ORCHESTRATION_BRIDGE_POLICY with sha256 digest", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-policy-" });
      const file = path.join(dir, "policy.json");
      const raw = JSON.stringify({
        version: 1,
        roles: { watcher: { t3Tools: ["t3_thread_read"] } },
      });
      yield* fs.writeFileString(file, raw);

      const loaded = yield* Policy.loadPolicyFromEnvironment().pipe(
        Effect.provideService(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: file }),
      );
      expect(loaded._tag).toBe("loaded");
      if (loaded._tag === "loaded") {
        expect(loaded.path).toBe(file);
        expect(loaded.sha256).toMatch(/^[0-9a-f]{64}$/u);
        expect([...(loaded.roles.get("watcher") ?? [])]).toEqual(["t3_thread_read"]);
      }

      const missing = yield* Policy.loadPolicyFromEnvironment().pipe(
        Effect.provideService(HostProcess.Environment, {
          ORCHESTRATION_BRIDGE_POLICY: path.join(dir, "does-not-exist.json"),
        }),
      );
      expect(missing._tag).toBe("missing");

      const unset = yield* Policy.loadPolicyFromEnvironment().pipe(
        Effect.provideService(HostProcess.Environment, {}),
      );
      expect(unset._tag).toBe("unset");
    }),
  ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.effect("makeRequestThreadTags memoizes concurrent and sequential reads per request", () =>
  Effect.gen(function* () {
    const threadId = ThreadId.make("thread-memo");
    const gate = yield* Deferred.make<void>();
    let reads = 0;
    const cache = Policy.makeRequestThreadTags(() =>
      Effect.gen(function* () {
        reads += 1;
        yield* Deferred.await(gate);
        return { _tag: "found" as const, tags: ["orchestration", "orchestration-role:watcher"] };
      }),
    );

    const fiber = yield* Effect.forkChild(
      Effect.all([cache.getTags(threadId), cache.getTags(threadId)], { concurrency: "unbounded" }),
    );
    yield* Deferred.succeed(gate, undefined);
    const [first, second] = yield* Fiber.join(fiber);
    const third = yield* cache.getTags(threadId);

    expect(reads).toBe(1);
    expect(first).toEqual({
      _tag: "found",
      tags: ["orchestration", "orchestration-role:watcher"],
    });
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(cache.markDenialLogged(threadId, "unreadable_thread_tags:")).toBe(true);
    expect(cache.markDenialLogged(threadId, "unreadable_thread_tags:")).toBe(false);
  }),
);
