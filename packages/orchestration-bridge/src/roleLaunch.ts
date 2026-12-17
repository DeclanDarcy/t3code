// @effect-diagnostics-next-line nodeBuiltinImport:off -- Identity and policy hashes are over the original bytes.
import * as NodeCrypto from "node:crypto";
import * as NodeUtil from "node:util";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Launch requires lstat and a checked file handle.
import * as NodeFSP from "node:fs/promises";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- The v1 carrier is Windows-only.
import * as NodePath from "node:path";
import { mcpServerVariableRecord, type ResolvedMcpServer, type ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import {
  ORCHESTRATION_TAG,
  ORCHESTRATION_ROLE_TAG_PREFIX,
  RESERVED_ORCHESTRATION_ROLES,
} from "./constants.ts";
import { refuse } from "./neonFiles.ts";
import {
  evaluateThreadToolPolicy,
  OrchestrationBridgePolicy,
  roleSlug,
  type PolicyLoadState,
} from "./policy.ts";
import { Refusal, isRefusal, reason } from "./refusal.ts";
import { lexical, noLinks, pathRules, validGlob, windowsNames } from "./rolePaths.ts";

export { windowsNames };
export { preToolUse } from "./roleHook.ts";
const text = Schema.String.check(
  Schema.makeFilter((value) => !!value.trim() && !/[\uD800-\uDFFF]/u.test(value)),
);
const common = {
  version: Schema.Literal(1),
  threadId: text,
  role: text,
  spoolRoot: text,
  protected: Schema.Struct({
    paths: Schema.NonEmptyArray(text),
    patterns: Schema.NonEmptyArray(
      Schema.Struct({
        component: Schema.String.check(Schema.isPattern(/^[^\\/]+$/)),
        match: Schema.Literals(["exact", "prefix"]),
        under: Schema.NullOr(text),
      }),
    ),
  }),
};
const codex = Schema.Struct({
  ...common,
  provider: Schema.Literal("codex"),
  codex: Schema.Struct({
    developerInstructions: text,
    baseInstructions: text,
    sandboxMode: Schema.Literals(["workspace-write", "read-only"]),
    writableRoots: Schema.Array(text),
    networkAccess: Schema.Literal(false),
    shellTool: Schema.Boolean,
    requestUserInputReply: Schema.Literals([
      "Nobody answers here. Use ask.",
      "Nobody answers here. Put your question in your report or decision.",
    ]),
  }),
});
const claude = Schema.Struct({
  ...common,
  provider: Schema.Literal("claude"),
  claude: Schema.Struct({
    tools: Schema.Array(Schema.Literals(["Read", "Grep", "Glob", "Edit", "Write"])),
    disallowedTools: Schema.optionalKey(Schema.Array(text)),
    systemPromptMode: Schema.Literals(["preset_append", "custom"]),
    systemPromptText: text,
    writeRoots: Schema.Array(text),
    denyWriteGlobs: Schema.optionalKey(Schema.Array(text)),
    readRoots: Schema.NullOr(Schema.NonEmptyArray(text)),
    readLogPath: Schema.optionalKey(text),
  }),
});
const decode = Schema.decodeUnknownResult(Schema.Union([codex, claude]), {
  onExcessProperty: "error",
});
export type Codex = (typeof codex.Type)["codex"];

const digest = (data: string | Uint8Array) =>
  NodeCrypto.createHash("sha256").update(data).digest("hex");

function parse(bytes: Uint8Array) {
  let raw: string;
  let value: unknown;
  try {
    raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    value = JSON.parse(raw);
  } catch {
    refuse("invalid launch UTF-8 or JSON");
  }
  // JSON.parse accepts duplicate keys, including escape-equivalent spellings.
  const keys: Set<string>[] = [];
  for (const [token, key] of raw.matchAll(/("(?:[^"\\]|\\.)*")\s*:?|[{}]/g)) {
    if (token === "{") keys.push(new Set());
    else if (token === "}") keys.pop();
    else if (key && token.endsWith(":")) {
      const name = JSON.parse(key) as string;
      const current = keys.at(-1)!;
      if (current.has(name)) refuse("duplicate launch key");
      current.add(name);
    }
  }
  const decoded = decode(value);
  if (Result.isFailure(decoded)) refuse("invalid launch v1 keys or values");
  return decoded.success;
}

async function stateDirectory(state: Extract<PolicyLoadState, { _tag: "loaded" }>) {
  // The existing v2 snapshot stores laneHook on agent specs only. A policy with
  // no Neon agents can supply it too; never accept bytes other than that snapshot.
  const agent = state.agents?.values().next().value;
  if (agent) return lexical(agent.laneHook.stateRoot);
  if (!state.agents) refuse("laneHook.stateRoot required");
  const bytes = await NodeFSP.readFile(state.path);
  if (digest(bytes) !== state.sha256) refuse("policy changed since startup");
  const policy = JSON.parse(new TextDecoder().decode(bytes)) as {
    laneHook?: { stateRoot: string };
  };
  return lexical(policy.laneHook?.stateRoot ?? refuse("laneHook.stateRoot required"));
}

async function readLaunch(stateRoot: string, hash: string) {
  const name = NodePath.win32.join(stateRoot, "launch", hash + ".json");
  try {
    await noLinks(name, false);
    const file = await NodeFSP.open(name, "r");
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1) refuse("unsafe launch file");
      return await file.readFile();
    } finally {
      await file.close();
    }
  } catch (error) {
    if (isRefusal(error)) throw error;
    refuse("launch file missing or unreadable");
  }
}

