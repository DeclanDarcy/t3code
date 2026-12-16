// @effect-diagnostics nodeBuiltinImport:off -- The ACP fixture needs node-specific link creation and byte-for-byte checks.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeCrypto from "node:crypto";
import * as NodeURL from "node:url";
import * as PlatformCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import {
  ChatFileAttachment,
  CheckpointId,
  CommandId,
  EnvironmentId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  RunAttemptId,
  RunId,
  ThreadId,
  type ProviderInstallState,
  type OrchestrationV2ProviderThread,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import { profileCases, profileChecks, mcpConfig } from "./neonCases.testkit.ts";
import * as Policy from "@t3tools/orchestration-bridge/policy";
import * as Neon from "@t3tools/orchestration-bridge/neon";
import * as Mcp from "@t3tools/provider-core/server/McpProviderSessions";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import { HttpBody, HttpClient } from "effect/http";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import * as ServerConfig from "../../config.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as Installation from "../AntigravityInstallation.ts";
import * as ModelManifest from "../ModelManifest.ts";
import * as Instances from "../ProviderInstanceRegistry.ts";
import * as SecretResolver from "@t3tools/secret-provider-core/server/SecretResolver";
import * as ProviderHostLive from "../ProviderHostLive.ts";
import * as ServerSecretStore from "../../auth/ServerSecretStore.ts";
import { AntigravityDriver } from "./AntigravityDriver.ts";
import { makeAntigravityUsageProbe } from "../antigravityUsageLimits.ts";
import { resolveAntigravityInstanceDirectories } from "../antigravityAuthSupport.ts";
import * as Sqlite from "../../persistence/Sqlite.ts";
import * as ProjectionStore from "../../orchestration-v2/ProjectionStore.ts";
import * as Orchestrator from "../../orchestration-v2/Orchestrator.ts";
import * as Registry from "../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as Worker from "../../orchestration-v2/EffectWorker.ts";
import * as Sessions from "../../orchestration-v2/ProviderSessionManager.ts";
import * as Replay from "../../orchestration-v2/testkit/ProviderReplayHarness.ts";
import {
  makeCapturingCodexAdapter,
  type CapturedTurn,
} from "../../orchestration-v2/testkit/CapturingCodexAdapter.ts";

class Driver extends Context.Service<Driver, ProviderInstance>()(
  "t3/provider/Drivers/Neon.test/Driver",
) {}
const fixture = NodeURL.fileURLToPath(
  new URL("../../../scripts/neon-fixture.mjs", import.meta.url),
);
const example = NodeFS.readFileSync(
  new URL("../../../../../packages/orchestration-bridge/src/testdata/neon.txt", import.meta.url),
  "utf8",
);
const hash = (bytes: string | Buffer) =>
  NodeCrypto.createHash("sha256").update(bytes).digest("hex");
const read = (file: string) => NodeFS.readFileSync(file, "utf8");
function put(file: string, data: string | Buffer = "") {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, data);
}
const launch = "Orchestration launch check: ";
const check = "Orchestration agent check: ";
const build = "build-auditor";
const optimizer = "optimizer";
const instanceId = ProviderInstanceId.make("nf");
const modelSelection = { instanceId, model: "gemini-test" };
const otherSelection = { instanceId: ProviderInstanceId.make("codex"), model: "test" };
const driver = ProviderDriverKind.make("antigravity");
const idle: ProviderInstallState = {
  driver,
  operationId: null,
  phase: "idle",
  downloadedBytes: 0,
  totalBytes: null,
  version: null,
  installedVersion: null,
  canRemove: false,
  message: null,
};
const installed = Layer.mock(Installation.AntigravityInstallation)({
  managedDirectory: "unused",
  supported: true,
  start: Effect.succeed(idle),
  fetchChannelVersion: Effect.succeed(null),
  state: Effect.succeed(idle),
  changes: Stream.empty,
  latestVersion: Effect.succeed(null),
  latestVersionChanges: Stream.empty,
  checkForUpdate: Effect.void,
  invalidateUpdateCheck: Effect.void,
  compatibility: () => Effect.undefined,
  acquire: (binaryPath) =>
    Effect.succeed({
      source: "path" as const,
      executablePath: binaryPath!,
      version: null,
      managedVersionDirectory: null,
    }),
  resolve: (binaryPath) =>
    Effect.succeed({
      source: "path" as const,
      executablePath: binaryPath!,
      version: null,
      managedVersionDirectory: null,
    }),
});
type Event = {
  port?: number;
  sessionId?: string;
  args?: string[];
  thread?: string | null;
  cwd?: string;
  names?: string[];
  method?: string;
  additionalDirectories?: string[];
  _meta?: { antigravity?: { systemPrompt?: { append?: string } } };
  prompt?: unknown[];
};
const tag = (role: string) => "orchestration-role:" + role;
const fileMatcher =
  "ask_question|define_subagent|edit_file|invoke_subagent|list_resources|manage_subagents|manage_task|read_file|read_resource|run_command|run_workflow|schedule|search_web|send_message|swarm|update_steps|write_file";
function hooks(role: string, exe: string, state: string) {
  const matcher =
    "^(" +
    (role === optimizer
      ? fileMatcher.replace("search_web|", "").replace("update_steps|", "")
      : fileMatcher) +
    ")$";
  const command = exe + " pre-tool-use --role " + role + " --state " + state;
  return (
    JSON.stringify({
      "orchestration-lane": { PreToolUse: [{ matcher, hooks: [{ type: "command", command }] }] },
    }) + "\n"
  );
}
const paths = Effect.fn("test.neonPaths")(function* (policy = "normal") {
  const disk = yield* FileSystem.FileSystem;
  const root = yield* disk.makeTempDirectoryScoped({ prefix: "nf-" });
  const exe = NodePath.join(root, "hook.exe"),
    state = NodePath.join(root, "state"),
    policyFile = NodePath.join(root, "policy.json"),
    home = NodePath.join(root, "user");
  const binaryPath = NodePath.join(root, "agy.cmd");
  const run = NodePath.join(root, "safe.jsonl");
  const livePolicy = example
    .replace(
      "D:\\\\b3b-example\\\\bin\\\\orchestration-lane-hook-0123456.exe",
      exe.replaceAll("\\", "\\\\"),
    )
    .replace("D:\\\\b3b-example\\\\lane-state", state.replaceAll("\\", "\\\\"));
  put(
    binaryPath,
    '@echo off\r\n"' + process.execPath + '" "' + fixture + '" "' + root + '" %*\r\n',
  );
  put(exe);
  put(run);
  put(NodePath.join(root, "mode"), "normal");
  NodeFS.mkdirSync(home);
  if (policy !== "missing")
    put(
      policyFile,
      policy === "invalid"
        ? livePolicy.replace('"version": 2', '"version": 3')
        : policy === "v1"
          ? '{"version":1,"roles":{"optimizer":{"t3Tools":[]}}}'
          : livePolicy,
    );
  const events = () =>
    read(run)
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Event);
  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: home, HOME: home };
  delete env.ORCHESTRATION_BRIDGE_POLICY;
  if (policy !== "unset") env.ORCHESTRATION_BRIDGE_POLICY = policy.trim() ? policyFile : policy;
  const otherTurns = yield* Ref.make<readonly CapturedTurn[]>([]);
  const other = makeCapturingCodexAdapter(otherTurns, {
    modelSelection: otherSelection,
    response: "Fixture response",
  });
  const otherOpen = vi.fn(other.openSession);
  return {
    root,
    exe,
    state,
    policyFile,
    binaryPath,
    home,
    env,
    conflict: policy === "conflict",
    other: { ...other, openSession: otherOpen },
    otherOpen,
    otherTurns: Ref.get(otherTurns),
    events,
    mode: (name: string) => put(NodePath.join(root, "mode"), name),
    spawns: () => events().filter((e) => e.args),
    opens: () => events().filter((e) => /^session\/(new|resume|load|fork)$/.test(e.method ?? "")),
    prompts: () => events().filter((e) => e.method === "session/prompt"),
    cancels: () => events().filter((e) => e.method === "session/cancel"),
    fixtureRequest: (path: string, conversationId?: string) =>
      Effect.gen(function* () {
        const port = events().find((event) => event.port)?.port;
        const response = yield* HttpClient.post(`http://127.0.0.1:${port}/${path}`, {
          headers: { "Connect-Protocol-Version": "1" },
          body: HttpBody.jsonUnsafe({ conversationId }),
        });
        return yield* response.text;
      }).pipe(
        Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        // Fetch rejects some ports Windows assigns to loopback fixtures, including 6000.
        Effect.provide(NodeHttpClient.layerNodeHttp),
      ),
  };
});
type Paths = Effect.Success<ReturnType<typeof paths>>;
function layers(p: Paths, failLookup: boolean) {
  const db = Sqlite.layerMemory;
  const settings = ServerSettings.layerTest({
    agentFeedback: { mode: "auto" },
    providerInstances: {
      [instanceId]: {
        driver,
        environment: [
          ...["HOME", "USERPROFILE"].map((name) => ({ name, value: p.home, sensitive: false })),
          ...(p.conflict
            ? [{ name: "T3CODE_THREAD_ID", value: "mcp:conflict", sensitive: false }]
            : []),
        ],
        config: { enabled: true, binaryPath: p.binaryPath },
      },
    },
  });
  const node = Layer.merge(NodeServices.layer, PlatformCrypto.layer);
  const projections = ProjectionStore.layer.pipe(
    Layer.provide(Layer.merge(db, PlatformCrypto.layer)),
  );
  const base = ServerConfig.layerTest(p.root, { prefix: "neon-config-" }).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        node,
        settings,
        ModelManifest.layerTest,
        installed,
        IdAllocator.layer,
        Mcp.layer,
        Layer.succeed(
          ProviderEventLoggers.ProviderEventLoggers,
          ProviderEventLoggers.NoOpProviderEventLoggers,
        ),
        Layer.mock(BackgroundPolicy.BackgroundPolicy)({
          shouldRunScopeWork: () => Effect.succeed(false),
        }),
        failLookup
          ? Layer.mock(ProjectionStore.ProjectionStoreV2)({
              getThreadShell: (threadId) =>
                Effect.fail(
                  new ProjectionStore.ProjectionStoreReadError({
                    threadId,
                    cause: new Error("lookup"),
                  }),
                ),
            })
          : projections,
        Policy.layer.pipe(Layer.provide(node)),
      ),
    ),
  );
  const services = ProviderHostLive.layer.pipe(
    Layer.provideMerge(ServerSecretStore.layer),
    Layer.provideMerge(base),
  );
  const registry = Layer.unwrap(
    Effect.gen(function* () {
      const configMap = (yield* (yield* ServerSettings.ServerSettingsService).getSettings)
        .providerInstances;
      return Instances.layer({ drivers: [AntigravityDriver], configMap });
    }),
  ).pipe(Layer.provide(services), Layer.provide(Layer.mock(SecretResolver.SecretResolver)({})));
  const driverLayer = Layer.effect(
    Driver,
    Effect.gen(function* () {
      const d = yield* (yield* Instances.ProviderInstanceRegistry).getInstance(instanceId);
      if (!d) return yield* Effect.die("fixture provider missing");
      return d;
    }),
  ).pipe(Layer.provide(registry));
  const runtime = Replay.layerWithRegistry(
    { name: "neon" },
    Registry.layerFromAdaptersEffect(
      Effect.map(Driver, (d) => [d.orchestrationAdapter, p.other]),
    ).pipe(Layer.provide(driverLayer)),
    { databaseLayer: db, runEffectWorker: false },
  );
  return Layer.merge(runtime, driverLayer).pipe(
    Layer.provideMerge(services),
    Layer.provide(Layer.succeed(HostProcess.Environment, p.env)),
  );
}

