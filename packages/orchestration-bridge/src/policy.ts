import {
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ThreadShellSnapshot,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import {
  ORCHESTRATION_POLICY_ENV,
  ORCHESTRATION_ROLE_TAG_PREFIX,
  ORCHESTRATION_TAG,
} from "./constants.ts";

const TOOL_SEARCH = "tool_search";
const TOOL_CALL = "tool_call";

const RolePolicySchema = Schema.Struct({
  t3Tools: Schema.Array(TrimmedNonEmptyString),
});

const PolicyFileSchema = Schema.Struct({
  version: Schema.Literal(1),
  roles: Schema.Record(TrimmedNonEmptyString, RolePolicySchema),
});

const decodePolicyFile = Schema.decodeUnknownResult(PolicyFileSchema);

export type PolicyLoadState =
  | {
      readonly _tag: "loaded";
      readonly path: string;
      readonly sha256: string;
      readonly roles: ReadonlyMap<string, ReadonlySet<string>>;
    }
  | { readonly _tag: "unset" }
  | { readonly _tag: "missing"; readonly path: string }
  | { readonly _tag: "invalid"; readonly path: string; readonly reason: string };

export type PolicyDenialReason =
  | "policy_unset"
  | "policy_missing"
  | "policy_invalid"
  | "missing_role_tag"
  | "multiple_role_tags"
  | "unknown_role"
  | "unreadable_thread_tags";

export type ThreadToolPolicyDecision =
  | { readonly kind: "unmanaged" }
  | {
      readonly kind: "allowlist";
      readonly role: string;
      readonly allowedTools: ReadonlySet<string>;
    }
  | {
      readonly kind: "deny_all";
      readonly reason: PolicyDenialReason;
      readonly role?: string | undefined;
    };

export function parsePolicyJson(raw: string, path: string, sha256: string): PolicyLoadState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (cause) {
    return {
      _tag: "invalid",
      path,
      reason: cause instanceof Error ? `invalid JSON: ${cause.message}` : "invalid JSON",
    };
  }
  const decoded = decodePolicyFile(parsed);
  if (Result.isFailure(decoded)) {
    return {
      _tag: "invalid",
      path,
      reason: "policy schema mismatch (expected version 1 and roles.<role>.t3Tools string array)",
    };
  }
  const roles = new Map<string, ReadonlySet<string>>();
  for (const [role, config] of Object.entries(decoded.success.roles)) {
    roles.set(role, new Set(config.t3Tools));
  }
  return { _tag: "loaded", path, sha256, roles };
}

export const loadPolicyFromEnvironment = Effect.fn("OrchestrationBridge.loadPolicyFromEnvironment")(
  function* () {
    const environment = yield* HostProcess.Environment;
    const rawPath = environment[ORCHESTRATION_POLICY_ENV]?.trim();
    if (!rawPath) {
      return { _tag: "unset" } satisfies PolicyLoadState;
    }
    const fileSystem = yield* FileSystem.FileSystem;
    const digest = yield* Digest.Digest;
    const readResult = yield* fileSystem.readFile(rawPath).pipe(Effect.result);
    if (Result.isFailure(readResult)) {
      const error = readResult.failure;
      const isMissing = error._tag === "PlatformError" && error.reason._tag === "NotFound";
      const state: PolicyLoadState = isMissing
        ? { _tag: "missing", path: rawPath }
        : {
            _tag: "invalid",
            path: rawPath,
            reason: `could not read policy file (${error.message})`,
          };
      yield* Effect.logWarning("Failed to load orchestration bridge policy file.", {
        path: rawPath,
        reason: state._tag === "missing" ? "policy_missing" : state.reason,
      });
      return state;
    }
    const bytes = readResult.success;
    const hashBytes = yield* digest.digest(Digest.sha256, bytes).pipe(Effect.orDie);
    const sha256 = Hex.encode(hashBytes);
    const text = new TextDecoder().decode(bytes);
    const state = parsePolicyJson(text, rawPath, sha256);
    if (state._tag === "loaded") {
      yield* Effect.logInfo("Loaded orchestration bridge policy.", {
        path: state.path,
        sha256: state.sha256,
        roleCount: state.roles.size,
      });
    } else {
      yield* Effect.logWarning("Invalid orchestration bridge policy file.", {
        path: rawPath,
        sha256,
        reason: state._tag === "invalid" ? state.reason : state._tag,
      });
    }
    return state;
  },
);

