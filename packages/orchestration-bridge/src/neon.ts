import {
  ThreadId,
  ProviderSetupError,
  TextGenerationError,
  type ProviderInstanceId,
  type ResolvedProviderInstanceEnvironment,
  type OrchestrationV2ContextHandoff,
  type OrchestrationV2ContextTransfer,
  type OrchestrationV2Run,
} from "@t3tools/contracts";
import { AgentScopeThreadId } from "@t3tools/shared/AgentScope";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import type { AcpClient } from "../../effect-acp/src/client.ts";
import { AcpRequestError, type AcpError } from "../../effect-acp/src/errors.ts";
import { AcpOutgoingQueued } from "../../effect-acp/src/protocol.ts";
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

type ThreadLookup = (id: ThreadId) => Effect.Effect<
  {
    readonly tags?: readonly string[] | undefined;
    readonly deletedAt: unknown;
  } | null,
  { readonly _tag: string }
>;
type Projection = {
  readonly findThread: ThreadLookup;
  readonly getThreadShell: ThreadLookup;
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

function makeClassifier(
  state: PolicyLoadState,
  lookup: ThreadLookup | undefined,
  purpose: "activation" | "fork",
) {
  return Effect.fn("OrchestrationBridge.classify")(function* (id: string | null | undefined) {
    if (!id) return yield* launchFailure("thread not found");
    if (!lookup) return yield* launchFailure("thread lookup failed");
    const shell = yield* lookup(ThreadId.make(id)).pipe(
      Effect.catchCause(() => Effect.fail(launchFailure("thread lookup failed"))),
    );
    if (!shell || (purpose === "activation" && shell.deletedAt !== null))
      return yield* launchFailure("thread not found");
    const decision = evaluateThreadToolPolicy(state, shell.tags ?? []);
    if (decision.kind === "unmanaged") return undefined;
    const spec =
      decision.kind === "allowlist" && state._tag === "loaded"
        ? state.agents?.get(decision.role)
        : undefined;
    // A fork can carry history from a tombstone. Only a Neon spec blocks it;
    // activation errors belong to the thread actually opening Antigravity.
    if (purpose === "fork" || spec) return spec;
    const slug = decision.role ?? "";
    const shown = roleSlug.test(slug) ? slug : "<invalid>";
    if (decision.kind === "deny_all")
      return yield* launchFailure(
        decision.reason === "unknown_role" ? "unknown role " + shown : reasons[decision.reason],
      );
    return yield* launchFailure("no Antigravity agent for role " + shown);
  });
}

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

  const store = Option.getOrUndefined(projection);
  const classify = makeClassifier(state, store?.getThreadShell, "activation");
  const classifyFork = makeClassifier(state, store?.findThread, "fork");
  // Idle close and runtime replacement can reopen the same native session.
  const refusals = new Map<string, AcpRequestError>();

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
    return { spec, profile, thread, log, check, classify, classifyFork, supportsAppend, refusals };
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
const activation = Symbol.for("orchestration-bridge activation");
function binding(value: object): Activation | undefined {
  return (value as { [activation]?: Activation })[activation];
}
export function bind(current: Activation | undefined) {
  return current ? { [activation]: current } : {};
}

export const runtimeOptions = Effect.fn("OrchestrationBridge.runtimeOptions")(function* <
  S extends { readonly args: readonly string[]; readonly env?: NodeJS.ProcessEnv },
>(
  current: Activation | undefined,
  spawn: S,
  instanceEnvironment: ResolvedProviderInstanceEnvironment,
  threadEnvironment: NodeJS.ProcessEnv | undefined,
) {
  if (!current?.spec) return { ...bind(current), spawn };
  const isThreadId = (name: string) => name.toUpperCase() === "T3CODE_THREAD_ID";
  const conflicts = (value: string | undefined) => !!value && value !== current.thread;
  if (
    instanceEnvironment.some(
      (variable) => isThreadId(variable.name) && conflicts(variable.value),
    ) ||
    (threadEnvironment &&
      Object.keys(threadEnvironment).some(
        (key) => isThreadId(key) && conflicts(threadEnvironment[key]),
      ))
  )
    return yield* launchFailure("thread lookup failed");
  const env = { ...spawn.env };
  for (const key of Object.keys(env)) {
    if (isThreadId(key)) delete env[key];
  }
  env.T3CODE_THREAD_ID = current.thread;
  return {
    ...bind(current),
    spawn: {
      ...spawn,
      env,
      args: [
        ...spawn.args,
        "--log-file",
        current.log,
        "--agent",
        "orchestration-" + current.spec.slug,
      ],
    },
  };
});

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
  return (
    (current.spec !== undefined && current.thread !== thread) || current.spec?.slug !== next?.slug
  );
});