const setup = Effect.fn("test.neonSetup")(function* (p: Paths) {
  const instance = yield* Driver;
  const worker = yield* Worker.OrchestrationEffectWorkerV2;
  const manager = yield* Sessions.ProviderSessionManagerV2;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const config = yield* ServerConfig.ServerConfig;
  const host = yield* ProviderHost.ProviderHost;
  const mcp = yield* Mcp.McpProviderSessions;
  const profile = (yield* resolveAntigravityInstanceDirectories(config.stateDir, instanceId))
    .profile;
  const agent = (slug: string) =>
    NodePath.join(profile, "config/agents/orchestration-" + slug + ".md");
  let next = 0;
  const serial = () => String(++next);
  const command = () => CommandId.make("nf-" + serial());
  const fork = Effect.fn("test.neonFork")(function* (sourceThreadId: ThreadId, sideChat = false) {
    const targetThreadId = ThreadId.make("mcp:fork");
    yield* orchestrator.dispatch({
      type: "thread.fork",
      commandId: command(),
      sourceThreadId,
      targetThreadId,
      sourcePoint: { type: "latest_stable" },
      sideChat,
      createdBy: "user",
      creationSource: "web",
    });
    put(NodePath.join(p.state, hash(targetThreadId) + ".json"), "{}");
    return targetThreadId;
  });
  const setTags = Effect.fn("test.neonTags")(function* (
    threadId: ThreadId,
    names: readonly string[],
    tagged: boolean,
  ) {
    for (const name of names) {
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: command(),
        threadId,
        tag: name,
        tagged,
      });
    }
  });
  const dispatch = (threadId: ThreadId, text = "Hello", selection = modelSelection) =>
    orchestrator.dispatch({
      type: "message.dispatch",
      commandId: command(),
      threadId,
      messageId: MessageId.make("msg-" + serial()),
      createdBy: "user",
      creationSource: "web",
      text,
      attachments: [],
      modelSelection: selection,
      dispatchMode: { type: "start_immediately" },
    });
  const settle = Effect.fn("test.neonSettle")(function* (threadId: ThreadId) {
    const runId = (yield* orchestrator.getThreadProjection(threadId)).runs.at(-1)!.id;
    yield* worker.drain();
    yield* orchestrator.streamDomainEventsFrom(0).pipe(
      Stream.filter(
        (event) =>
          event.type === "run.updated" &&
          event.payload.id === runId &&
          ["waiting", "completed", "failed", "interrupted", "cancelled"].includes(
            event.payload.status,
          ),
      ),
      Stream.runHead,
    );
    yield* worker.drain();
    return yield* orchestrator.getThreadProjection(threadId);
  });
  const create = Effect.fn("test.neonThread")(function* (
    role: string | null = optimizer,
    tags?: string[],
  ) {
    const threadId = ThreadId.make("mcp:neon-" + serial());
    const cwd = NodePath.join(p.root, "lane-" + serial());
    const extra = NodePath.join(p.root, "other-" + serial());
    const hook = NodePath.join(cwd, ".agents/hooks.json"),
      prefix = NodePath.join(cwd, ".orchestration/prefix.md");
    const stateFile = NodePath.join(p.state, hash(threadId) + ".json");
    const bytes = hooks(role ?? optimizer, p.exe, p.state);
    put(hook, bytes);
    put(stateFile, "{}");
    NodeFS.mkdirSync(extra);
    const runtimePolicy = ProviderAdapter.ProviderAdapterV2RuntimePolicy.make({
      runtimeMode: "full-access",
      interactionMode: "default",
      cwd,
      workspace: {
        extraRoots: [extra],
        folders: [{ path: extra, name: "extra", isGitRepository: false }],
      },
    });
    const input = { threadId, modelSelection, runtimePolicy };
    yield* orchestrator.dispatch({
      type: "thread.create",
      commandId: command(),
      threadId,
      projectId: ProjectId.make("project"),
      createdBy: "user",
      creationSource: "web",
      title: "Test",
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: cwd,
    });
    const setTag = (name: string, tagged = true) =>
      orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: command(),
        threadId,
        tag: name,
        tagged,
      });
    for (const name of tags ?? (role === null ? [] : ["orchestration", tag(role)]))
      yield* setTag(name);
    const appThread = (yield* orchestrator.getThreadProjection(threadId)).thread;
    const open = Effect.fn("test.openNeon")(function* (initialNativeThreadId?: string) {
      const providerSessionId = ProviderSessionId.make("nf-session-" + serial());
      const session = yield* manager.open({
        ...input,
        providerSessionId,
        ...(initialNativeThreadId ? { initialNativeThreadId } : {}),
      });
      const providerThread = yield* session.ensureThread(input);
      const start = Effect.fn("test.neonStart")(function* (target: OrchestrationV2ProviderThread) {
        yield* mcp.set({
          environmentId: EnvironmentId.make("local"),
          threadId,
          providerSessionId,
          providerInstanceId: instanceId,
          endpoint: "http://127.0.0.1:49199/mcp",
          authorizationHeader: "",
          browserToolsAvailable: false,
        });
        const attachment = ChatFileAttachment.make({
          type: "file",
          id: "test-pdf",
          name: "diagram.pdf",
          mimeType: "application/pdf",
          sizeBytes: 8,
        });
        put(host.resolveAttachmentPath(attachment)!, "%PDF-1.7");
        const sub = yield* session.subscribeEvents!;
        const run = serial();
        yield* session.startTurn({
          ...input,
          appThread,
          providerThread: target,
          runId: RunId.make("run-" + run),
          runOrdinal: 1,
          providerTurnOrdinal: 1,
          attemptId: RunAttemptId.make("attempt-" + run),
          rootNodeId: NodeId.make("node-" + run),
          message: {
            messageId: MessageId.make("message-" + run),
            createdBy: "user",
            creationSource: "web",
            text: "User message",
            attachments: [attachment],
          },
        });
        return { sub, run };
      });
      const turn = Effect.fn("test.neonTurn")(function* (
        target: OrchestrationV2ProviderThread = providerThread,
        action?: "interrupt" | "steer",
      ) {
        const startedTurn = yield* start(target);
        const { run } = startedTurn;
        let { sub } = startedTurn;
        if (action) {
          const started = yield* sub.events.pipe(
            Stream.filter(
              (e) => e.type === "turn_item.updated" && e.turnItem.type === "assistant_message",
            ),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
          );
          const providerTurnId =
            started.type === "turn_item.updated"
              ? started.turnItem.providerTurnId!
              : expect.fail("missing assistant item");
          if (action === "steer") {
            yield* sub.close;
            sub = yield* session.subscribeEvents!;
            yield* session.steerTurn({
              threadId,
              runId: RunId.make("run-" + run),
              providerThread: target,
              providerTurnId,
              message: {
                messageId: MessageId.make("steer-" + run),
                createdBy: "user",
                creationSource: "web",
                text: "Steer",
                attachments: [],
              },
            });
            expect(p.prompts()).toHaveLength(1);
            yield* p.fixtureRequest("release-metadata");
          } else {
            const gone = yield* session.subscribeEvents!;
            const cancelled = yield* session
              .interruptTurn({
                providerThread: target,
                providerTurnId,
                requestRuntimeRestart: true,
              })
              .pipe(Effect.result);
            if (cancelled._tag === "Failure")
              expect(cancelled.failure).toMatchObject({
                cause: { _tag: "AcpProcessExitedError", code: 0 },
              });
            yield* gone.events.pipe(
              Stream.filter(
                (e) =>
                  e.type === "provider_session.updated" &&
                  e.providerSession.startupPhase === "launch",
              ),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
            );
            yield* gone.close;
            yield* sub.close;
            return;
          }
        }
        const terminal = yield* sub.events.pipe(
          Stream.filter((e) => e.type === "turn.terminal"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
          Effect.ensuring(sub.close),
        );
        if (terminal.status === "failed") return yield* Effect.fail(terminal.failure.message);
        expect(terminal.status).toBe("completed");
      });
      return { session, providerThread, start, turn, close: manager.close(providerSessionId) };
    });
    return {
      cwd,
      extra,
      hook,
      prefix,
      bytes,
      stateFile,
      threadId,
      input,
      setTag,
      open,
      remove: orchestrator.dispatch({ type: "thread.delete", commandId: command(), threadId }),
    };
  });
  return {
    ...p,
    profile,
    mcp,
    agent,
    create,
    instance,
    manager,
    worker,
    orchestrator,
    command,
    fork,
    setTags,
    dispatch,
    settle,
  };
});
type Harness = Effect.Success<ReturnType<typeof setup>>;
function scenario<A, E>(run: (h: Harness) => Effect.Effect<A, E>, policy = "normal") {
  return Effect.gen(function* () {
    const p = yield* paths(policy);
    return yield* setup(p).pipe(
      Effect.flatMap(run),
      Effect.provide(layers(p, policy === "lookup")),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));
}
const rejected = Effect.fn("test.neonRefusal")(function* <A, E>(
  work: Effect.Effect<A, E>,
  text: string | RegExp,
) {
  const result = yield* Effect.result(work);
  if (result._tag !== "Failure") return expect.fail("Expected a refusal");
  const message = Neon.reason(result.failure) ?? String(result.failure);
  if (typeof text === "string") expect(message).toBe(text);
  else expect(message).toMatch(text);
  return message;
});
const appendOf = (event?: Event) => event?._meta?.antigravity?.systemPrompt?.append;
const forbidden = (item: string) => launch + "refused: " + item;

it.live(
  "TF1 TF2 TF5: concurrent roles, initialized bytes, full prompt, stock control and startup snapshot",
  () =>
    scenario(
      Effect.fnUntraced(function* (h) {
        expect(hash(NodeFS.readFileSync(h.agent(build)))).toBe(
          "82be70cb5d5f4c59bdc7d5313fab25d74ce34833e9d3cbbca4669578961697e3",
        );
        expect(hash(NodeFS.readFileSync(h.agent(optimizer)))).toBe(
          "d2a91d2296e4a693e923baebb8cc6b87615eb011060da80267c8c9361ca01812",
        );
        put(h.policyFile, "{}");
        put(h.agent(build), "changed");
        const a = yield* h.create(build),
          b = yield* h.create(),
          owner = yield* h.create(null);
        const prefix = "α".repeat(120000) + "\r\n";
        put(a.prefix, prefix);
        const [one, two] = yield* Effect.all([a.open(), b.open()], { concurrency: 2 });
        expect(hash(NodeFS.readFileSync(h.agent(build)))).toBe(
          "82be70cb5d5f4c59bdc7d5313fab25d74ce34833e9d3cbbca4669578961697e3",
        );
        expect(h.spawns().map((e) => e.args!.slice(-2))).toEqual(
          expect.arrayContaining([
            ["--agent", "orchestration-" + build],
            ["--agent", "orchestration-" + optimizer],
          ]),
        );
        expect(h.opens().map(appendOf)).toEqual(expect.arrayContaining([prefix, undefined]));
        expect(h.opens().map((e) => e.additionalDirectories)).toEqual(
          expect.arrayContaining([[a.extra], [b.extra]]),
        );
        yield* one.turn();
        yield* two.turn();
        for (const [index, event] of h.prompts().entries()) {
          const prompt = JSON.stringify(event.prompt);
          expect(prompt).toContain(JSON.stringify(index === 0 ? a.extra : b.extra).slice(1, -1));
          expect(prompt).toContain("User message");
          expect(prompt).toContain("diagram.pdf");
          expect(prompt).toContain("<workspace_folders>");
          expect(prompt).not.toMatch(
            /runtime_info|t3_code_instructions|pull_request_linking|t3_feedback/,
          );
        }
        expect(h.prompts()).toHaveLength(2);
        const unmanaged = yield* owner.open();
        yield* unmanaged.turn();
        expect(h.spawns().at(-1)!.args).not.toContain("--agent");
        expect(appendOf(h.opens().at(-1))).toContain("pull_request_linking");
        const control = JSON.stringify(h.prompts().at(-1));
        for (const name of ["runtime_info", "t3_code_instructions", "t3_feedback"])
          expect(control).toContain(name);
      }),
    ),
);

it.live.each(
  (
    [
      ["unset", "policy unset"],
      ["missing", "policy missing"],
      ["invalid", "policy invalid"],
      ["v1", "no Antigravity agent for role optimizer"],
      ["lookup", "thread lookup failed"],
    ] as const
  ).map(([policy, reason]) => ({ policy, reason })),
)("TF1 TF6: $policy", ({ policy, reason }) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      yield* rejected(lane.open(), launch + reason);
      expect(h.spawns()).toHaveLength(0);
    }),
    policy,
  ),
);

