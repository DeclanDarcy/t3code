import { createMemoryHistory } from "@tanstack/react-router";
import { WS_METHODS } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import {
  hiddenThreadsToggleLabel,
  THREAD_VISIBILITY_MENU_LABEL,
} from "@t3tools/orchestration-bridge/web";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { AppRoot } from "~/AppRoot";
import * as primaryAuth from "~/environments/primary/auth";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  answerRpc,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  updateFakeServerSettings,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

vi.mock("~/environments/primary/auth", { spy: true });
vi.mock("~/components/ThreadRouteView", () => ({ ThreadRouteView: () => null }));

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

it("E14: sidebar toggle flips hideTaggedThreads and hides/shows orchestration-tagged threads without affecting untagged threads", async () => {
  await using stack = new AsyncDisposableStack();
  const untagged = threadWithHistory("unmanaged-visible", 1);
  const tagged = {
    ...threadWithHistory("orchestration-worker", 1),
    tags: ["orchestration", "orchestration-role:implementer"],
  };

  const patches: Array<Record<string, unknown>> = [];
  stack.use(
    installFakeEnvironment([untagged, tagged], {
      settings: {
        hiddenThreadTags: ["orchestration"],
        hideTaggedThreads: true,
      },
    }),
  );
  stack.use(
    answerRpc(
      WS_METHODS.serverUpdateSettings,
      (input: { readonly patch: Record<string, unknown> }) => {
        patches.push(input.patch);
        return Effect.succeed(updateFakeServerSettings(input.patch));
      },
    ),
  );
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  stack.use(
    vi
      .spyOn(primaryAuth, "resolveInitialServerAuthGateState")
      .mockResolvedValue({ status: "authenticated" }),
  );

  await page.viewport(1400, 900);
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${untagged.id}`] }),
  );
  await router.load();
  const screen = stack.use(await render(<AppRoot router={router} />, { router: false }));

  // With hideTaggedThreads: true, untagged thread is shown and orchestration-tagged thread is hidden.
  await expect.element(screen.getByText(untagged.title)).toBeVisible();
  await expect.element(screen.getByText(tagged.title)).not.toBeInTheDocument();

  // Open sidebar visibility menu: label says hidden threads can be shown.
  const visibilityTrigger = screen.getByRole("button", { name: THREAD_VISIBILITY_MENU_LABEL });
  await visibilityTrigger.click();
  const showItem = page.getByRole("menuitem", {
    name: hiddenThreadsToggleLabel(true),
    exact: true,
  });
  await expect.element(showItem).toBeVisible();
  await showItem.click();

  // Flips hideTaggedThreads to false -> tagged thread becomes visible, untagged stays visible.
  await vi.waitFor(() => {
    expect(patches).toContainEqual({ hideTaggedThreads: false });
  });
  await expect.element(screen.getByText(tagged.title)).toBeVisible();
  await expect.element(screen.getByText(untagged.title)).toBeVisible();

  // Re-open menu: label now says tagged threads can be hidden.
  await visibilityTrigger.click();
  const hideItem = page.getByRole("menuitem", {
    name: hiddenThreadsToggleLabel(false),
    exact: true,
  });
  await expect.element(hideItem).toBeVisible();
  await hideItem.click();

  // Flips hideTaggedThreads back to true -> tagged thread hides again, untagged stays visible.
  await vi.waitFor(() => {
    expect(patches).toEqual([{ hideTaggedThreads: false }, { hideTaggedThreads: true }]);
  });
  await expect.element(screen.getByText(tagged.title)).not.toBeInTheDocument();
  await expect.element(screen.getByText(untagged.title)).toBeVisible();
});
