// @effect-diagnostics nodeBuiltinImport:off -- Unit tests for Neon optimization invariants use node fs, path, crypto, http, and url directly.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as PlatformCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import { AgentScopeThreadId } from "@t3tools/shared/AgentScope";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { AcpRequestError } from "../../effect-acp/src/errors.ts";
import * as Neon from "./neon.ts";
import { verify } from "./neonEvidence.ts";
import { agentFile, checkLaunch, checkProfile, hookBytes } from "./neonFiles.ts";
import * as Policy from "./policy.ts";
import { Refusal } from "./refusal.ts";

const example = NodeFS.readFileSync(new URL("./testdata/neon.txt", import.meta.url), "utf8");
const hash = (value: string) => NodeCrypto.createHash("sha256").update(value).digest("hex");
function put(file: string, data: string | Buffer = "") {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, data);
}
const logLine = (msg: string) => "I1212 00:00:00.000000 123 sh.go:1] " + msg + "\r\n";

const runChecked = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new Refusal({ message: Neon.reason(cause) ?? String(cause) }),
  });

const makeFixture = Effect.fn("test.neonOptFixture")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "nfopt-unit-" });
  const profile = NodePath.join(root, "profile");
  const cwd = NodePath.join(root, "cwd");
  const extra1 = NodePath.join(root, "extra1");
  const extra2 = NodePath.join(root, "extra2");
  const state = NodePath.join(root, "state");
  const exe = NodePath.join(root, "hook.exe");
  const policyFile = NodePath.join(root, "policy.json");
  const threadId = ThreadId.make("mcp:opt-1");
  for (const dir of [profile, cwd, extra1, extra2, state]) {
    NodeFS.mkdirSync(dir, { recursive: true });
  }
  put(exe);
  put(NodePath.join(state, hash(threadId) + ".json"), "{}");
  const livePolicy = example
    .replace(
      "D:\\\\b3b-example\\\\bin\\\\orchestration-lane-hook-0123456.exe",
      exe.replaceAll("\\", "\\\\"),
    )
    .replace("D:\\\\b3b-example\\\\lane-state", state.replaceAll("\\", "\\\\"));
  put(policyFile, livePolicy);

  const policy = yield* Effect.service(Policy.OrchestrationBridgePolicy).pipe(
    Effect.provide(Policy.layer),
    Effect.provideService(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: policyFile }),
  );
  if (policy.policyState._tag !== "loaded") return yield* Effect.die("policy did not load");
  const spec = policy.policyState.agents!.get("optimizer")!;
  put(NodePath.join(cwd, ".agents/hooks.json"), hookBytes(spec));
  put(NodePath.join(cwd, ".orchestration/prefix.md"), "first\n");

  const agentUri = NodeURL.pathToFileURL(agentFile(profile, spec.slug)).href;
  const tools = spec.tools.map((name) => ({ name }));
  let httpMode: "ok" | "retry-3" | "delayed-fallback" = "ok";
  let httpAttempts = 0;
  let activeLog = "";
  const server = NodeHttp.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      httpAttempts++;
      if (httpMode === "retry-3" && httpAttempts <= 3) {
        res.writeHead(404).end();
        return;
      }
      if (httpMode === "delayed-fallback" && httpAttempts === 1) {
        NodeFS.appendFileSync(
          activeLog,
          logLine('Agent "orchestration-optimizer" not found, falling back to default'),
        );
        res.writeHead(404).end();
        return;
      }
      res.end(
        JSON.stringify({
          metadata: {
            agentScript: {
              name: "orchestration-" + spec.slug,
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

  return {
    root,
    profile,
    cwd,
    extra1,
    extra2,
    exe,
    state,
    policyFile,
    threadId,
    spec,
    policy,
    port,
    setHttp: (mode: "ok" | "retry-3" | "delayed-fallback", log = "") => {
      httpMode = mode;
      httpAttempts = 0;
      activeLog = log;
    },
    getHttpAttempts: () => httpAttempts,
  };
});

const nodeLayer = Layer.merge(NodeServices.layer, PlatformCrypto.layer);

it.live(
  "neonOpt: initial pre-spawn check is single-use, invalidated on auth-retry, and rejects unseen roots",
  () =>
    Effect.gen(function* () {
      const f = yield* makeFixture();
      const projection = {
        findThread: () =>
          Effect.succeed({
            tags: ["orchestration", "orchestration-role:optimizer"],
            deletedAt: null,
          }),
        getThreadShell: () =>
          Effect.succeed({
            tags: ["orchestration", "orchestration-role:optimizer"],
            deletedAt: null,
          }),
      };
      const neon = yield* Neon.instance(f.profile, Option.some(projection), () => true).pipe(
        Effect.provideService(Policy.OrchestrationBridgePolicy, f.policy),
        Effect.provideService(HostProcess.Environment, {
          ORCHESTRATION_BRIDGE_POLICY: f.policyFile,
        }),
      );

      // 1) First open reuses pre-spawn prefix; second open on the same client rechecks fresh.
      const log1 = NodePath.join(f.root, "log1.log");
      const act1 = yield* neon
        .spawn({ cwd: f.cwd, profileMcpLogFile: log1, extraRoots: [f.extra1] })
        .pipe(Effect.provideService(AgentScopeThreadId, f.threadId));
      const seenAppends: Array<string | undefined> = [];
      let openCount = 0;
      const client1 = Neon.guardClient(Neon.bind(act1))({
        agent: {
          createSession: (req: {
            readonly _meta?: { antigravity?: { systemPrompt?: { append?: string } } };
          }) =>
            Effect.sync(() => {
              openCount++;
              seenAppends.push(req._meta?.antigravity?.systemPrompt?.append);
              const sid = "s-" + openCount;
              NodeFS.appendFileSync(
                log1,
                (openCount === 1
                  ? logLine("Language server listening on random port at " + f.port + " for HTTP")
                  : "") +
                  logLine("ACP Request received: session/new") +
                  logLine("Created conversation " + sid),
              );
              return { sessionId: sid };
            }),
          resumeSession: (req: {
            readonly sessionId: string;
            readonly _meta?: { antigravity?: { systemPrompt?: { append?: string } } };
          }) =>
            Effect.sync(() => {
              seenAppends.push(req._meta?.antigravity?.systemPrompt?.append);
              NodeFS.appendFileSync(log1, logLine("ACP Request received: session/resume"));
              return {};
            }),
        },
      } as never);
      yield* client1.agent.createSession({
        cwd: f.cwd,
        additionalDirectories: [f.extra1],
        mcpServers: [],
      } as never);
      expect(seenAppends).toEqual(["first\n"]);

      put(NodePath.join(f.cwd, ".orchestration/prefix.md"), "updated\n");
      yield* client1.agent.resumeSession({
        sessionId: "s-1",
        cwd: f.cwd,
        additionalDirectories: [f.extra1],
        mcpServers: [],
      } as never);
      expect(seenAppends).toEqual(["first\n", "updated\n"]);

      // 2) Auth-retry invalidates pre-spawn check so retry sees newly planted forbidden file.
      const log2 = NodePath.join(f.root, "log2.log");
      const act2 = yield* neon
        .spawn({ cwd: f.cwd, profileMcpLogFile: log2, extraRoots: [f.extra1] })
        .pipe(Effect.provideService(AgentScopeThreadId, f.threadId));
      let failedOnce = false;
      const client2 = Neon.guardClient(Neon.bind(act2))({
        agent: {
          createSession: () => {
            if (!failedOnce) {
              failedOnce = true;
              return Effect.fail(
                new AcpRequestError({ code: -32000, errorMessage: "Auth required" }),
              );
            }
            return Effect.succeed({ sessionId: "unreachable" });
          },
        },
      } as never);
      const firstTry = yield* Effect.result(
        client2.agent.createSession({
          cwd: f.cwd,
          additionalDirectories: [f.extra1],
          mcpServers: [],
        } as never),
      );
      expect(firstTry._tag).toBe("Failure");
      const planted = NodePath.join(f.extra1, "AGENTS.md");
      put(planted, "dirty");
      const retryTry = yield* Effect.result(
        client2.agent.createSession({
          cwd: f.cwd,
          additionalDirectories: [f.extra1],
          mcpServers: [],
        } as never),
      );
      expect(retryTry._tag).toBe("Failure");
      if (retryTry._tag === "Failure") {
        expect(Neon.reason(retryTry.failure)).toBe(
          "Orchestration launch check: refused: extra1:AGENTS.md",
        );
      }
      NodeFS.unlinkSync(planted);

      // 3) Request carrying an unseen extra root cannot reuse pre-spawn check.
      const log3 = NodePath.join(f.root, "log3.log");
      const act3 = yield* neon
        .spawn({ cwd: f.cwd, profileMcpLogFile: log3, extraRoots: [f.extra1] })
        .pipe(Effect.provideService(AgentScopeThreadId, f.threadId));
      put(NodePath.join(f.extra2, "GEMINI.md"), "dirty");
      const client3 = Neon.guardClient(Neon.bind(act3))({
        agent: { createSession: () => Effect.succeed({ sessionId: "unreachable" }) },
      } as never);
      const unseen = yield* Effect.result(
        client3.agent.createSession({
          cwd: f.cwd,
          additionalDirectories: [f.extra1, f.extra2],
          mcpServers: [],
        } as never),
      );
      expect(unseen._tag).toBe("Failure");
      if (unseen._tag === "Failure") {
        expect(Neon.reason(unseen.failure)).toBe(
          "Orchestration launch check: refused: extra2:GEMINI.md",
        );
      }
    }).pipe(Effect.scoped, Effect.provide(nodeLayer)),
);

it.live(
  "neonOpt: parallel checkLaunch preserves error precedence and concurrent mcp_config creation",
  () =>
    Effect.gen(function* () {
      const f = yield* makeFixture();

      // Concurrent checkProfile on a fresh profile creates empty mcp_config.json cleanly.
      yield* Effect.promise(() =>
        Promise.all([checkProfile(f.profile), checkProfile(f.profile), checkProfile(f.profile)]),
      );
      expect(NodeFS.readFileSync(NodePath.join(f.profile, "config/mcp_config.json"), "utf8")).toBe(
        '{"mcpServers": {}}',
      );

      // Precedence 1: writeAgent failure beats prefix unreadable and does not create mcp_config.json.
      const freshProfile = NodePath.join(f.root, "fresh-profile");
      NodeFS.mkdirSync(agentFile(freshProfile, f.spec.slug), { recursive: true });
      put(NodePath.join(f.cwd, ".orchestration/prefix.md"), Buffer.from([0xc3, 0x28]));
      put(NodePath.join(f.cwd, "GEMINI.md"), "dirty");
      const err1 = yield* Effect.result(
        runChecked(() => checkLaunch(freshProfile, f.cwd, [f.extra1], f.threadId, f.spec)),
      );
      expect(err1._tag).toBe("Failure");
      if (err1._tag === "Failure") {
        expect(Neon.reason(err1.failure)).toBe(
          "Orchestration launch check: agent file not written",
        );
      }
      expect(NodeFS.existsSync(NodePath.join(freshProfile, "config/mcp_config.json"))).toBe(false);

      // Precedence 2: prefix unreadable beats sorted findings aggregate after profile check runs.
      const err2 = yield* Effect.result(
        runChecked(() => checkLaunch(f.profile, f.cwd, [f.extra1], f.threadId, f.spec)),
      );
      expect(err2._tag).toBe("Failure");
      if (err2._tag === "Failure") {
        expect(Neon.reason(err2.failure)).toBe("Orchestration launch check: prefix unreadable");
      }

      // Precedence 3: sorted aggregate across cwd, extra1, profile, and missing session file.
      put(NodePath.join(f.cwd, ".orchestration/prefix.md"), "ok\n");
      put(NodePath.join(f.extra1, "AGENTS.md"), "dirty");
      put(NodePath.join(f.profile, "AGENTS.md"), "dirty");
      NodeFS.unlinkSync(NodePath.join(f.state, hash(f.threadId) + ".json"));
      const err3 = yield* Effect.result(
        runChecked(() => checkLaunch(f.profile, f.cwd, [f.extra1], f.threadId, f.spec)),
      );
      expect(err3._tag).toBe("Failure");
      if (err3._tag === "Failure") {
        expect(Neon.reason(err3.failure)).toBe(
          "Orchestration launch check: refused: cwd:GEMINI.md, extra1:AGENTS.md, profile:AGENTS.md, session file (missing)",
        );
      }
    }).pipe(Effect.scoped, Effect.provide(nodeLayer)),
);

it.live("neonOpt: stepped verify backoff handles retries and K2 delayed resume fallback", () =>
  Effect.gen(function* () {
    const f = yield* makeFixture();
    const log = NodePath.join(f.root, "ev.log");
    put(
      log,
      logLine("Language server listening on random port at " + f.port + " for HTTP") +
        logLine("ACP Request received: session/new") +
        logLine("Created conversation sid-retry"),
    );
    f.setHttp("retry-3", log);
    yield* Effect.promise(() =>
      verify(
        log,
        f.profile,
        f.spec,
        { method: "new", sequence: 1, sessionId: "sid-retry" },
        new AbortController().signal,
      ),
    );
    expect(f.getHttpAttempts()).toBe(4);

    // K2: fallback appended during poll 1's 404 refuses on poll 2 even though HTTP would return 200.
    const log2 = NodePath.join(f.root, "ev-resume.log");
    put(
      log2,
      logLine("Language server listening on random port at " + f.port + " for HTTP") +
        logLine("ACP Request received: session/resume"),
    );
    f.setHttp("delayed-fallback", log2);
    const res = yield* Effect.result(
      runChecked(() =>
        verify(
          log2,
          f.profile,
          f.spec,
          { method: "resume", sequence: 1, sessionId: "sid-resume" },
          new AbortController().signal,
        ),
      ),
    );
    expect(res._tag).toBe("Failure");
    if (res._tag === "Failure") {
      expect(Neon.reason(res.failure)).toBe("Orchestration agent check: agent not applied");
    }
    expect(f.getHttpAttempts()).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(nodeLayer)),
);