it.live("TF1: refused tag shapes, deleted and absent threads never spawn", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      for (const [tags, reason] of [
        [[], "missing role tag"],
        [[tag("")], "missing role tag"],
        [[tag(build), tag(optimizer)], "multiple role tags"],
        [[tag("unknown")], "unknown role unknown"],
        [[tag("reviewer")], "no Antigravity agent for role reviewer"],
      ] as const) {
        const lane = yield* h.create(optimizer, ["orchestration", ...tags]);
        yield* rejected(lane.open(), launch + reason);
      }
      const deleted = yield* h.create();
      yield* deleted.remove;
      yield* rejected(deleted.open(), launch + "thread not found");
      yield* rejected(
        h.manager.open({
          ...deleted.input,
          threadId: ThreadId.make("absent"),
          providerSessionId: ProviderSessionId.make("missing"),
        }),
        launch + "thread not found",
      );
      expect(h.spawns()).toHaveLength(0);
    }),
  ),
);

it.live("TF2: agent file cannot be replaced", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      NodeFS.unlinkSync(h.agent(optimizer));
      NodeFS.mkdirSync(h.agent(optimizer));
      yield* rejected(lane.open(), launch + "agent file not written");
      expect(h.spawns()).toHaveLength(0);
    }),
  ),
);

const login = Effect.fn("test.neonLogin")(function* (h: Harness) {
  const controller = h.instance.auth!;
  yield* controller.start("test");
  const result = yield* controller.subscribe("test").pipe(
    Stream.filter((s) => s.phase === "failed"),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );
  return result.message;
});
const title = (h: Harness) =>
  h.instance.textGeneration!.generateThreadTitle({ cwd: h.root, message: "Title", modelSelection });
it.live(
  "TF3: clean helper and conversational profiles, no import, named contamination refused without edits",
  () =>
    scenario(
      Effect.fnUntraced(function* (h) {
        for (const name of [...profileChecks, mcpConfig])
          put(NodePath.join(h.home, ".gemini", name), "synthetic");
        const role = yield* h.create(),
          owner = yield* h.create(null);
        yield* h.instance.refreshModels!();
        yield* title(h).pipe(Effect.ignore);
        yield* login(h);
        const unmanaged = yield* owner.open();
        yield* unmanaged.close;
        expect(h.spawns()).toHaveLength(4);
        for (const event of h.spawns()) expect(event.args).not.toContain("--agent");
        expect(h.spawns().filter((e) => e.args?.includes("--login"))).toHaveLength(1);
        for (const name of profileChecks)
          expect(NodeFS.existsSync(NodePath.join(h.profile, name))).toBe(false);
        expect(read(NodePath.join(h.profile, mcpConfig))).toBe('{"mcpServers": {}}');
        for (const [name, data, suffix] of profileCases) {
          const file = NodePath.join(h.profile, name);
          put(file, data);
          const item = "profile:" + name.replaceAll("/", "\\") + suffix;
          const text = "Orchestration profile check: refused: " + item;
          yield* rejected(role.open(), forbidden(item));
          yield* rejected(owner.open(), text);
          yield* rejected(h.instance.refreshModels!(), text);
          yield* rejected(title(h), text);
          expect(yield* login(h)).toBe(text);
          expect(read(file)).toBe(data);
          NodeFS.unlinkSync(file);
        }
        const unreadable = NodePath.join(h.profile, mcpConfig);
        NodeFS.mkdirSync(unreadable);
        const item = "profile:config\\mcp_config.json (unreadable)";
        const text = "Orchestration profile check: refused: " + item;
        yield* rejected(role.open(), forbidden(item));
        yield* rejected(owner.open(), text);
        yield* rejected(h.instance.refreshModels!(), text);
        yield* rejected(title(h), text);
        expect(yield* login(h)).toBe(text);
        expect(NodeFS.statSync(unreadable).isDirectory()).toBe(true);
        expect(h.spawns()).toHaveLength(4);
      }),
    ),
);