async function cleanHome(raw: string | undefined) {
  if (!raw) refuse("isolated Codex home required");
  const home = lexical(raw);
  if (!(await NodeFSP.stat(home)).isDirectory()) refuse("invalid Codex home");
  for (const name of ["AGENTS.md", "AGENTS.override.md"]) {
    const entry = await NodeFSP.lstat(NodePath.win32.join(home, name)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
    if (entry) refuse("Codex home contains " + name);
  }
  return home;
}

type Subject = { readonly tags?: readonly string[] | undefined; readonly deletedAt: unknown };
export const managed = (subject: Pick<Subject, "tags">) =>
  subject.tags?.includes(ORCHESTRATION_TAG) === true;
type Projection = {
  readonly findThread: (id: ThreadId) => Effect.Effect<Subject | null, { readonly _tag: string }>;
};
export const failure = (detail: string) =>
  new Refusal({ message: "Orchestration launch check: " + detail });
export const checkForkSource = Effect.fn("OrchestrationBridge.checkForkSource")(function* (
  store: Projection,
  source: ThreadId | null,
) {
  if (!source) return yield* failure("fork source unavailable");
  const row = yield* store
    .findThread(source)
    .pipe(Effect.catchCause(() => Effect.fail(failure("fork source unavailable"))));
  if (!row) return yield* failure("fork source unavailable");
  if (row.tags?.some((tag) => tag.startsWith(ORCHESTRATION_ROLE_TAG_PREFIX)))
    return yield* failure("fork refused");
});
export const beforePrompt = (cause: unknown) =>
  reason(cause) === undefined ? {} : { refusedBeforePrompt: true as const };

const load = Effect.fn("OrchestrationBridge.loadLaunch")(function* (
  state: Extract<PolicyLoadState, { _tag: "loaded" }>,
  role: string,
  threadId: ThreadId,
  provider: "codex" | "claude",
  instance: string,
  cwd: string | null | undefined,
  home: string | undefined,
  names: () => Promise<ReturnType<typeof windowsNames>>,
) {
  return yield* Effect.tryPromise({
    try: async () => {
      const root = await stateDirectory(state);
      const hash = digest(threadId);
      const bytes = await readLaunch(root, hash);
      const values = parse(bytes);
      if (values.threadId !== threadId || values.role !== role || values.provider !== provider)
        refuse("launch thread, role or provider mismatch");
      const extra = [instance, root, values.spoolRoot];
      if (provider === "codex") extra.push(await cleanHome(home));
      const rules = pathRules(await names(), values.protected, extra);
      if (!cwd) refuse("effective cwd required");
      const directory = await rules.directory(cwd);
      const roots =
        values.provider === "codex" ? values.codex.writableRoots : values.claude.writeRoots;
      const writes = await Promise.all(roots.map((p) => rules.directory(p, true)));
      if (writes.some((p, i) => writes.slice(0, i).some((other) => rules.same(p, other))))
        refuse("duplicate write root");
      const binding = { threadId, role, hash: digest(bytes), cwd: lexical(cwd), directory };
      if (values.provider === "codex") {
        const writer = values.codex.sandboxMode === "workspace-write";
        if (
          writer
            ? !writes.some(
                (p, i) => rules.same(p, directory) && rules.same(lexical(roots[i]!), binding.cwd),
              )
            : writes.length !== 0
        )
          refuse("Codex sandbox mode, writable roots and cwd disagree");
        return {
          ...binding,
          provider: values.provider,
          codex: values.codex,
          same: rules.same,
        } as const;
      }
      const options = values.claude;
      if (!writes.length && options.tools.some((tool) => tool === "Write" || tool === "Edit"))
        refuse("Claude edits require write roots");
      if (options.denyWriteGlobs?.some((pattern) => !validGlob(pattern)))
        refuse("invalid write denial glob");
      if (options.readLogPath !== undefined) {
        if (lexical(options.readLogPath) !== NodePath.win32.join(root, "reads", hash + ".jsonl"))
          refuse("invalid read log path");
        await noLinks(lexical(options.readLogPath), false, true);
      }
      const reads =
        options.readRoots === null
          ? null
          : await Promise.all(options.readRoots.map((p) => rules.directory(p)));
      return {
        ...binding,
        provider: values.provider,
        claude: options,
        rules,
        writes,
        reads,
      } as const;
    },
    catch: (cause) => (isRefusal(cause) ? cause : failure("launch context unavailable")),
  });
});

export type Activation = NonNullable<
  Effect.Success<ReturnType<Effect.Success<ReturnType<typeof make>>>>
>;
export type CodexActivation = Extract<Activation, { provider: "codex" }>;
export type ClaudeActivation = Extract<Activation, { provider: "claude" }>;

export const make = Effect.fn("OrchestrationBridge.launches")(function* (
  projection: Option.Option<Projection>,
  instance: string,
  loadNames: () => Promise<ReturnType<typeof windowsNames>>,
  readSession: (id: ThreadId) => Effect.Effect<
    | {
        readonly threadId: ThreadId;
        readonly tools?: { readonly servers: readonly ResolvedMcpServer[] };
      }
    | undefined
  >,
) {
  const policy = yield* Effect.serviceOption(OrchestrationBridgePolicy);
  const state: PolicyLoadState = Option.getOrUndefined(policy)?.policyState ?? { _tag: "unset" };
  const store = Option.getOrUndefined(projection);
  let loadedNames: ReturnType<typeof loadNames> | undefined;
  const names = () => (loadedNames ??= loadNames());
  const lookup = Effect.fn("OrchestrationBridge.roleThread")(function* (id: ThreadId | null) {
    if (!store && Option.isNone(policy)) return undefined;
    if (!id || !store) return yield* failure("thread projection unavailable");
    const row = yield* store
      .findThread(id)
      .pipe(Effect.catchCause(() => Effect.fail(failure("thread lookup failed"))));
    if (!row || row.deletedAt !== null) return yield* failure("thread not found");
    return row;
  });
  return Effect.fn("OrchestrationBridge.admit")(function* (
    threadId: ThreadId | null,
    provider: "codex" | "claude",
    cwd: string | null | undefined,
    home?: string,
    source?: ThreadId | null,
  ) {
    if (source !== undefined && store) yield* checkForkSource(store, source);
    const row = yield* lookup(threadId);
    if (!row || !threadId) return undefined;
    const decision = evaluateThreadToolPolicy(state, row.tags ?? []);
    if (decision.kind === "unmanaged") return undefined;
    if (decision.kind === "deny_all") return yield* failure(decision.reason);
    if (
      state._tag !== "loaded" ||
      !roleSlug.test(decision.role) ||
      RESERVED_ORCHESTRATION_ROLES.has(decision.role)
    )
      return yield* failure("invalid managed role");
    const launch = yield* load(
      state,
      decision.role,
      threadId,
      provider,
      instance,
      cwd,
      home,
      names,
    );
    const session = yield* readSession(threadId);
    const name = "orchestration-" + decision.role;
    const servers = session?.tools?.servers.filter((server) => server.name === name);
    const transport = servers?.[0]?.transport;
    if (session?.threadId !== threadId || servers?.length !== 1 || transport?.type !== "http")
      return yield* failure("missing or ambiguous role MCP server");
    const ids = transport.headers.filter((h) => h.name.toLowerCase() === "x-orchestration-thread");
    if (ids.length !== 1 || ids[0]?.value !== threadId)
      return yield* failure("role MCP thread header mismatch");
    const server = {
      name,
      url: transport.url,
      headers: mcpServerVariableRecord(transport.headers),
    };
    return { ...launch, server };
  });
});

export function session<P extends Activation["provider"]>(
  admit: Effect.Success<ReturnType<typeof make>>,
  provider: P,
  home?: string,
) {
  type Launch = Extract<Activation, { provider: P }>;
  const bindings = new Map<ThreadId, Launch | undefined>();
  const check = Effect.fn("OrchestrationBridge.activate")(function* (
    id: ThreadId | null,
    cwd?: string | null,
    source?: ThreadId | null,
  ) {
    const launch = yield* admit(
      id,
      provider,
      cwd === undefined && id ? bindings.get(id)?.cwd : cwd,
      home,
      source,
    );
    if (!id) return undefined;
    const previous = bindings.get(id);
    if (
      bindings.has(id) &&
      (previous?.hash !== launch?.hash ||
        previous?.directory !== launch?.directory ||
        !NodeUtil.isDeepStrictEqual(previous?.server, launch?.server))
    )
      return yield* failure("live launch context changed");
    // load verified the discriminant against this adapter, not the requested model.
    const current = launch as Launch | undefined;
    bindings.set(id, current);
    return current;
  });
  return { check, get: (id: ThreadId) => bindings.get(id) };
}

export function permissions(values: Codex) {
  return {
    approvalPolicy: "never",
    approvalsReviewer: "user",
    sandboxPolicy:
      values.sandboxMode === "read-only"
        ? { type: "readOnly", networkAccess: false }
        : {
            type: "workspaceWrite",
            writableRoots: values.writableRoots,
            networkAccess: false,
            excludeTmpdirEnvVar: true,
            excludeSlashTmp: true,
          },
  } as const;
}

export function threadPermissions(values: Codex, resume: boolean) {
  return {
    approvalPolicy: "never",
    sandbox: resume ? "read-only" : values.sandboxMode,
    config: {
      "sandbox_workspace_write.writable_roots": resume ? [] : [...values.writableRoots],
      "sandbox_workspace_write.network_access": false,
      "sandbox_workspace_write.exclude_tmpdir_env_var": true,
      "sandbox_workspace_write.exclude_slash_tmp": true,
    },
  } as const;
}

// The manager can reuse an open runtime or an already loaded thread without
// calling either adapter entry. Keep the guard bound to that runtime's home.
const guard = Symbol.for("orchestration-bridge live admission");
type Check = (
  threadId: ThreadId,
  cwd: string | null | undefined,
) => Effect.Effect<unknown, Refusal>;
export const bind = (check: Check) => ({ [guard]: check });
export function reuse(runtime: object, threadId: ThreadId, cwd: string | null | undefined) {
  return (runtime as { [guard]?: Check })[guard]?.(threadId, cwd) ?? Effect.void;
}
