import { ThreadId, TrimmedNonEmptyString } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import {
  ORCHESTRATION_POLICY_ENV,
  ORCHESTRATION_ROLE_TAG_PREFIX,
  ORCHESTRATION_TAG,
  RESERVED_ORCHESTRATION_ROLES,
} from "./constants.ts";

const TOOL_SEARCH = "tool_search";
const TOOL_CALL = "tool_call";

export const builtins = [
  "read_file",
  "write_file",
  "edit_file",
  "run_command",
  "manage_task",
  "schedule",
  "update_steps",
  "send_message",
  "ask_question",
  "invoke_subagent",
  "define_subagent",
  "manage_subagents",
  "run_workflow",
  "swarm",
  "search_web",
  "call_mcp_tool",
  "list_resources",
  "read_resource",
] as const;

export type AgentSpec = {
  readonly slug: string;
  readonly tools: readonly string[];
  readonly laneHook: { readonly exe: string; readonly stateRoot: string };
};

export const roleSlug = /^[a-z][a-z0-9-]{0,62}$/;
const reservedDevice = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])(?:\.|$)/i;
const commandPath = Schema.String.check(
  Schema.isPattern(/^[A-Za-z]:\\[^"\x00-\x20/;,=^&|<>()%!:]+$/),
  Schema.makeFilter((path) => {
    // Match NH's lexical check, but keep the original spelling for the hook command.
    const parts = path.slice(3).replace(/\\$/, "").split("\\");
    let hasName = false;
    for (const part of parts) {
      if (part === ".") continue;
      if (!part || part.endsWith(".") || reservedDevice.test(part) || /~[0-9]/.test(part))
        return false;
      hasName = true;
    }
    return hasName;
  }),
);
const PolicyV2 = Schema.Struct({
  version: Schema.Literal(2),
  roles: Schema.Record(
    Schema.String,
    Schema.Struct({
      t3Tools: Schema.Array(TrimmedNonEmptyString),
      antigravityAgent: Schema.optionalKey(
        Schema.Struct({
          tools: Schema.NonEmptyArray(Schema.Literals(builtins)),
        }),
      ),
    }),
  ),
  laneHook: Schema.optionalKey(Schema.Struct({ exe: commandPath, stateRoot: commandPath })),
});
const decodeV2 = Schema.decodeUnknownResult(PolicyV2, { onExcessProperty: "error" });

function parseV2(parsed: unknown, path: string, sha256: string): PolicyLoadState {
  const invalid = (reason: string): PolicyLoadState => ({ _tag: "invalid", path, reason });
  const decoded = decodeV2(parsed);
  if (Result.isFailure(decoded))
    return invalid("invalid version 2 policy: " + decoded.failure.message);
  const { roles: entries, laneHook } = decoded.success;
  const roles = new Map<string, ReadonlySet<string>>();
  const agents = new Map<string, AgentSpec>();
  for (const [slug, role] of Object.entries(entries)) {
    if (!roleSlug.test(slug) || RESERVED_ORCHESTRATION_ROLES.has(slug))
      return invalid("invalid or reserved role name");
    roles.set(slug, new Set(role.t3Tools));
    if (!role.antigravityAgent) continue;
    if (!laneHook) return invalid("laneHook required for Antigravity agents");
    const { tools } = role.antigravityAgent;
    if (new Set(tools).size !== tools.length)
      return invalid("duplicate Antigravity tool for " + slug);
    agents.set(slug, { slug, tools, laneHook });
  }
  if (!roles.size) return invalid("at least one role required");
  return { _tag: "loaded", path, sha256, roles, agents };
}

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
      readonly agents?: ReadonlyMap<string, AgentSpec>;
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
  if (typeof parsed === "object" && parsed !== null && "version" in parsed && parsed.version === 2)
    return parseV2(parsed, path, sha256);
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
    if (RESERVED_ORCHESTRATION_ROLES.has(role)) {
      return {
        _tag: "invalid",
        path,
        reason: `reserved orchestration role name '${role}'`,
      };
    }
    roles.set(role, new Set(config.t3Tools));
  }
  return { _tag: "loaded", path, sha256, roles };
}

export const policyPath = (environment: NodeJS.ProcessEnv | undefined) =>
  environment?.[ORCHESTRATION_POLICY_ENV]?.trim() || undefined;

