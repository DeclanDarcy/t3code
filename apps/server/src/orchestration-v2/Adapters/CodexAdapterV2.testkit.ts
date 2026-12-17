import {
  CommandId,
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  type ModelSelection,
  type OrchestrationV2ThreadProjection,
  type Project,
  ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import {
  executeOrchestrationThreadLaunch,
  type OrchestrationLaunchHost,
} from "@t3tools/orchestration-bridge/launch";
import * as Policy from "@t3tools/orchestration-bridge/policy";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as ProjectionStore from "../ProjectionStore.ts";
import type * as DateTime from "effect/DateTime";
import * as FileSystem from "effect/FileSystem";
import * as Digest from "effect/crypto/Digest";
import * as Hex from "effect/encoding/Hex";
import * as Path from "effect/Path";

const encodePolicy = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
export const roleFixture = Effect.fn("test.roleFixture")(function* (selection: ModelSelection) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;
  const sessions = yield* McpProviderSessions.McpProviderSessions;
  const temp = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "role-" }));
  const stateRoot = path.join(temp, "state");
  const instance = path.join(temp, "instance");
  const home = path.join(instance, "provider");
  const projectId = ProjectId.make("project-b5");
  const role = "implementer";
  const server = "orchestration-" + role;
  for (const folder of [home, path.join(stateRoot, "launch"), path.join(stateRoot, "reads")]) {
    yield* fs.makeDirectory(folder, { recursive: true });
  }
  const sha = (text: string) =>
    digest
      .digest(Digest.sha256, new TextEncoder().encode(text))
      .pipe(Effect.map(Hex.encode), Effect.orDie);
  const policyPath = path.join(temp, "policy.json");
  const policyText = yield* encodePolicy({
    version: 2,
    roles: { [role]: { t3Tools: [] } },
    laneHook: { exe: path.join(temp, "hook.exe"), stateRoot },
  }).pipe(Effect.orDie);
  yield* fs.writeFileString(policyPath, policyText);
  const policyState = Policy.parsePolicyJson(policyText, policyPath, yield* sha(policyText));
  const tags = new Map<ThreadId, string[]>();
  const deletions = new Map<ThreadId, DateTime.Utc>();
  const layer = Layer.mergeAll(
    Layer.succeed(ProjectionStore.ProjectionStoreV2, {
      findThread: (id: ThreadId) =>
        Effect.succeed(
          tags.has(id) ? { tags: tags.get(id), deletedAt: deletions.get(id) ?? null } : null,
        ),
    } as unknown as ProjectionStore.ProjectionStoreV2["Service"]),
    Layer.succeed(Policy.OrchestrationBridgePolicy, {
      policyState,
      evaluateThread: () => Effect.die("unused"),
      isToolAllowedForThread: () => Effect.die("unused"),
    }),
  );
  const launch = Effect.fn("test.orchestration_thread_launch")(function* (label: string) {
    const cwd = path.join(temp, label);
    yield* fs.makeDirectory(cwd);
    const host: OrchestrationLaunchHost = {
      isThreadCaller: false,
      requestNamespace: "test",
      callerRuntimeModeCeiling: "full-access",
      newCommandId: () => Effect.succeed(CommandId.make("b5-" + label)),
      ensureScratchProject: () => Effect.succeed({ projectId }),
      getProject: () =>
        Effect.succeedSome({
          id: projectId,
          workspaceRoot: cwd,
          defaultModelSelection: selection,
          scripts: [],
        } as unknown as Project),
      workspaceScanDirectory: Effect.succeed,
      getThreadShell: () => Effect.succeed(null),
      getSettings: () => Effect.succeed(DEFAULT_SERVER_SETTINGS),
      getProviders: () => Effect.succeed([]),
      refreshWorkspaceSnapshot: () => Effect.succeed([]),
      validateModelSelection: ({ requestedSelection }) => Effect.succeed(requestedSelection),
      resolveRuntimeMode: (ceiling, requested) => Effect.succeed(requested ?? ceiling),
      checkWorktreeBase: () => Effect.void,
      listWorktreePaths: () => Effect.succeed([]),
      runGit: () => Effect.succeed(null),
      checkOutputSchema: () => null,
      isPendingUpload: () => true,
      launchThread: (step) =>
        Effect.sync(() => {
          tags.set(step.threadId, []);
          return {
            resumed: false,
            projection: {
              thread: { ...step, id: step.threadId, worktreePath: null },
              runs: [],
            } as unknown as OrchestrationV2ThreadProjection,
          };
        }),
      setThreadTag: ({ threadId, tag }) =>
        Effect.sync(() => {
          tags.get(threadId)!.push(tag);
        }),
      threadLinkFor: () => undefined,
    };
    const { threadId, modelSelection } = yield* executeOrchestrationThreadLaunch(
      { projectId, title: label, role, toolOverrides: { mcpServers: { [server]: true } } },
      { runtimeMode: "full-access", interactionMode: "default", linkOrigin: undefined },
      host,
    );
    const hash = yield* sha(threadId);
    const file = path.join(stateRoot, "launch", hash + ".json");
    const log = path.join(stateRoot, "reads", hash + ".jsonl");
    const common = {
      version: 1,
      threadId,
      role,
      spoolRoot: path.join(temp, "spool"),
      protected: {
        paths: [path.join(temp, "private")],
        patterns: [
          { component: "client", match: "exact", under: null },
          { component: "blocked-", match: "prefix", under: temp },
        ],
      },
    };
    yield* sessions.set({
      threadId,
      providerInstanceId: selection.instanceId,
      providerSessionId: label,
      environmentId: EnvironmentId.make("test"),
      endpoint: "http://t3.invalid",
      authorizationHeader: "fixture",
      browserToolsAvailable: true,
      tools: {
        fingerprint: label,
        disabledSkills: ["unrelated"],
        servers: [
          {
            name: "foreign",
            transport: { type: "http", url: "http://foreign.invalid", headers: [] },
          },
          {
            name: server,
            transport: {
              type: "http",
              url: "http://role.invalid",
              headers: [{ name: "X-Orchestration-Thread", value: threadId, sensitive: false }],
            },
          },
        ],
      },
    });
    return {
      common,
      threadId,
      modelSelection,
      file,
      log,
      cwd,
      write: (obj: unknown) => fs.writeFileString(file, JSON.stringify(obj)),
    };
  });
  return { launch, fs, path, instance, home, stateRoot, tags, deletions, layer, temp };
});
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { CodexSettings, type ProviderReplayTranscript } from "@t3tools/contracts";
import * as CodexClient from "effect-codex-app-server/client";
import type * as CodexError from "effect-codex-app-server/errors";
import * as CodexReplay from "effect-codex-app-server/replay";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../../config.ts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { ProviderAdapterDriverCreateError } from "@t3tools/provider-core/server/adapterDriver";
import * as PortScanner from "../../preview/PortScanner.ts";
import * as ProviderAdapterRegistry from "../ProviderAdapterRegistry.ts";
import {
  makeReplayServerConfig,
  type OrchestratorV2ProviderReplayHarness,
} from "../testkit/ProviderReplayHarness.ts";
import type { ProviderReplayGate } from "@t3tools/provider-testing/replayGate";
import * as CodexAdapterV2 from "./CodexAdapterV2.ts";