export function evaluateThreadToolPolicy(
  policyState: PolicyLoadState,
  tags: ReadonlyArray<string> | undefined,
): ThreadToolPolicyDecision {
  if (tags === undefined) {
    return { kind: "deny_all", reason: "unreadable_thread_tags" };
  }
  if (!tags.includes(ORCHESTRATION_TAG)) {
    return { kind: "unmanaged" };
  }
  if (policyState._tag === "unset") {
    return { kind: "deny_all", reason: "policy_unset" };
  }
  if (policyState._tag === "missing") {
    return { kind: "deny_all", reason: "policy_missing" };
  }
  if (policyState._tag === "invalid") {
    return { kind: "deny_all", reason: "policy_invalid" };
  }
  const roleTags = tags.filter((tag) => tag.startsWith(ORCHESTRATION_ROLE_TAG_PREFIX));
  if (roleTags.length === 0) {
    return { kind: "deny_all", reason: "missing_role_tag" };
  }
  if (roleTags.length > 1) {
    return { kind: "deny_all", reason: "multiple_role_tags" };
  }
  const role = roleTags[0]!.slice(ORCHESTRATION_ROLE_TAG_PREFIX.length);
  if (role.length === 0) {
    return { kind: "deny_all", reason: "missing_role_tag" };
  }
  const allowedTools = policyState.roles.get(role);
  if (allowedTools === undefined) {
    return { kind: "deny_all", reason: "unknown_role", role };
  }
  return { kind: "allowlist", role, allowedTools };
}

export function isToolAllowedByDecision(
  decision: ThreadToolPolicyDecision,
  toolName: string,
  options?: { readonly allowDeferredMeta?: boolean },
): boolean {
  if (decision.kind === "unmanaged") return true;
  if (decision.kind === "deny_all") return false;
  if (decision.allowedTools.size === 0) return false;
  if (options?.allowDeferredMeta === true && (toolName === TOOL_SEARCH || toolName === TOOL_CALL)) {
    return true;
  }
  return decision.allowedTools.has(toolName);
}

export type ThreadTagUpdate =
  | {
      readonly kind: "set";
      readonly threadId: ThreadId;
      readonly tags: ReadonlyArray<string>;
    }
  | { readonly kind: "delete"; readonly threadId: ThreadId };

