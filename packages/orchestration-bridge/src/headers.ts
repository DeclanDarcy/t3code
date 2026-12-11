import { ORCHESTRATION_THREAD_ID_ENV } from "./constants.ts";

export function resolveThreadHeaderReference(
  name: string,
  threadId: string | undefined,
): string | undefined {
  if (name !== ORCHESTRATION_THREAD_ID_ENV) return undefined;
  const trimmed = threadId?.trim();
  return trimmed !== undefined && trimmed.length > 0 ? trimmed : undefined;
}
