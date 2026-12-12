// @effect-diagnostics nodeBuiltinImport:off -- The timing harness needs node fs, path, crypto, http, url, and perf_hooks for synthetic fixtures and wall-time sampling.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodePerfHooks from "node:perf_hooks";
import * as PlatformCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  RunAttemptId,
  RunId,
  ThreadId,
  type OrchestrationV2ProviderThread,
  type ProviderInstallState,
} from "@t3tools/contracts";
import * as Neon from "@t3tools/orchestration-bridge/neon";
import * as Policy from "@t3tools/orchestration-bridge/policy";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as Mcp from "@t3tools/provider-core/server/McpProviderSessions";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { AgentScopeThreadId } from "@t3tools/shared/AgentScope";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SecretResolver from "@t3tools/secret-provider-core/server/SecretResolver";
import * as ServerSecretStore from "../../auth/ServerSecretStore.ts";
import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import * as ServerConfig from "../../config.ts";
import * as Worker from "../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../../orchestration-v2/ProjectionStore.ts";
import * as Registry from "../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as Sessions from "../../orchestration-v2/ProviderSessionManager.ts";
import * as Replay from "../../orchestration-v2/testkit/ProviderReplayHarness.ts";
import * as Sqlite from "../../persistence/Sqlite.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as Installation from "../AntigravityInstallation.ts";
import * as ModelManifest from "../ModelManifest.ts";
import * as ProviderHostLive from "../ProviderHostLive.ts";
import * as Instances from "../ProviderInstanceRegistry.ts";
import { resolveAntigravityInstanceDirectories } from "../antigravityAuthSupport.ts";
import { AntigravityDriver } from "./AntigravityDriver.ts";