const checkFork = Effect.fn("OrchestrationBridge.checkFork")(function* (
  classify: Activation["classify"],
  source: string | null,
  target: string | null,
) {
  if ((yield* classify(source)) || (yield* classify(target)))
    return yield* launchFailure("fork refused");
});

// Direct adapter calls have no turn-start decision. Only the checked pair may skip it.
const checkedFork = Symbol.for("orchestration-bridge checked fork");
type ForkPair = Pick<OrchestrationV2ContextTransfer, "sourceThreadId" | "targetThreadId">;
export const checkNativeFork = Effect.fn("OrchestrationBridge.checkNativeFork")(function* (
  runtime: object,
  input: {
    readonly sourceProviderThread: { readonly appThreadId: ThreadId | null };
    readonly targetThreadId: ThreadId;
  },
) {
  const current = binding(runtime);
  if (!current) return;
  if (current.spec) return yield* launchFailure("fork refused");
  const source = input.sourceProviderThread.appThreadId;
  const checked = (input as { [checkedFork]?: ForkPair })[checkedFork];
  if (checked?.sourceThreadId === source && checked.targetThreadId === input.targetThreadId) return;
  yield* checkFork(current.classifyFork, source, input.targetThreadId);
});

export function forkActivationThread(runtime: object, source: ThreadId | null, target: ThreadId) {
  return binding(runtime) ? target : source;
}

export const forkGuard = Effect.fn("OrchestrationBridge.forkGuard")(function* (
  lookup: ThreadLookup,
) {
  const { state } = yield* policyContext;
  const classify = makeClassifier(state, lookup, "fork");
  return Effect.fn("OrchestrationBridge.checkRunForks")(function* <E>(
    run: OrchestrationV2Run,
    transfers: readonly OrchestrationV2ContextTransfer[],
    handoffs: readonly OrchestrationV2ContextHandoff[],
    sideChat: OrchestrationV2ContextHandoff | undefined,
    settle: (failure: { signal: string; title: string; error: Error }) => Effect.Effect<void, E>,
  ) {
    let native: ForkPair | undefined;
    for (const transfer of transfers) {
      if (transfer.type !== "fork" || transfer.targetThreadId !== run.threadId) continue;
      // Dispatch can already have consumed a portable transfer. Its undelivered
      // handoff may also be carried forward to a later run after refusal.
      if (
        transfer.targetRunId !== run.id &&
        sideChat?.transferId !== transfer.id &&
        !handoffs.some((handoff) => handoff.transferId === transfer.id)
      )
        continue;
      const { sourceThreadId, targetThreadId } = transfer;
      const result = yield* Effect.result(checkFork(classify, sourceThreadId, targetThreadId));
      if (result._tag === "Failure") {
        yield* settle({
          signal: "provider-thread-load-failure",
          title: "Provider turn failed to start",
          error: result.failure,
        });
        return undefined;
      }
      if (transfer.targetRunId === run.id && transfer.status === "pending")
        native = { sourceThreadId, targetThreadId };
    }
    return native ? { [checkedFork]: native } : {};
  });
});

