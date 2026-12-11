import { expect, it } from "@effect/vitest";
import { NodeHttpServer } from "@effect/platform-node";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  EnvironmentId,
  OrchestratorMcpFailure,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import * as OrchestrationBridgePolicy from "@t3tools/orchestration-bridge/policy";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import { HttpBody, HttpClient, HttpRouter } from "effect/http";

import * as ServerConfig from "../config.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as McpHttpServer from "./McpHttpServer.ts";
import * as McpSessionRegistry from "./McpSessionRegistry.ts";
import * as McpToolAccess from "./McpToolAccess.ts";
import * as McpToolAccessTestkit from "./McpToolAccess.testkit.ts";

interface RpcResponse {
  readonly result?: {
    readonly tools?: ReadonlyArray<{ readonly name: string }>;
    readonly isError?: boolean;
    readonly structuredContent?: unknown;
    readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }>;
  };
  readonly error?: { readonly code?: number; readonly message: string };
}

const makeProbeTool = (name: string, description: string) =>
  Tool.make(name, {
    description,
    parameters: Schema.Struct({ threadId: Schema.optional(Schema.String) }),
    success: Schema.Struct({ tool: Schema.String }),
    failure: OrchestratorMcpFailure,
    failureMode: "return",
  });

const PolicyTestToolkit = Toolkit.make(
  makeProbeTool("t3_thread_list", "List threads in a project."),
  makeProbeTool("t3_thread_read", "Read a thread transcript."),
  makeProbeTool("t3_thread_send", "Send a message to a thread."),
  makeProbeTool("delegate_task", "Delegate a task to a subagent."),
);

const scopeForThread = (token: string, threadId: ThreadId) => ({
  environmentId: EnvironmentId.make("environment-bridge-test"),
  requestNamespace: token,
  thread: {
    threadId,
    providerSessionId: token,
    providerInstanceId: ProviderInstanceId.make("codex"),
  },
  client: undefined,
  capabilities: new Set(["orchestration"] as const),
  issuedAt: 1,
});

const openMcpSession = (
  httpClient: HttpClient.HttpClient,
  token: string,
  exposure?: "deferred" | "deferred-proxy",
) =>
  Effect.gen(function* () {
    const headers = {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      ...(exposure === undefined ? {} : { "t3-tool-exposure": exposure }),
    };
    const init = yield* httpClient.post("/mcp", {
      headers,
      body: HttpBody.text(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "bridge-test", version: "1.0.0" },
          },
        }),
        "application/json",
      ),
    });
    const rpc = (method: string, params: object) =>
      httpClient
        .post("/mcp", {
          headers: {
            ...headers,
            "mcp-session-id": init.headers["mcp-session-id"]!,
            "mcp-protocol-version": "2025-06-18",
          },
          body: HttpBody.text(
            JSON.stringify({ jsonrpc: "2.0", id: 2, method, params }),
            "application/json",
          ),
        })
        .pipe(
          Effect.flatMap((response) => response.text),
          Effect.map((text): RpcResponse => {
            const parsed = text
              .split("\n")
              .filter((line) => line.startsWith("data: ") || line.startsWith("{"))
              .map((line) => JSON.parse(line.replace(/^data: /u, "")) as { id?: number })
              .find((entry) => entry.id === 2);
            return (parsed ?? {}) as RpcResponse;
          }),
        );
    return {
      listNames: rpc("tools/list", {}).pipe(
        Effect.map((response) => (response.result?.tools ?? []).map((tool) => tool.name)),
      ),
      call: (name: string, args: object = {}) => rpc("tools/call", { name, arguments: args }),
    };
  });

