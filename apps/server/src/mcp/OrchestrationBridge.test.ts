import { expect, it } from "@effect/vitest";
import { NodeHttpServer } from "@effect/platform-node";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  CommandId,
  EnvironmentId,
  OrchestratorMcpFailure,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  ThreadId,
} from "@t3tools/contracts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as OrchestrationBridgePolicy from "@t3tools/orchestration-bridge/policy";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Tool, Toolkit } from "effect/ai";
import { HttpBody, HttpClient, HttpRouter } from "effect/http";

import * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import * as ServerConfig from "../config.ts";
import * as GitWorkflow from "../git/GitWorkflowService.ts";
import { CodexProviderCapabilitiesV2 } from "../orchestration-v2/Adapters/CodexAdapterV2.ts";
import * as CommandReceiptStore from "../orchestration-v2/CommandReceiptStore.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as RuntimeLayer from "../orchestration-v2/runtimeLayer.ts";
import * as ProviderReplayHarness from "../orchestration-v2/testkit/ProviderReplayHarness.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectCloneTracker from "../project/ProjectCloneTracker.ts";
import * as ProjectEnrichmentService from "../project/ProjectEnrichmentService.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProjectSetupScriptRunner from "../project/ProjectSetupScriptRunner.ts";
import * as RepositoryIdentityResolver from "../project/RepositoryIdentityResolver.ts";
import { threadWorkspaceRoot } from "../project/threadWorkspaceRoot.ts";
import * as WorktreeSetupTracker from "../project/WorktreeSetupTracker.ts";
import * as DocumentText from "../provider/DocumentText.ts";
import * as ProviderRegistryMock from "../provider/testUtils/providerRegistryMock.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as TaskFolders from "../workspace/TaskFolders.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as McpHttpServer from "./McpHttpServer.ts";
import type * as McpInvocationContext from "./McpInvocationContext.ts";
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

const scopeForOutsideClient = (token: string): McpInvocationContext.McpInvocationScope => ({
  environmentId: EnvironmentId.make("environment-bridge-test"),
  requestNamespace: token,
  thread: undefined,
  client: {
    sessionId: token,
    label: "Orchestration Runner",
    access: "full-access",
  },
  capabilities: new Set(["orchestration"] as const),
  issuedAt: 1,
});

