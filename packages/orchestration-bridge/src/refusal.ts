import * as Schema from "effect/Schema";

export class Refusal extends Schema.TaggedError<Refusal>()("OrchestrationRefusal", {
  message: Schema.String,
}) {}

export function reason(error: unknown) {
  for (let depth = 0; depth < 16 && error instanceof Error; depth++) {
    if (isRefusal(error)) return error.message;
    error = error.cause;
  }
  return undefined;
}

export const isRefusal = Schema.is(Refusal);