const buildBridgeTestServer = (input: {
  readonly scopes: ReadonlyMap<string, ReturnType<typeof scopeForThread>>;
  readonly tagsByThreadId?: ReadonlyMap<ThreadId, ReadonlyArray<string>>;
  readonly unreadableTags?: boolean;
  readonly policyEnv: Readonly<Record<string, string | undefined>>;
  readonly withBridge?: boolean;
  readonly calls: Array<string>;
}) => {
  const handlerFor = (toolName: string) =>
    McpToolAccess.reads(() =>
      Effect.sync(() => {
        input.calls.push(toolName);
        return { tool: toolName };
      }),
    );
  const toolkitLayer = McpHttpServer.toolkitRegistration(
    PolicyTestToolkit,
    McpToolAccess.toLayer(PolicyTestToolkit, {
      t3_thread_list: handlerFor("t3_thread_list"),
      t3_thread_read: handlerFor("t3_thread_read"),
      t3_thread_send: handlerFor("t3_thread_send"),
      delegate_task: handlerFor("delegate_task"),
    }),
  );
  const bridgePolicyLayer = OrchestrationBridgePolicy.layer.pipe(
    Layer.provide(
      OrchestrationBridgePolicy.layerThreadTagStoreInMemory(
        input.tagsByThreadId,
        input.unreadableTags === true ? { unreadable: true } : undefined,
      ),
    ),
    Layer.provide(Layer.succeed(HostProcess.Environment, input.policyEnv)),
    Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );
  const registrations =
    input.withBridge === false
      ? Layer.mergeAll(toolkitLayer, McpHttpServer.layerToolSearch)
      : Layer.mergeAll(
          toolkitLayer,
          McpHttpServer.layerToolSearch,
          McpHttpServer.layerOrchestrationBridgeVisibility,
        ).pipe(Layer.provide(bridgePolicyLayer));

  return McpHttpServer.layerMcpTransport(registrations).pipe(
    Layer.provide(ServerSettings.layerTest()),
    Layer.provide(McpToolAccessTestkit.liveThreadsLayer),
    Layer.provide(Layer.mock(ProjectService.ProjectService)({})),
    Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-bridge-mcp-test-" })),
    Layer.provide(
      Layer.mock(McpSessionRegistry.McpSessionRegistry)({
        resolve: (token) => Effect.succeed(input.scopes.get(token)),
      }),
    ),
  );
};

