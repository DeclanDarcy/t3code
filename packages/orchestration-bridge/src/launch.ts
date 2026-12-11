import {
  AgentChatFileAttachment,
  ChatImageAttachment,
  CommandId,
  MessageId,
  ModelSelection,
  OrchestrationV2DelegatedFrom,
  type OrchestrationV2LinkOrigin,
  OrchestrationV2RunStatus,
  OrchestrationV2ThreadLaunchWorkspaceStrategy,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
  OrchestrationV2WorkflowOrigin,
  OrchestratorMcpClientRequestId,
  OrchestratorMcpEnvironmentTarget,
  OrchestratorMcpFailure,
  OrchestratorMcpModelSelection,
  type Project,
  ProjectId,
  ProviderInteractionMode,
  RunId,
  RuntimeMode,
  type ServerProvider,
  type ServerSettings,
  T3_PROJECT_FILE_NAME,
  ThreadId,
  ThreadTag,
  ThreadToolOverrides,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import {
  resolveProjectFileBackedSetting,
  resolveProjectSettings,
} from "@t3tools/shared/projectSettings";
import { parseT3ProjectFile } from "@t3tools/shared/t3ProjectFile";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import {
  ORCHESTRATION_ROLE_TAG_PREFIX,
  ORCHESTRATION_TAG,
  ORCHESTRATION_THREAD_LAUNCH_TOOL,
  RESERVED_ORCHESTRATION_ROLES,
} from "./constants.ts";

export const McpAttachmentInput = Schema.Union([
  ChatImageAttachment.mapFields(Struct.omit(["source"])),
  AgentChatFileAttachment,
]);
export type McpAttachmentInput = typeof McpAttachmentInput.Type;

export const OrchestrationThreadLaunchParameters = Schema.Struct({
  environmentId: OrchestratorMcpEnvironmentTarget,
  projectId: Schema.optional(ProjectId),
  scratch: Schema.optional(
    Schema.Boolean.annotate({
      description: "No project: a new Scratch folder. Not with `projectId` or `workspaceStrategy`.",
    }),
  ),
  title: TrimmedNonEmptyString,
  generateTitle: Schema.optional(Schema.Boolean),
  modelSelection: Schema.optional(OrchestratorMcpModelSelection),
  runtimeMode: Schema.optional(RuntimeMode),
  interactionMode: Schema.optional(ProviderInteractionMode),
  workspaceStrategy: Schema.optional(
    OrchestrationV2ThreadLaunchWorkspaceStrategy.annotate({
      description:
        "'worktree': new checkout from `baseRef`. 'existing_worktree': bind `worktreePath`, a project worktree. 'root': project checkout, the default.",
    }),
  ),
  message: Schema.optional(
    Schema.String.check(Schema.isMaxLength(120000)).annotate({
      description: "First prompt. Omit it and `attachments` for idle.",
    }),
  ),
  attachments: Schema.optional(Schema.Array(McpAttachmentInput).check(Schema.isMaxLength(8))),
  outputSchema: Schema.optional(
    Schema.Record(Schema.String, Schema.Json).annotate({
      description: "As in `t3_thread_send`. Needs `message`.",
    }),
  ),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
  delegatedFrom: Schema.optional(OrchestrationV2DelegatedFrom),
  workflowRun: Schema.optional(OrchestrationV2WorkflowOrigin),
  role: TrimmedNonEmptyString.annotate({
    description: "Orchestration role name; becomes the `orchestration-role:<role>` tag.",
  }),
  tags: Schema.optional(
    Schema.Array(ThreadTag).annotate({
      description:
        "Optional extra tags applied alongside `orchestration` and `orchestration-role:<role>`.",
    }),
  ),
  toolOverrides: Schema.optional(
    ThreadToolOverrides.annotate({
      description: "Explicit per-thread tool overrides. Never inherited from any caller.",
    }),
  ),
});
export type OrchestrationThreadLaunchInput = typeof OrchestrationThreadLaunchParameters.Type;

export const OrchestrationThreadLaunchSuccess = Schema.Struct({
  threadId: ThreadId,
  link: Schema.optional(Schema.String),
  projectId: ProjectId,
  modelSelection: ModelSelection,
  runId: Schema.NullOr(RunId),
  status: Schema.NullOr(OrchestrationV2RunStatus),
});
export type OrchestrationThreadLaunchResult = typeof OrchestrationThreadLaunchSuccess.Type;

const decodeThreadTag = Schema.decodeUnknownResult(ThreadTag);

export function composeLaunchTags(
  role: string,
  extraTags?: ReadonlyArray<ThreadTag>,
): Result.Result<ReadonlyArray<ThreadTag>, OrchestratorMcpFailure> {
  const trimmedRole = role.trim();
  if (trimmedRole.length === 0) {
    return Result.fail(
      new OrchestratorMcpFailure({
        code: "invalid_request",
        message: "role must be a non-empty string.",
      }),
    );
  }
  if (RESERVED_ORCHESTRATION_ROLES.has(trimmedRole)) {
    return Result.fail(
      new OrchestratorMcpFailure({
        code: "invalid_request",
        message: `role '${trimmedRole}' is reserved and cannot be used for ${ORCHESTRATION_THREAD_LAUNCH_TOOL}.`,
      }),
    );
  }
  const roleTagResult = decodeThreadTag(`${ORCHESTRATION_ROLE_TAG_PREFIX}${trimmedRole}`);
  if (Result.isFailure(roleTagResult)) {
    return Result.fail(
      new OrchestratorMcpFailure({
        code: "invalid_request",
        message: `role '${trimmedRole}' cannot form a valid thread tag.`,
      }),
    );
  }
  const baseTag = ORCHESTRATION_TAG as ThreadTag;
  const roleTag = roleTagResult.success;
  const composed: Array<ThreadTag> = [baseTag, roleTag];
  const seen = new Set<string>(composed);

  for (const tag of extraTags ?? []) {
    if (tag.startsWith(ORCHESTRATION_ROLE_TAG_PREFIX) && tag !== roleTag) {
      return Result.fail(
        new OrchestratorMcpFailure({
          code: "invalid_request",
          message: `Extra tag '${tag}' conflicts with role '${trimmedRole}'.`,
        }),
      );
    }
    if (!seen.has(tag)) {
      seen.add(tag);
      composed.push(tag);
    }
  }
  return Result.succeed(composed);
}

export function makeOrchestrationBridgeToolkit<
  Dependencies extends Array<Context.Service.Any> = [],
>(options: {
  readonly enabledWhen: McpSchema.EnabledWhen["Service"];
  readonly dependencies?: Dependencies;
}) {
  const launchTool = Tool.make(ORCHESTRATION_THREAD_LAUNCH_TOOL, {
    description:
      "Create an orchestration-managed thread with role tags and explicit tool overrides applied before its first turn. Callable only by outside clients.",
    parameters: OrchestrationThreadLaunchParameters,
    success: OrchestrationThreadLaunchSuccess,
    failure: OrchestratorMcpFailure,
    failureMode: "return" as const,
    ...(options.dependencies === undefined ? {} : { dependencies: options.dependencies }),
  })
    .annotate(Tool.Destructive, true)
    .annotate(Tool.OpenWorld, true)
    .annotate(McpSchema.EnabledWhen, options.enabledWhen);

  return Toolkit.make(launchTool);
}

const NON_REPOSITORY_FATAL =
  /^fatal: (?:not a git repository|gitfile does not point to a valid repository)/im;

function firstLineTitle(text: string): string | undefined {
  const line = text
    .split(/\r?\n/u)
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  return line === undefined || line.length === 0 ? undefined : line.slice(0, 120);
}

export interface OrchestrationLaunchStepInput {
  readonly commandId: CommandId;
  readonly threadId: ThreadId;
  readonly reuseExistingThread?: boolean;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly generateTitle?: boolean;
  readonly titleRenamed?: boolean;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
  readonly toolOverrides?: ThreadToolOverrides;
  readonly workspaceStrategy: OrchestrationV2ThreadLaunchWorkspaceStrategy;
  readonly initialMessage?: {
    readonly messageId: MessageId;
    readonly text: string;
    readonly attachments: ReadonlyArray<McpAttachmentInput>;
    readonly outputSchema?: Readonly<Record<string, Schema.Json>>;
  };
  readonly linkOrigin?: OrchestrationV2LinkOrigin;
  readonly delegatedFrom?: OrchestrationV2DelegatedFrom;
  readonly workflowRun?: OrchestrationV2WorkflowOrigin;
}

export interface OrchestrationLaunchStepResult {
  readonly projection: OrchestrationV2ThreadProjection;
  readonly resumed: boolean;
}

export interface OrchestrationLaunchHost<R = never> {
  readonly isThreadCaller: boolean;
  readonly requestNamespace: string;
  readonly callerRuntimeModeCeiling: RuntimeMode;
  readonly newCommandId: () => Effect.Effect<CommandId, OrchestratorMcpFailure, R>;
  readonly ensureScratchProject: () => Effect.Effect<
    { readonly projectId: ProjectId },
    OrchestratorMcpFailure,
    R
  >;
  readonly getProject: (
    projectId: ProjectId,
  ) => Effect.Effect<Option.Option<Project>, OrchestratorMcpFailure, R>;
  readonly workspaceScanDirectory: (
    cwd: string,
  ) => Effect.Effect<string, OrchestratorMcpFailure, R>;
  readonly getThreadShell: (
    threadId: ThreadId,
  ) => Effect.Effect<OrchestrationV2ThreadShell | null, OrchestratorMcpFailure, R>;
  readonly getSettings: () => Effect.Effect<ServerSettings, OrchestratorMcpFailure, R>;
  readonly getProviders: () => Effect.Effect<
    ReadonlyArray<ServerProvider>,
    OrchestratorMcpFailure,
    R
  >;
  readonly refreshWorkspaceSnapshot: (input: {
    readonly instanceId: ModelSelection["instanceId"];
    readonly cwd: string;
    readonly scanCwd: string;
  }) => Effect.Effect<ReadonlyArray<ServerProvider>, OrchestratorMcpFailure, R>;
  readonly validateModelSelection: (input: {
    readonly providers: ReadonlyArray<ServerProvider>;
    readonly cwd: string | undefined;
    readonly requestedSelection: ModelSelection;
    readonly callerRuntimeMode: RuntimeMode;
  }) => Effect.Effect<ModelSelection, OrchestratorMcpFailure, R>;
  readonly resolveRuntimeMode: (
    ceiling: RuntimeMode,
    requested: RuntimeMode | undefined,
    provider?: {
      readonly modelSelection: ModelSelection;
      readonly supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined;
    },
  ) => Effect.Effect<RuntimeMode, OrchestratorMcpFailure, R>;
  readonly checkWorktreeBase: (input: {
    readonly projectId: ProjectId;
    readonly workspaceStrategy: Extract<
      OrchestrationV2ThreadLaunchWorkspaceStrategy,
      { readonly type: "worktree" }
    >;
  }) => Effect.Effect<void, OrchestratorMcpFailure, R>;
  readonly listWorktreePaths: (
    workspaceRoot: string,
  ) => Effect.Effect<ReadonlyArray<string>, never, R>;
  readonly runGit: (
    cwd: string,
    args: ReadonlyArray<string>,
  ) => Effect.Effect<
    { readonly exitCode: number; readonly stdout: string; readonly stderr: string } | null,
    never,
    R
  >;
  readonly checkOutputSchema: (
    schema: Readonly<Record<string, Schema.Json>>,
    message: {
      readonly text: string;
      readonly attachments: ReadonlyArray<McpAttachmentInput> | undefined;
    },
  ) => string | null;
  readonly isPendingUpload: (attachment: McpAttachmentInput) => boolean;
  readonly launchThread: (
    input: OrchestrationLaunchStepInput,
  ) => Effect.Effect<OrchestrationLaunchStepResult, OrchestratorMcpFailure, R>;
  readonly setThreadTag: (input: {
    readonly commandId: CommandId;
    readonly threadId: ThreadId;
    readonly tag: ThreadTag;
    readonly tagged: boolean;
  }) => Effect.Effect<void, OrchestratorMcpFailure, R>;
  readonly threadLinkFor: (threadId: ThreadId, title: string) => string | undefined;
}

const launchCommandId = Effect.fn("OrchestrationBridge.launchCommandId")(function* (
  namespace: string,
  key: string,
) {
  const crypto = yield* Digest.Digest;
  // @effect-diagnostics-next-line globalJsonInEffect:off - a JSON pair keeps the caller apart from the key.
  const bytes = new TextEncoder().encode(JSON.stringify([namespace, key]));
  const digest = yield* crypto.digest(Digest.sha256, bytes).pipe(
    Effect.mapError(
      () =>
        new OrchestratorMcpFailure({
          code: "orchestration_error",
          message: "The operation could not be completed.",
        }),
    ),
  );
  return CommandId.make(`mcp:orchestration-launch:${Hex.encode(digest)}`);
});

const projectWorktreePath = Effect.fn("OrchestrationBridge.projectWorktreePath")(function* <R>(
  host: OrchestrationLaunchHost<R>,
  workspaceRoot: string,
  worktreePath: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const real = (path: string) => fileSystem.realPath(path).pipe(Effect.orElseSucceed(() => null));
  const registered = yield* host.listWorktreePaths(workspaceRoot);
  const requested = yield* real(worktreePath);
  for (const candidate of registered) {
    if (requested !== null && (yield* real(candidate)) === requested) return candidate;
  }
  return yield* new OrchestratorMcpFailure({
    code: "invalid_request",
    message:
      "worktreePath must be one of the project's git worktrees. t3_worktree_list shows them.",
  });
});

const projectFileThreadEnvMode = Effect.fn("OrchestrationBridge.projectFileThreadEnvMode")(
  function* (workspaceRoot: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const contents = yield* fileSystem
      .readFileString(`${workspaceRoot}/${T3_PROJECT_FILE_NAME}`)
      .pipe(Effect.orElseSucceed(() => null));
    return resolveProjectFileBackedSetting(
      "defaultThreadEnvMode",
      null,
      contents === null ? null : parseT3ProjectFile(contents),
    ).value;
  },
);

const defaultWorktreeStrategy = Effect.fn("OrchestrationBridge.defaultWorktreeStrategy")(function* <
  R,
>(
  host: OrchestrationLaunchHost<R>,
  workspaceRoot: string,
): Effect.fn.Return<
  OrchestrationV2ThreadLaunchWorkspaceStrategy | undefined,
  OrchestratorMcpFailure,
  R
> {
  const unreadable = new OrchestratorMcpFailure({
    code: "orchestration_error",
    message:
      "Could not read the project's current branch for the new worktree. No thread was created. Retry, or pass workspaceStrategy.",
  });
  const commit = yield* host.runGit(workspaceRoot, ["rev-parse", "--verify", "--quiet", "HEAD"]);
  if (commit?.exitCode === 1 || (commit !== null && NON_REPOSITORY_FATAL.test(commit.stderr))) {
    return undefined;
  }
  if (commit?.exitCode !== 0) return yield* unreadable;
  const head = yield* host.runGit(workspaceRoot, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  if (head?.exitCode === 1) return undefined;
  const branch = head?.exitCode === 0 ? head.stdout.trim() : "";
  if (branch.length === 0) return yield* unreadable;
  return { type: "worktree" as const, baseRef: branch };
});

export const executeOrchestrationThreadLaunch = Effect.fn(
  "OrchestrationBridge.executeOrchestrationThreadLaunch",
)(function* <R>(
  input: Omit<OrchestrationThreadLaunchInput, "environmentId">,
  modes: {
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: ProviderInteractionMode;
    readonly linkOrigin: OrchestrationV2LinkOrigin | undefined;
  },
  host: OrchestrationLaunchHost<R>,
): Effect.fn.Return<
  OrchestrationThreadLaunchResult,
  OrchestratorMcpFailure,
  R | FileSystem.FileSystem | Digest.Digest
> {
  if (host.isThreadCaller) {
    return yield* new OrchestratorMcpFailure({
      code: "capability_denied",
      message: "orchestration_thread_launch is only available to outside clients.",
    });
  }

  const tagsResult = composeLaunchTags(input.role, input.tags);
  if (Result.isFailure(tagsResult)) {
    return yield* tagsResult.failure;
  }
  const tags = tagsResult.success;

  const commandId =
    input.clientRequestId === undefined
      ? yield* host.newCommandId()
      : yield* launchCommandId(host.requestNamespace, input.clientRequestId);
  const threadId = ThreadId.make(commandId);
  const messageId = MessageId.make(commandId);
  const attachments = input.attachments ?? [];

  if (input.generateTitle === true && !input.message?.trim() && attachments.length === 0) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "Title generation requires a message or attachments. No thread was created.",
    });
  }
  const schemaProblem =
    input.outputSchema === undefined
      ? null
      : host.checkOutputSchema(input.outputSchema, {
          text: input.message ?? "",
          attachments: input.attachments,
        });
  if (schemaProblem !== null || (input.outputSchema !== undefined && !input.message?.trim())) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: schemaProblem ?? "outputSchema needs a message that asks for the result.",
    });
  }
  if (attachments.some((attachment) => !host.isPendingUpload(attachment))) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "A new thread accepts only pending attachment uploads.",
    });
  }
  if (
    input.scratch === true &&
    (input.projectId !== undefined || input.workspaceStrategy !== undefined)
  ) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message:
        "scratch:true picks its own project and folder; omit projectId and workspaceStrategy.",
    });
  }
  if (input.scratch !== true && input.projectId === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "Pass projectId or scratch:true when launching from an outside client.",
    });
  }

  const projectId =
    input.scratch === true ? (yield* host.ensureScratchProject()).projectId : input.projectId!;

  const launched =
    input.clientRequestId === undefined ? null : yield* host.getThreadShell(threadId);
  const launchedModel =
    launched === null || launched.deletedAt !== null ? undefined : launched.modelSelection;
  const replaying = launchedModel !== undefined;
  if (launched !== null && replaying && launched.projectId !== projectId) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "A launch retry must use the original project.",
    });
  }

  const project =
    replaying && input.workspaceStrategy?.type !== "existing_worktree"
      ? undefined
      : yield* host.getProject(projectId).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () =>
                Effect.fail(
                  new OrchestratorMcpFailure({
                    code: "invalid_request",
                    message: "The project was not found.",
                  }),
                ),
              onSome: Effect.succeed,
            }),
          ),
        );

  const workspaceStrategy =
    project !== undefined && input.workspaceStrategy?.type === "existing_worktree"
      ? {
          ...input.workspaceStrategy,
          worktreePath: yield* projectWorktreePath(
            host,
            project.workspaceRoot,
            input.workspaceStrategy.worktreePath,
          ),
        }
      : input.workspaceStrategy;

  let validatedModelSelection = input.modelSelection;
  if (!replaying && input.modelSelection !== undefined) {
    const requestedSelection = input.modelSelection;
    const cwd =
      workspaceStrategy?.type === "existing_worktree"
        ? workspaceStrategy.worktreePath
        : project?.workspaceRoot;
    const validateWith = (providers: ReadonlyArray<ServerProvider>) =>
      host.validateModelSelection({
        providers,
        cwd,
        requestedSelection,
        callerRuntimeMode: host.callerRuntimeModeCeiling,
      });
    const checked = validateWith(yield* host.getProviders());
    validatedModelSelection = yield* cwd === undefined
      ? checked
      : checked.pipe(
          Effect.catchIf(
            (error) => error.code === "model_unavailable",
            () =>
              host.workspaceScanDirectory(cwd).pipe(
                Effect.flatMap((scanCwd) =>
                  host.refreshWorkspaceSnapshot({
                    instanceId: requestedSelection.instanceId,
                    cwd,
                    scanCwd,
                  }),
                ),
                Effect.flatMap(validateWith),
              ),
          ),
        );
  }

  const projectSettings =
    replaying || project === undefined
      ? undefined
      : resolveProjectSettings(yield* host.getSettings(), projectId, project).settings;

  const requestedStrategy =
    workspaceStrategy === undefined &&
    project !== undefined &&
    projectSettings !== undefined &&
    (projectSettings.defaultThreadEnvMode ??
      (yield* projectFileThreadEnvMode(project.workspaceRoot))) === "worktree"
      ? yield* defaultWorktreeStrategy(host, project.workspaceRoot)
      : workspaceStrategy;

  const strategy =
    projectSettings !== undefined &&
    requestedStrategy?.type === "worktree" &&
    requestedStrategy.startFromOrigin === undefined
      ? {
          ...requestedStrategy,
          startFromOrigin: projectSettings.newWorktreesStartFromOrigin,
        }
      : requestedStrategy;

  if (!replaying && strategy?.type === "worktree") {
    yield* host.checkWorktreeBase({ projectId, workspaceStrategy: strategy });
  }

  const modelSelection =
    launchedModel ??
    validatedModelSelection ??
    (projectSettings
      ? resolveNewThreadModelSelection({
          defaultSelection: projectSettings.defaultModelSelection,
          fallbackSelection: projectSettings.fallbackModelSelection,
          providers: yield* host.getProviders(),
          settings: projectSettings,
          projectId,
          now: DateTime.toEpochMillis(yield* DateTime.now),
        }).selection
      : null) ??
    undefined;
  if (modelSelection === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message:
        "Pass modelSelection: the project has no default model. orchestrator_capabilities lists providers and models.",
    });
  }

  let startedRuntimeMode =
    projectSettings !== undefined && input.runtimeMode === undefined
      ? yield* host
          .resolveRuntimeMode(modes.runtimeMode, projectSettings.defaultRuntimeMode)
          .pipe(Effect.orElseSucceed(() => modes.runtimeMode))
      : modes.runtimeMode;
  if (!replaying) {
    const providers = yield* host.getProviders();
    startedRuntimeMode = yield* host.resolveRuntimeMode(startedRuntimeMode, input.runtimeMode, {
      modelSelection,
      supportedRuntimeModes: providers.find(
        (provider) => provider.instanceId === modelSelection.instanceId,
      )?.supportedRuntimeModes,
    });
  }

  const title = firstLineTitle(input.title) ?? input.title;
  const hasInitialMessage = Boolean(input.message?.trim()) || attachments.length > 0;
  const effectiveStrategy: OrchestrationV2ThreadLaunchWorkspaceStrategy = strategy ?? {
    type: "root",
  };
  // When starting a first turn with a worktree strategy, defer worktree setup to step 3 so tags
  // are applied before worktree preparation and turn startup begin.
  const step1Strategy: OrchestrationV2ThreadLaunchWorkspaceStrategy =
    hasInitialMessage && effectiveStrategy.type === "worktree"
      ? { type: "root" }
      : effectiveStrategy;

  // Step 1: create thread with explicit toolOverrides (no inheritance) and no initial message.
  const created = yield* host.launchThread({
    commandId,
    threadId,
    projectId,
    title,
    ...(input.generateTitle === undefined ? {} : { generateTitle: input.generateTitle }),
    ...(input.generateTitle === true ? {} : { titleRenamed: true }),
    modelSelection,
    runtimeMode: startedRuntimeMode,
    interactionMode: modes.interactionMode,
    ...(input.toolOverrides === undefined ? {} : { toolOverrides: input.toolOverrides }),
    workspaceStrategy: step1Strategy,
    ...(modes.linkOrigin === undefined ? {} : { linkOrigin: modes.linkOrigin }),
    ...(input.delegatedFrom === undefined ? {} : { delegatedFrom: input.delegatedFrom }),
    ...(modes.linkOrigin === undefined || input.workflowRun === undefined
      ? {}
      : { workflowRun: input.workflowRun }),
  });

  const createdThread = created.projection.thread;

  // Step 2: apply orchestration tags via thread.tag.set before any turn starts.
  for (const [index, tag] of tags.entries()) {
    yield* host.setThreadTag({
      commandId: CommandId.make(`${commandId}:tag:${index}`),
      threadId: createdThread.id,
      tag,
      tagged: true,
    });
  }

  // Step 3: start the first turn only after tags are committed to the projection.
  if (!hasInitialMessage) {
    return {
      threadId: createdThread.id,
      link: host.threadLinkFor(createdThread.id, createdThread.title),
      projectId: createdThread.projectId,
      modelSelection: createdThread.modelSelection,
      runId: null,
      status: null,
    };
  }

  const step3Strategy: OrchestrationV2ThreadLaunchWorkspaceStrategy =
    effectiveStrategy.type === "worktree"
      ? effectiveStrategy
      : createdThread.worktreePath !== null
        ? { type: "existing_worktree", worktreePath: createdThread.worktreePath }
        : effectiveStrategy;

  const started = yield* host.launchThread({
    commandId: CommandId.make(`${commandId}:turn`),
    threadId: createdThread.id,
    reuseExistingThread: true,
    projectId,
    title,
    ...(input.generateTitle === undefined ? {} : { generateTitle: input.generateTitle }),
    ...(input.generateTitle === true ? {} : { titleRenamed: true }),
    modelSelection,
    runtimeMode: startedRuntimeMode,
    interactionMode: modes.interactionMode,
    workspaceStrategy: step3Strategy,
    initialMessage: {
      messageId,
      text: input.message ?? "",
      attachments,
      ...(input.outputSchema === undefined ? {} : { outputSchema: input.outputSchema }),
    },
    ...(modes.linkOrigin === undefined ? {} : { linkOrigin: modes.linkOrigin }),
    ...(input.delegatedFrom === undefined ? {} : { delegatedFrom: input.delegatedFrom }),
    ...(modes.linkOrigin === undefined || input.workflowRun === undefined
      ? {}
      : { workflowRun: input.workflowRun }),
  });

  const thread = started.projection.thread;
  const run = started.projection.runs.find((candidate) => candidate.userMessageId === messageId);
  return {
    threadId: thread.id,
    link: host.threadLinkFor(thread.id, thread.title),
    projectId: thread.projectId,
    modelSelection: thread.modelSelection,
    runId: run?.id ?? null,
    status: run?.status ?? null,
  };
});