it.live(
  "TF4: each workspace finding alone in each root, parsed frontmatter, unreadable folders and sorted aggregate",
  () =>
    scenario(
      Effect.fnUntraced(function* (h) {
        const lane = yield* h.create();
        for (const [scope, dir] of [
          ["cwd", lane.cwd],
          ["extra1", lane.extra],
        ] as const) {
          for (const name of [
            "AGENTS.md",
            "GEMINI.md",
            ".gemini/skills",
            ...[".agents", ".agent", "_agents"].flatMap((folder) =>
              [
                "plugins",
                "plugins.json",
                "skills",
                "skills.json",
                "agents/Orchestration-X.MD",
                "rules/nested/x.md",
                ...(scope === "cwd" && folder === ".agents" ? [] : ["hooks.json"]),
              ].map((n) => folder + "/" + n),
            ),
          ]) {
            const file = NodePath.join(dir, name);
            put(file, "---\r\ntrigger: manual\r\n---\r\n");
            yield* rejected(lane.open(), forbidden(scope + ":" + name.replaceAll("/", "\\")));
            NodeFS.unlinkSync(file);
          }
        }
        const rule = NodePath.join(lane.cwd, ".agents/rules/x.md");
        for (const [text, suffix] of [
          ["---\ntrigger: always_on\n---", ""],
          ["\uFEFF---\r\ntrigger: 'always_on'\r\n---\r\n", ""],
          ["---\nbad\n---", " (unparseable)"],
          ["---\nkey: missing-end", " (unparseable)"],
        ] as const) {
          put(rule, text);
          yield* rejected(lane.open(), forbidden("cwd:.agents\\rules\\x.md" + suffix));
        }
        NodeFS.unlinkSync(rule);
        const folder = NodePath.join(lane.extra, "_agents/rules");
        NodeFS.rmSync(folder, { recursive: true });
        put(folder);
        yield* rejected(lane.open(), forbidden("extra1:_agents\\rules (unreadable)"));
        NodeFS.unlinkSync(folder);
        put(lane.hook, "bad");
        put(NodePath.join(lane.cwd, "GEMINI.md"));
        put(NodePath.join(lane.extra, "AGENTS.md"));
        yield* rejected(
          lane.open(),
          forbidden("cwd:.agents\\hooks.json (bytes differ), cwd:GEMINI.md, extra1:AGENTS.md"),
        );
        expect(h.spawns()).toHaveLength(0);
      }),
    ),
);
it.live("TF4: rules without trigger pass in both line encodings", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      for (const [i, text] of [
        "ordinary\n",
        "ordinary\r\n",
        "---\n# comment\nkey: value\n---",
        "---\r\nkey: value\r\n---",
      ].entries()) {
        put(NodePath.join(lane.cwd, ".agent/rules/" + i + ".md"), text);
      }
      yield* lane.open();
      expect(h.opens()).toHaveLength(1);
    }),
  ),
);
it.live("TF4: exact hook, command, executable and hashed session", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      for (const bytes of [
        lane.bytes.replace("ask_question", "read_file"),
        lane.bytes.replace(/state"/, 'other-state"'),
        lane.bytes.replace("PreToolUse", "Other"),
        lane.bytes.replace("--role", "--other"),
        lane.bytes.replace('{"matcher"', '{"other":1,"matcher"'),
        lane.bytes.replace('{"orchestration-lane"', '{"second":{},"orchestration-lane"'),
        lane.bytes.replace("--role optimizer", "--role build-auditor"),
        lane.bytes.replace('"command":"', '"command":"\\"').replace(".exe pre", '.exe\\" pre'),
      ]) {
        expect(bytes).not.toBe(lane.bytes);
        put(lane.hook, bytes);
        yield* rejected(lane.open(), forbidden("cwd:.agents\\hooks.json (bytes differ)"));
      }
      NodeFS.unlinkSync(lane.hook);
      yield* rejected(lane.open(), forbidden("cwd:.agents\\hooks.json (missing)"));
      NodeFS.mkdirSync(lane.hook);
      yield* rejected(lane.open(), forbidden("cwd:.agents\\hooks.json (unreadable)"));
      NodeFS.rmdirSync(lane.hook);
      put(lane.hook, lane.bytes);
      NodeFS.unlinkSync(h.exe);
      yield* rejected(lane.open(), forbidden("laneHook.exe (missing)"));
      put(h.exe);
      NodeFS.unlinkSync(lane.stateFile);
      yield* rejected(lane.open(), forbidden("session file (missing)"));
      expect(h.spawns()).toHaveLength(0);
    }),
  ),
);

function tryFileLink(dest: string, file: string) {
  let made = false;
  try {
    NodeFS.symlinkSync(dest, file, "file");
    made = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
  }
  return made;
}
it.live("TF4: junctions stop before inspection and file links are refused", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      for (const folder of [".agents", ".orchestration"]) {
        const dir = NodePath.join(lane.cwd, folder);
        const target = NodePath.join(h.root, "actual" + folder);
        NodeFS.mkdirSync(dir, { recursive: true });
        NodeFS.renameSync(dir, target);
        put(NodePath.join(target, "plugins"));
        NodeFS.symlinkSync(target, dir, "junction");
        yield* rejected(lane.open(), forbidden("cwd:" + folder + " (link)"));
        NodeFS.unlinkSync(dir);
        NodeFS.renameSync(target, dir);
        NodeFS.unlinkSync(NodePath.join(dir, "plugins"));
      }
      for (const [file, name, data] of [
        [lane.hook, ".agents\\hooks.json", lane.bytes],
        [lane.prefix, ".orchestration\\prefix.md", "text"],
      ] as const) {
        put(file, data);
        const dest = file + ".real";
        NodeFS.renameSync(file, dest);
        const made = tryFileLink(dest, file);
        if (made) {
          yield* rejected(lane.open(), forbidden("cwd:" + name + " (link)"));
          NodeFS.unlinkSync(file);
        } else {
          expect(Neon.linkReason({ isSymbolicLink: () => true })).toBe("link");
          expect(Neon.linkReason({ isSymbolicLink: () => false })).toBeUndefined();
        }
        NodeFS.renameSync(dest, file);
      }
      expect(h.spawns()).toHaveLength(0);
    }),
  ),
);
it.live("TF5: unreadable prefixes and missing append support", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      const blocked = yield* h.create();
      put(NodePath.dirname(blocked.prefix));
      yield* rejected(blocked.open(), launch + "prefix unreadable");
      put(lane.prefix, Buffer.from([0xc3, 0x28]));
      yield* rejected(lane.open(), launch + "prefix unreadable");
      NodeFS.unlinkSync(lane.prefix);
      NodeFS.mkdirSync(lane.prefix);
      yield* rejected(lane.open(), launch + "prefix unreadable");
      NodeFS.rmdirSync(lane.prefix);
      expect(h.spawns()).toHaveLength(0);
      h.mode("no-append");
      yield* rejected(lane.open(), launch + "append not supported");
      expect(h.opens()).toHaveLength(0);
      const owner = yield* h.create(null);
      yield* owner.open();
      expect(h.opens()).toHaveLength(1);
    }),
  ),
);

const noConversationLine =
  /^Orchestration agent check: no evidence \(log: no matching conversation; lines 3; parsed 3; requests 1; conversation lines 0; port: seen; metadata: not called; polls [1-9]\d*; port at \d+ ms\)$/;
const unrecognizedConversationLine =
  /^Orchestration agent check: no evidence \(log: no matching conversation; lines 4; parsed 4; requests 1; conversation lines 0; port: seen; metadata: not called; polls [1-9]\d*; port at \d+ ms\)$/;
const metadataNotFound =
  /^Orchestration agent check: no evidence \(log: ready; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: not found; polls [1-9]\d*(?:; aborted in flight)?; first ready \d+ ms; port at \d+ ms\)$/;

it.live.each(
  (
    [
      ["fallback", "agent not applied"],
      ["other-fallback", "agent not applied"],
      [
        "no-request",
        /^Orchestration agent check: no evidence \(log: no request line; lines 4; parsed 3; requests 0; conversation lines 1; port: seen; metadata: not called; polls [1-9]\d*; port at \d+ ms\)$/,
      ],
      ["no-id", noConversationLine],
      ["lowercase-backend", unrecognizedConversationLine],
      ["frontend", unrecognizedConversationLine],
      ["extra-text", unrecognizedConversationLine],
      [
        "wrong-id",
        /^Orchestration agent check: no evidence \(log: no matching conversation; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: not called; polls [1-9]\d*; port at \d+ ms\)$/,
      ],
      [
        "two-ids",
        /^Orchestration agent check: no evidence \(log: 2 conversation lines; lines 5; parsed 5; requests 1; conversation lines 2; port: seen; metadata: not called; polls [1-9]\d*; port at \d+ ms\)$/,
      ],
      ["late", noConversationLine],
      ["no-file", "evidence unreadable"],
      ["unreadable", "evidence unreadable"],
      ["version", "agy version 1.5.30 not checked"],
      ["v-version", "agy version v1.5.29 not checked"],
      ["no-version", "agy version <missing> not checked"],
      ["default", "agent not applied"],
      ["wrong-name", "agent not applied"],
      ["shadow", "agent not applied"],
      ["missing-tool", "declared tools differ: missing [search_web], extra []"],
      ["extra-tool", "declared tools differ: missing [], extra [run_command]"],
      ...[
        "500",
        "not-json",
        "missing-mixin",
        "bad-list",
        "bad-name",
        "missing-path",
        "short-path",
        "non-file",
        "malformed",
      ].map((mode) => [mode, "evidence unreadable"] as const),
      [
        "no-port",
        /^Orchestration agent check: no evidence \(log: ready; lines 3; parsed 3; requests 1; conversation lines 1; port: none; metadata: not called; polls [1-9]\d*; first ready \d+ ms\)$/,
      ],
      [
        "connection-error",
        /^Orchestration agent check: no evidence \(log: ready; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: connection error; polls [1-9]\d*(?:; aborted in flight)?; first ready \d+ ms; port at \d+ ms\)$/,
      ],
      ["404", metadataNotFound],
      ["fast-reply", "evidence unreadable"],
      ["delayed-not-found", metadataNotFound],
      [
        "no-agent-fields",
        /^Orchestration agent check: no evidence \(log: ready; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: no agent fields; polls [1-9]\d*(?:; aborted in flight)?; first ready \d+ ms; port at \d+ ms\)$/,
      ],
      [
        "not-found-then-hang",
        /^Orchestration agent check: no evidence \(log: ready; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: not found; polls [1-9]\d*; aborted in flight; first ready \d+ ms; port at \d+ ms\)$/,
      ],
      [
        "hang",
        /^Orchestration agent check: no evidence \(log: ready; lines 4; parsed 4; requests 1; conversation lines 1; port: seen; metadata: aborted; polls \d+; first ready \d+ ms; port at \d+ ms\)$/,
      ],
    ] as const
  ).map(([mode, detail]) => ({ mode, detail })),
)("TF7: $mode", ({ mode, detail }) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode(mode);
      const version = mode.includes("version");
      const expected = typeof detail === "string" ? check + detail : detail;
      const opened = version ? undefined : yield* lane.open();
      const message = opened
        ? yield* rejected(opened.turn(), expected)
        : yield* rejected(lane.open(), expected);
      if (opened) {
        yield* rejected(opened.turn(), message);
        expect(h.cancels()[0]?.sessionId).toBe(opened.providerThread.nativeThreadRef?.nativeId);
        expect(
          h
            .events()
            .filter((e) => e.method === "session/prompt" || e.method === "session/cancel")
            .map((e) => e.method),
        ).toEqual(["session/prompt", "session/cancel"]);
      }
      const requests = h.events().filter((e) => e.method === "metadata/request");
      if (message.includes("metadata: not called;")) expect(requests).toHaveLength(0);
      if (mode === "hang") expect(requests).toHaveLength(1);
      if (mode === "not-found-then-hang") expect(requests).toHaveLength(2);
      if (mode === "delayed-not-found" || (mode === "hang" && !message.includes("polls 0;"))) {
        const times = /first ready (\d+) ms; port at (\d+) ms/.exec(message);
        expect(Number(times?.[1])).toBeGreaterThan(Number(times?.[2]));
      }
      expect(h.spawns()).toHaveLength(1);
      expect(h.opens()).toHaveLength(version ? 0 : 1);
      expect(h.prompts()).toHaveLength(version ? 0 : 1);
      expect(h.cancels()).toHaveLength(version ? 0 : 1);
      expect(JSON.stringify(h.events())).not.toContain("NF_PRIVATE_RESPONSE_MARKER");
    }),
  ),
);