it.live(
  "E4/E5/E6: enforces implementer empty allowlist and watcher single-tool allowlist on list, direct call, and tool_call",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-e456-" });
        const policyPath = path.join(dir, "policy.json");
        yield* fs.writeFileString(
          policyPath,
          JSON.stringify({
            version: 1,
            roles: {
              implementer: { t3Tools: [] },
              watcher: { t3Tools: ["t3_thread_read"] },
            },
          }),
        );

        const implThread = ThreadId.make("thread-implementer");
        const watcherThread = ThreadId.make("thread-watcher");
        const scopes = new Map([
          ["impl", scopeForThread("impl", implThread)],
          ["watcher", scopeForThread("watcher", watcherThread)],
        ]);
        const tagsByThreadId = new Map<ThreadId, ReadonlyArray<string>>([
          [implThread, ["orchestration", "orchestration-role:implementer"]],
          [watcherThread, ["orchestration", "orchestration-role:watcher"]],
        ]);
        const calls: Array<string> = [];
        const serverLayer = buildBridgeTestServer({
          scopes,
          tagsByThreadId,
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: policyPath },
          calls,
        });
        yield* HttpRouter.serve(serverLayer, { disableListenLog: true, disableLogger: true }).pipe(
          Layer.build,
        );
        const httpClient = yield* HttpClient.HttpClient;

        // E4: implementer gets no T3 tools and no tool_search / tool_call in normal or deferred modes.
        const implNormal = yield* openMcpSession(httpClient, "impl");
        const implDeferred = yield* openMcpSession(httpClient, "impl", "deferred");
        const implProxy = yield* openMcpSession(httpClient, "impl", "deferred-proxy");
        expect(yield* implNormal.listNames).toEqual([]);
        expect(yield* implDeferred.listNames).toEqual([]);
        expect(yield* implProxy.listNames).toEqual([]);

        // E5: direct tools/call of t3_thread_list and t3_thread_read are refused; no handler runs.
        const implListCall = yield* implNormal.call("t3_thread_list", {});
        expect(implListCall.error?.message).toContain("Tool 't3_thread_list' not found");
        const implReadCall = yield* implNormal.call("t3_thread_read", {});
        expect(implReadCall.error?.message).toContain("Tool 't3_thread_read' not found");
        const implProxyToolCall = yield* implProxy.call("tool_call", {
          name: "t3_thread_read",
          arguments: {},
        });
        expect(implProxyToolCall.error?.message).toContain("Tool 'tool_call' not found");
        expect(calls).toEqual([]);

        // E6: watcher lists t3_thread_read (and tool_search/tool_call in deferred modes).
        const watcherNormal = yield* openMcpSession(httpClient, "watcher");
        const watcherDeferred = yield* openMcpSession(httpClient, "watcher", "deferred");
        const watcherProxy = yield* openMcpSession(httpClient, "watcher", "deferred-proxy");
        expect(yield* watcherNormal.listNames).toEqual(["t3_thread_read"]);
        expect(yield* watcherDeferred.listNames).toEqual(["tool_search"]);
        expect((yield* watcherProxy.listNames).toSorted()).toEqual(["tool_call", "tool_search"]);

        const watcherProxySearch = yield* watcherProxy.call("tool_search", { query: "thread" });
        const proxySearchPayload = watcherProxySearch.result?.structuredContent as
          | { readonly tools: ReadonlyArray<{ readonly name: string }> }
          | undefined;
        expect(proxySearchPayload?.tools.map((tool) => tool.name)).toEqual(["t3_thread_read"]);

        const watcherDeferredSearch = yield* watcherDeferred.call("tool_search", {
          query: "thread",
        });
        const deferredSearchPayload = watcherDeferredSearch.result?.structuredContent as
          | { readonly tools: ReadonlyArray<{ readonly name: string }> }
          | undefined;
        expect(deferredSearchPayload?.tools.map((tool) => tool.name)).toEqual(["t3_thread_read"]);
        expect((yield* watcherDeferred.listNames).toSorted()).toEqual([
          "t3_thread_read",
          "tool_search",
        ]);

        const watcherRead = yield* watcherNormal.call("t3_thread_read", {});
        expect(watcherRead.result?.structuredContent).toEqual({ tool: "t3_thread_read" });

        const watcherReadViaProxy = yield* watcherProxy.call("tool_call", {
          name: "t3_thread_read",
          arguments: {},
        });
        expect(watcherReadViaProxy.result?.structuredContent).toEqual({ tool: "t3_thread_read" });

        const watcherSendDirect = yield* watcherNormal.call("t3_thread_send", {});
        expect(watcherSendDirect.error?.message).toContain("Tool 't3_thread_send' not found");

        const watcherSendViaProxy = yield* watcherProxy.call("tool_call", {
          name: "t3_thread_send",
          arguments: {},
        });
        expect(watcherSendViaProxy.error?.message).toContain("Tool 't3_thread_send' not found");
        expect(watcherSendViaProxy.result).toBeUndefined();
        expect(calls).toEqual(["t3_thread_read", "t3_thread_read"]);
      }),
    ).pipe(
      Effect.provide(
        Layer.mergeAll(NodeHttpServer.layerTest, NodeServices.layer, NodeCrypto.layer),
      ),
    ),
);