class Driver extends Context.Service<Driver, ProviderInstance>()(
  "t3/provider/Drivers/NeonPerf.test/Driver",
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

const optimizer = "optimizer";
const instanceId = ProviderInstanceId.make("nfopt");
const modelSelection = { instanceId, model: "gemini-test" };
const driver = ProviderDriverKind.make("antigravity");
const prefix120k = "A".repeat(120_000) + "\n";

const nowMs = () => NodePerfHooks.performance.now();

const rawSamples = Number.parseInt(process.env.NEON_PERF_SAMPLES ?? "20", 10);
const sampleCount = Number.isFinite(rawSamples) && rawSamples >= 20 ? rawSamples : 20;

interface PerfSummary {
  readonly case: string;
  readonly samples: number;
  readonly minMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly meanMs: number;
  readonly rawMs: readonly number[];
}

function nearestRank(sorted: readonly number[], percentile: number): number {
  const rank = Math.ceil((percentile / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index]!;
}

function summarize(name: string, samples: readonly number[]): PerfSummary {
  const sorted = [...samples].sort((a, b) => a - b);
  const round = (v: number) => Number(v.toFixed(3));
  const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
  return {
    case: name,
    samples: samples.length,
    minMs: round(sorted[0]!),
    p50Ms: round(nearestRank(sorted, 50)),
    p95Ms: round(nearestRank(sorted, 95)),
    maxMs: round(sorted[sorted.length - 1]!),
    meanMs: round(mean),
    rawMs: samples.map(round),
  };
}

function recordResult(summary: PerfSummary) {
  const line = JSON.stringify(summary);
  process.stdout.write("NEON_PERF_RESULT " + line + "\n");
  const outFile = process.env.NEON_PERF_OUT;
  if (outFile) {
    NodeFS.mkdirSync(NodePath.dirname(outFile), { recursive: true });
    NodeFS.appendFileSync(outFile, line + "\n");
  }
}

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

type FixtureEvent = {
  readonly args?: readonly string[];
  readonly method?: string;
  readonly _meta?: {
    readonly antigravity?: { readonly systemPrompt?: { readonly append?: string } };
  };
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

const makePaths = Effect.fn("test.neonPerfPaths")(function* () {
  const disk = yield* FileSystem.FileSystem;
  const root = yield* disk.makeTempDirectoryScoped({ prefix: "nfopt-" });
  const exe = NodePath.join(root, "hook.exe");
  const state = NodePath.join(root, "state");
  const policyFile = NodePath.join(root, "policy.json");
  const home = NodePath.join(root, "user");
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
  put(policyFile, livePolicy);

  const events = () =>
    read(run)
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as FixtureEvent);

  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: home, HOME: home };
  env.ORCHESTRATION_BRIDGE_POLICY = policyFile;

  return {
    root,
    exe,
    state,
    policyFile,
    binaryPath,
    home,
    env,
    clearEvents: () => put(run),
    mode: (name: string) => put(NodePath.join(root, "mode"), name),
    spawns: () => events().filter((e) => e.args),
    opens: () => events().filter((e) => /^session\/(new|resume|load|fork)$/.test(e.method ?? "")),
  };
});

type Paths = Effect.Success<ReturnType<typeof makePaths>>;

function makeLayers(p: Paths) {
  const db = Sqlite.layerMemory;
  const settings = ServerSettings.layerTest({
    agentFeedback: { mode: "auto" },
    providerInstances: {
      [instanceId]: {
        driver,
        environment: ["HOME", "USERPROFILE"].map((name) => ({
          name,
          value: p.home,
          sensitive: false,
        })),
        config: { enabled: true, binaryPath: p.binaryPath },
      },
    },
  });
  const node = Layer.merge(NodeServices.layer, PlatformCrypto.layer);
  const projections = ProjectionStore.layer.pipe(
    Layer.provide(Layer.merge(db, PlatformCrypto.layer)),
  );
  const base = ServerConfig.layerTest(p.root, { prefix: "nfopt-config-" }).pipe(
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
        projections,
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
    { name: "nfopt" },
    Registry.layerFromAdaptersEffect(Effect.map(Driver, (d) => [d.orchestrationAdapter])).pipe(
      Layer.provide(driverLayer),
    ),
    { databaseLayer: db, runEffectWorker: false },
  );
  return Layer.merge(runtime, driverLayer).pipe(
    Layer.provideMerge(services),
    Layer.provide(Layer.succeed(HostProcess.Environment, p.env)),
  );
}

const makeHarness = Effect.fn("test.neonPerfHarness")(function* (p: Paths) {
  const worker = yield* Worker.OrchestrationEffectWorkerV2;
  const manager = yield* Sessions.ProviderSessionManagerV2;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const config = yield* ServerConfig.ServerConfig;
  const projectionStore = yield* ProjectionStore.ProjectionStoreV2;
  const profile = (yield* resolveAntigravityInstanceDirectories(config.stateDir, instanceId))
    .profile;

  let next = 0;
  const serial = () => String(++next);
  const command = () => CommandId.make("nfopt-" + serial());

  const setTags = Effect.fn("test.neonPerfTags")(function* (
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

  const dispatch = (threadId: ThreadId, text = "Hello") =>
    orchestrator.dispatch({
      type: "message.dispatch",
      commandId: command(),
      threadId,
      messageId: MessageId.make("msg-" + serial()),
      createdBy: "user",
      creationSource: "web",
      text,
      attachments: [],
      modelSelection,
      dispatchMode: { type: "start_immediately" },
    });

  const settle = Effect.fn("test.neonPerfSettle")(function* (threadId: ThreadId) {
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

  const fork = Effect.fn("test.neonPerfFork")(function* (sourceThreadId: ThreadId) {
    const targetThreadId = ThreadId.make("mcp:neon-" + serial());
    yield* orchestrator.dispatch({
      type: "thread.fork",
      commandId: command(),
      sourceThreadId,
      targetThreadId,
      sourcePoint: { type: "latest_stable" },
      sideChat: false,
      createdBy: "user",
      creationSource: "web",
    });
    put(NodePath.join(p.state, hash(targetThreadId) + ".json"), "{}");
    return targetThreadId;
  });

  const create = Effect.fn("test.neonPerfThread")(function* (role: string | null = optimizer) {
    const id = serial();
    const threadId = ThreadId.make("mcp:neon-" + id);
    const cwd = NodePath.join(p.root, "lane-" + id);
    const extra = NodePath.join(p.root, "other-" + id);
    const hook = NodePath.join(cwd, ".agents/hooks.json");
    const prefix = NodePath.join(cwd, ".orchestration/prefix.md");
    const stateFile = NodePath.join(p.state, hash(threadId) + ".json");
    put(hook, hooks(role ?? optimizer, p.exe, p.state));
    put(prefix, prefix120k);
    put(stateFile, "{}");
    NodeFS.mkdirSync(extra, { recursive: true });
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
      title: "Perf",
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: cwd,
    });
    if (role !== null) {
      yield* setTags(threadId, ["orchestration", tag(role)], true);
    }
    const appThread = (yield* orchestrator.getThreadProjection(threadId)).thread;
    const open = Effect.fn("test.neonPerfOpen")(function* () {
      const providerSessionId = ProviderSessionId.make("nfopt-session-" + serial());
      const session = yield* manager.open({ ...input, providerSessionId });
      const providerThread = yield* session.ensureThread(input);
      const interruptForRestart = Effect.fn("test.neonPerfInterrupt")(function* (
        target: OrchestrationV2ProviderThread = providerThread,
      ) {
        p.mode("interrupt");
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
            text: "Interrupt me",
            attachments: [],
          },
        });
        const started = yield* sub.events.pipe(
          Stream.filter(
            (e) => e.type === "turn_item.updated" && e.turnItem.type === "assistant_message",
          ),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        );
        const gone = yield* session.subscribeEvents!;
        yield* session
          .interruptTurn({
            providerThread: target,
            providerTurnId:
              started.type === "turn_item.updated"
                ? started.turnItem.providerTurnId!
                : expect.fail("missing assistant item"),
            requestRuntimeRestart: true,
          })
          .pipe(Effect.result);
        yield* gone.events.pipe(
          Stream.filter(
            (e) =>
              e.type === "provider_session.updated" && e.providerSession.startupPhase === "launch",
          ),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        );
        yield* gone.close;
        yield* sub.close;
      });
      return {
        session,
        providerThread,
        providerSessionId,
        interruptForRestart,
        close: manager.close(providerSessionId),
      };
    });
    return { threadId, cwd, extra, input, open };
  });

  return {
    ...p,
    profile,
    worker,
    manager,
    orchestrator,
    projectionStore,
    create,
    fork,
    setTags,
    dispatch,
    settle,
  };
});

