import { assert, it } from "@effect/vitest";
import { DEFAULT_SERVER_SETTINGS, McpServerName, type ServerSettings } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";

import { gatewayCandidate, gatewayStillAllows } from "./mcpGatewayPolicy.ts";

const settingsWith = (url: string, authorization: string) => ({
  ...DEFAULT_SERVER_SETTINGS,
  mcpGatewayEnabled: true,
  mcpServers: {
    [McpServerName.make("notes")]: {
      enabled: true,
      transport: {
        type: "http" as const,
        url,
        headers: [{ name: "Authorization", value: authorization, sensitive: true }],
      },
    },
  },
});

const routed = {
  name: McpServerName.make("notes"),
  transport: {
    type: "http" as const,
    url: "https://notes.example/mcp",
    headers: [{ name: "Authorization", value: "Bearer abc123", sensitive: true }],
  },
};

it("allows a route whose config is the configured one with its references expanded", () => {
  const thread = { projectId: null };
  // Sessions route the expanded config; settings keep the references.
  assert.isTrue(
    gatewayStillAllows(settingsWith("${NOTES_URL}", "Bearer ${TOKEN}"), thread, routed),
  );
  assert.isTrue(
    gatewayStillAllows(settingsWith("https://notes.example/mcp", "Bearer abc123"), thread, routed),
  );
  // A changed literal ends the route, as before.
  assert.isFalse(
    gatewayStillAllows(settingsWith("https://notes.example/mcp", "Bearer other"), thread, routed),
  );
  assert.isFalse(
    gatewayStillAllows(settingsWith("${NOTES_URL}", "Token ${TOKEN}"), thread, routed),
  );
});

it.effect(
  "G9: gatewayStillAllows and gatewayCandidate enforce Orchestration server entitlement silently",
  () =>
    Effect.gen(function* () {
      const logs: Array<unknown> = [];
      const captureLogger = Logger.make((entry) => {
        logs.push(entry);
      });

      const httpServer = (url: string, enabled: boolean) => ({
        enabled,
        transport: { type: "http" as const, url, headers: [] },
      });

      const settings: ServerSettings = {
        ...DEFAULT_SERVER_SETTINGS,
        mcpGatewayEnabled: true,
        mcpServers: {
          [McpServerName.make("alpha")]: httpServer("https://alpha.example/mcp", true),
          [McpServerName.make("orchestration-owner")]: httpServer(
            "http://127.0.0.1:49999/owner",
            true,
          ),
          [McpServerName.make("orchestration-implementer")]: httpServer(
            "http://127.0.0.1:49999/implementer",
            true,
          ),
          [McpServerName.make("orchestration-watcher")]: httpServer(
            "http://127.0.0.1:49999/watcher",
            true,
          ),
          [McpServerName.make("orchestration-foo")]: httpServer("http://127.0.0.1:49999/foo", true),
          [McpServerName.make("zeta")]: httpServer("https://zeta.example/mcp", true),
        },
      };

      const upstreamOf = (name: string) => {
        const entry = settings.mcpServers[McpServerName.make(name)]!;
        return {
          name: McpServerName.make(name),
          transport: entry.transport as Extract<typeof entry.transport, { readonly type: "http" }>,
        };
      };

      const cases: ReadonlyArray<{
        readonly label: string;
        readonly thread: Parameters<typeof gatewayStillAllows>[1];
        readonly allowed: ReadonlyArray<string>;
      }> = [
        {
          label: "user untagged thread",
          thread: { projectId: null, createdBy: "user", tags: [] },
          allowed: ["alpha", "orchestration-owner", "zeta"],
        },
        {
          label: "agent untagged thread (even with owner override)",
          thread: {
            projectId: null,
            createdBy: "agent",
            tags: [],
            toolOverrides: { mcpServers: { "orchestration-owner": true } },
          },
          allowed: ["alpha", "zeta"],
        },
        {
          label: "managed implementer thread",
          thread: {
            projectId: null,
            createdBy: "agent",
            tags: ["orchestration", "orchestration-role:implementer"],
          },
          allowed: ["alpha", "orchestration-implementer", "zeta"],
        },
        {
          label: "managed user thread with owner override",
          thread: {
            projectId: null,
            createdBy: "user",
            tags: ["orchestration", "orchestration-role:owner"],
            toolOverrides: { mcpServers: { "orchestration-owner": true } },
          },
          allowed: ["alpha", "zeta"],
        },
        {
          label: "managed thread with two role tags",
          thread: {
            projectId: null,
            createdBy: "agent",
            tags: ["orchestration", "orchestration-role:implementer", "orchestration-role:watcher"],
          },
          allowed: ["alpha", "zeta"],
        },
        {
          label: "managed thread with no role tag",
          thread: {
            projectId: null,
            createdBy: "agent",
            tags: ["orchestration"],
          },
          allowed: ["alpha", "zeta"],
        },
      ];

      yield* Effect.sync(() => {
        const allNames = [
          "alpha",
          "orchestration-owner",
          "orchestration-implementer",
          "orchestration-watcher",
          "orchestration-foo",
          "zeta",
        ];
        for (const scenario of cases) {
          for (const name of allNames) {
            const expected = scenario.allowed.includes(name);
            assert.equal(
              gatewayStillAllows(settings, scenario.thread, upstreamOf(name)),
              expected,
              `${scenario.label} gatewayStillAllows(${name})`,
            );
            assert.equal(
              gatewayCandidate(settings, scenario.thread, name) !== undefined,
              expected,
              `${scenario.label} gatewayCandidate(${name})`,
            );
          }
        }
      }).pipe(Effect.provide(Logger.layer([captureLogger], { mergeWithExisting: false })));

      assert.deepEqual(logs, []);
    }),
);