it.live("E7: unmanaged thread tool list matches without the bridge in names and order", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-e7-" });
      const policyPath = path.join(dir, "policy.json");
      yield* fs.writeFileString(
        policyPath,
        JSON.stringify({ version: 1, roles: { implementer: { t3Tools: [] } } }),
      );

      const unmanagedThread = ThreadId.make("thread-unmanaged");
      const scopes = new Map([["user", scopeForThread("user", unmanagedThread)]]);
      const tagsByThreadId = new Map<ThreadId, ReadonlyArray<string>>([
        [unmanagedThread, ["custom-tag"]],
      ]);

      const listFor = (withBridge: boolean) =>
        Effect.scoped(
          Effect.gen(function* () {
            const serverLayer = buildBridgeTestServer({
              scopes,
              tagsByThreadId,
              policyEnv: { ORCHESTRATION_BRIDGE_POLICY: policyPath },
              withBridge,
              calls: [],
            });
            yield* HttpRouter.serve(serverLayer, {
              disableListenLog: true,
              disableLogger: true,
            }).pipe(Layer.build);
            const httpClient = yield* HttpClient.HttpClient;
            const session = yield* openMcpSession(httpClient, "user");
            return yield* session.listNames;
          }).pipe(Effect.provide(NodeHttpServer.layerTest)),
        );

      const withoutBridge = yield* listFor(false);
      const withBridge = yield* listFor(true);
      expect(withBridge).toEqual(withoutBridge);
      expect(withBridge).toEqual([
        "t3_thread_list",
        "t3_thread_read",
        "t3_thread_send",
        "delegate_task",
      ]);
    }),
  ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.live(
  "E8: managed thread fails closed with a warning naming the reason for all six misconfiguration cases and unreadable tags",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-e8-" });
        const validPolicyPath = path.join(dir, "valid.json");
        const invalidPolicyPath = path.join(dir, "invalid.json");
        const missingPolicyPath = path.join(dir, "missing.json");
        yield* fs.writeFileString(
          validPolicyPath,
          JSON.stringify({ version: 1, roles: { watcher: { t3Tools: ["t3_thread_read"] } } }),
        );
        yield* fs.writeFileString(invalidPolicyPath, "{not valid json");

        const runCase = (input: {
          readonly name: string;
          readonly tags?: ReadonlyArray<string>;
          readonly unreadableTags?: boolean;
          readonly policyEnv: Readonly<Record<string, string | undefined>>;
          readonly expectedReason: string;
        }) => {
          const warnings: Array<string> = [];
          const captureLogger = Logger.make(({ logLevel, message }) => {
            if (logLevel === "Warn") {
              warnings.push(JSON.stringify(message));
            }
          });
          return Effect.scoped(
            Effect.gen(function* () {
              const threadId = ThreadId.make(`thread-${input.name}`);
              const scopes = new Map([["tok", scopeForThread("tok", threadId)]]);
              const tagsByThreadId =
                input.tags === undefined
                  ? new Map<ThreadId, ReadonlyArray<string>>()
                  : new Map<ThreadId, ReadonlyArray<string>>([[threadId, input.tags]]);
              const calls: Array<string> = [];
              const serverLayer = buildBridgeTestServer({
                scopes,
                tagsByThreadId,
                ...(input.unreadableTags === true ? { unreadableTags: true } : {}),
                policyEnv: input.policyEnv,
                calls,
              });
              yield* HttpRouter.serve(serverLayer, {
                disableListenLog: true,
                disableLogger: true,
              }).pipe(Layer.build);
              const httpClient = yield* HttpClient.HttpClient;
              const session = yield* openMcpSession(httpClient, "tok");
              const listed = yield* session.listNames;
              const callResult = yield* session.call("t3_thread_read", {});

              expect(listed, input.name).toEqual([]);
              expect(callResult.error?.message, input.name).toContain(
                "Tool 't3_thread_read' not found",
              );
              expect(calls, input.name).toEqual([]);
              expect(
                warnings.some((warning) => warning.includes(input.expectedReason)),
                `${input.name}: expected warning mentioning ${input.expectedReason}, got ${JSON.stringify(warnings)}`,
              ).toBe(true);
            }).pipe(
              Effect.provide(
                Layer.merge(
                  NodeHttpServer.layerTest,
                  Logger.layer([captureLogger], { mergeWithExisting: false }),
                ),
              ),
            ),
          );
        };

        yield* runCase({
          name: "no-role-tag",
          tags: ["orchestration"],
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: validPolicyPath },
          expectedReason: "missing_role_tag",
        });
        yield* runCase({
          name: "two-role-tags",
          tags: ["orchestration", "orchestration-role:watcher", "orchestration-role:implementer"],
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: validPolicyPath },
          expectedReason: "multiple_role_tags",
        });
        yield* runCase({
          name: "unknown-role",
          tags: ["orchestration", "orchestration-role:mystery"],
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: validPolicyPath },
          expectedReason: "unknown_role",
        });
        yield* runCase({
          name: "env-unset",
          tags: ["orchestration", "orchestration-role:watcher"],
          policyEnv: {},
          expectedReason: "policy_unset",
        });
        yield* runCase({
          name: "missing-file",
          tags: ["orchestration", "orchestration-role:watcher"],
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: missingPolicyPath },
          expectedReason: "policy_missing",
        });
        yield* runCase({
          name: "invalid-json",
          tags: ["orchestration", "orchestration-role:watcher"],
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: invalidPolicyPath },
          expectedReason: "policy_invalid",
        });
        yield* runCase({
          name: "unreadable-tags",
          unreadableTags: true,
          policyEnv: { ORCHESTRATION_BRIDGE_POLICY: validPolicyPath },
          expectedReason: "unreadable_thread_tags",
        });
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
