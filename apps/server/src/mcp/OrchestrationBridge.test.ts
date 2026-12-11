import { expect, it } from "@effect/vitest";
import { NodeHttpServer } from "@effect/platform-node";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  CommandId,
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  McpServerName,
  MessageId,
  NodeId,
  OrchestratorMcpFailure,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  type ServerSettings as ServerSettingsType,
  ThreadId,
  ThreadTag,
} from "@t3tools/contracts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import type * as McpProviderSession from "@t3tools/provider-core/server/mcpSession";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { makeSubagentChildThread } from "@t3tools/provider-core/server/subagentProjection";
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
import * as CommandOutputHub from "../orchestration-v2/CommandOutputHub.ts";
import * as CommandReceiptStore from "../orchestration-v2/CommandReceiptStore.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as EventStore from "../orchestration-v2/EventStore.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ProviderEventIngestor from "../orchestration-v2/ProviderEventIngestor.ts";
import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import * as RuntimeLayer from "../orchestration-v2/runtimeLayer.ts";
import * as ThreadCommandExecutor from "../orchestration-v2/ThreadCommandExecutor.ts";
import * as ThreadImportService from "../orchestration-v2/ThreadImportService.ts";
import * as ThreadSearch from "../orchestration-v2/ThreadSearch.ts";
import * as ProviderReplayHarness from "../orchestration-v2/testkit/ProviderReplayHarness.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as RemoteDelegation from "../peer/RemoteDelegation.ts";
import * as HandoffTestkit from "../peer/handoff/ThreadHandoff.testkit.ts";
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
import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import * as ProviderRegistryMock from "../provider/testUtils/providerRegistryMock.ts";
import * as ScheduledTaskService from "../scheduledTasks/ScheduledTaskService.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SourceControlRepositoryService from "../sourceControl/SourceControlRepositoryService.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as TaskFolders from "../workspace/TaskFolders.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as McpHttpServer from "./McpHttpServer.ts";
import type * as McpInvocationContext from "./McpInvocationContext.ts";
import { gatewayCandidate, gatewayStillAllows } from "./mcpGatewayPolicy.ts";
import * as McpSessionRegistry from "./McpSessionRegistry.ts";
import * as McpSessionRegistryTestkit from "./McpSessionRegistry.testkit.ts";
import * as McpToolAccess from "./McpToolAccess.ts";
import * as McpToolAccessTestkit from "./McpToolAccess.testkit.ts";
import * as OrchestratorMcpService from "./OrchestratorMcpService.ts";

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
    Layer.provide(Layer.succeed(HostProcess.Environment, input.policyEnv)),
    Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );
  const projectionLayer = Layer.mock(ProjectionStore.ProjectionStoreV2)({
    getThreadShell: (threadId) => {
      if (input.unreadableTags === true) {
        return Effect.fail(
          new ProjectionStore.ProjectionStoreReadError({
            threadId,
            cause: new Error("injected unreadable projection"),
          }),
        );
      }
      const tags = input.tagsByThreadId?.get(threadId);
      if (tags === undefined) return Effect.succeed(null);
      return Effect.succeed({
        id: threadId,
        projectId: ProjectId.make("project-bridge-test"),
        deletedAt: null,
        tags,
      } as unknown as OrchestrationV2ThreadShell);
    },
  });
  const registrations =
    input.withBridge === false
      ? Layer.mergeAll(toolkitLayer, McpHttpServer.layerToolSearch)
      : Layer.mergeAll(
          toolkitLayer,
          McpHttpServer.layerToolSearch,
          McpHttpServer.layerOrchestrationBridgeVisibility,
        ).pipe(Layer.provide(bridgePolicyLayer));

  return McpHttpServer.layerMcpTransport(registrations).pipe(
    Layer.provide(projectionLayer),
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
        const layerProjections = ProjectionStore.layer.pipe(
          Layer.provide(NodeCrypto.layer),
          Layer.provide(layerDatabase),
        );
        const layerLaunch = ThreadLaunchService.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              layerOrchestrator,
              layerThreadManagement,
              layerReceipts,
              layerProjects,
              layerProjections,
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

        const bridgePolicyLayer = OrchestrationBridgePolicy.layer.pipe(
          Layer.provide(
            Layer.succeed(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: policyPath }),
          ),
          Layer.provide(layerNode),
        );

        const sharedAppServices = Layer.mergeAll(
          layerOrchestrator,
          layerProjections,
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

        // G7: orchestration_thread_launch refuses reserved roles owner and owner-thread.
        for (const reservedRole of ["owner", "owner-thread"]) {
          const refused = yield* outsideSession.call("orchestration_thread_launch", {
            projectId: project.id,
            title: `Reserved ${reservedRole}`,
            role: reservedRole,
            workspaceStrategy: { type: "root" },
            modelSelection,
          });
          expect(refused.result?.isError, reservedRole).toBe(true);
          expect(refused.result?.content?.[0]?.text, reservedRole).toContain("reserved");
        }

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

const buildProjectionBackedBridgeHarness = (input: {
  readonly policyPath: string;
  readonly dir: string;
  readonly calls: Array<string>;
  readonly scopes: Map<string, ReturnType<typeof scopeForThread>>;
  readonly stubSilentEventStream?: boolean;
  readonly onGetThreadShell?: (
    threadId: ThreadId,
    read: () => Effect.Effect<
      OrchestrationV2ThreadShell | null,
      ProjectionStore.ProjectionStoreV2Error
    >,
  ) => Effect.Effect<OrchestrationV2ThreadShell | null, ProjectionStore.ProjectionStoreV2Error>;
}) => {
  const layerDatabase = SqlitePersistence.layerMemory;
  const layerServerSettings = ServerSettings.layerTest();
  const layerServerConfig = ServerConfig.layerTest(input.dir, { prefix: "t3-bridge-proj-" });
  const layerNode = Layer.merge(NodeServices.layer, NodeCrypto.layer);
  const layerBase = Layer.mergeAll(layerDatabase, layerServerSettings, layerServerConfig).pipe(
    Layer.provideMerge(layerNode),
  );
  const rawOrchestratorLayer = ProviderReplayHarness.layerWithRegistry(
    { name: "orchestration-bridge-projection" },
    ProviderAdapterRegistry.layerFromAdapters([]),
    { databaseLayer: layerDatabase, runEffectWorker: false },
  );
  const layerOrchestrator =
    input.stubSilentEventStream === true
      ? Layer.effect(
          Orchestrator.OrchestratorV2,
          Effect.map(Orchestrator.OrchestratorV2, (delegate) =>
            Orchestrator.OrchestratorV2.of({
              ...delegate,
              streamDomainEventsFrom: () => Stream.never,
            }),
          ),
        ).pipe(Layer.provideMerge(rawOrchestratorLayer))
      : rawOrchestratorLayer;
  const rawProjectionsLayer = ProjectionStore.layer.pipe(
    Layer.provide(NodeCrypto.layer),
    Layer.provide(layerDatabase),
  );
  const layerProjections =
    input.onGetThreadShell === undefined
      ? rawProjectionsLayer
      : Layer.effect(
          ProjectionStore.ProjectionStoreV2,
          Effect.map(ProjectionStore.ProjectionStoreV2, (delegate) =>
            ProjectionStore.ProjectionStoreV2.of({
              ...delegate,
              getThreadShell: (threadId) =>
                input.onGetThreadShell!(threadId, () => delegate.getThreadShell(threadId)),
            }),
          ),
        ).pipe(Layer.provide(rawProjectionsLayer));
  const layerReceipts = CommandReceiptStore.layer.pipe(Layer.provide(layerDatabase));
  const layerThreadManagement = ThreadManagementService.layer.pipe(
    Layer.provide(layerOrchestrator),
    Layer.provide(layerServerSettings),
    Layer.provide(layerReceipts),
  );

  const handlerFor = (toolName: string) =>
    McpToolAccess.reads(() =>
      Effect.sync(() => {
        input.calls.push(toolName);
        return { tool: toolName };
      }),
    );
  const probeToolkitLayer = McpHttpServer.toolkitRegistration(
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
      Layer.succeed(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: input.policyPath }),
    ),
    Layer.provide(layerNode),
  );
  const sharedServices = Layer.mergeAll(
    layerOrchestrator,
    layerProjections,
    layerThreadManagement,
    Layer.mock(ProjectService.ProjectService)({}),
  ).pipe(Layer.provideMerge(layerBase));
  const serverLayer = McpHttpServer.layerMcpTransport(
    Layer.mergeAll(
      probeToolkitLayer,
      McpHttpServer.layerToolSearch,
      McpHttpServer.layerOrchestrationBridgeVisibility,
    ).pipe(Layer.provide(bridgePolicyLayer)),
  ).pipe(
    Layer.provide(
      Layer.mock(McpSessionRegistry.McpSessionRegistry)({
        resolve: (token) => Effect.succeed(input.scopes.get(token)),
      }),
    ),
  );
  return HttpRouter.serve(serverLayer, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(sharedServices), Layer.provideMerge(NodeHttpServer.layerTest));
};

