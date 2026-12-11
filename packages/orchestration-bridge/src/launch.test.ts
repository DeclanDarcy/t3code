import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  CommandId,
  DEFAULT_SERVER_SETTINGS,
  type OrchestrationV2ThreadProjection,
  type Project,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  ThreadTag,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import {
  composeLaunchTags,
  executeOrchestrationThreadLaunch,
  type OrchestrationLaunchHost,
  type OrchestrationLaunchStepInput,
} from "./launch.ts";

const makeHost = (
  events: Array<string>,
  launches: Array<OrchestrationLaunchStepInput>,
  overrides?: Partial<OrchestrationLaunchHost>,
): OrchestrationLaunchHost => {
  const projectId = ProjectId.make("project-1");
  const modelSelection = {
    instanceId: ProviderInstanceId.make("codex"),
    model: "gpt-5.4",
  };
  return {
    isThreadCaller: false,
    requestNamespace: "client:runner",
    callerRuntimeModeCeiling: "full-access",
    newCommandId: () => Effect.succeed(CommandId.make("cmd-launch-1")),
    ensureScratchProject: () => Effect.succeed({ projectId }),
    getProject: (id) =>
      Effect.succeed(
        id === projectId
          ? Option.some({
              id,
              workspaceRoot: "/tmp/non-git-folder",
              defaultModelSelection: modelSelection,
              scripts: [],
            } as unknown as Project)
          : Option.none(),
      ),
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
    launchThread: (stepInput) =>
      Effect.sync(() => {
        launches.push(stepInput);
        events.push(
          stepInput.initialMessage === undefined ? "create-without-message" : "start-first-turn",
        );
        const runId = stepInput.initialMessage === undefined ? null : RunId.make("run-1");
        return {
          resumed: false,
          projection: {
            thread: {
              id: stepInput.threadId,
              projectId: stepInput.projectId,
              title: stepInput.title,
              modelSelection: stepInput.modelSelection,
              worktreePath: null,
            },
            runs:
              runId === null
                ? []
                : [
                    {
                      id: runId,
                      userMessageId: stepInput.initialMessage!.messageId,
                      status: "preparing",
                    },
                  ],
          } as unknown as OrchestrationV2ThreadProjection,
        };
      }),
    setThreadTag: ({ tag }) =>
      Effect.sync(() => {
        events.push(`tag:${tag}`);
      }),
    threadLinkFor: (threadId) => `t3://thread/${threadId}`,
    ...overrides,
  };
};

it("composeLaunchTags orders orchestration, role tag, and extra tags without duplicates", () => {
  const composed = composeLaunchTags("implementer", [
    ThreadTag.make("orchestration-session:s1"),
    ThreadTag.make("orchestration"),
    ThreadTag.make("orchestration-role:implementer"),
    ThreadTag.make("orchestration-session:s1"),
  ]);
  expect(Result.isSuccess(composed)).toBe(true);
  if (Result.isSuccess(composed)) {
    expect(composed.success).toEqual([
      "orchestration",
      "orchestration-role:implementer",
      "orchestration-session:s1",
    ]);
  }
});

it("composeLaunchTags rejects conflicting orchestration-role tags and reserved roles", () => {
  const composed = composeLaunchTags("implementer", [ThreadTag.make("orchestration-role:watcher")]);
  expect(Result.isFailure(composed)).toBe(true);
  expect(Result.isFailure(composeLaunchTags("owner"))).toBe(true);
  expect(Result.isFailure(composeLaunchTags("owner-thread"))).toBe(true);
});

it.effect(
  "executeOrchestrationThreadLaunch creates thread with overrides, applies tags, then starts turn",
  () =>
    Effect.gen(function* () {
      const events: Array<string> = [];
      const launches: Array<OrchestrationLaunchStepInput> = [];
      const host = makeHost(events, launches);

      const result = yield* executeOrchestrationThreadLaunch(
        {
          projectId: ProjectId.make("project-1"),
          title: "Implement task",
          role: "implementer",
          tags: [ThreadTag.make("orchestration-session:s1")],
          toolOverrides: { mcpServers: { "orchestration-implementer": true } },
          message: "Start implementing.",
        },
        {
          runtimeMode: "full-access",
          interactionMode: "default",
          linkOrigin: undefined,
        },
        host,
      );

      expect(result.threadId).toBe(ThreadId.make("cmd-launch-1"));
      expect(result.runId).toBe(RunId.make("run-1"));
      expect(events).toEqual([
        "create-without-message",
        "tag:orchestration",
        "tag:orchestration-role:implementer",
        "tag:orchestration-session:s1",
        "start-first-turn",
      ]);
      expect(launches).toHaveLength(2);
      expect(launches[0]?.toolOverrides).toEqual({
        mcpServers: { "orchestration-implementer": true },
      });
      expect(launches[0]?.initialMessage).toBeUndefined();
      expect(launches[1]?.reuseExistingThread).toBe(true);
      expect(launches[1]?.initialMessage?.text).toBe("Start implementing.");
    }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.effect("executeOrchestrationThreadLaunch omits toolOverrides when not provided", () =>
  Effect.gen(function* () {
    const events: Array<string> = [];
    const launches: Array<OrchestrationLaunchStepInput> = [];
    const host = makeHost(events, launches);

    yield* executeOrchestrationThreadLaunch(
      {
        projectId: ProjectId.make("project-1"),
        title: "No overrides",
        role: "watcher",
      },
      {
        runtimeMode: "full-access",
        interactionMode: "default",
        linkOrigin: undefined,
      },
      host,
    );

    expect(launches).toHaveLength(1);
    expect(launches[0]?.toolOverrides).toBeUndefined();
    expect(events).toEqual([
      "create-without-message",
      "tag:orchestration",
      "tag:orchestration-role:watcher",
    ]);
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.effect("executeOrchestrationThreadLaunch refuses callers inside a thread", () =>
  Effect.gen(function* () {
    const events: Array<string> = [];
    const launches: Array<OrchestrationLaunchStepInput> = [];
    const host = makeHost(events, launches, { isThreadCaller: true });

    const outcome = yield* executeOrchestrationThreadLaunch(
      {
        projectId: ProjectId.make("project-1"),
        title: "From thread",
        role: "implementer",
      },
      {
        runtimeMode: "full-access",
        interactionMode: "default",
        linkOrigin: undefined,
      },
      host,
    ).pipe(Effect.result);

    expect(Result.isFailure(outcome)).toBe(true);
    expect(launches).toEqual([]);
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.effect("executeOrchestrationThreadLaunch refuses reserved roles owner and owner-thread", () =>
  Effect.gen(function* () {
    for (const role of ["owner", "owner-thread"]) {
      const events: Array<string> = [];
      const launches: Array<OrchestrationLaunchStepInput> = [];
      const host = makeHost(events, launches);
      const outcome = yield* executeOrchestrationThreadLaunch(
        {
          projectId: ProjectId.make("project-1"),
          title: `Reserved ${role}`,
          role,
        },
        {
          runtimeMode: "full-access",
          interactionMode: "default",
          linkOrigin: undefined,
        },
        host,
      ).pipe(Effect.result);

      expect(Result.isFailure(outcome), role).toBe(true);
      expect(launches, role).toEqual([]);
    }
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