it.live("TF7: a refused id stays refused after close and reopen", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode("fallback");
      const first = yield* lane.open();
      const id = first.providerThread.nativeThreadRef!.nativeId!;
      const refusal = yield* rejected(first.turn(), check + "agent not applied");
      yield* first.close;
      h.mode("normal");
      yield* rejected(lane.open(id), refusal);
      expect(h.spawns()).toHaveLength(2);
      expect(h.opens().map((e) => e.method)).toEqual(["session/new"]);
      const other = yield* lane.open();
      yield* rejected(
        other.session.readThreadSnapshot({
          providerThread: {
            ...other.providerThread,
            nativeThreadRef: first.providerThread.nativeThreadRef,
          },
        }),
        refusal,
      );
      expect(h.opens().map((e) => e.method)).toEqual(["session/new", "session/new"]);
      expect(h.prompts().map((e) => e.sessionId)).toEqual([id]);
      expect(h.cancels().map((e) => e.sessionId)).toEqual([id]);
    }),
  ),
);

const openObservedPrompt = Effect.fn("test.neonObservedPrompt")(function* (
  h: Harness,
  mode: "cancel-error" | "stop-refuse",
) {
  const lane = yield* h.create();
  h.mode(mode);
  const sending = yield* Deferred.make<Fiber.Fiber<unknown, unknown>>();
  const reply = Deferred.await(sending).pipe(Effect.flatMap(Fiber.await));
  const guard = Neon.guardClient;
  // Keep the refusal finalizer inside cancel until the real prompt RPC has answered.
  const spy = vi.spyOn(Neon, "guardClient").mockImplementationOnce(
    (options) => (client) =>
      guard(options)({
        ...client,
        agent: {
          ...client.agent,
          prompt: (input) =>
            Effect.gen(function* () {
              yield* Deferred.succeed(sending, yield* Effect.fiber);
              return yield* client.agent.prompt(input);
            }),
          cancel: (input) => client.agent.cancel(input).pipe(Effect.tap(() => reply)),
        },
      }),
  );
  const opened = yield* lane.open().pipe(Effect.ensuring(Effect.sync(() => spy.mockRestore())));
  return { ...opened, reply };
});

it.live("TF7: a refusal wins over -32800 on cancel and fails a running tool", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const { start, providerThread, reply } = yield* openObservedPrompt(h, "cancel-error");
      const { sub } = yield* start(providerThread);
      const statuses: string[] = [];
      const terminal = yield* sub.events.pipe(
        Stream.tap((e) => {
          if (e.type !== "turn_item.updated" || e.turnItem.nativeItemRef?.nativeId !== "first-tool")
            return Effect.void;
          statuses.push(e.turnItem.status);
          return e.turnItem.status === "running"
            ? h.fixtureRequest("release-metadata")
            : Effect.void;
        }),
        Stream.filter((e) => e.type === "turn.terminal"),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.ensuring(sub.close),
      );
      expect(Option.getOrThrow(Exit.findErrorOption(yield* reply))).toMatchObject({
        _tag: "AcpRequestError",
        code: -32800,
      });
      expect(terminal).toMatchObject({
        status: "failed",
        failure: { message: check + "evidence unreadable" },
      });
      expect(statuses).toEqual(["running", "failed"]);
      expect(h.prompts()).toHaveLength(1);
      expect(h.cancels()).toHaveLength(1);
    }),
  ),
);

const refusePendingRequest = Effect.fn("test.neonRefusePendingRequest")(function* (
  h: Harness,
  sub: ProviderAdapter.ProviderAdapterV2EventSubscription,
) {
  const events = yield* sub.events.pipe(
    Stream.tap((e) =>
      e.type === "runtime_request.updated" && e.runtimeRequest.status === "pending"
        ? h.fixtureRequest("release-metadata")
        : Effect.void,
    ),
    Stream.takeUntil((e) => e.type === "turn.terminal"),
    Stream.runCollect,
    Effect.ensuring(sub.close),
  );
  const requests = events.flatMap((e) =>
    e.type === "runtime_request.updated" ? [e.runtimeRequest] : [],
  );
  expect(requests.map((r) => r.status)).toEqual(["pending", "cancelled"]);
  const requestId = requests[0]!.id;
  expect(requests[1]!.id).toBe(requestId);
  return { requestId, terminal: events.at(-1) };
});

it.live("TF7: a refusal cancels a pending request and rejects a late answer", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode("pending-request");
      const { start, session, providerThread } = yield* lane.open();
      const { sub } = yield* start(providerThread);
      const { requestId, terminal } = yield* refusePendingRequest(h, sub);
      expect(terminal).toMatchObject({
        type: "turn.terminal",
        status: "failed",
        failure: { message: check + "evidence unreadable" },
      });
      const late = yield* session
        .respondToRuntimeRequest({ requestId, answers: { color: "Red" } })
        .pipe(Effect.result);
      expect(late).toMatchObject({
        _tag: "Failure",
        failure: { cause: { detail: "No pending ACP runtime request " + requestId } },
      });
    }),
  ),
);

it.live("TF7: clean Stop during verification retains a subsequent refusal", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const { start, session, providerThread, turn, reply } = yield* openObservedPrompt(
        h,
        "stop-refuse",
      );
      const { sub } = yield* start(providerThread);
      const started = yield* sub.events.pipe(
        Stream.filter(
          (e) => e.type === "turn_item.updated" && e.turnItem.type === "assistant_message",
        ),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.ensuring(sub.close),
      );
      if (started.type !== "turn_item.updated") return expect.fail("missing assistant item");
      const stopped = yield* session.subscribeEvents!;
      const stop = yield* session
        .interruptTurn({
          providerThread,
          providerTurnId: started.turnItem.providerTurnId!,
        })
        .pipe(Effect.result, Effect.forkChild);
      expect(yield* reply).toMatchObject({ _tag: "Success", value: { stopReason: "cancelled" } });
      expect(h.cancels()).toHaveLength(1);
      const { terminal } = yield* refusePendingRequest(h, stopped);
      const result = yield* Fiber.join(stop);
      if (result._tag !== "Failure") return expect.fail("missing interrupt cause");
      expect(result.failure._tag).toBe("ProviderAdapterInterruptError");
      expect(Neon.reason(result.failure)).toBe(check + "evidence unreadable");
      expect(terminal).toMatchObject({ type: "turn.terminal", status: "interrupted" });
      h.mode("normal");
      yield* rejected(turn(), check + "evidence unreadable");
      expect(h.prompts()).toHaveLength(1);
      expect(h.cancels()).toHaveLength(2);
      expect(h.opens()).toHaveLength(1);
      expect(h.spawns()).toHaveLength(1);
    }),
  ),
);

it.live.each([
  { mode: "normal", suffix: " (backend=BACKEND_TYPE_UNSPECIFIED)" },
  { mode: "bare", suffix: "" },
])("TF7: a lazy session is checked on its first turn only ($mode)", ({ mode, suffix }) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode(mode);
      const { providerThread, turn } = yield* lane.open();
      const args = h.spawns()[0]!.args!;
      const log = args[args.indexOf("--log-file") + 1]!;
      const id = providerThread.nativeThreadRef!.nativeId!;
      expect(h.prompts()).toHaveLength(0);
      expect(read(log)).not.toContain("Created conversation");
      expect(
        yield* h.fixtureRequest(
          "exa.language_server_pb.LanguageServerService/GetConversationMetadata",
          id,
        ),
      ).toBe('{"code":"not_found"}');
      yield* turn();
      expect(read(log)).toContain("Created conversation " + id + suffix + "\r\n");
      expect(h.prompts()).toHaveLength(1);
      h.mode("500");
      yield* turn();
      expect(h.prompts().map((e) => e.sessionId)).toEqual([id, id]);
      expect(h.events().filter((e) => e.method === "metadata/request")).toEqual([
        { method: "metadata/request", sessionId: id },
      ]);
      expect(h.cancels()).toHaveLength(0);
      expect(h.opens()).toHaveLength(1);
      expect(h.spawns()).toHaveLength(1);
    }),
  ),
);

it.live.each(["steer-refuse", "steer-pass"])("TF7: %s while metadata is held", (mode) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode(mode);
      const { providerThread, turn } = yield* lane.open();
      const prompt = turn(providerThread, "steer");
      const refuse = mode === "steer-refuse";
      if (refuse) yield* rejected(prompt, check + "evidence unreadable");
      else yield* prompt;
      expect(
        h
          .events()
          .map((e) => e.method)
          .filter(
            (method) =>
              method === "session/prompt" ||
              method === "metadata/released" ||
              method === "session/cancel",
          ),
      ).toEqual([
        "session/prompt",
        "metadata/released",
        refuse ? "session/cancel" : "session/prompt",
      ]);
      expect(h.opens()).toHaveLength(1);
      expect(h.spawns()).toHaveLength(1);
    }),
  ),
);

it.live("TF7: rechecks the resume segment after a fallback flushed during the first 404", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode("delayed-resume-fallback");
      yield* rejected(lane.open("existing"), check + "agent not applied");
      expect(h.opens().map((event) => event.method)).toEqual(["session/resume"]);
      expect(h.prompts()).toHaveLength(0);
      h.mode("normal");
      yield* lane.open("existing");
      expect(h.opens().map((event) => event.method)).toEqual(["session/resume", "session/resume"]);
    }),
  ),
);

