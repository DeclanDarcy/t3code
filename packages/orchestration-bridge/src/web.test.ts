import { expect, it } from "@effect/vitest";

import { hiddenThreadsToggleLabel } from "./web.ts";

it("hiddenThreadsToggleLabel describes whether hidden threads are shown", () => {
  expect(hiddenThreadsToggleLabel(true)).toBe("Show hidden threads");
  expect(hiddenThreadsToggleLabel(false)).toBe("Hide tagged threads");
});