export class ThreadTagSourceError extends Schema.TaggedError<ThreadTagSourceError>()(
  "ThreadTagSourceError",
  {
    operation: Schema.Literals(["load_initial_tags", "stream_tag_updates"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to ${this.operation} for orchestration bridge.`;
  }
}

export interface ThreadTagSource {
  readonly loadInitialTags: () => Effect.Effect<
    {
      readonly tagsByThreadId: ReadonlyMap<ThreadId, ReadonlyArray<string>>;
      readonly afterSequence: number;
    },
    ThreadTagSourceError
  >;
  readonly streamTagUpdates: (
    afterSequence: number,
  ) => Stream.Stream<ThreadTagUpdate, ThreadTagSourceError>;
}

export function threadTagSnapshotFromShells(snapshot: OrchestrationV2ThreadShellSnapshot): {
  readonly tagsByThreadId: ReadonlyMap<ThreadId, ReadonlyArray<string>>;
  readonly afterSequence: number;
} {
  return {
    tagsByThreadId: new Map(
      [...snapshot.threads, ...snapshot.archivedThreads].map((thread) => [
        thread.id,
        thread.tags ?? [],
      ]),
    ),
    afterSequence: snapshot.snapshotSequence,
  };
}

export function threadTagUpdatesFromEvents<E, R>(
  events: Stream.Stream<OrchestrationV2DomainEvent, E, R>,
): Stream.Stream<ThreadTagUpdate, E, R> {
  return events.pipe(
    Stream.filterMap((event): Result.Result<ThreadTagUpdate, void> => {
      if (event.type === "thread.created" || event.type === "thread.tags-updated") {
        return Result.succeed({
          kind: "set",
          threadId: event.threadId,
          tags: event.payload.tags ?? [],
        });
      }
      if (event.type === "thread.deleted") {
        return Result.succeed({
          kind: "delete",
          threadId: event.threadId,
        });
      }
      return Result.failVoid;
    }),
  );
}

export class ThreadTagStore extends Context.Service<
  ThreadTagStore,
  {
    readonly getTags: (threadId: ThreadId) => ReadonlyArray<string> | undefined;
    readonly setTags: (threadId: ThreadId, tags: ReadonlyArray<string>) => void;
    readonly deleteThread: (threadId: ThreadId) => void;
    readonly onTagsChanged: (listener: (threadId: ThreadId) => void) => () => void;
  }
>()("@t3tools/orchestration-bridge/policy/ThreadTagStore") {}

export const layerThreadTagStoreInMemory = (
  initial?: ReadonlyMap<ThreadId, ReadonlyArray<string>> | undefined,
  options?: { readonly unreadable?: boolean },
) =>
  Layer.sync(ThreadTagStore, () => {
    const tagsByThreadId = new Map<ThreadId, ReadonlyArray<string>>(initial);
    const listeners = new Set<(threadId: ThreadId) => void>();
    const unreadable = options?.unreadable === true;
    const notify = (threadId: ThreadId) => {
      for (const listener of listeners) listener(threadId);
    };
    return ThreadTagStore.of({
      getTags: (threadId) => (unreadable ? undefined : tagsByThreadId.get(threadId)),
      setTags: (threadId, tags) => {
        tagsByThreadId.set(threadId, [...tags]);
        notify(threadId);
      },
      deleteThread: (threadId) => {
        tagsByThreadId.delete(threadId);
        notify(threadId);
      },
      onTagsChanged: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    });
  });

export const layerThreadTagStoreFromSource = <R>(
  acquireSource: Effect.Effect<ThreadTagSource, never, R>,
) =>
  Layer.effect(
    ThreadTagStore,
    Effect.gen(function* () {
      const source = yield* acquireSource;
      const tagsByThreadId = new Map<ThreadId, ReadonlyArray<string>>();
      const listeners = new Set<(threadId: ThreadId) => void>();
      let healthy = true;

      const notify = (threadId: ThreadId) => {
        for (const listener of listeners) listener(threadId);
      };

      const initial = yield* source.loadInitialTags().pipe(Effect.result);
      if (Result.isFailure(initial)) {
        healthy = false;
        yield* Effect.logWarning(
          "Failed to load initial thread tags for orchestration bridge; failing closed.",
          { cause: initial.failure },
        );
      } else {
        for (const [threadId, tags] of initial.success.tagsByThreadId) {
          tagsByThreadId.set(threadId, tags);
        }
        yield* source.streamTagUpdates(initial.success.afterSequence).pipe(
          Stream.runForEach((update) =>
            Effect.sync(() => {
              if (update.kind === "delete") {
                tagsByThreadId.delete(update.threadId);
              } else {
                tagsByThreadId.set(update.threadId, update.tags);
              }
              notify(update.threadId);
            }),
          ),
          Effect.catchCause((cause) => {
            healthy = false;
            return Effect.logWarning(
              "Orchestration bridge thread tag stream failed; failing closed.",
              { cause },
            );
          }),
          Effect.forkScoped,
        );
      }

      return ThreadTagStore.of({
        getTags: (threadId) => (healthy ? tagsByThreadId.get(threadId) : undefined),
        setTags: (threadId, tags) => {
          tagsByThreadId.set(threadId, [...tags]);
          notify(threadId);
        },
        deleteThread: (threadId) => {
          tagsByThreadId.delete(threadId);
          notify(threadId);
        },
        onTagsChanged: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      });
    }),
  );

const denialWarningMessage = (reason: PolicyDenialReason): string => {
  switch (reason) {
    case "policy_unset":
      return `Orchestration bridge refusing T3 tools for managed thread: ${ORCHESTRATION_POLICY_ENV} is unset.`;
    case "policy_missing":
      return "Orchestration bridge refusing T3 tools for managed thread: policy file is missing.";
    case "policy_invalid":
      return "Orchestration bridge refusing T3 tools for managed thread: policy file is invalid.";
    case "missing_role_tag":
      return `Orchestration bridge refusing T3 tools for managed thread: missing ${ORCHESTRATION_ROLE_TAG_PREFIX}<role> tag.`;
    case "multiple_role_tags":
      return `Orchestration bridge refusing T3 tools for managed thread: multiple ${ORCHESTRATION_ROLE_TAG_PREFIX}<role> tags.`;
    case "unknown_role":
      return "Orchestration bridge refusing T3 tools for managed thread: role is not in policy.";
    case "unreadable_thread_tags":
      return "Orchestration bridge refusing T3 tools: thread tags could not be read from in-memory state.";
  }
};

export class OrchestrationBridgePolicy extends Context.Service<
  OrchestrationBridgePolicy,
  {
    readonly policyState: PolicyLoadState;
    readonly evaluateThread: (threadId: ThreadId) => Effect.Effect<ThreadToolPolicyDecision>;
    readonly isToolAllowedForThread: (
      threadId: ThreadId,
      toolName: string,
      options?: { readonly allowDeferredMeta?: boolean },
    ) => Effect.Effect<boolean>;
    readonly isToolAllowedForThreadSync: (
      threadId: ThreadId,
      toolName: string,
      options?: { readonly allowDeferredMeta?: boolean },
    ) => boolean;
    readonly recordThreadTags: (threadId: ThreadId, tags: ReadonlyArray<string>) => void;
  }
>()("@t3tools/orchestration-bridge/policy/OrchestrationBridgePolicy") {}

const makePolicyService = Effect.gen(function* () {
  const policyState = yield* loadPolicyFromEnvironment();
  const tagStore = yield* ThreadTagStore;
  const loggedDenials = new Map<ThreadId, Set<string>>();

  const unsubscribe = tagStore.onTagsChanged((threadId) => {
    loggedDenials.delete(threadId);
  });
  yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));

  const logDenialOnce = (
    threadId: ThreadId,
    decision: Extract<ThreadToolPolicyDecision, { readonly kind: "deny_all" }>,
  ): Effect.Effect<void> => {
    const key = `${decision.reason}:${decision.role ?? ""}`;
    let seen = loggedDenials.get(threadId);
    if (seen?.has(key) === true) return Effect.void;
    if (seen === undefined) {
      seen = new Set();
      loggedDenials.set(threadId, seen);
    }
    seen.add(key);
    return Effect.logWarning(denialWarningMessage(decision.reason), {
      threadId,
      reason: decision.reason,
      ...(decision.role === undefined ? {} : { role: decision.role }),
      ...(policyState._tag === "missing" || policyState._tag === "invalid"
        ? { path: policyState.path }
        : {}),
      ...(policyState._tag === "invalid" ? { detail: policyState.reason } : {}),
    });
  };

  const evaluateThreadSync = (threadId: ThreadId): ThreadToolPolicyDecision =>
    evaluateThreadToolPolicy(policyState, tagStore.getTags(threadId));

  // Untraced: called per tool on every list, search, and tool call.
  const evaluateThread = Effect.fnUntraced(function* (threadId: ThreadId) {
    const decision = evaluateThreadSync(threadId);
    if (decision.kind === "deny_all") {
      yield* logDenialOnce(threadId, decision);
    }
    return decision;
  });

  // Untraced: called per tool on every list, search, and tool call.
  const isToolAllowedForThread = Effect.fnUntraced(function* (
    threadId: ThreadId,
    toolName: string,
    options?: { readonly allowDeferredMeta?: boolean },
  ) {
    const decision = yield* evaluateThread(threadId);
    return isToolAllowedByDecision(decision, toolName, options);
  });

  const isToolAllowedForThreadSync = (
    threadId: ThreadId,
    toolName: string,
    options?: { readonly allowDeferredMeta?: boolean },
  ) => isToolAllowedByDecision(evaluateThreadSync(threadId), toolName, options);

  return OrchestrationBridgePolicy.of({
    policyState,
    evaluateThread,
    isToolAllowedForThread,
    isToolAllowedForThreadSync,
    recordThreadTags: (threadId, tags) => {
      loggedDenials.delete(threadId);
      tagStore.setTags(threadId, tags);
    },
  });
});

export const layer = Layer.effect(OrchestrationBridgePolicy, makePolicyService);
