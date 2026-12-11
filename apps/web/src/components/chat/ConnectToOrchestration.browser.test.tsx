import { createMemoryHistory } from "@tanstack/react-router";
import {
  scopeProjectRef,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import {
  ORCHESTRATION_V2_WS_METHODS,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type ThreadGroup,
} from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { createModelSelection } from "@t3tools/shared/model";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
import "~/components/ChatView";
import { draftFanoutSelectionsAtom } from "~/components/chat/chatViewSend";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import {
  answerRpc,
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  PROJECT_ID,
  rejectPendingCommand,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

const insertText = (text: string) => cdp().send("Input.insertText", { text });

const CONNECT_LABEL = "Connect to Orchestration";
const MULTI_MODEL_TOOLTIP =
  "Unavailable when sending to multiple models; an owner thread is one conversation.";

const OWNER_SERVER_SETTINGS = {
  threadGroupsEnabled: true,
  mcpServers: {
    "orchestration-owner": {
      enabled: false,
      transport: {
        type: "http",
        url: "http://127.0.0.1:49999/mcp",
        headers: [],
      },
    },
  },
};

const SCRATCH_PROJECT_ID = ProjectId.make("project-scratch");

async function openDraftComposer(options: {
  readonly slug: string;
  readonly settings?: Record<string, unknown>;
  readonly acceptCommands?: boolean;
  readonly branch?: string | null;
  readonly group?: ThreadGroup;
  readonly scratch?: boolean;
  readonly providers?: ReadonlyArray<unknown>;
  readonly holdCommand?: Parameters<typeof installFakeEnvironment>[1] extends infer O
    ? O extends { readonly holdCommand?: infer H }
      ? H
      : never
    : never;
}) {
  await using stack = new AsyncDisposableStack();
  const projectId = options.scratch === true ? SCRATCH_PROJECT_ID : PROJECT_ID;
  stack.use(
    installFakeEnvironment([], {
      ...(options.acceptCommands === true ? { acceptCommands: true } : {}),
      ...(options.settings === undefined ? {} : { settings: options.settings }),
      ...(options.providers === undefined ? {} : { providers: options.providers }),
      ...(options.holdCommand === undefined ? {} : { holdCommand: options.holdCommand }),
      ...(options.scratch === true
        ? {
            extraProjects: [{ id: SCRATCH_PROJECT_ID, title: "scratch" }],
            scratchWorkspaceRoot: "/workspace/scratch",
          }
        : {}),
    }),
  );
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const draftId = DraftId.make(`draft-orchestration-${options.slug}`);
  const threadId = ThreadId.make(`thread-orchestration-${options.slug}`);
  const projectRef = scopeProjectRef(ENVIRONMENT_ID, projectId);
  const store = useComposerDraftStore.getState();
  if (options.group !== undefined) {
    store.setLogicalProjectDraftThreadId(`${ENVIRONMENT_ID}:${projectId}`, projectRef, draftId, {
      threadId,
      ...(options.branch === undefined ? {} : { branch: options.branch }),
      group: options.group,
    });
  } else {
    store.setProjectDraftThreadId(projectRef, draftId, {
      threadId,
      ...(options.branch === undefined ? {} : { branch: options.branch }),
    });
  }
  const routeThreadKey = scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, threadId));
  appAtomRegistry.set(draftFanoutSelectionsAtom(routeThreadKey), null);
  const router = getRouter(createMemoryHistory({ initialEntries: [`/draft/${draftId}`] }));
  await router.load();
  stack.use(await render(<AppRoot router={router} />, { router: false }));
  const editor = page.getByTestId("composer-editor");
  await expect.element(editor).toBeVisible();
  if (options.scratch !== true) {
    await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  }
  return {
    app: stack.move(),
    threadId,
    routeThreadKey,
    editor,
    connectButton: page.getByRole("button", { name: CONNECT_LABEL, exact: true }),
  };
}

it("E15: hides Connect to Orchestration when orchestration-owner MCP server is not configured", async () => {
  const { app, connectButton } = await openDraftComposer({ slug: "absent" });
  await using _app = app;
  await expect.element(connectButton).not.toBeInTheDocument();
});

it("G10: connected root send on git project issues atomic thread.create with toolOverrides & group then reuseExistingThread launch with root branch and no message.dispatch", async () => {
  const group: ThreadGroup = { id: "grp-owner", name: "Owner Group" };
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "connected-git-root",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
    branch: "feature/owner-root",
    group,
  });
  await using _app = app;

  const launchCalls: Array<Record<string, unknown>> = [];
  using _launch = answerRpc(
    ORCHESTRATION_V2_WS_METHODS.launchThread,
    (input: Record<string, unknown>) => {
      launchCalls.push(input);
      return Effect.succeed({ threadId, sequence: 1 });
    },
  );

  await expect.element(connectButton).toBeVisible();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");
  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(editor);
  await insertText("Start an owner git root thread");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(launchCalls).toHaveLength(1);
  });

  expect(dispatchedCommands().map((command) => command.type)).toEqual(["thread.create"]);
  expect(dispatchedCommands()[0]).toMatchObject({
    type: "thread.create",
    threadId,
    projectId: PROJECT_ID,
    branch: "feature/owner-root",
    toolOverrides: { mcpServers: { "orchestration-owner": true } },
    group,
  });
  expect(launchCalls[0]).toMatchObject({
    threadId,
    projectId: PROJECT_ID,
    reuseExistingThread: true,
    workspaceStrategy: { type: "root", branch: "feature/owner-root" },
  });
});

