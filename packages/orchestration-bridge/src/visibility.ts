import type { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as Policy from "./policy.ts";

export interface VisibilityCheckOptions {
  readonly method: string;
  readonly target: string;
}

export const filterSearchTools = <T extends { readonly name: string }>(
  policy: Policy.OrchestrationBridgePolicy["Service"] | undefined,
  threadId: ThreadId | undefined,
  tools: ReadonlyArray<T>,
): Effect.Effect<ReadonlyArray<T>> => {
  if (policy === undefined || threadId === undefined) return Effect.succeed(tools);
  return Effect.map(policy.evaluateThread(threadId), (decision) =>
    tools.filter((tool) =>
      Policy.isToolAllowedByDecision(decision, tool.name, { allowDeferredMeta: false }),
    ),
  );
};

export const makePolicyVisibilityCheck = Effect.fn("OrchestrationBridge.makePolicyVisibilityCheck")(
  function* (readCallingThreadId: Effect.Effect<ThreadId | undefined>) {
    const policy = yield* Policy.OrchestrationBridgePolicy;
    // Untraced: runs once per tool on every list request and on every call.
    return Effect.fnUntraced(function* ({ method, target }: VisibilityCheckOptions) {
      if (method !== "tools/list" && method !== "tools/call") return true;
      const threadId = yield* readCallingThreadId;
      if (threadId === undefined) return true;
      return yield* policy.isToolAllowedForThread(threadId, target, {
        allowDeferredMeta: true,
      });
    });
  },
);