const DEFAULT_CODEX_SETTINGS = Schema.decodeSync(CodexSettings)({});

export class CodexReplayTranscriptDecodeError extends Schema.TaggedError<CodexReplayTranscriptDecodeError>()(
  "CodexReplayTranscriptDecodeError",
  {
    driver: Schema.optional(Schema.String),
    protocol: Schema.optional(Schema.String),
    scenario: Schema.optional(Schema.String),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to decode Codex app-server replay transcript for scenario ${this.scenario ?? "<unknown>"}.`;
  }
}

export const CodexOrchestratorReplayHarnessError = Schema.Union([
  CodexReplayTranscriptDecodeError,
  CodexReplay.CodexAppServerReplayError,
  ProviderAdapterDriverCreateError,
]);
export type CodexOrchestratorReplayHarnessError = typeof CodexOrchestratorReplayHarnessError.Type;

export function withCodexReplayChildMetadata(
  client: CodexClient.CodexAppServerClient["Service"],
  transcript: CodexReplay.CodexAppServerReplayTranscript,
  readMetadata: (
    threadId: string,
    method: "thread/read" | "thread/resume",
  ) => Effect.Effect<unknown, CodexError.CodexAppServerError> = (threadId) =>
    Effect.succeed({ thread: { id: threadId }, model: null }),
): CodexClient.CodexAppServerClient["Service"] {
  const childThreadIds = new Set(
    transcript.entries.flatMap((entry) => {
      if (entry.type !== "emit_inbound" || !Predicate.isObject(entry.frame)) return [];
      const params = entry.frame.params;
      if (!Predicate.isObject(params) || !Predicate.isObject(params.item)) return [];
      const item = params.item;
      if (item.type === "subAgentActivity" && typeof item.agentThreadId === "string") {
        return [item.agentThreadId];
      }
      return item.type === "collabAgentToolCall" && Array.isArray(item.receiverThreadIds)
        ? item.receiverThreadIds.filter(Predicate.isString)
        : [];
    }),
  );
  return {
    ...client,
    raw: {
      ...client.raw,
      request: (method, params) =>
        (method === "thread/read" || method === "thread/resume") &&
        Predicate.isObject(params) &&
        (method === "thread/read" ? params.includeTurns === false : params.excludeTurns === true) &&
        typeof params.threadId === "string" &&
        childThreadIds.has(params.threadId)
          ? readMetadata(params.threadId, method)
          : client.raw.request(method, params),
    },
  };
}

function metadataFromTranscript(transcript: ProviderReplayTranscript): {
  readonly provider?: string;
  readonly protocol?: string;
  readonly scenario?: string;
} {
  return {
    provider: transcript.provider,
    protocol: transcript.protocol,
    scenario: transcript.scenario,
  };
}

export function layer(input: {
  readonly transcript: CodexReplay.CodexAppServerReplayTranscript;
  readonly driver?: CodexReplay.CodexAppServerReplayDriver;
}) {
  const layerReplay =
    input.driver === undefined
      ? CodexReplay.layerReplay(input.transcript)
      : CodexReplay.layerReplayWithDriver(input.driver);
  const layerReplayClientFactory = Layer.succeed(CodexAdapterV2.CodexAppServerClientFactory, {
    open: (openInput) =>
      Effect.gen(function* () {
        const context = yield* Layer.build(layerReplay).pipe(
          Effect.mapError(
            (cause) =>
              new ProviderAdapter.ProviderAdapterOpenSessionError({
                driver: CodexAdapterV2.CODEX_DRIVER_KIND,
                providerSessionId: openInput.providerSessionId,
                cause,
              }),
          ),
        );
        return yield* Effect.service(CodexClient.CodexAppServerClient).pipe(
          Effect.map((client) => withCodexReplayChildMetadata(client, input.transcript)),
          Effect.provide(context),
        );
      }),
  });
  const layerServerConfig = Layer.effect(
    ServerConfig.ServerConfig,
    makeReplayServerConfig(input.transcript.scenario).pipe(Effect.orDie),
  ).pipe(Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)));
  const layerRegistry = ProviderAdapterRegistry.layerFromAdaptersEffect(
    CodexAdapterV2.createCodexAdapterV2({
      instanceId: CodexAdapterV2.CODEX_DEFAULT_INSTANCE_ID,
      displayName: undefined,
      environment: [],
      enabled: true,
      config: DEFAULT_CODEX_SETTINGS,
    }).pipe(Effect.map((adapter) => [adapter])),
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        layerReplayClientFactory,
        layerServerConfig,
        NodeServices.layer,
        NodeCrypto.layer,
        IdAllocator.layer,
        PortScanner.layerTest,
      ),
    ),
  );

  return layerRegistry;
}

const decodeCodexAppServerReplayTranscript = Schema.decodeUnknownEffect(
  CodexReplay.CodexAppServerReplayTranscript,
);

export const CodexOrchestratorReplayHarness: OrchestratorV2ProviderReplayHarness<
  CodexReplay.CodexAppServerReplayTranscript,
  CodexOrchestratorReplayHarnessError
> = {
  driver: CodexAdapterV2.CODEX_DRIVER_KIND,
  decodeTranscript: (transcript) =>
    decodeCodexAppServerReplayTranscript(transcript).pipe(
      Effect.mapError(
        (cause) =>
          new CodexReplayTranscriptDecodeError({
            ...metadataFromTranscript(transcript),
            cause,
          }),
      ),
    ),
  makeProviderAdapterRegistryLayer: (
    transcript,
    options: { readonly replayGate?: ProviderReplayGate } = {},
  ) => {
    return Layer.effectContext(
      Effect.gen(function* () {
        const replayGate = options.replayGate;
        if (replayGate !== undefined) {
          yield* Effect.addFinalizer(() => Effect.sync(() => replayGate.releaseAll()));
        }
        const driver = yield* CodexReplay.makeReplayDriver(
          transcript,
          replayGate === undefined
            ? {}
            : {
                beforeEmitInbound: (entry) =>
                  Effect.promise((signal) => replayGate.beforeEmit(entry.label, signal)),
              },
        );
        return yield* Layer.build(layer({ transcript, driver }));
      }),
    );
  },
};
