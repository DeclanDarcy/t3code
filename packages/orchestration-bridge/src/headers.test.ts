import { expect, it } from "@effect/vitest";

import { resolveThreadHeaderReference } from "./headers.ts";

it("resolveThreadHeaderReference resolves T3CODE_THREAD_ID for a non-empty thread id", () => {
  expect(resolveThreadHeaderReference("T3CODE_THREAD_ID", "thread-a")).toBe("thread-a");
  expect(resolveThreadHeaderReference("T3CODE_THREAD_ID", "thread-b")).toBe("thread-b");
});

it("resolveThreadHeaderReference returns undefined for other names or absent/blank thread ids", () => {
  expect(resolveThreadHeaderReference("OTHER_VAR", "thread-a")).toBeUndefined();
  expect(resolveThreadHeaderReference("T3CODE_THREAD_ID", undefined)).toBeUndefined();
  expect(resolveThreadHeaderReference("T3CODE_THREAD_ID", "")).toBeUndefined();
  expect(resolveThreadHeaderReference("T3CODE_THREAD_ID", "   ")).toBeUndefined();
});