type Client = AcpClient["Service"];
type Agent = Client["agent"];
type SessionCheck =
  | { state: "pending"; inspect: Effect.Effect<void, AcpRequestError> }
  | { state: "verifying"; decision: Deferred.Deferred<void, AcpError> };

export function guardClient(options: object) {
  return (client: Client): Client => {
    const current = binding(options);
    if (!current) return client;
    const { spec, log, profile, check, refusals } = current;
    const agent = client.agent;
    let sequence = 0;
    // Only undecided checks belong to this runtime's log and request sequence.
    const sessions = new Map<string, SessionCheck>();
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
        readonly sessionId?: string;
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
        const refusal =
          request.sessionId === undefined ? undefined : refusals.get(request.sessionId);
        if (refusal) return yield* refusal;
        if (!spec) return yield* send(request);
        const append = yield* check(spec, request.additionalDirectories ?? []);
        const { _meta: _ignored, ...payload } = request;
        const sessionRequest =
          append === undefined
            ? payload
            : { ...payload, _meta: { antigravity: { systemPrompt: { append } } } };
        const ordinal = ++sequence;
        const response = yield* send(sessionRequest as P);
        const sessionId = id(request, response);
        const segment = { method, sequence: ordinal, sessionId };
        const inspect = checked((signal) => verify(log, profile, spec, segment, signal));
        if (method === "new") {
          if (!sessions.has(sessionId)) sessions.set(sessionId, { state: "pending", inspect });
        } else {
          yield* inspect;
          if (sessions.get(sessionId)?.state === "pending") sessions.delete(sessionId);
        }
        return response;
      });
    const prompt: Agent["prompt"] = (input) =>
      Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const { sessionId } = input;
          const outgoing = yield* AcpOutgoingQueued;
          const refusal = refusals.get(sessionId);
          if (refusal) return yield* refusal;
          const session = sessions.get(sessionId);
          if (!session) return yield* restore(agent.prompt(input));
          if (session.state === "verifying") {
            yield* restore(Deferred.await(session.decision));
            return yield* restore(agent.prompt(input));
          }

          const queued = outgoing ?? Deferred.makeUnsafe<void>();
          const decision = Deferred.makeUnsafe<void, AcpError>();
          sessions.set(sessionId, { state: "verifying", decision });
          const inspect = Deferred.await(queued).pipe(
            Effect.andThen(session.inspect),
            Effect.onExit((exit) =>
              Effect.gen(function* () {
                if (Exit.isFailure(exit)) {
                  const error = Exit.findErrorOption(exit);
                  if (Option.isNone(error)) return;
                  refusals.set(sessionId, error.value);
                  yield* agent.cancel({ sessionId }).pipe(Effect.ignore);
                }
                sessions.delete(sessionId);
                yield* Deferred.done(decision, exit);
              }),
            ),
          );
          // Hold even a fast reply, but abort the check if the transport dies.
          const send = agent.prompt(input).pipe(Effect.provideService(AcpOutgoingQueued, queued));
          const result = yield* Effect.exit(
            restore(Effect.all([send, inspect], { concurrency: 2 })),
          );
          if (Exit.isSuccess(result)) return result.value[0];
          // The agent can reject the prompt in response to the refusal's cancel.
          const latched = refusals.get(sessionId);
          const cause = latched ? Cause.fail(latched) : result.cause;
          if (sessions.get(sessionId)?.state === "verifying") {
            sessions.set(sessionId, session);
            yield* Deferred.failCause(decision, cause);
          }
          return yield* Effect.failCause(cause);
        }),
      );
    return {
      ...client,
      agent: {
        ...agent,
        initialize: spec ? initialize : agent.initialize,
        prompt,
        createSession: spec
          ? open("new", agent.createSession, (_, result) => result.sessionId)
          : agent.createSession,
        loadSession: open("load", agent.loadSession, (input) => input.sessionId),
        resumeSession: open("resume", agent.resumeSession, (input) => input.sessionId),
        forkSession: spec ? () => Effect.fail(launchFailure("fork refused")) : agent.forkSession,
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