function runScenario<A, E>(
  run: (h: Effect.Success<ReturnType<typeof makeHarness>>) => Effect.Effect<A, E, Scope.Scope>,
) {
  return Effect.gen(function* () {
    const p = yield* makePaths();
    return yield* makeHarness(p).pipe(Effect.flatMap(run), Effect.provide(makeLayers(p)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));
}

function runFirstRoleOpen(caseName: string, fixtureMode: "normal" | "retry") {
  return runScenario(
    Effect.fnUntraced(function* (h) {
      const lanes = [];
      for (let i = 0; i <= sampleCount; i++) {
        lanes.push(yield* h.create(optimizer));
      }
      const samples: number[] = [];
      for (let i = 0; i < lanes.length; i++) {
        const lane = lanes[i]!;
        h.mode(fixtureMode);
        h.clearEvents();
        const t0 = nowMs();
        const opened = yield* lane.open();
        const elapsed = nowMs() - t0;
        expect(h.spawns()).toHaveLength(1);
        expect(h.opens().map((e) => e.method)).toEqual(["session/new"]);
        expect(h.opens()[0]?._meta?.antigravity?.systemPrompt?.append).toBe(prefix120k);
        yield* opened.close;
        if (i > 0) samples.push(elapsed);
      }
      const summary = summarize(caseName, samples);
      recordResult(summary);
      expect(summary.samples).toBe(sampleCount);
    }),
  );
}

function runRestartPlusResume(caseName: string, fixtureMode: "normal" | "retry") {
  return runScenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create(optimizer);
      h.mode("normal");
      const opened = yield* lane.open();
      const samples: number[] = [];
      for (let i = 0; i <= sampleCount; i++) {
        yield* opened.interruptForRestart();
        yield* h.manager.forgetLoadedProviderThread({
          providerSessionId: opened.providerSessionId,
          threadId: lane.threadId,
          providerThread: opened.providerThread,
          modelSelection,
          runtimePolicy: lane.input.runtimePolicy,
        });
        h.mode(fixtureMode);
        h.clearEvents();
        const t0 = nowMs();
        yield* opened.session.resumeThread({
          providerThread: opened.providerThread,
          modelSelection,
          runtimePolicy: lane.input.runtimePolicy,
        });
        const elapsed = nowMs() - t0;
        expect(h.spawns()).toHaveLength(1);
        expect(h.opens().map((e) => e.method)).toEqual(["session/new", "session/resume"]);
        expect(h.opens().map((e) => e._meta?.antigravity?.systemPrompt?.append)).toEqual([
          prefix120k,
          prefix120k,
        ]);
        if (i > 0) samples.push(elapsed);
      }
      yield* opened.close;
      const summary = summarize(caseName, samples);
      recordResult(summary);
      expect(summary.samples).toBe(sampleCount);
    }),
  );
}

