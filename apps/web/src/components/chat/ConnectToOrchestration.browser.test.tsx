import { createMemoryHistory } from "@tanstack/react-router";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { ORCHESTRATION_V2_WS_METHODS, ThreadId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { CONNECT_TO_ORCHESTRATION_LABEL } from "@t3tools/orchestration-bridge/web";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
import "~/components/ChatView";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  answerRpc,
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  PROJECT_ID,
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

const OWNER_SERVER_SETTINGS = {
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

async function openDraftComposer(options: {
  readonly slug: string;
  readonly settings?: Record<string, unknown>;
  readonly acceptCommands?: boolean;
}) {
  await using stack = new AsyncDisposableStack();
  stack.use(
    installFakeEnvironment([], {
      ...(options.acceptCommands === true ? { acceptCommands: true } : {}),
      ...(options.settings === undefined ? {} : { settings: options.settings }),
    }),
  );
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const draftId = DraftId.make(`draft-orchestration-${options.slug}`);
  const threadId = ThreadId.make(`thread-orchestration-${options.slug}`);
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), draftId, { threadId });
  const router = getRouter(createMemoryHistory({ initialEntries: [`/draft/${draftId}`] }));
  await router.load();
  stack.use(await render(<AppRoot router={router} />, { router: false }));
  const editor = page.getByTestId("composer-editor");
  await expect.element(editor).toBeVisible();
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  return {
    app: stack.move(),
    threadId,
    editor,
    connectButton: page.getByRole("button", { name: CONNECT_TO_ORCHESTRATION_LABEL, exact: true }),
  };
}

it("E15: hides Connect to Orchestration when orchestration-owner MCP server is not configured", async () => {
  const { app, connectButton } = await openDraftComposer({ slug: "absent" });
  await using _app = app;
  await expect.element(connectButton).not.toBeInTheDocument();
});

it("E15: creates thread with orchestration-owner toolOverrides when Connect to Orchestration is chosen", async () => {
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "connected",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
  });
  await using _app = app;

  const launchCalls: Array<unknown> = [];
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input: unknown) => {
    launchCalls.push(input);
    return Effect.succeed({ threadId, sequence: 1 });
  });

  await expect.element(connectButton).toBeVisible();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");
  await connectButton.click();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(editor);
  await insertText("Start an owner thread");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(dispatchedCommands().map((command) => command.type)).toEqual([
      "thread.create",
      "thread.tool-overrides.set",
      "message.dispatch",
    ]);
  });

  const [createCommand, overridesCommand, dispatchCommand] = dispatchedCommands();
  expect(createCommand).toMatchObject({ type: "thread.create", threadId });
  expect(overridesCommand).toMatchObject({
    type: "thread.tool-overrides.set",
    threadId,
    toolOverrides: { mcpServers: { "orchestration-owner": true } },
  });
  expect(dispatchCommand).toMatchObject({ type: "message.dispatch", threadId });
  expect(launchCalls).toEqual([]);
});

it("E15: leaves thread creation unchanged when Connect to Orchestration is not chosen", async () => {
  const { app, threadId, editor, connectButton } = await openDraftComposer({
    slug: "unchanged",
    settings: OWNER_SERVER_SETTINGS,
    acceptCommands: true,
  });
  await using _app = app;

  const launchCalls: Array<unknown> = [];
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input: unknown) => {
    launchCalls.push(input);
    return Effect.succeed({ threadId, sequence: 1 });
  });

  await expect.element(connectButton).toBeVisible();
  await expect.element(connectButton).toHaveAttribute("aria-pressed", "false");

  await userEvent.click(editor);
  await insertText("Start a normal thread");
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => {
    expect(launchCalls).toHaveLength(1);
  });
  expect(dispatchedCommands()).toEqual([]);
});
