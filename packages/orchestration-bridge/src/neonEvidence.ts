// @effect-diagnostics-next-line nodeBuiltinImport:off -- Read just the named spawn log, line by line, with deadline cancellation.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- No HTTP redirects, proxy, or propagation of application tracing headers.
import * as NodeHttp from "node:http";
import * as NodeURL from "node:url";
import * as NodeReadline from "node:readline";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- The same abort signal bounds file reads, HTTP and retry waits.
import * as NodeTimersPromises from "node:timers/promises";
import { isRefusal, Refusal } from "./refusal.ts";
import { agentFile } from "./neonFiles.ts";
import type { AgentSpec } from "./policy.ts";

export function agentError(detail: string) {
  return new Refusal({ message: "Orchestration agent check: " + detail });
}
const unreadable = () => agentError("evidence unreadable");
const wrongAgent = () => agentError("agent not applied");

type Segment = {
  method: string;
  sequence: number;
  conversations: number;
  matches: boolean;
  fallback: boolean;
};
type Request = { method: string; sequence: number; sessionId: string };

async function evidence(file: string, request: Request, signal: AbortSignal) {
  let port: number | undefined, current: Segment | undefined, target: Segment | undefined;
  const stream = NodeFS.createReadStream(file, { signal });
  const lines = NodeReadline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const message = /\S+:\d+\] (.*)$/.exec(line)?.[1];
      if (!message) continue;
      const listening = /^Language server listening on random port at (\d+) for HTTP$/.exec(
        message,
      );
      if (listening) port = Number(listening[1]);
      const open = /^ACP Request received: session\/(new|load|resume|fork)$/.exec(message);
      if (open) {
        current = {
          method: open[1]!,
          sequence: (current?.sequence ?? 0) + 1,
          conversations: 0,
          matches: false,
          fallback: false,
        };
        if (
          request.method !== "new" &&
          current.sequence === request.sequence &&
          current.method === request.method
        )
          target = current;
      }
      if (!current) continue;
      if (/^Agent ".*" not found, falling back to default$/.test(message)) current.fallback = true;
      const created = /^Created conversation (\S+)$/.exec(message);
      if (created) {
        current.conversations++;
        if (
          request.method === "new" &&
          current.method === "new" &&
          created[1] === request.sessionId
        ) {
          current.matches = true;
          target = current;
        }
      }
    }
  } finally {
    lines.close();
    stream.destroy();
  }
  if (target?.fallback) throw wrongAgent();
  if (target?.matches && target.conversations !== 1) throw agentError("no evidence");
  return { ready: target !== undefined, port };
}

function field(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function checkMetadata(body: unknown, profile: string, spec: AgentSpec) {
  const script = field(field(body, "metadata"), "agentScript");
  const name = field(script, "name");
  const config = field(script, "config");
  const builtin = field(config, "builtinAgent") !== undefined;
  if (name === undefined) {
    if (builtin) throw wrongAgent();
    return false;
  }
  const agent = field(config, "agentConfig");
  const tools = field(field(agent, "mixinConfig"), "tools");
  const uri = field(field(agent, "customizationDiscovery"), "agentPath");
  if (!Array.isArray(tools) || typeof uri !== "string" || !/^file:\/+/i.test(uri))
    throw unreadable();
  const declared = new Set<string>();
  for (const entry of tools) {
    const tool = field(entry, "name");
    if (typeof tool !== "string") throw unreadable();
    declared.add(tool);
  }
  let actual: string;
  try {
    const url = new URL(uri);
    if (url.search || url.hash) throw unreadable();
    actual = NodeURL.fileURLToPath(url);
  } catch {
    throw unreadable();
  }
  if (
    name !== "orchestration-" + spec.slug ||
    builtin ||
    actual.toLowerCase() !== agentFile(profile, spec.slug).toLowerCase()
  )
    throw wrongAgent();
  const missing = spec.tools.filter((tool) => !declared.has(tool)).sort();
  const extra = [...declared].filter((tool) => !spec.tools.includes(tool)).sort();
  if (missing.length || extra.length)
    throw agentError(
      "declared tools differ: missing [" +
        missing.join(", ") +
        "], extra [" +
        extra.join(", ") +
        "]",
    );
  return true;
}

function metadata(
  port: number,
  sessionId: string,
  profile: string,
  spec: AgentSpec,
  signal: AbortSignal,
) {
  return new Promise<boolean>((resolve, reject) => {
    const request = NodeHttp.request(
      {
        hostname: "127.0.0.1",
        port,
        method: "POST",
        signal,
        path: "/exa.language_server_pb.LanguageServerService/GetConversationMetadata",
        headers: { "Content-Type": "application/json", "Connect-Protocol-Version": "1" },
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("error", () => resolve(false));
        response.on("data", (chunk: string) => {
          text += chunk;
        });
        response.on("end", () => {
          if (response.statusCode === 404) {
            resolve(false);
            return;
          }
          try {
            const body: unknown = JSON.parse(text);
            if (field(body, "code") === "not_found") {
              resolve(false);
              return;
            }
            if (response.statusCode !== 200) throw unreadable();
            resolve(checkMetadata(body, profile, spec));
          } catch (error) {
            reject(isRefusal(error) ? error : unreadable());
          }
        });
      },
    );
    request.on("error", () => resolve(false));
    request.end(JSON.stringify({ conversationId: sessionId }));
  });
}

// Capped stepped backoff cuts early-readiness overshoot while keeping the 5 s ceiling and K2 re-reads.
const pollDelays = [10, 10, 15, 15, 15, 25, 40, 60, 100] as const;

export async function verify(
  file: string,
  profile: string,
  spec: AgentSpec,
  request: Request,
  cancel: AbortSignal,
) {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(5000)]);
  let poll = 0;
  try {
    while (!signal.aborted) {
      const { ready, port } = await evidence(file, request, signal);
      if (ready && port && (await metadata(port, request.sessionId, profile, spec, signal))) return;
      const delay = pollDelays[Math.min(poll++, pollDelays.length - 1)]!;
      await NodeTimersPromises.setTimeout(delay, undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted) throw isRefusal(error) ? error : unreadable();
  }
  throw agentError("no evidence");
}
