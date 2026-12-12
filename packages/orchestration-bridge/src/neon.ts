import {
  ThreadId,
  ProviderSetupError,
  TextGenerationError,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { AgentScopeThreadId } from "@t3tools/shared/AgentScope";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { AcpClient } from "../../effect-acp/src/client.ts";
import { AcpRequestError, type AcpError } from "../../effect-acp/src/errors.ts";
import { ORCHESTRATION_POLICY_ENV } from "./constants.ts";
import { agentError, verify } from "./neonEvidence.ts";
import { isRefusal, Refusal, reason } from "./refusal.ts";
import { checkLaunch, checkProfile, prepareLog, writeAgent } from "./neonFiles.ts";
import {
  evaluateThreadToolPolicy,
  OrchestrationBridgePolicy,
  policyPath,
  roleSlug,
  type AgentSpec,
  type PolicyLoadState,
} from "./policy.ts";

type Projection = {
  readonly getThreadShell: (id: ThreadId) => Effect.Effect<
    {
      readonly tags?: readonly string[] | undefined;
      readonly deletedAt: unknown;
    } | null,
    { readonly _tag: string }
  >;
};

function rejection(error: unknown) {
  const reason = isRefusal(error)
    ? error
    : new Refusal({ message: "Orchestration launch check: thread lookup failed" });
  // No RPC method: this is a local decision, never an ACP load/resume error.
  return new AcpRequestError({ code: -32600, errorMessage: reason.message, cause: reason });
}

const launchFailure = (reason: string) =>
  rejection(new Refusal({ message: "Orchestration launch check: " + reason }));

export function retryable(error: unknown) {
  return reason(error) === undefined;
}

function checked<A>(run: (signal: AbortSignal) => Promise<A>) {
  return Effect.tryPromise({ try: run, catch: rejection });
}

export { reason };
export function setupFailure<E>(instanceId: ProviderInstanceId) {
  return (cause: E) => {
    const detail = reason(cause);
    return detail
      ? new ProviderSetupError({ instanceId, operation: "start", detail, cause })
      : cause;
  };
}
const isolation = Symbol("orchestration-bridge isolated profile");
const policyContext = Effect.gen(function* () {
  const policy = yield* Effect.serviceOption(OrchestrationBridgePolicy);
  const state: PolicyLoadState = Option.isSome(policy)
    ? policy.value.policyState
    : { _tag: "unset" };
  const isolate = state._tag !== "unset" || !!policyPath(yield* HostProcess.Environment);
  return { state, isolate };
});

export function isolateUsage(environment: NodeJS.ProcessEnv) {
  return Effect.map(policyContext, ({ isolate }) => isolate || !!policyPath(environment));
}

export const isolatedProfile = Effect.fn("OrchestrationBridge.isolatedProfile")(function* (
  profile: string,
  environment: NodeJS.ProcessEnv | undefined,
) {
  const isolated = !!environment && (isolation in environment || !!policyPath(environment));
  if (isolated) yield* checked(() => checkProfile(profile));
  return isolated;
});

const reasons = {
  policy_unset: "policy unset",
  policy_missing: "policy missing",
  policy_invalid: "policy invalid",
  missing_role_tag: "missing role tag",
  multiple_role_tags: "multiple role tags",
  unreadable_thread_tags: "thread lookup failed",
};

export const instance = Effect.fn("OrchestrationBridge.neonInstance")(function* (
  profile: string,
  projection: Option.Option<Projection>,
  supportsAppend: (result: Effect.Success<ReturnType<Agent["initialize"]>>) => boolean,
) {
  const { state, isolate } = yield* policyContext;
  if (state._tag === "loaded") {
    for (const spec of state.agents?.values() ?? []) {
      yield* checked(() => writeAgent(profile, spec)).pipe(
        Effect.catch(() => Effect.logWarning("Orchestration launch check: agent file not written")),
      );
    }
  }

  const classify = Effect.fn("OrchestrationBridge.classify")(function* (
    id: string | null | undefined,
  ) {
    if (!id) return yield* launchFailure("thread not found");
    if (Option.isNone(projection)) return yield* launchFailure("thread lookup failed");
    const shell = yield* projection.value
      .getThreadShell(ThreadId.make(id))
      .pipe(Effect.catchCause(() => Effect.fail(launchFailure("thread lookup failed"))));
    if (!shell || shell.deletedAt !== null) return yield* launchFailure("thread not found");
    const decision = evaluateThreadToolPolicy(state, shell.tags ?? []);
    if (decision.kind === "unmanaged") return undefined;
    const slug = decision.role ?? "";
    const shown = roleSlug.test(slug) ? slug : "<invalid>";
    if (decision.kind === "deny_all")
      return yield* launchFailure(
        decision.reason === "unknown_role" ? "unknown role " + shown : reasons[decision.reason],
      );
    const spec = state._tag === "loaded" ? state.agents?.get(slug) : undefined;
    if (!spec) return yield* launchFailure("no Antigravity agent for role " + shown);
    return spec;
  });

  const spawn = Effect.fn("OrchestrationBridge.spawn")(function* (input: {
    readonly cwd: string;
    readonly profileMcpLogFile?: string;
    readonly extraRoots?: readonly string[];
    readonly additionalDirectories?: readonly string[];
  }) {
    const log = input.profileMcpLogFile;
    // Only the conversation adapter allocates a per-spawn log. A missing thread on
    // that route must not turn a conversation into a helper.
    if (log === undefined) return undefined;
    const thread = yield* AgentScopeThreadId;
    const spec = yield* classify(thread);
    const check = (role: AgentSpec, roots: readonly string[]) =>
      checked(() => checkLaunch(profile, input.cwd, roots, thread!, role));
    if (spec) {
      yield* check(spec, [...(input.additionalDirectories ?? []), ...(input.extraRoots ?? [])]);
      yield* checked(() => prepareLog(log));
    }
    return { spec, profile, thread, log, check, classify, supportsAppend };
  });
  return {
    spawn,
    skillHome: (userHome: string, runtimeTemp: string) => (isolate ? runtimeTemp : userHome),
    profileEnvironment: (env: NodeJS.ProcessEnv) =>
      isolate ? { ...env, [ORCHESTRATION_POLICY_ENV]: "", [isolation]: true } : env,
  };
});

type Spawn = Effect.Success<ReturnType<typeof instance>>["spawn"];
type Activation = NonNullable<Effect.Success<ReturnType<Spawn>>>;
const activation = Symbol("orchestration-bridge activation");
function binding(value: object): Activation | undefined {
  return (value as { [activation]?: Activation })[activation];
}
export function bind(current: Activation | undefined) {
  return current ? { [activation]: current } : {};
}

export function runtimeOptions<S extends { readonly args: readonly string[] }>(
  current: Activation | undefined,
  spawn: S,
) {
  if (!current?.spec) return { ...bind(current), spawn };
  return {
    ...bind(current),
    spawn: {
      ...spawn,
      args: [
        ...spawn.args,
        "--log-file",
        current.log,
        "--agent",
        "orchestration-" + current.spec.slug,
      ],
    },
  };
}

export function includeRuntimeBlock(instructions: string) {
  // A role with no workspace facts must not send an empty ACP text block.
  return instructions.length !== 0;
}
export function roleRuntime(runtime: object) {
  return binding(runtime)?.spec !== undefined;
}

export const mustReplace = Effect.fn("OrchestrationBridge.mustReplace")(function* (
  runtime: object,
  thread: string | null,
) {
  const current = binding(runtime);
  if (!current) return false;
  const next = yield* current.classify(thread);
  return current.thread !== thread || current.spec?.slug !== next?.slug;
});

export const checkFork = Effect.fn("OrchestrationBridge.checkFork")(function* (
  runtime: object,
  source: string | null,
  target: string | null,
) {
  const current = binding(runtime);
  if (!current) return;
  if (current.spec || (yield* current.classify(source)) || (yield* current.classify(target)))
    return yield* launchFailure("fork refused");
});

// The adapter can replace its ACP runtime while the managed session stays alive.
const forkRuntime = Symbol("orchestration-bridge fork runtime");
export function bindFork(runtime: () => object) {
  return binding(runtime()) ? { [forkRuntime]: runtime } : {};
}

export const allowPortableFork = Effect.fn("OrchestrationBridge.allowPortableFork")(function* <E>(
  session: object,
  source: ThreadId,
  target: ThreadId,
  settle: (failure: { signal: string; title: string; error: Error }) => Effect.Effect<void, E>,
) {
  const runtime = (session as { [forkRuntime]?: () => object })[forkRuntime];
  if (!runtime) return true;
  const result = yield* Effect.result(checkFork(runtime(), source, target));
  if (result._tag === "Success") return true;
  yield* settle({
    signal: "provider-thread-load-failure",
    title: "Provider turn failed to start",
    error: result.failure,
  });
  return false;
});

type Client = AcpClient["Service"];
type Agent = Client["agent"];

export function guardClient(options: object) {
  return (client: Client): Client => {
    const current = binding(options);
    if (!current?.spec) return client;
    const { spec, log, profile, check } = current;
    const agent = client.agent;
    let sequence = 0;
    const initialize: Agent["initialize"] = (input) =>
      agent.initialize(input).pipe(
        Effect.tap((result) => {
          const version = result.agentInfo?.version;
          if (version !== "1.5.29")
            return Effect.fail(
              rejection(agentError("agy version " + (version ?? "<missing>") + " not checked")),
            );
          if (!current.supportsAppend(result))
            return Effect.fail(launchFailure("append not supported"));
          return Effect.void;
        }),
      );
    const open = <
      P extends {
        readonly additionalDirectories?: readonly string[] | null;
        readonly _meta?: unknown;
      },
      R,
    >(
      method: string,
      send: (request: P) => Effect.Effect<R, AcpError>,
      id: (request: P, result: R) => string,
    ) =>
      Effect.fn("OrchestrationBridge.open")(function* (request: P) {
        const append = yield* check(spec, request.additionalDirectories ?? []);
        const { _meta: _ignored, ...payload } = request;
        const sessionRequest =
          append === undefined
            ? payload
            : { ...payload, _meta: { antigravity: { systemPrompt: { append } } } };
        const ordinal = ++sequence;
        const response = yield* send(sessionRequest as P);
        yield* checked((signal) =>
          verify(
            log,
            profile,
            spec,
            { method, sequence: ordinal, sessionId: id(request, response) },
            signal,
          ),
        );
        return response;
      });
    return {
      ...client,
      agent: {
        ...agent,
        initialize,
        createSession: open("new", agent.createSession, (_, result) => result.sessionId),
        loadSession: open("load", agent.loadSession, (input) => input.sessionId),
        resumeSession: open("resume", agent.resumeSession, (input) => input.sessionId),
        forkSession: () => Effect.fail(launchFailure("fork refused")),
      },
    };
  };
}
export { linkReason } from "./neonFiles.ts";
export const checkHelper = Effect.fn("OrchestrationBridge.checkHelper")(function* (
  profile: string,
) {
  const { isolate } = yield* policyContext;
  return (operation: string) =>
    isolate
      ? checked(() => checkProfile(profile)).pipe(
          Effect.mapError(
            (cause) => new TextGenerationError({ operation, detail: cause.message, cause }),
          ),
        )
      : Effect.void;
});