export const loadPolicyFromEnvironment = Effect.fn("OrchestrationBridge.loadPolicyFromEnvironment")(
  function* () {
    const environment = yield* HostProcess.Environment;
    const rawPath = policyPath(environment);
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

export type ThreadTagsReadResult =
  | { readonly _tag: "found"; readonly tags: ReadonlyArray<string> }
  | { readonly _tag: "missing" }
  | { readonly _tag: "failed"; readonly cause: unknown };

export class RequestThreadTags extends Context.Service<
  RequestThreadTags,
  {
    readonly getTags: (threadId: ThreadId) => Effect.Effect<ThreadTagsReadResult>;
    readonly markDenialLogged: (threadId: ThreadId, key: string) => boolean;
  }
>()("@t3tools/orchestration-bridge/policy/RequestThreadTags") {}

export function makeRequestThreadTags(
  readTags: (threadId: ThreadId) => Effect.Effect<ThreadTagsReadResult>,
): RequestThreadTags["Service"] {
  const resolved = new Map<ThreadId, ThreadTagsReadResult>();
  const inflight = new Map<ThreadId, Deferred.Deferred<ThreadTagsReadResult>>();
  const loggedDenials = new Set<string>();
  return RequestThreadTags.of({
    // Untraced: called per tool on tools/list, tool_search, and tool_call.
    getTags: Effect.fnUntraced(function* (threadId: ThreadId) {
      const cached = resolved.get(threadId);
      if (cached !== undefined) return cached;
      const pending = inflight.get(threadId);
      if (pending !== undefined) return yield* Deferred.await(pending);
      const deferred = Deferred.makeUnsafe<ThreadTagsReadResult>();
      inflight.set(threadId, deferred);
      yield* Deferred.complete(
        deferred,
        readTags(threadId).pipe(
          Effect.catchDefect((defect) =>
            Effect.succeed<ThreadTagsReadResult>({
              _tag: "failed",
              cause: defect,
            }),
          ),
          Effect.tap((result) =>
            Effect.sync(() => {
              resolved.set(threadId, result);
            }),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              inflight.delete(threadId);
            }),
          ),
        ),
      );
      return yield* Deferred.await(deferred);
    }),
    markDenialLogged: (threadId, key) => {
      const fullKey = `${threadId}:${key}`;
      if (loggedDenials.has(fullKey)) return false;
      loggedDenials.add(fullKey);
      return true;
    },
  });
}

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
      return "Orchestration bridge refusing T3 tools: thread tags could not be read from projection.";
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
  }
>()("@t3tools/orchestration-bridge/policy/OrchestrationBridgePolicy") {}

const makePolicyService = Effect.gen(function* () {
  const policyState = yield* loadPolicyFromEnvironment();

  // Untraced: called per tool on every list, search, and tool call.
  const evaluateThread = Effect.fnUntraced(function* (threadId: ThreadId) {
    const requestTags = yield* Effect.serviceOption(RequestThreadTags);
    const readResult: ThreadTagsReadResult = Option.isSome(requestTags)
      ? yield* requestTags.value.getTags(threadId)
      : { _tag: "missing" };
    const decision = evaluateThreadToolPolicy(
      policyState,
      readResult._tag === "found" ? readResult.tags : undefined,
    );
    if (decision.kind === "deny_all") {
      const key = `${decision.reason}:${decision.role ?? ""}`;
      const shouldLog = Option.isSome(requestTags)
        ? requestTags.value.markDenialLogged(threadId, key)
        : true;
      if (shouldLog) {
        yield* Effect.logWarning(denialWarningMessage(decision.reason), {
          threadId,
          reason: decision.reason,
          ...(decision.role === undefined ? {} : { role: decision.role }),
          ...(readResult._tag === "failed" ? { cause: readResult.cause } : {}),
          ...(readResult._tag === "missing" ? { detail: "thread_not_found" } : {}),
          ...(policyState._tag === "missing" || policyState._tag === "invalid"
            ? { path: policyState.path }
            : {}),
          ...(policyState._tag === "invalid" ? { detail: policyState.reason } : {}),
        });
      }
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

  return OrchestrationBridgePolicy.of({
    policyState,
    evaluateThread,
    isToolAllowedForThread,
  });
});

export const layer = Layer.effect(OrchestrationBridgePolicy, makePolicyService);