it.live("perf: first role open (normal)", () => runFirstRoleOpen("first-role-open", "normal"));

it.live("perf: first role open (metadata retry)", () =>
  runFirstRoleOpen("first-role-open-retry", "retry"),
);

it.live("perf: restart plus resume (normal)", () =>
  runRestartPlusResume("restart-plus-resume", "normal"),
);

it.live("perf: restart plus resume (metadata retry)", () =>
  runRestartPlusResume("restart-plus-resume-retry", "retry"),
);

it.live("perf: fork-consuming turn start (role refused, two findThread reads)", () =>
  runScenario(
    Effect.fnUntraced(function* (h) {
      const source = yield* h.create(null);
      yield* h.dispatch(source.threadId, "Parent history");
      const settled = yield* h.settle(source.threadId);
      expect(settled.runs[0]?.status).toBe("completed");
      const sourceSid = settled.providerThreads[0]?.providerSessionId;
      if (sourceSid) yield* h.manager.close(sourceSid);

      const samples: number[] = [];
      for (let i = 0; i <= sampleCount; i++) {
        const target = yield* h.fork(source.threadId);
        yield* h.setTags(target, ["orchestration", tag(optimizer)], true);
        yield* h.dispatch(target, "Fork prompt");
        const t0 = nowMs();
        yield* h.worker.drain();
        const elapsed = nowMs() - t0;
        const proj = yield* h.orchestrator.getThreadProjection(target);
        expect(proj.runs[0]?.status).toBe("failed");
        expect(
          proj.turnItems.flatMap((item) => (item.type === "error" ? [item.failure.message] : [])),
        ).toEqual(["Orchestration launch check: fork refused"]);
        if (i > 0) samples.push(elapsed);
      }
      const summary = summarize("fork-turn-start-refused", samples);
      recordResult(summary);
      expect(summary.samples).toBe(sampleCount);
    }),
  ),
);

it.live("perf: fork-consuming turn start (unmanaged native)", () =>
  runScenario(
    Effect.fnUntraced(function* (h) {
      const source = yield* h.create(null);
      yield* h.dispatch(source.threadId, "Parent history");
      const settled = yield* h.settle(source.threadId);
      expect(settled.runs[0]?.status).toBe("completed");
      const sourceSid = settled.providerThreads[0]?.providerSessionId;
      if (sourceSid) yield* h.manager.close(sourceSid);

      const samples: number[] = [];
      for (let i = 0; i <= sampleCount; i++) {
        const target = yield* h.fork(source.threadId);
        yield* h.dispatch(target, "Fork prompt");
        h.clearEvents();
        const t0 = nowMs();
        const proj = yield* h.settle(target);
        const elapsed = nowMs() - t0;
        expect(proj.runs[0]?.status).toBe("completed");
        expect(h.opens().map((e) => e.method)).toEqual(["session/new", "session/fork"]);
        const targetSid = proj.providerThreads[0]?.providerSessionId;
        if (targetSid) yield* h.manager.close(targetSid);
        if (i > 0) samples.push(elapsed);
      }
      const summary = summarize("fork-turn-start-unmanaged", samples);
      recordResult(summary);
      expect(summary.samples).toBe(sampleCount);
    }),
  ),
);