it.live(
  "E9/E10/E11/E12: orchestration_thread_launch sets tags & overrides before first turn, inherits nothing, hides from threads, and launches on non-git folder",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-launch-" });
        const nonGitFolder = path.join(dir, "plain-project");
        yield* fs.makeDirectory(nonGitFolder, { recursive: true });
        yield* fs.writeFileString(path.join(nonGitFolder, "README.txt"), "non-git workspace\n");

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

        const codexInstance = ProviderInstanceId.make("codex");
        const modelSelection = { instanceId: codexInstance, model: "gpt-5.1-codex" } as const;
        const firstTurnResult = yield* Deferred.make<{
          readonly threadId: ThreadId;
          readonly listedNormal: ReadonlyArray<string>;
          readonly listedProxy: ReadonlyArray<string>;
        }>();
        const dynamicThreadScopes = new Map<string, ReturnType<typeof scopeForThread>>();
        let liveHttpClient: HttpClient.HttpClient | undefined;

        const fakeAdapter: ProviderAdapter.ProviderAdapterV2["Service"] = {
          instanceId: codexInstance,
          driver: ProviderDriverKind.make("codex"),
          getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
          planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
          openSession: (openInput) =>
            Effect.sync(() => {
              const sessionId = openInput.providerSessionId;
              const now = DateTime.nowUnsafe();
              return {
                instanceId: codexInstance,
                driver: ProviderDriverKind.make("codex"),
                providerSessionId: sessionId,
                providerSession: {
                  id: sessionId,
                  driver: ProviderDriverKind.make("codex"),
                  providerInstanceId: codexInstance,
                  status: "ready",
                  cwd: nonGitFolder,
                  model: modelSelection.model,
                  capabilities: CodexProviderCapabilitiesV2,
                  extensionStatuses: [],
                  createdAt: now,
                  updatedAt: now,
                  lastError: null,
                },
                events: Stream.never,
                ensureThread: (ensureInput) =>
                  Effect.succeed({
                    id: ProviderThreadId.make(`provider-thread-${ensureInput.threadId}`),
                    driver: ProviderDriverKind.make("codex"),
                    providerInstanceId: codexInstance,
                    providerSessionId: sessionId,
                    appThreadId: ensureInput.threadId,
                    ownerNodeId: null,
                    nativeThreadRef: {
                      driver: ProviderDriverKind.make("codex"),
                      nativeId: `native-${ensureInput.threadId}`,
                      strength: "strong" as const,
                    },
                    nativeConversationHeadRef: null,
                    status: "idle" as const,
                    firstRunOrdinal: null,
                    lastRunOrdinal: null,
                    handoffIds: [],
                    forkedFrom: null,
                    pendingBackgroundTasks: [],
                    contextUsage: null,
                    nativeMetadata: null,
                    goal: null,
                    createdAt: now,
                    updatedAt: now,
                  }),
                resumeThread: ({ providerThread }) => Effect.succeed(providerThread),
                startTurn: (turnInput) =>
                  Effect.gen(function* () {
                    const client = liveHttpClient!;
                    const token = `turn1-${turnInput.threadId}`;
                    dynamicThreadScopes.set(token, scopeForThread(token, turnInput.threadId));
                    const normal = yield* openMcpSession(client, token);
                    const proxy = yield* openMcpSession(client, token, "deferred-proxy");
                    const listedNormal = yield* normal.listNames;
                    const listedProxy = yield* proxy.listNames;
                    yield* Deferred.succeed(firstTurnResult, {
                      threadId: turnInput.threadId,
                      listedNormal,
                      listedProxy,
                    });
                  }).pipe(Effect.orDie),
                steerTurn: () => Effect.void,
                interruptTurn: () => Effect.void,
                respondToRuntimeRequest: () => Effect.void,
                readThreadSnapshot: () => Effect.die("unused"),
                rollbackThread: () => Effect.die("unused"),
                forkThread: () => Effect.die("unused"),
              };
            }),
        };

        const layerDatabase = SqlitePersistence.layerMemory;
        const layerServerSettings = ServerSettings.layerTest({
          mcpServers: {
            "orchestration-implementer": {
              transport: { type: "http", url: "http://127.0.0.1:49999/mcp" },
              enabled: false,
            },
          },
        });
        const layerServerConfig = ServerConfig.layerTest(dir, { prefix: "t3-bridge-launch-cfg-" });
        const layerNode = Layer.merge(NodeServices.layer, NodeCrypto.layer);
        const layerBase = Layer.mergeAll(
          layerDatabase,
          layerServerSettings,
          layerServerConfig,
        ).pipe(Layer.provideMerge(layerNode));
        const layerOrchestrator = ProviderReplayHarness.layerWithRegistry(
          { name: "orchestration-bridge-launch" },
          ProviderAdapterRegistry.layerFromAdapters([fakeAdapter]),
          { databaseLayer: layerDatabase, runEffectWorker: true },
        );
        const layerReceipts = CommandReceiptStore.layer.pipe(Layer.provide(layerDatabase));
        const layerThreadManagement = ThreadManagementService.layer.pipe(
          Layer.provide(layerOrchestrator),
          Layer.provide(layerServerSettings),
          Layer.provide(layerReceipts),
        );
        const layerMetadata = Layer.merge(
          Layer.succeed(RepositoryIdentityResolver.RepositoryIdentityResolver, {
            resolve: () => Effect.succeed(null),
          }),
          Layer.succeed(ProjectFaviconResolver.ProjectFaviconResolver, {
            invalidate: () => Effect.void,
            resolvePath: () => Effect.succeed(null),
          }),
        );
        const layerProjects = RuntimeLayer.layerProjectService.pipe(
          Layer.provideMerge(ProjectEnrichmentService.layer),
          Layer.provideMerge(WorkspacePaths.layer),
          Layer.provideMerge(layerMetadata),
          Layer.provide(layerBase),
        );
        const layerGit = GitVcsDriver.layer.pipe(
          Layer.provide(
            Layer.merge(VcsProcess.layer, layerServerConfig).pipe(
              Layer.provideMerge(NodeServices.layer),
            ),
          ),
        );
        const layerLaunch = ThreadLaunchService.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              layerOrchestrator,
              layerThreadManagement,
              layerReceipts,
              layerProjects,
              ProjectionStore.layer.pipe(
                Layer.provide(NodeCrypto.layer),
                Layer.provide(layerDatabase),
              ),
              IdAllocator.layer,
              WorktreeSetupTracker.layer,
              Layer.mock(ProjectCloneTracker.ProjectCloneTracker)({
                get: () => Effect.succeed(null),
              }),
              Layer.mock(TerminalManager.TerminalManager)({ close: () => Effect.void }),
              Layer.mock(CheckpointStore.CheckpointStore)({
                isGitRepository: () => Effect.succeed(false),
              }),
              Layer.mock(GitWorkflow.GitWorkflowService)({
                currentBranch: () => Effect.succeed(null),
              }),
              Layer.mock(ProjectSetupScriptRunner.ProjectSetupScriptRunner)({
                runForThread: () => Effect.succeed({ status: "no-script" as const }),
              }),
              Layer.mock(TextGeneration.TextGeneration)({}),
              ProviderRegistryMock.layer([]),
              Layer.mock(TaskFolders.TaskFolders)({ plan: () => Effect.succeed(null) }),
              Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
                namedProjectsRoot: dir,
                isScratchProject: () => Effect.succeed(false),
                folderForThread: () => Effect.succeedNone,
              }),
            ).pipe(Layer.provideMerge(layerBase)),
          ),
        );

        const probeToolkitLayer = McpHttpServer.toolkitRegistration(
          PolicyTestToolkit,
          McpToolAccess.toLayer(PolicyTestToolkit, {
            t3_thread_list: McpToolAccess.reads(() => Effect.succeed({ tool: "t3_thread_list" })),
            t3_thread_read: McpToolAccess.reads(() => Effect.succeed({ tool: "t3_thread_read" })),
            t3_thread_send: McpToolAccess.reads(() => Effect.succeed({ tool: "t3_thread_send" })),
            delegate_task: McpToolAccess.reads(() => Effect.succeed({ tool: "delegate_task" })),
          }),
        );

        const bridgePolicyLayer = McpHttpServer.layerOrchestrationBridgeFromOrchestrator.pipe(
          Layer.provide(
            Layer.merge(
              layerOrchestrator,
              Layer.succeed(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: policyPath }),
            ).pipe(Layer.provideMerge(layerBase)),
          ),
        );

        const sharedAppServices = Layer.mergeAll(
          layerOrchestrator,
          layerThreadManagement,
          layerProjects,
          layerLaunch,
          layerGit,
          ProviderRegistryMock.layer([]),
          Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
            namedProjectsRoot: dir,
            isScratchProject: () => Effect.succeed(false),
            folderForThread: () => Effect.succeedNone,
          }),
          DocumentText.layer.pipe(Layer.provide(NodeServices.layer)),
        ).pipe(Layer.provideMerge(layerBase));

        const serverLayer = McpHttpServer.layerMcpTransport(
          Layer.mergeAll(
            probeToolkitLayer,
            McpHttpServer.layerOrchestrationBridgeToolkit,
            McpHttpServer.layerToolSearch,
            McpHttpServer.layerOrchestrationBridgeVisibility,
          ).pipe(Layer.provide(bridgePolicyLayer)),
        ).pipe(
          Layer.provide(
            Layer.merge(
              Layer.mock(McpSessionRegistry.McpSessionRegistry)({
                resolve: (token) => Effect.succeed(dynamicThreadScopes.get(token)),
              }),
              Layer.succeed(McpHttpServer.McpClientAuthenticator, {
                authenticate: (request) =>
                  Effect.succeed(
                    request.headers.authorization === "Bearer outside"
                      ? scopeForOutsideClient("outside")
                      : undefined,
                  ),
              }),
            ),
          ),
        );

        const runtimeLayer = HttpRouter.serve(serverLayer, {
          disableListenLog: true,
          disableLogger: true,
        }).pipe(
          Layer.provideMerge(sharedAppServices),
          Layer.provideMerge(NodeHttpServer.layerTest),
        );

        const runtimeContext = yield* Layer.build(runtimeLayer);
        const httpClient = yield* HttpClient.HttpClient.pipe(Effect.provide(runtimeContext));
        liveHttpClient = httpClient;
        const projects = yield* ProjectService.ProjectService.pipe(Effect.provide(runtimeContext));
        const threads = yield* ThreadManagementService.ThreadManagementService.pipe(
          Effect.provide(runtimeContext),
        );

        // Register a plain non-git temp folder as a project (E12 input).
        const project = yield* projects.create({
          commandId: CommandId.make("cmd-create-non-git-project"),
          projectId: ProjectId.make("project:plain-non-git"),
          title: "Plain Non-Git Project",
          workspaceRoot: nonGitFolder,
          defaultModelSelection: modelSelection,
        });

        const outsideSession = yield* openMcpSession(httpClient, "outside");
        const outsideTools = yield* outsideSession.listNames;
        expect(outsideTools).toContain("orchestration_thread_launch");

        // E9 + E12: launch implementer thread with extra tag, explicit toolOverrides, message, and root strategy on non-git folder.
        const e9Response = yield* outsideSession.call("orchestration_thread_launch", {
          projectId: project.id,
          title: "Implement feature",
          role: "implementer",
          tags: ["orchestration-session:s1"],
          toolOverrides: { mcpServers: { "orchestration-implementer": true } },
          workspaceStrategy: { type: "root" },
          modelSelection,
          message: "Start implementing.",
        });
        expect(e9Response.error).toBeUndefined();
        expect(e9Response.result?.isError).not.toBe(true);
        const e9Payload = e9Response.result?.structuredContent as {
          readonly threadId: ThreadId;
          readonly projectId: ProjectId;
          readonly runId: string | null;
        };
        expect(e9Payload.projectId).toBe(project.id);
        expect(e9Payload.runId).not.toBeNull();

        // Wait until EffectWorker dispatches turn 1 and the adapter queries tools/list during turn 1.
        const turn1 = yield* Deferred.await(firstTurnResult);
        expect(turn1.threadId).toBe(e9Payload.threadId);
        expect(turn1.listedNormal).toEqual([]);
        expect(turn1.listedProxy).toEqual([]);

        // Verify E9: exact tags and exact toolOverrides read back from orchestration state.
        const e9Shell = yield* threads.getThreadShell(e9Payload.threadId);
        expect(e9Shell?.tags).toEqual([
          "orchestration",
          "orchestration-role:implementer",
          "orchestration-session:s1",
        ]);
        expect(e9Shell?.toolOverrides).toEqual({
          mcpServers: { "orchestration-implementer": true },
        });
        // Verify E12: non-git temp folder with root strategy has worktreePath === null and workspace === nonGitFolder.
        expect(e9Shell?.worktreePath).toBeNull();
        const e9Workspace = yield* threadWorkspaceRoot(e9Payload.threadId).pipe(
          Effect.provide(runtimeContext),
        );
        expect(e9Workspace).toBe(project.workspaceRoot);

        // E10: launch with no toolOverrides -> thread has no toolOverrides.
        const e10Response = yield* outsideSession.call("orchestration_thread_launch", {
          projectId: project.id,
          title: "Watch task",
          role: "watcher",
          workspaceStrategy: { type: "root" },
          modelSelection,
        });
        expect(e10Response.error).toBeUndefined();
        expect(e10Response.result?.isError).not.toBe(true);
        const e10Payload = e10Response.result?.structuredContent as {
          readonly threadId: ThreadId;
          readonly runId: string | null;
        };
        expect(e10Payload.runId).toBeNull();
        const e10Shell = yield* threads.getThreadShell(e10Payload.threadId);
        expect(e10Shell?.tags).toEqual(["orchestration", "orchestration-role:watcher"]);
        expect(e10Shell?.toolOverrides).toBeUndefined();

        // E11: orchestration_thread_launch is hidden from and refused for both managed and unmanaged threads.
        const unmanagedThreadId = ThreadId.make("thread-unmanaged-e11");
        yield* threads.dispatch({
          type: "thread.create",
          commandId: CommandId.make("cmd-create-unmanaged-e11"),
          threadId: unmanagedThreadId,
          projectId: project.id,
          title: "Regular user thread",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });

        dynamicThreadScopes.set(
          "watcher-thread",
          scopeForThread("watcher-thread", e10Payload.threadId),
        );
        dynamicThreadScopes.set(
          "unmanaged-thread",
          scopeForThread("unmanaged-thread", unmanagedThreadId),
        );

        for (const token of ["watcher-thread", "unmanaged-thread"]) {
          const threadSession = yield* openMcpSession(httpClient, token);
          const listed = yield* threadSession.listNames;
          expect(listed, token).not.toContain("orchestration_thread_launch");
          const directCall = yield* threadSession.call("orchestration_thread_launch", {
            projectId: project.id,
            title: "Should fail",
            role: "implementer",
            modelSelection,
          });
          expect(directCall.error?.message, token).toContain(
            "Tool 'orchestration_thread_launch' not found",
          );
          const proxySession = yield* openMcpSession(httpClient, token, "deferred-proxy");
          const proxyCall = yield* proxySession.call("tool_call", {
            name: "orchestration_thread_launch",
            arguments: {
              projectId: project.id,
              title: "Should fail via proxy",
              role: "implementer",
              modelSelection,
            },
          });
          expect(proxyCall.error?.message, token).toContain(
            "Tool 'orchestration_thread_launch' not found",
          );
          const searchResult = yield* proxySession.call("tool_search", {
            query: "orchestration",
          });
          const searchPayload = searchResult.result?.structuredContent as
            | { readonly tools: ReadonlyArray<{ readonly name: string }> }
            | undefined;
          expect(
            (searchPayload?.tools ?? []).map((tool) => tool.name),
            token,
          ).not.toContain("orchestration_thread_launch");
        }
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