it("G10: connected root send on Scratch issues thread.create with toolOverrides then reuseExistingThread launch with root strategy and no message.dispatch", async () => {
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "connected-scratch-root",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
    scratch: true,
    branch: null,
  });
  await using _app = app;

  const launchCalls: Array<Record<string, unknown>> = [];
  using _launch = answerRpc(
    ORCHESTRATION_V2_WS_METHODS.launchThread,
    (input: Record<string, unknown>) => {
      launchCalls.push(input);
      return Effect.succeed({ threadId, sequence: 1 });
    },
  );

  await expect.element(connectButton).toBeVisible();
  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(editor);
  await insertText("Start an owner Scratch thread");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(launchCalls).toHaveLength(1);
  });

  expect(dispatchedCommands().map((command) => command.type)).toEqual(["thread.create"]);
  expect(dispatchedCommands()[0]).toMatchObject({
    type: "thread.create",
    threadId,
    projectId: SCRATCH_PROJECT_ID,
    toolOverrides: { mcpServers: { "orchestration-owner": true } },
  });
  expect(launchCalls[0]).toMatchObject({
    threadId,
    projectId: SCRATCH_PROJECT_ID,
    reuseExistingThread: true,
    workspaceStrategy: { type: "root" },
  });
  expect(launchCalls[0]?.workspaceStrategy).not.toHaveProperty("branch");
});

it("G10/E15: leaves unconnected thread creation unchanged", async () => {
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "unchanged",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
  });
  await using _app = app;

  const launchCalls: Array<Record<string, unknown>> = [];
  using _launch = answerRpc(
    ORCHESTRATION_V2_WS_METHODS.launchThread,
    (input: Record<string, unknown>) => {
      launchCalls.push(input);
      return Effect.succeed({ threadId, sequence: 1 });
    },
  );

  await expect.element(connectButton).toBeVisible();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");

  await userEvent.click(editor);
  await insertText("Start a normal thread");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(launchCalls).toHaveLength(1);
  });
  expect(dispatchedCommands()).toEqual([]);
  expect(launchCalls[0]?.reuseExistingThread).toBeUndefined();
});

it("G11: disables and unchecks Connect with tooltip when multiple models are selected, and restores prior choice when returning to one model", async () => {
  const { app, routeThreadKey, connectButton } = await openDraftComposer({
    slug: "multi-model",
    settings: OWNER_SERVER_SETTINGS,
    providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
  });
  await using _app = app;

  await expect.element(connectButton).toBeVisible();
  await expect.element(connectButton).toBeEnabled();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");

  // User turns Connect on in single-model mode.
  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  // Switch to two models: control becomes disabled and unchecked, with tooltip explaining why.
  const fanoutAtom = draftFanoutSelectionsAtom(routeThreadKey);
  appAtomRegistry.set(fanoutAtom, [
    createModelSelection(ProviderInstanceId.make("codex"), "gpt-5.4"),
    createModelSelection(ProviderInstanceId.make("claudeAgent"), "claude-opus-4-6"),
  ]);

  await expect.element(connectButton).toBeDisabled();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");

  // Move pointer away (as after using the model picker), then hover the disabled Connect control.
  await userEvent.unhover(connectButton.element().parentElement!);
  await userEvent.hover(connectButton.element().parentElement!);
  await expect.element(page.getByText(MULTI_MODEL_TOOLTIP, { exact: true })).toBeVisible();

  // Switch back to one model: user's last choice (checked) is restored.
  appAtomRegistry.set(fanoutAtom, null);
  await expect.element(connectButton).toBeEnabled();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");
});

it("G12: failed connected create shows the error, restores the draft, and makes no launch call", async () => {
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "failed-create",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
    holdCommand: (command) => command.type === "thread.create",
  });
  await using _app = app;

  const launchCalls: Array<unknown> = [];
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input: unknown) => {
    launchCalls.push(input);
    return Effect.succeed({ threadId, sequence: 1 });
  });

  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(editor);
  await insertText("Draft text that must be restored");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(dispatchedCommands().map((command) => command.type)).toEqual(["thread.create"]);
  });

  await rejectPendingCommand("Simulated create failure");

  await expect.element(page.getByText("Simulated create failure")).toBeVisible();
  await expect.element(editor).toHaveTextContent("Draft text that must be restored");
  expect(launchCalls).toEqual([]);
});

it("G12: failed connected launch after create shows the error", async () => {
  const { app, editor, connectButton } = await openDraftComposer({
    slug: "failed-launch",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
  });
  await using _app = app;

  class SimulatedLaunchError extends Schema.TaggedError<SimulatedLaunchError>()(
    "SimulatedLaunchError",
    {
      message: Schema.String,
    },
  ) {}

  let launchAttempts = 0;
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, () => {
    launchAttempts += 1;
    return Effect.fail(new SimulatedLaunchError({ message: "Simulated launch failure" }));
  });

  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(editor);
  await insertText("Draft text whose launch fails");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(launchAttempts).toBe(1);
  });

  expect(dispatchedCommands().map((command) => command.type)).toEqual(["thread.create"]);
  await expect.element(page.getByText("Simulated launch failure")).toBeVisible();
});