it.live("TF7: transient metadata failures, ignored earlier fallback and raw retry ordinal", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      h.mode("retry");
      const first = yield* lane.open();
      yield* first.turn();
      expect(h.prompts()).toHaveLength(1);
      expect(h.events().filter((e) => e.method === "metadata/request")).toHaveLength(5);
      yield* first.close;
      h.mode("auth-retry");
      const second = yield* lane.open("existing");
      expect(h.opens().map((e) => e.method)).toEqual([
        "session/new",
        "session/resume",
        "session/resume",
      ]);
      yield* second.close;
      h.mode("resume-fallback");
      yield* rejected(lane.open("existing"), check + "agent not applied");
      expect(
        h
          .opens()
          .slice(3)
          .map((e) => e.method),
      ).toEqual(["session/resume"]);
      expect(h.spawns()).toHaveLength(3);
      expect(h.prompts()).toHaveLength(1);
      expect(h.cancels()).toHaveLength(0);
    }),
  ),
);

it.live.each(
  (["new", "resume", "load", "rollback", "replace", "restart"] as const).flatMap((kind) =>
    [false, true].map((dirty) => ({ kind, dirty })),
  ),
)("TF8: $kind with forbidden file: $dirty", ({ kind, dirty }) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      put(lane.prefix, "before\n");
      const { session, providerThread, turn } = yield* lane.open();
      expect(h.spawns()[0]?.thread).toBe(lane.threadId);
      expect(h.spawns()[0]?.names).not.toContain("T3_ACP_MCP_ENDPOINT");
      const target = {
        ...providerThread,
        nativeThreadRef: { driver, nativeId: "previous", strength: "strong" as const },
      };
      if (kind === "restart") {
        h.mode("interrupt");
        yield* turn(providerThread, "interrupt");
        h.mode("normal");
        expect(h.events().some((e) => e.method === "session/cancel")).toBe(true);
      }
      if (kind === "replace") {
        yield* lane.setTag(tag(optimizer), false);
        yield* lane.setTag(tag(build));
        put(lane.hook, hooks(build, h.exe, h.state));
      }
      const prior = h.prompts().length;
      put(lane.prefix, "after\r\n");
      if (dirty) put(NodePath.join(lane.extra, "AGENTS.md"));
      const activate = Effect.gen(function* () {
        switch (kind) {
          case "load": {
            const snapshot = yield* session.readThreadSnapshot({ providerThread: target });
            yield* turn(snapshot.providerThread);
            break;
          }
          case "resume":
            yield* session.resumeThread({ providerThread: target });
            break;
          case "rollback": {
            const snapshot = yield* session.rollbackThread({
              providerThread,
              target: {
                type: "thread_start",
                checkpointId: CheckpointId.make("cp"),
                appRunOrdinal: 0,
              },
              providerThreadTurns: [],
            });
            yield* turn(snapshot.providerThread);
            break;
          }
          case "restart":
            yield* turn();
            break;
          case "new":
          case "replace": {
            const fresh = yield* session.ensureThread({
              ...lane.input,
              existingProviderThread: providerThread,
              forceNewNativeThread: true,
            });
            yield* turn(fresh);
            break;
          }
        }
      });
      if (dirty) yield* rejected(activate, forbidden("extra1:AGENTS.md"));
      else yield* activate;
      const methods = dirty
        ? []
        : kind === "restart"
          ? ["session/new", "session/resume"]
          : ["session/" + (kind === "load" || kind === "resume" ? kind : "new")];
      expect(h.opens().map((e) => e.method)).toEqual(["session/new", ...methods]);
      expect(h.opens().map(appendOf)).toEqual(["before\n", ...methods.map(() => "after\r\n")]);
      expect(h.spawns()).toHaveLength(!dirty && (kind === "restart" || kind === "replace") ? 2 : 1);
      if (kind === "restart" && !dirty) {
        expect(h.spawns()[1]?.names).toContain("T3_ACP_MCP_ENDPOINT");
        expect(h.spawns()[1]?.thread).toBe(lane.threadId);
      }
      expect(h.spawns().map((e) => e.args?.slice(-2))).toEqual(
        h
          .spawns()
          .map((_, i) => [
            "--agent",
            "orchestration-" + (i === 1 && kind === "replace" ? build : optimizer),
          ]),
      );
      expect(h.prompts()).toHaveLength(prior + (!dirty && kind !== "resume" ? 1 : 0));
      if (!dirty && kind !== "restart")
        expect(h.events().filter((e) => e.method === "metadata/request")).toHaveLength(1);
    }),
  ),
);

it.live.each([
  "resume",
  "load",
  "rollback",
  "rollback-version",
  "new",
  "restart-version",
  "restart-resume",
] as const)("TF7 TF8: no retry after %s evidence refusal", (kind) =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      const { session, providerThread, turn } = yield* lane.open();
      const other = {
        ...providerThread,
        nativeThreadRef: { driver, nativeId: "older", strength: "strong" as const },
      };
      const restart = kind.startsWith("restart");
      const version = kind.endsWith("-version");
      const firstTurn = kind === "new" || kind === "rollback";
      if (kind === "rollback-version") {
        yield* lane.setTag(tag(optimizer), false);
        yield* lane.setTag(tag(build));
        put(lane.hook, hooks(build, h.exe, h.state));
      }
      if (restart) {
        h.mode("interrupt");
        yield* turn(providerThread, "interrupt");
      }
      const before = h.prompts().length;
      const cancels = h.cancels().length;
      h.mode(version ? "version" : kind === "restart-resume" ? "resume-fallback" : "fallback");
      const attempt = Effect.gen(function* () {
        if (kind === "resume") yield* session.resumeThread({ providerThread: other });
        else if (kind === "load") yield* session.readThreadSnapshot({ providerThread: other });
        else if (kind === "rollback" || kind === "rollback-version") {
          const snapshot = yield* session.rollbackThread({
            providerThread,
            target: {
              type: "thread_start",
              checkpointId: CheckpointId.make("cp"),
              appRunOrdinal: 0,
            },
            providerThreadTurns: [],
          });
          yield* turn(snapshot.providerThread);
        } else if (kind === "new") {
          const fresh = yield* session.ensureThread({
            ...lane.input,
            existingProviderThread: providerThread,
            forceNewNativeThread: true,
          });
          yield* turn(fresh);
        } else yield* turn();
      });
      yield* rejected(
        attempt,
        check + (version ? "agy version 1.5.30 not checked" : "agent not applied"),
      );
      expect(h.spawns()).toHaveLength(restart || version ? 2 : 1);
      expect(h.opens()).toHaveLength(version ? 1 : kind === "restart-resume" ? 3 : 2);
      expect(h.prompts()).toHaveLength(before + Number(firstTurn));
      expect(h.cancels()).toHaveLength(cancels + Number(firstTurn));
      expect(JSON.stringify(h.events())).not.toContain("NF_PRIVATE_RESPONSE_MARKER");
    }),
  ),
);

it.live("TF8: only the role overrides an inherited host thread id without MCP", () =>
  Effect.gen(function* () {
    vi.stubEnv("T3CODE_THREAD_ID", "mcp:conflict");
    yield* scenario(
      Effect.fnUntraced(function* (h) {
        const role = yield* h.create();
        const opened = yield* role.open();
        expect(h.spawns()[0]?.names).not.toContain("T3_ACP_MCP_ENDPOINT");
        h.mode("interrupt");
        yield* opened.turn(opened.providerThread, "interrupt");
        h.mode("normal");
        yield* opened.turn();
        expect(h.spawns()[1]?.names).toContain("T3_ACP_MCP_ENDPOINT");
        yield* (yield* h.create(null)).open();
        expect(h.spawns().map((event) => event.thread)).toEqual([
          role.threadId,
          role.threadId,
          "mcp:conflict",
        ]);
      }),
    );
  }).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllEnvs()))),
);

it.live("TF8: a conflicting thread environment refuses a role restart", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create();
      const opened = yield* lane.open();
      h.mode("interrupt");
      yield* opened.turn(opened.providerThread, "interrupt");
      h.mode("normal");
      const readSession = h.mcp.read;
      vi.spyOn(h.mcp, "read").mockImplementation((id) =>
        Effect.map(
          readSession(id),
          (session) => session && { ...session, threadId: ThreadId.make("mcp:conflict") },
        ),
      );
      yield* rejected(opened.turn(), launch + "thread lookup failed");
      expect(h.spawns()).toHaveLength(1);
      expect(h.prompts()).toHaveLength(1);
    }),
  ),
);

it.live("TF8: a conflicting hook thread id refuses only a role spawn", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      yield* rejected((yield* h.create()).open(), launch + "thread lookup failed");
      expect(h.spawns()).toHaveLength(0);
      yield* (yield* h.create(null)).open();
      expect(h.spawns().map((event) => event.thread)).toEqual(["mcp:conflict"]);
    }),
    "conflict",
  ),
);

it.live("TF8: the adapter can fork a deleted unmanaged source without a checked pair", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const source = yield* h.create(null);
      const { providerThread } = yield* source.open();
      yield* source.remove;
      const target = yield* h.create(null);
      const forked = yield* h.instance.orchestrationAdapter
        .openSession({ ...target.input, providerSessionId: ProviderSessionId.make("nf-fork") })
        .pipe(
          Effect.flatMap((session) =>
            session.forkThread({
              sourceProviderThread: providerThread,
              targetThreadId: target.threadId,
            }),
          ),
          Effect.scoped,
        );
      expect(forked.appThreadId).toBe(target.threadId);
      expect(h.opens().at(-1)?.method).toBe("session/fork");
    }),
  ),
);

it.live("TF8: neither endpoint of a fork may be a role", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const role = yield* h.create(),
        owner = yield* h.create(null);
      for (const [source, target] of [
        [role, owner],
        [owner, role],
      ] as const) {
        const { session, providerThread } = yield* source.open();
        yield* rejected(
          session.forkThread({
            sourceProviderThread: providerThread,
            targetThreadId: target.threadId,
          }),
          launch + "fork refused",
        );
      }
      expect(h.opens().map((e) => e.method)).toEqual(["session/new", "session/new"]);
    }),
  ),
);