it.live(
  "G1: request-scoped memo reads getThreadShell exactly once per tools/list, tool_call, and tool_search",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-g1-" });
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

        const watcherThread = ThreadId.make("thread-g1-watcher");
        const scopes = new Map([["watcher", scopeForThread("watcher", watcherThread)]]);
        const calls: Array<string> = [];
        let shellReads = 0;

        const runtimeContext = yield* Layer.build(
          buildProjectionBackedBridgeHarness({
            policyPath,
            dir,
            calls,
            scopes,
            onGetThreadShell: (_threadId, read) =>
              Effect.suspend(() => {
                shellReads += 1;
                return read();
              }),
          }),
        );
        const threads = yield* ThreadManagementService.ThreadManagementService.pipe(
          Effect.provide(runtimeContext),
        );
        const httpClient = yield* HttpClient.HttpClient.pipe(Effect.provide(runtimeContext));

        const modelSelection = {
          instanceId: ProviderInstanceId.make("codex"),
          model: "gpt-5.1-codex",
        } as const;
        yield* threads.dispatch({
          type: "thread.create",
          commandId: CommandId.make("cmd-g1-create"),
          threadId: watcherThread,
          projectId: ProjectId.make("project-g1"),
          title: "Watcher G1",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "agent",
          creationSource: "mcp",
        });
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make("cmd-g1-tag-1"),
          threadId: watcherThread,
          tag: ThreadTag.make("orchestration"),
          tagged: true,
        });
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make("cmd-g1-tag-2"),
          threadId: watcherThread,
          tag: ThreadTag.make("orchestration-role:watcher"),
          tagged: true,
        });

        const normalSession = yield* openMcpSession(httpClient, "watcher");
        const proxySession = yield* openMcpSession(httpClient, "watcher", "deferred-proxy");

        shellReads = 0;
        expect(yield* normalSession.listNames).toEqual(["t3_thread_read"]);
        expect(shellReads).toBe(1);

        shellReads = 0;
        expect((yield* proxySession.listNames).toSorted()).toEqual(["tool_call", "tool_search"]);
        expect(shellReads).toBe(1);

        shellReads = 0;
        const allowedProxy = yield* proxySession.call("tool_call", {
          name: "t3_thread_read",
          arguments: {},
        });
        expect(allowedProxy.result?.structuredContent).toEqual({ tool: "t3_thread_read" });
        expect(shellReads).toBe(1);

        shellReads = 0;
        const deniedProxy = yield* proxySession.call("tool_call", {
          name: "t3_thread_send",
          arguments: {},
        });
        expect(deniedProxy.error?.message).toContain("Tool 't3_thread_send' not found");
        expect(deniedProxy.result).toBeUndefined();
        expect(shellReads).toBe(1);

        shellReads = 0;
        const search = yield* proxySession.call("tool_search", { query: "thread" });
        const searchPayload = search.result?.structuredContent as
          | { readonly tools: ReadonlyArray<{ readonly name: string }> }
          | undefined;
        expect(searchPayload?.tools.map((tool) => tool.name)).toEqual(["t3_thread_read"]);
        expect(shellReads).toBe(1);
        expect(calls).toEqual(["t3_thread_read"]);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.live(
  "G2: projection reads enforce immediate tag changes even when streamDomainEventsFrom emits nothing",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-g2-" });
        const policyPath = path.join(dir, "policy.json");
        yield* fs.writeFileString(
          policyPath,
          JSON.stringify({
            version: 1,
            roles: { implementer: { t3Tools: [] } },
          }),
        );

        const threadId = ThreadId.make("thread-g2-live");
        const scopes = new Map([["tok", scopeForThread("tok", threadId)]]);
        const calls: Array<string> = [];

        const runtimeContext = yield* Layer.build(
          buildProjectionBackedBridgeHarness({
            policyPath,
            dir,
            calls,
            scopes,
            stubSilentEventStream: true,
          }),
        );
        const threads = yield* ThreadManagementService.ThreadManagementService.pipe(
          Effect.provide(runtimeContext),
        );
        const httpClient = yield* HttpClient.HttpClient.pipe(Effect.provide(runtimeContext));

        const modelSelection = {
          instanceId: ProviderInstanceId.make("codex"),
          model: "gpt-5.1-codex",
        } as const;
        yield* threads.dispatch({
          type: "thread.create",
          commandId: CommandId.make("cmd-g2-create"),
          threadId,
          projectId: ProjectId.make("project-g2"),
          title: "Live retag G2",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });

        const session = yield* openMcpSession(httpClient, "tok");

        // 1. Known untagged thread can call t3_thread_send.
        const step1 = yield* session.call("t3_thread_send", {});
        expect(step1.result?.structuredContent).toEqual({ tool: "t3_thread_send" });
        expect(calls).toEqual(["t3_thread_send"]);

        // 2. Dispatch thread.tag.set for orchestration + orchestration-role:implementer -> refused.
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make("cmd-g2-tag-orch"),
          threadId,
          tag: ThreadTag.make("orchestration"),
          tagged: true,
        });
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make("cmd-g2-tag-role"),
          threadId,
          tag: ThreadTag.make("orchestration-role:implementer"),
          tagged: true,
        });
        const step2 = yield* session.call("t3_thread_send", {});
        expect(step2.error?.message).toContain("Tool 't3_thread_send' not found");
        expect(calls).toEqual(["t3_thread_send"]);

        // 3. Remove orchestration tag -> next call succeeds.
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make("cmd-g2-untag-orch"),
          threadId,
          tag: ThreadTag.make("orchestration"),
          tagged: false,
        });
        const step3 = yield* session.call("t3_thread_send", {});
        expect(step3.result?.structuredContent).toEqual({ tool: "t3_thread_send" });
        expect(calls).toEqual(["t3_thread_send", "t3_thread_send"]);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.live(
  "G3: deleted thread is refused; injected read failure denies only that request without affecting other threads or later healthy requests",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-g3-" });
        const policyPath = path.join(dir, "policy.json");
        yield* fs.writeFileString(
          policyPath,
          JSON.stringify({
            version: 1,
            roles: { watcher: { t3Tools: ["t3_thread_read"] } },
          }),
        );

        const deletedThread = ThreadId.make("thread-g3-deleted");
        const flakyThread = ThreadId.make("thread-g3-flaky");
        const healthyThread = ThreadId.make("thread-g3-healthy");
        const scopes = new Map([
          ["deleted", scopeForThread("deleted", deletedThread)],
          ["flaky", scopeForThread("flaky", flakyThread)],
          ["healthy", scopeForThread("healthy", healthyThread)],
        ]);
        const calls: Array<string> = [];
        const warnings: Array<string> = [];
        const captureLogger = Logger.make(({ logLevel, message }) => {
          if (logLevel === "Warn") warnings.push(JSON.stringify(message));
        });
        let failThreadId: ThreadId | null = null;

        const runtimeContext = yield* Layer.build(
          buildProjectionBackedBridgeHarness({
            policyPath,
            dir,
            calls,
            scopes,
            onGetThreadShell: (threadId, read) =>
              failThreadId === threadId
                ? Effect.fail(
                    new ProjectionStore.ProjectionStoreReadError({
                      threadId,
                      cause: new Error("injected transient read error"),
                    }),
                  )
                : read(),
          }).pipe(Layer.provide(Logger.layer([captureLogger], { mergeWithExisting: false }))),
        );
        const threads = yield* ThreadManagementService.ThreadManagementService.pipe(
          Effect.provide(runtimeContext),
        );
        const httpClient = yield* HttpClient.HttpClient.pipe(Effect.provide(runtimeContext));

        const modelSelection = {
          instanceId: ProviderInstanceId.make("codex"),
          model: "gpt-5.1-codex",
        } as const;
        for (const [index, threadId] of [deletedThread, flakyThread, healthyThread].entries()) {
          yield* threads.dispatch({
            type: "thread.create",
            commandId: CommandId.make(`cmd-g3-create-${index}`),
            threadId,
            projectId: ProjectId.make("project-g3"),
            title: `Thread ${index}`,
            modelSelection,
            runtimeMode: "full-access",
            interactionMode: "default",
            branch: null,
            worktreePath: null,
            createdBy: "user",
            creationSource: "web",
          });
        }

        const deletedSession = yield* openMcpSession(httpClient, "deleted");
        const flakySession = yield* openMcpSession(httpClient, "flaky");
        const healthySession = yield* openMcpSession(httpClient, "healthy");

        // Deleted thread: next call is refused.
        yield* threads.dispatch({
          type: "thread.delete",
          commandId: CommandId.make("cmd-g3-delete"),
          threadId: deletedThread,
        });
        const deletedCall = yield* deletedSession.call("t3_thread_send", {});
        expect(deletedCall.error?.message).toContain("Tool 't3_thread_send' not found");
        expect(calls).toEqual([]);

        // Injected projection read failure for flakyThread: refused with unreadable_thread_tags warning.
        warnings.length = 0;
        failThreadId = flakyThread;
        const failedCall = yield* flakySession.call("t3_thread_send", {});
        expect(failedCall.error?.message).toContain("Tool 't3_thread_send' not found");
        expect(calls).toEqual([]);
        expect(warnings.some((warning) => warning.includes("unreadable_thread_tags"))).toBe(true);

        // Second unmanaged thread is unaffected even while flakyThread fails.
        const healthyCall = yield* healthySession.call("t3_thread_send", {});
        expect(healthyCall.result?.structuredContent).toEqual({ tool: "t3_thread_send" });
        expect(calls).toEqual(["t3_thread_send"]);

        // Once projection read is healthy again, flakyThread's next request succeeds.
        failThreadId = null;
        const recoveredCall = yield* flakySession.call("t3_thread_send", {});
        expect(recoveredCall.result?.structuredContent).toEqual({ tool: "t3_thread_send" });
        expect(calls).toEqual(["t3_thread_send", "t3_thread_send"]);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.live(
  "G5/G8/G9: owner thread keeps orchestration-owner; agent child routes drop it with warnings; UI fork and side chat keep it; gateway matches silently",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bridge-g5-" });
        const workspaceRoot = path.join(dir, "owner-project");
        yield* fs.makeDirectory(workspaceRoot, { recursive: true });

        const codexInstance = ProviderInstanceId.make("codex");
        const modelSelection = { instanceId: codexInstance, model: "gpt-5.1-codex" } as const;
        const httpServer = (url: string, enabled: boolean) => ({
          enabled,
          transport: { type: "http" as const, url, headers: [] },
        });
        const mcpServers: ServerSettingsType["mcpServers"] = {
          "alpha-tool": httpServer("https://alpha.example/mcp", true),
          "orchestration-owner": httpServer("http://127.0.0.1:49999/owner", false),
          "zeta-tool": httpServer("https://zeta.example/mcp", true),
        };

        const ownerRunStarted = yield* Deferred.make<void>();
        const makeStubAdapter = (
          onOpen?: (threadId: ThreadId) => Effect.Effect<void>,
        ): ProviderAdapter.ProviderAdapterV2["Service"] => ({
          instanceId: codexInstance,
          driver: ProviderDriverKind.make("codex"),
          getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
          planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
          openSession: (openInput) =>
            Effect.gen(function* () {
              if (onOpen !== undefined) yield* onOpen(openInput.threadId);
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
                  status: "ready" as const,
                  cwd: workspaceRoot,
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
                startTurn: () => Deferred.succeed(ownerRunStarted, undefined).pipe(Effect.asVoid),
                steerTurn: () => Effect.void,
                interruptTurn: () => Effect.void,
                respondToRuntimeRequest: () => Effect.void,
                readThreadSnapshot: () => Effect.die("unused"),
                rollbackThread: () => Effect.die("unused"),
                forkThread: () => Effect.die("unused"),
              };
            }),
        });

        const layerDatabase = SqlitePersistence.layerMemory;
        const layerServerSettings = ServerSettings.layerTest({
          mcpServers,
          mcpGatewayEnabled: true,
        });
        const layerServerConfig = ServerConfig.layerTest(dir, { prefix: "t3-bridge-g5-cfg-" });
        const layerNode = Layer.merge(NodeServices.layer, NodeCrypto.layer);
        const layerBase = Layer.mergeAll(
          layerDatabase,
          layerServerSettings,
          layerServerConfig,
        ).pipe(Layer.provideMerge(layerNode));
        const layerOrchestrator = ProviderReplayHarness.layerWithRegistry(
          { name: "orchestration-bridge-g5" },
          ProviderAdapterRegistry.layerFromAdapters([makeStubAdapter()]),
          { databaseLayer: layerDatabase, runEffectWorker: true },
        );
        const layerProjections = ProjectionStore.layer.pipe(
          Layer.provide(NodeCrypto.layer),
          Layer.provide(layerDatabase),
        );
        const layerEventStore = EventStore.layer.pipe(Layer.provide(layerDatabase));
        const layerEventSink = EventSink.layer.pipe(
          Layer.provide(Layer.mergeAll(layerEventStore, layerProjections, layerDatabase)),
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
        const codexProviderSnapshot = {
          instanceId: codexInstance,
          driver: ProviderDriverKind.make("codex"),
          enabled: true,
          installed: true,
          version: "1.0.0",
          status: "ready" as const,
          auth: { status: "authenticated" as const },
          checkedAt: "2026-01-01T00:00:00.000Z",
          models: [
            {
              slug: modelSelection.model,
              name: modelSelection.model,
              isCustom: false,
              capabilities: null,
            },
          ],
          supportedRuntimeModes: ["full-access", "approval-required"] as const,
          slashCommands: [],
          skills: [],
        };
        const layerProviderRegistry = ProviderRegistryMock.layer([codexProviderSnapshot]);
        const layerManagedFolders = Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
          namedProjectsRoot: dir,
          isScratchProject: () => Effect.succeed(false),
          folderForThread: () => Effect.succeedNone,
        });
        const layerLaunch = ThreadLaunchService.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              layerOrchestrator,
              layerThreadManagement,
              layerReceipts,
              layerProjects,
              layerProjections,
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
              layerProviderRegistry,
              Layer.mock(TaskFolders.TaskFolders)({ plan: () => Effect.succeed(null) }),
              layerManagedFolders,
            ).pipe(Layer.provideMerge(layerBase)),
          ),
        );
        const layerScheduledTasks = Layer.mock(ScheduledTaskService.ScheduledTaskService)({
          list: () => Effect.succeed({ tasks: [] }),
        });
        const layerSecrets = Layer.mock(SecretRequests.SecretRequests)({});
        const layerRemoteDelegation = Layer.mock(RemoteDelegation.RemoteDelegation)({});
        const layerOrchestratorMcp = OrchestratorMcpService.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              layerThreadManagement,
              layerLaunch,
              layerGit,
              layerProviderRegistry,
              ProviderAdapterRegistry.layerFromAdapters([makeStubAdapter()]),
              layerScheduledTasks,
              layerProjects,
              layerSecrets,
              layerServerSettings,
              layerRemoteDelegation,
            ).pipe(Layer.provideMerge(layerBase)),
          ),
        );

        const ownerThreadId = ThreadId.make("thread-g5-owner");
        const ownerScope = scopeForThread("owner-token", ownerThreadId);
        const scopes = new Map([["owner-token", ownerScope]]);

        const sharedAppServices = Layer.mergeAll(
          layerOrchestrator,
          layerProjections,
          layerEventSink,
          IdAllocator.layer,
          layerThreadManagement,
          layerProjects,
          layerLaunch,
          layerGit,
          layerProviderRegistry,
          layerManagedFolders,
          layerScheduledTasks,
          layerOrchestratorMcp,
          Layer.mock(ProjectCloneTracker.ProjectCloneTracker)({
            get: () => Effect.succeed(null),
          }),
          Layer.mock(SourceControlRepositoryService.SourceControlRepositoryService)({}),
          Layer.mock(ThreadSearch.ThreadSearch)({}),
          Layer.mock(ThreadImportService.ThreadImportService)({}),
          HandoffTestkit.layerUnused,
          DocumentText.layer.pipe(Layer.provide(NodeServices.layer)),
        ).pipe(Layer.provideMerge(layerBase));

        const serverLayer = McpHttpServer.layerMcpTransport(
          Layer.mergeAll(McpHttpServer.layerProjectRegistration, McpHttpServer.layerThreadToolkit),
        ).pipe(
          Layer.provide(
            Layer.mock(McpSessionRegistry.McpSessionRegistry)({
              resolve: (token) => Effect.succeed(scopes.get(token)),
            }),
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
        const projects = yield* ProjectService.ProjectService.pipe(Effect.provide(runtimeContext));
        const threads = yield* ThreadManagementService.ThreadManagementService.pipe(
          Effect.provide(runtimeContext),
        );
        const projections = yield* ProjectionStore.ProjectionStoreV2.pipe(
          Effect.provide(runtimeContext),
        );
        const eventSink = yield* EventSink.EventSinkV2.pipe(Effect.provide(runtimeContext));
        const idAllocator = yield* IdAllocator.IdAllocatorV2.pipe(Effect.provide(runtimeContext));
        const orchestratorMcp = yield* OrchestratorMcpService.OrchestratorMcpService.pipe(
          Effect.provide(runtimeContext),
        );

        const project = yield* projects.create({
          commandId: CommandId.make("cmd-g5-project"),
          projectId: ProjectId.make("project:g5-owner"),
          title: "G5 Owner Project",
          workspaceRoot,
          defaultModelSelection: modelSelection,
        });

        // Owner thread O: createdBy = "user", {"orchestration-owner": true}.
        yield* threads.dispatch({
          type: "thread.create",
          commandId: CommandId.make("cmd-g5-owner-create"),
          threadId: ownerThreadId,
          projectId: project.id,
          title: "Owner Thread O",
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          toolOverrides: { mcpServers: { "orchestration-owner": true } },
          createdBy: "user",
          creationSource: "web",
        });

        // Start a run on O so delegate_task has an active run, then interrupt it so forks have a forkable run.
        yield* threads.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("cmd-g5-owner-msg"),
          threadId: ownerThreadId,
          messageId: MessageId.make("msg-g5-owner-1"),
          text: "Start owner turn",
          attachments: [],
          dispatchMode: { type: "start_immediately" },
          createdBy: "user",
          creationSource: "web",
        });
        yield* Deferred.await(ownerRunStarted);
        const ownerProjectionDuringRun = yield* threads.getThreadProjection(ownerThreadId);
        const ownerRunId = ownerProjectionDuringRun.runs[0]!.id;

        // 1. create_threads (real OrchestratorMcpService.createThreads).
        const createThreadsRes = yield* orchestratorMcp.createThreads(ownerScope, {
          threads: [{ title: "Child via create_threads", prompt: "" }],
        });
        const childCreateThreadsId = createThreadsRes.threads[0]!.threadId;

        // 2. t3_thread_launch (real ProjectHandlers via HTTP /mcp).
        const ownerMcpSession = yield* openMcpSession(httpClient, "owner-token");
        const launchRes = yield* ownerMcpSession.call("t3_thread_launch", {
          projectId: project.id,
          title: "Child via t3_thread_launch",
          workspaceStrategy: { type: "root" },
          modelSelection,
        });
        expect(launchRes.error).toBeUndefined();
        expect(launchRes.result?.isError).not.toBe(true);
        const launchContent = launchRes.result?.structuredContent as
          | { readonly threadId: ThreadId }
          | undefined;
        expect(launchContent).toBeDefined();
        const childLaunchId = launchContent!.threadId;

        // 3. delegate_task (real OrchestratorMcpService.delegateTask -> Orchestrator makeSubagentChildThread).
        const delegateRes = yield* orchestratorMcp.delegateTask(ownerScope, {
          task: "Child via delegate_task",
          mode: "async",
        });
        const childDelegateId = delegateRes.childThreadId!;

        // 4. Native subagent projection (through real makeSubagentChildThread).
        const childNativeId = ThreadId.make("thread-g5-native-subagent");
        const now = yield* DateTime.now;
        const nativeChildThread = makeSubagentChildThread({
          parentThread: ownerProjectionDuringRun.thread,
          childThreadId: childNativeId,
          parentNodeId: NodeId.make("node-g5-native"),
          activeProviderThreadId: null,
          providerInstanceId: codexInstance,
          modelSelection,
          title: "Child via makeSubagentChildThread",
          now,
          createdBy: "agent",
          creationSource: "provider",
        });
        yield* eventSink.write({
          events: [
            {
              id: yield* idAllocator.allocate.event({ threadId: childNativeId }),
              type: "thread.created",
              threadId: childNativeId,
              occurredAt: now,
              payload: nativeChildThread,
            },
          ],
        });

        // 5. UI side chat (through real ThreadForkService, createdBy = "user").
        const childUiSideChatId = ThreadId.make("thread-g5-ui-sidechat");
        yield* threads.dispatch({
          type: "thread.fork",
          commandId: CommandId.make("cmd-g5-ui-sidechat"),
          sourceThreadId: ownerThreadId,
          targetThreadId: childUiSideChatId,
          sourcePoint: { type: "latest_stable" },
          sideChat: true,
          title: "UI Side Chat",
          createdBy: "user",
          creationSource: "web",
        });

        // Mark owner run completed so it is forkable for MCP transfer fork and UI fork.
        const ownerRun = (yield* threads.getThreadProjection(ownerThreadId)).runs[0]!;
        yield* eventSink.write({
          events: [
            {
              id: yield* idAllocator.allocate.event({ threadId: ownerThreadId }),
              type: "run.updated",
              threadId: ownerThreadId,
              occurredAt: now,
              payload: {
                ...ownerRun,
                status: "completed",
                completedAt: now,
              },
            },
          ],
        });

        // 6. MCP transfer fork (real ThreadHandlers t3_thread_transfer via HTTP /mcp).
        const transferForkRes = yield* ownerMcpSession.call("t3_thread_transfer", {
          action: "fork",
          threadId: ownerThreadId,
          sourcePoint: { type: "run", runId: ownerRunId },
          title: "Child via MCP transfer fork",
        });
        expect(transferForkRes.error).toBeUndefined();
        expect(transferForkRes.result?.isError).not.toBe(true);
        const transferForkContent = transferForkRes.result?.structuredContent as
          | { readonly targetThreadId: ThreadId }
          | undefined;
        expect(transferForkContent).toBeDefined();
        const childMcpForkId = transferForkContent!.targetThreadId;

        // 7. UI fork (through real ThreadForkService, createdBy = "user").
        const childUiForkId = ThreadId.make("thread-g5-ui-fork");
        yield* threads.dispatch({
          type: "thread.fork",
          commandId: CommandId.make("cmd-g5-ui-fork"),
          sourceThreadId: ownerThreadId,
          targetThreadId: childUiForkId,
          sourcePoint: { type: "run", runId: ownerRunId },
          title: "UI Fork",
          createdBy: "user",
          creationSource: "web",
        });

        // Verify every child actually copied {"orchestration-owner": true} in stored state.
        const allRoutes: ReadonlyArray<{
          readonly label: string;
          readonly threadId: ThreadId;
          readonly expectsOwner: boolean;
        }> = [
          { label: "owner O", threadId: ownerThreadId, expectsOwner: true },
          { label: "create_threads", threadId: childCreateThreadsId, expectsOwner: false },
          { label: "t3_thread_launch", threadId: childLaunchId, expectsOwner: false },
          { label: "delegate_task", threadId: childDelegateId, expectsOwner: false },
          { label: "MCP transfer fork", threadId: childMcpForkId, expectsOwner: false },
          { label: "native subagent projection", threadId: childNativeId, expectsOwner: false },
          { label: "UI fork", threadId: childUiForkId, expectsOwner: true },
          { label: "UI side chat", threadId: childUiSideChatId, expectsOwner: true },
        ];
        for (const route of allRoutes) {
          const shell = yield* projections.getThreadShell(route.threadId);
          expect(shell?.toolOverrides?.mcpServers?.["orchestration-owner"], route.label).toBe(true);
        }

        // Resolve every thread through a real ProviderSessionManagerV2 (configureMcp: true) on the same DB.
        const capturedByThread = new Map<
          ThreadId,
          McpProviderSession.McpProviderSessionConfig | undefined
        >();
        const warnings: Array<string> = [];
        const captureLogger = Logger.make(({ logLevel, message }) => {
          if (logLevel === "Warn") warnings.push(JSON.stringify(message));
        });
        const resolverAdapterLayer = Layer.unwrap(
          Effect.map(McpProviderSessions.McpProviderSessions, (mcpSessions) =>
            ProviderAdapterRegistry.layerFromAdapters([
              makeStubAdapter((threadId) =>
                Effect.map(mcpSessions.read(threadId), (config) => {
                  capturedByThread.set(threadId, config);
                }),
              ),
            ]),
          ),
        );
        const sharedProjectionsLayer = Layer.succeed(
          ProjectionStore.ProjectionStoreV2,
          projections,
        );
        const sharedEventSinkLayer = Layer.succeed(EventSink.EventSinkV2, eventSink);
        const sharedProjectsLayer = Layer.succeed(ProjectService.ProjectService, projects);
        const sharedIdAllocatorLayer = Layer.succeed(IdAllocator.IdAllocatorV2, idAllocator);
        const layerResolverManager = ProviderSessionManager.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              CommandOutputHub.layer.pipe(
                Layer.provide(Layer.merge(sharedEventSinkLayer, sharedProjectionsLayer)),
              ),
              resolverAdapterLayer.pipe(Layer.provideMerge(McpProviderSessions.layer)),
              sharedEventSinkLayer,
              sharedIdAllocatorLayer,
              Layer.mock(ProviderEventIngestor.ProviderEventIngestorV2)({}),
              McpSessionRegistryTestkit.layer,
              sharedProjectionsLayer,
              ProviderInstallationGate.layer,
              ThreadCommandExecutor.layer,
              layerServerSettings,
              sharedProjectsLayer,
            ).pipe(Layer.provideMerge(layerNode)),
          ),
        );

        const resolverCtx = yield* Layer.build(
          layerResolverManager.pipe(
            Layer.provide(Logger.layer([captureLogger], { mergeWithExisting: false })),
            Layer.provide(Layer.succeed(HostProcess.Environment, {})),
            Layer.provide(Layer.succeed(HostProcess.Platform, "win32")),
          ),
        );
        const resolverManager = yield* ProviderSessionManager.ProviderSessionManagerV2.pipe(
          Effect.provide(resolverCtx),
        );

        const gatewaySettings: ServerSettingsType = {
          ...DEFAULT_SERVER_SETTINGS,
          mcpGatewayEnabled: true,
          mcpServers,
        };
        const runtimePolicy = {
          runtimeMode: "full-access" as const,
          interactionMode: "default" as const,
          cwd: workspaceRoot,
          projectId: project.id,
        };

        for (const route of allRoutes) {
          warnings.length = 0;
          const providerSessionId = yield* idAllocator.allocate.providerSession({
            providerInstanceId: codexInstance,
            threadId: route.threadId,
          });
          yield* resolverManager
            .open({
              threadId: route.threadId,
              providerSessionId,
              modelSelection,
              runtimePolicy,
            })
            .pipe(
              Effect.provide(Logger.layer([captureLogger], { mergeWithExisting: false })),
              Effect.ignore,
            );

          const expectedServers = route.expectsOwner
            ? ["alpha-tool", "orchestration-owner", "zeta-tool"]
            : ["alpha-tool", "zeta-tool"];
          const resolvedNames = (capturedByThread.get(route.threadId)?.tools?.servers ?? []).map(
            (server) => server.name,
          );
          expect(resolvedNames, route.label).toEqual(expectedServers);

          if (!route.expectsOwner) {
            expect(
              warnings.some(
                (entry) =>
                  entry.includes(route.threadId) &&
                  entry.includes("orchestration-owner") &&
                  entry.includes("owner_server_requires_user_thread"),
              ),
              `${route.label}: expected drop warning, got ${JSON.stringify(warnings)}`,
            ).toBe(true);
          } else {
            expect(
              warnings.some((entry) => entry.includes("orchestration-owner")),
              `${route.label}: unexpected drop warning`,
            ).toBe(false);
          }

          // G9: gateway policy gives the exact same allow/deny as session resolution and logs nothing.
          const shell = yield* projections.getThreadShell(route.threadId);
          const gatewayLogs: Array<unknown> = [];
          const gatewayLogger = Logger.make((entry) => {
            gatewayLogs.push(entry);
          });
          yield* Effect.sync(() => {
            for (const [serverName, config] of Object.entries(mcpServers)) {
              const expected = expectedServers.includes(serverName);
              const upstream = {
                name: McpServerName.make(serverName),
                transport: config.transport as Extract<
                  typeof config.transport,
                  { readonly type: "http" }
                >,
              };
              expect(
                gatewayStillAllows(gatewaySettings, shell, upstream),
                `${route.label} gatewayStillAllows(${serverName})`,
              ).toBe(expected);
              expect(
                gatewayCandidate(gatewaySettings, shell, serverName) !== undefined,
                `${route.label} gatewayCandidate(${serverName})`,
              ).toBe(expected);
            }
          }).pipe(Effect.provide(Logger.layer([gatewayLogger], { mergeWithExisting: false })));
          expect(gatewayLogs, `${route.label} gateway silence`).toEqual([]);
        }
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