it.live("perf: bridge activation and 60ms delayed metadata verify", () =>
  runScenario(
    Effect.fnUntraced(function* (h) {
      const lane = yield* h.create(optimizer);
      const neon = yield* Neon.instance(h.profile, Option.some(h.projectionStore), () => true);
      const agentUri = NodeURL.pathToFileURL(
        NodePath.join(h.profile, "config", "agents", "orchestration-" + optimizer + ".md"),
      ).href;
      const tools = ["read_file", "write_file", "edit_file", "update_steps", "search_web"].map(
        (name) => ({ name }),
      );

      let delayMs = 0;
      let readyAt = 0;
      const server = NodeHttp.createServer((req, res) => {
        req.resume();
        req.on("end", () => {
          if (delayMs > 0 && nowMs() < readyAt) {
            res.writeHead(404).end();
            return;
          }
          res.end(
            JSON.stringify({
              metadata: {
                agentScript: {
                  name: "orchestration-" + optimizer,
                  config: {
                    agentConfig: {
                      mixinConfig: { tools },
                      customizationDiscovery: { agentPath: agentUri },
                    },
                  },
                },
              },
            }),
          );
        });
      });
      yield* Effect.acquireRelease(
        Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              server.listen(0, "127.0.0.1", resolve);
            }),
        ),
        () =>
          Effect.sync(() => {
            server.closeAllConnections();
            server.close();
          }),
      );
      const port = (server.address() as { readonly port: number }).port;
      const logLine = (msg: string) => "I1212 00:00:00.000000 123 sh.go:1] " + msg + "\r\n";
      const logDir = NodePath.join(h.root, "bridge-logs");
      NodeFS.mkdirSync(logDir, { recursive: true });
      const immediateLog = NodePath.join(logDir, "immediate.log");
      const delayedLog = NodePath.join(logDir, "delayed.log");
      NodeFS.writeFileSync(
        immediateLog,
        logLine("Language server listening on random port at " + port + " for HTTP") +
          logLine("ACP Request received: session/new") +
          logLine("Created conversation sid-immediate"),
      );
      NodeFS.writeFileSync(
        delayedLog,
        logLine("Language server listening on random port at " + port + " for HTTP") +
          logLine("ACP Request received: session/new") +
          logLine("Created conversation sid-delayed"),
      );

      const runBridgeOpen = (metaDelayMs: number) =>
        Effect.gen(function* () {
          const logFile = metaDelayMs === 0 ? immediateLog : delayedLog;
          const sessionId = metaDelayMs === 0 ? "sid-immediate" : "sid-delayed";
          const activation = yield* neon
            .spawn({
              cwd: lane.cwd,
              profileMcpLogFile: logFile,
              extraRoots: [lane.extra],
            })
            .pipe(Effect.provideService(AgentScopeThreadId, lane.threadId));
          yield* Neon.isolatedProfile(h.profile, neon.profileEnvironment(h.env));
          const guarded = Neon.guardClient(Neon.bind(activation))({
            agent: {
              initialize: () =>
                Effect.succeed({
                  protocolVersion: 1,
                  agentInfo: { name: "Antigravity ACP Server", version: "1.5.29" },
                }),
              createSession: (request: { readonly _meta?: unknown }) =>
                Effect.sync(() => {
                  expect(
                    (
                      request._meta as
                        | { antigravity?: { systemPrompt?: { append?: string } } }
                        | undefined
                    )?.antigravity?.systemPrompt?.append,
                  ).toBe(prefix120k);
                  delayMs = metaDelayMs;
                  readyAt = nowMs() + metaDelayMs;
                  return { sessionId };
                }),
            },
          } as never);
          yield* guarded.agent.initialize({ protocolVersion: 1 } as never);
          yield* guarded.agent.createSession({
            cwd: lane.cwd,
            additionalDirectories: [lane.extra],
            mcpServers: [],
          } as never);
        });

      const immediateSamples: number[] = [];
      for (let i = 0; i <= sampleCount; i++) {
        const t0 = nowMs();
        yield* runBridgeOpen(0);
        const elapsed = nowMs() - t0;
        if (i > 0) immediateSamples.push(elapsed);
      }
      const immediateSummary = summarize("bridge-first-open-immediate", immediateSamples);
      recordResult(immediateSummary);
      expect(immediateSummary.samples).toBe(sampleCount);

      const delayedSamples: number[] = [];
      for (let i = 0; i <= sampleCount; i++) {
        const t0 = nowMs();
        yield* runBridgeOpen(60);
        const elapsed = nowMs() - t0;
        if (i > 0) delayedSamples.push(elapsed);
      }
      const delayedSummary = summarize("bridge-first-open-60ms-metadata", delayedSamples);
      recordResult(delayedSummary);
      expect(delayedSummary.samples).toBe(sampleCount);
    }),
  ),
);