function observeSession(h: Harness, load = "normal") {
  const adapter = h.instance.orchestrationAdapter;
  const open = adapter.openSession;
  const calls: string[] = [];
  const starts: ProviderAdapter.ProviderAdapterV2TurnInput[] = [];
  const errors: Error[] = [];
  vi.spyOn(adapter, "openSession").mockImplementation((input) =>
    open(input).pipe(
      Effect.tap((session) =>
        Effect.sync(() => {
          const { ensureThread, resumeThread, forkThread, startTurn } = session;
          const record = (step: string) =>
            Effect.sync(() => {
              calls.push(step);
            });
          vi.spyOn(session, "ensureThread").mockImplementation((args) =>
            record(args.forceNewNativeThread ? "fresh" : "ensure").pipe(
              Effect.andThen(
                ensureThread(load === "refuse" ? { ...args, forceNewNativeThread: true } : args),
              ),
            ),
          );
          vi.spyOn(session, "resumeThread").mockImplementation((args) =>
            record("resume").pipe(Effect.andThen(resumeThread(args))),
          );
          vi.spyOn(session, "forkThread").mockImplementation((args) =>
            record("fork").pipe(Effect.andThen(forkThread(args))),
          );
          vi.spyOn(session, "startTurn").mockImplementation((args) =>
            record("start").pipe(
              Effect.tap(() =>
                Effect.sync(() => {
                  starts.push(args);
                }),
              ),
              Effect.andThen(startTurn(args)),
              Effect.tapError((error) =>
                Effect.sync(() => {
                  errors.push(error);
                }),
              ),
            ),
          );
          if (load === "refuse") put(NodePath.join(input.runtimePolicy.cwd!, "AGENTS.md"));
        }),
      ),
    ),
  );
  return { calls, starts, errors };
}

function expectRefusal(
  projection: OrchestrationV2ThreadProjection,
  message: string,
  prepared = false,
) {
  const run = projection.runs.at(-1)!;
  expect(run.status).toBe("failed");
  expect(projection.attempts.filter((attempt) => attempt.runId === run.id)).toHaveLength(1);
  expect(
    projection.turnItems.flatMap((item) =>
      item.runId === run.id && item.type === "error" ? [item.failure.message] : [],
    ),
  ).toEqual([message]);
  if (!prepared) expect(projection.contextHandoffs).toHaveLength(0);
  for (const handoff of projection.contextHandoffs) expect(handoff.delivery).toBeUndefined();
}

it.live("TF8: dispatch settles a loaded startTurn profile refusal without native recovery", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const trace = observeSession(h);
      const lane = yield* h.create();
      yield* h.dispatch(lane.threadId);
      expect((yield* h.settle(lane.threadId)).runs[0]?.status).toBe("completed");
      yield* lane.setTag("orchestration", false);
      yield* lane.setTag(tag(optimizer), false);
      put(NodePath.join(h.profile, "AGENTS.md"), "synthetic");
      yield* h.dispatch(lane.threadId);
      const projection = yield* h.settle(lane.threadId);
      expect(trace.calls).toEqual(["ensure", "start", "start"]);
      expect(trace.errors).toMatchObject([
        { cause: { _tag: "AcpTransportError", cause: { _tag: "ProviderSetupError" } } },
      ]);
      expectRefusal(projection, "Orchestration profile check: refused: profile:AGENTS.md");
      expect(h.spawns()).toHaveLength(1);
      expect(h.opens()).toHaveLength(1);
      expect(h.prompts()).toHaveLength(1);
    }),
  ),
);

it.live("TF8: dispatch settles an ensureThread refusal without replay", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const trace = observeSession(h, "refuse");
      const lane = yield* h.create();
      yield* h.dispatch(lane.threadId);
      expectRefusal(yield* h.settle(lane.threadId), forbidden("cwd:AGENTS.md"));
      expect(trace.calls).toEqual(["ensure"]);
      expect(h.spawns()).toHaveLength(1);
      expect(h.opens().map((e) => e.method)).toEqual(["session/new"]);
      expect(h.prompts()).toHaveLength(0);
    }),
  ),
);

it.live("TF8: dispatch settles a resume refusal without a fresh session", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const trace = observeSession(h);
      const lane = yield* h.create();
      yield* h.dispatch(lane.threadId);
      expect((yield* h.settle(lane.threadId)).runs[0]?.status).toBe("completed");
      const first = trace.starts[0]!;
      yield* h.manager.forgetLoadedProviderThread({
        ...first,
        providerSessionId: first.providerThread.providerSessionId!,
      });
      yield* lane.setTag(tag(optimizer), false);
      yield* lane.setTag(tag(build));
      put(lane.hook, hooks(build, h.exe, h.state));
      h.mode("resume-fallback");
      yield* h.dispatch(lane.threadId);
      expectRefusal(yield* h.settle(lane.threadId), check + "agent not applied");
      expect(trace.calls).toEqual(["ensure", "start", "resume"]);
      expect(h.spawns()).toHaveLength(2);
      expect(h.opens().map((e) => e.method)).toEqual([
        "session/new",
        "session/new",
        "session/resume",
      ]);
      expect(h.prompts()).toHaveLength(1);
    }),
  ),
);

it.live.each(
  [
    { route: "worker", sourceRole: true, targetRole: false },
    { route: "worker", sourceRole: false, targetRole: true },
    { route: "worker", sourceRole: false, targetRole: false },
    { route: "dispatch", sourceRole: true, targetRole: false },
    { route: "dispatch", sourceRole: true, targetRole: true },
    { route: "dispatch", sourceRole: false, targetRole: false },
    { route: "other", sourceRole: true, targetRole: false },
    { route: "retag", sourceRole: false, targetRole: false },
    { route: "native", sourceRole: true, targetRole: false },
    { route: "native", sourceRole: false, targetRole: false },
    { route: "native", sourceRole: false, targetRole: false, policy: "unset" },
  ].map((row) => ({ policy: "normal", ...row })),
)(
  "TF8: dispatch fork $route sourceRole=$sourceRole targetRole=$targetRole policy=$policy",
  (row) => {
    const { route, sourceRole, targetRole } = row;
    return scenario(
      Effect.fnUntraced(function* (h) {
        const trace = observeSession(h);
        const source = yield* h.create(sourceRole ? optimizer : null);
        yield* h.dispatch(source.threadId, "Visible parent history");
        const parent = yield* h.settle(source.threadId);
        expect(parent.runs[0]?.status).toBe("completed");
        const target = yield* h.fork(source.threadId);
        const tagTarget = (tagged: boolean) =>
          h.setTags(target, ["orchestration", tag(optimizer)], tagged);
        if (sourceRole !== targetRole) yield* tagTarget(targetRole);
        const busy = route === "dispatch" || route === "worker";
        if (route === "dispatch") yield* h.dispatch(source.threadId, "Newer parent message");
        const selection = route === "other" ? otherSelection : modelSelection;
        yield* h.dispatch(target, "Fork prompt", selection);
        const planned = yield* h.orchestrator.getThreadProjection(target);
        if (targetRole) expect(planned.thread.tags).toContain(tag(optimizer));
        const portable = route === "dispatch" || route === "other";
        expect(planned.contextTransfers).toMatchObject([
          {
            status: portable ? "consumed" : "pending",
            targetRunId: planned.runs[0]!.id,
            resolution: portable ? { strategy: "portable_context" } : null,
          },
        ]);
        expect(planned.runs[0]?.providerInstanceId).toBe(selection.instanceId);
        if (route === "worker") yield* h.dispatch(source.threadId, "Newer parent message");
        if (route === "retag") {
          // A target newly tagged after preflight opens a role runtime. Its native
          // refusal must still settle instead of falling back to a summary.
          const open = h.manager.open;
          vi.spyOn(h.manager, "open").mockImplementationOnce((input) =>
            tagTarget(true).pipe(Effect.orDie, Effect.andThen(open(input))),
          );
        }
        const result = yield* h.settle(target);
        if (busy) yield* h.settle(source.threadId);
        if (route === "retag") {
          expectRefusal(result, launch + "fork refused");
          expect(trace.calls).toEqual(["ensure", "start", "fork"]);
          expect(h.opens().map((event) => event.method)).toEqual(["session/new", "session/new"]);
          expect(h.prompts()).toHaveLength(1);
          return;
        }
        if (sourceRole || targetRole) {
          expectRefusal(result, launch + "fork refused", portable);
          yield* h.dispatch(target, "Second prompt", selection);
          const second = yield* h.settle(target);
          expect(second.runs.map((r) => r.status)).toEqual(["failed", "failed"]);
          expectRefusal(second, launch + "fork refused", portable || busy);
          if (busy)
            expect(second.contextTransfers).toMatchObject([
              { status: "consumed", resolution: { strategy: "portable_context" } },
            ]);
          if (route === "worker") {
            yield* h.dispatch(target, "Third prompt");
            const third = yield* h.settle(target);
            expect(third.runs.map((r) => r.status)).toEqual(["failed", "failed", "failed"]);
            expectRefusal(third, launch + "fork refused", true);
          }
          expect(h.otherOpen).not.toHaveBeenCalled();
          expect(trace.calls).toEqual(busy ? ["ensure", "start", "start"] : ["ensure", "start"]);
          expect(trace.starts.map((turn) => turn.threadId)).not.toContain(target);
          expect(h.spawns()).toHaveLength(1);
          expect(h.opens().map((event) => event.method)).toEqual(["session/new"]);
          expect(h.prompts()).toHaveLength(busy ? 2 : 1);
          return;
        }
        expect(result.runs[0]?.status).toBe("completed");
        expect(h.spawns()).toHaveLength(2);
        if (route === "native") {
          expect(trace.calls).toEqual(["ensure", "start", "fork", "start"]);
          expect(h.opens().map((event) => event.method)).toEqual([
            "session/new",
            "session/new",
            "session/fork",
          ]);
          expect(result.contextHandoffs).toHaveLength(0);
          expect(h.prompts()).toHaveLength(2);
        } else {
          expect(h.opens().map((event) => event.method)).toEqual(["session/new", "session/new"]);
          expect(result.contextTransfers).toMatchObject([
            { status: portable ? "consumed" : "resolved_portable" },
          ]);
          expect(result.contextHandoffs).toMatchObject([{ strategy: "full_thread_summary" }]);
          expect(trace.starts.find((turn) => turn.threadId === target)?.message.text).toContain(
            "Visible parent history",
          );
          expect(trace.calls.filter((call) => call === "ensure")).toHaveLength(2);
          expect(trace.calls).not.toContain("fork");
          if (route === "worker") {
            for (const prompt of ["Second prompt", "Third prompt"]) {
              yield* h.dispatch(target, prompt);
              expect((yield* h.settle(target)).runs.at(-1)?.status).toBe("completed");
            }
          }
        }
      }),
      row.policy,
    );
  },
);

it.live.each([
  { role: null, policy: "normal" },
  { role: null, policy: "unset" },
  { role: optimizer, policy: "normal" },
])(
  "TF8: interrupted portable fork with deleted source role=$role policy=$policy",
  ({ role, policy }) =>
    scenario(
      Effect.fnUntraced(function* (h) {
        const trace = observeSession(h);
        const source = yield* h.create(role);
        yield* h.dispatch(source.threadId, "Visible parent history");
        expect((yield* h.settle(source.threadId)).runs[0]?.status).toBe("completed");
        const target = yield* h.fork(source.threadId);
        if (role) yield* h.setTags(target, ["orchestration", tag(role)], false);
        yield* h.dispatch(source.threadId, "Newer parent message");
        yield* h.dispatch(target, "Fork prompt");
        const planned = yield* h.orchestrator.getThreadProjection(target);
        expect(planned.contextTransfers).toMatchObject([
          { status: "consumed", resolution: { strategy: "portable_context" } },
        ]);
        yield* h.orchestrator.dispatch({
          type: "run.interrupt",
          commandId: h.command(),
          threadId: target,
          runId: planned.runs[0]!.id,
        });
        const first = yield* h.settle(target);
        expect(first.runs[0]?.status).toBe("interrupted");
        expect(first.contextHandoffs).toMatchObject([{ status: "ready" }]);
        expect(first.contextHandoffs[0]?.delivery).toBeUndefined();
        yield* h.settle(source.threadId);
        yield* source.remove;
        yield* h.worker.drain();
        for (const prompt of ["Second prompt", "Third prompt"]) {
          yield* h.dispatch(target, prompt);
          const after = yield* h.settle(target);
          if (role) expectRefusal(after, launch + "fork refused", true);
          else {
            expect(after.runs.at(-1)?.status).toBe("completed");
            expect(
              after.contextHandoffs.find((item) => item.id === first.contextHandoffs[0]!.id)
                ?.delivery?.status,
            ).toBe("inline");
          }
        }
        const targetStarts = trace.starts.filter((turn) => turn.threadId === target);
        expect(
          targetStarts.map((turn) => turn.message.text.includes("Visible parent history")),
        ).toEqual(role ? [] : [true, false]);
      }),
      policy,
    ),
);

it.live.each([
  { tags: [tag(optimizer)], policy: "unset", target: "codex" },
  { tags: [tag("implementer")], policy: "normal", target: "codex" },
  { tags: [tag("implementer")], policy: "normal", target: "antigravity" },
  { tags: [], policy: "normal", target: "codex" },
  { tags: [tag(optimizer), tag(build)], policy: "normal", target: "codex" },
])(
  "TF8: non-Neon source $tags with policy $policy forks to $target",
  ({ tags, policy, target: provider }) =>
    scenario(
      Effect.fnUntraced(function* (h) {
        const source = yield* h.create(null);
        yield* h.dispatch(source.threadId, "Visible parent history");
        expect((yield* h.settle(source.threadId)).runs[0]?.status).toBe("completed");
        const sourceTags = ["orchestration", ...tags];
        yield* h.setTags(source.threadId, sourceTags, true);
        const target = yield* h.fork(source.threadId);
        yield* h.setTags(target, sourceTags, false);
        yield* h.dispatch(
          target,
          "Fork prompt",
          provider === "codex" ? otherSelection : modelSelection,
        );
        const result = yield* h.settle(target);
        if (provider === "codex" && tags.length > 0) {
          expectRefusal(result, launch + "fork refused", true);
          expect(h.otherOpen).not.toHaveBeenCalled();
          expect(yield* h.otherTurns).toEqual([]);
          return;
        }
        expect(result.runs[0]?.status).toBe("completed");
        if (provider === "codex") {
          expect(h.otherOpen).toHaveBeenCalledTimes(1);
          expect((yield* h.otherTurns)[0]?.text).toContain("Visible parent history");
        } else {
          expect(h.opens().map((event) => event.method)).toEqual([
            "session/new",
            "session/new",
            "session/fork",
          ]);
        }
      }),
      policy,
    ),
);

it.live("TF8: a Codex implementer can fork to an unmanaged Antigravity target", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const trace = observeSession(h);
      const source = yield* h.create("implementer");
      yield* h.dispatch(source.threadId, "Visible parent history", otherSelection);
      const parent = yield* h.settle(source.threadId);
      expect(parent.runs[0]).toMatchObject({
        status: "completed",
        providerInstanceId: otherSelection.instanceId,
      });
      const target = yield* h.fork(source.threadId);
      yield* h.setTags(target, ["orchestration", tag("implementer")], false);
      yield* h.dispatch(target, "Fork prompt");
      const result = yield* h.settle(target);
      expect(result.runs[0]).toMatchObject({ status: "completed", providerInstanceId: instanceId });
      expect(trace.starts[0]?.message.text).toContain("Visible parent history");
      expect(h.spawns()[0]?.args).not.toContain("--agent");
    }),
  ),
);

it.live("TF8: a refused side chat still refuses after switching provider instances", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const source = yield* h.create(optimizer);
      yield* h.dispatch(source.threadId, "Visible parent history");
      expect((yield* h.settle(source.threadId)).runs[0]?.status).toBe("completed");
      const target = yield* h.fork(source.threadId, true);
      yield* h.setTags(target, ["orchestration", tag(optimizer)], false);
      yield* h.dispatch(source.threadId, "Newer parent message");
      yield* h.dispatch(target, "Side prompt");
      const first = yield* h.settle(target);
      expectRefusal(first, launch + "fork refused", true);
      expect(first.contextHandoffs.some((handoff) => handoff.strategy === "manual_context")).toBe(
        true,
      );
      yield* h.settle(source.threadId);
      yield* h.dispatch(target, "Second side prompt", otherSelection);
      const after = yield* h.settle(target);
      expect(after.runs[1]?.providerInstanceId).toBe(otherSelection.instanceId);
      expect(after.runs[1]?.providerThreadId).not.toBe(first.runs[0]?.providerThreadId);
      expectRefusal(after, launch + "fork refused", true);
      expect(h.otherOpen).not.toHaveBeenCalled();
      expect(h.spawns()).toHaveLength(1);
    }),
  ),
);

it.live("TF7: dispatch settles both runs with the same refusal and only one prompt", () =>
  scenario(
    Effect.fnUntraced(function* (h) {
      const { threadId } = yield* h.create();
      h.mode("fallback");
      yield* h.dispatch(threadId);
      const projection = yield* h.settle(threadId);
      expect(projection.runs.map((r) => r.status)).toEqual(["failed"]);
      expectRefusal(projection, check + "agent not applied");
      h.mode("normal");
      yield* h.dispatch(threadId, "Try again");
      const second = yield* h.settle(threadId);
      expect(second.runs.map((r) => r.status)).toEqual(["failed", "failed"]);
      expectRefusal(second, check + "agent not applied");
      expect(h.spawns()).toHaveLength(1);
      expect(h.opens()).toHaveLength(1);
      expect(h.prompts()).toHaveLength(1);
      expect(h.cancels()).toHaveLength(1);
      expect(JSON.stringify(h.events())).not.toContain("NF_PRIVATE_RESPONSE_MARKER");
    }),
  ),
);

it.live.each(["unset", "", "  ", "normal", "invalid"])(
  "TF3: skill roots and user skills.json with policy %s",
  (policy) =>
    scenario(
      Effect.fnUntraced(function* (h) {
        const personal = NodePath.join(h.home, ".gemini"),
          cwd = NodePath.join(h.root, "project");
        const configured = NodePath.join(h.home, "configured");
        for (const [root, name] of [
          [NodePath.join(personal, "config/skills"), "global"],
          [NodePath.join(personal, "antigravity-cli/skills"), "legacy"],
          [configured, "declared"],
          [NodePath.join(cwd, ".agents/skills"), "local"],
        ] as const) {
          put(
            NodePath.join(root, name, "SKILL.md"),
            "---\nname: " + name + "\ndescription: Synthetic.\n---\n",
          );
        }
        put(
          NodePath.join(personal, "config/skills.json"),
          JSON.stringify({ entries: [{ path: configured }] }),
        );
        const snapshot = yield* h.instance.snapshotForCwd!(cwd);
        const upstream = policy === "unset" || !policy.trim();
        expect(snapshot.skills.map((s) => s.name).sort()).toEqual(
          upstream ? ["declared", "global", "legacy", "local"] : ["local"],
        );
        if (upstream) {
          put(NodePath.join(h.profile, "AGENTS.md"), "synthetic");
          yield* (yield* h.create(null)).open();
          yield* title(h).pipe(Effect.ignore);
          expect(h.spawns()).toHaveLength(2);
          expect(NodeFS.existsSync(NodePath.join(h.profile, mcpConfig))).toBe(false);
        }
      }),
      policy,
    ),
);

it.live.each(["normal", "unset"])("TF3: usage without an instance token, policy %s", (policy) =>
  Effect.gen(function* () {
    const p = yield* paths(policy);
    const usage = yield* makeAntigravityUsageProbe({
      profileDirectory: NodePath.join(p.root, "profile"),
      authMethod: "oauth-personal",
      environment: p.env,
      executable: Effect.succeed({ executablePath: p.binaryPath, version: "1.5.29" }),
    }).pipe(Effect.provideService(HostProcess.Environment, p.env));
    const result = yield* usage.probe;
    if (policy === "normal") {
      expect(result.unavailable?.reason).toBe("unsupported");
      expect(p.spawns()).toHaveLength(0);
    } else {
      expect(p.spawns()).toMatchObject([
        { args: ["usage", "--json"], names: expect.arrayContaining(["HOME", "USERPROFILE"]) },
      ]);
      expect(result.windows.map((window) => window.id)).toEqual(["synthetic"]);
    }
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
