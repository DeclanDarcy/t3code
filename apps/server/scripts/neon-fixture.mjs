// ACP v1 over stdio, like agy 1.5.29. Never persist request params or environment values.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeURL from "node:url";
import * as NodeCrypto from "node:crypto";

const [root, ...args] = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const log = arg("--log-file");
const profile = arg("--gemini-dir");
const agent = arg("--agent");
const record = (event) =>
  NodeFS.appendFileSync(NodePath.join(root, "safe.jsonl"), JSON.stringify(event) + "\n");
const mode = () => NodeFS.readFileSync(NodePath.join(root, "mode"), "utf8");
const thread = process.env.T3CODE_THREAD_ID;
record({
  args,
  cwd: process.cwd(),
  names: Object.keys(process.env).sort(),
  thread: thread && /^mcp:(?:neon-\d+|fork|conflict)$/.test(thread) ? thread : null,
});
if (args.includes("--login")) process.exit(1);
if (args[0] === "usage") {
  const expected = NodePath.join(root, "user");
  if (process.env.HOME !== expected || process.env.USERPROFILE !== expected) process.exit(2);
  const buckets = [{ id: "synthetic", remaining_fraction: 1 }];
  console.log(
    JSON.stringify({
      status: "SUCCESS",
      command: { name: "usage", data: { groups: [{ buckets }] } },
    }),
  );
  process.exit(0);
}

const configOptions = [
  {
    id: "model",
    name: "Model",
    type: "select",
    category: "model",
    currentValue: "gemini-test",
    options: [{ value: "gemini-test", name: "Test" }],
  },
];
const tools = ["read_file", "write_file", "edit_file"];
if (agent === "orchestration-optimizer") tools.push("update_steps", "search_web");
const sessions = new Map();
const releaseMetadata = Promise.withResolvers();
const server = NodeHttp.createServer(async (req, res) => {
  if (req.url === "/release-metadata") {
    releaseMetadata.resolve();
    res.end();
    return;
  }
  let text = "";
  for await (const chunk of req) text += chunk;
  const sessionId = JSON.parse(text).conversationId;
  const session = sessions.get(sessionId);
  if (
    req.method !== "POST" ||
    req.url !== "/exa.language_server_pb.LanguageServerService/GetConversationMetadata" ||
    req.headers["connect-protocol-version"] !== "1" ||
    req.headers.traceparent ||
    !session
  ) {
    res.writeHead(400).end();
    return;
  }
  if (!session.ready) {
    res.writeHead(400).end('{"code":"not_found"}');
    return;
  }
  const scenario = mode();
  const attempts = ++session.attempts;
  record({ method: "metadata/request", sessionId });
  if (scenario === "cancel-error") {
    send({
      method: "session/update",
      params: {
        sessionId,
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "first-tool",
          title: "Read file",
          kind: "read",
          status: "in_progress",
        },
      },
    });
  } else if (scenario === "pending-request") {
    ask(sessionId);
  } else if (scenario.startsWith("steer-") || scenario === "stop-refuse") ready(sessionId);
  if (
    ["steer-pass", "steer-refuse", "cancel-error", "pending-request", "stop-refuse"].includes(
      scenario,
    )
  ) {
    await releaseMetadata.promise;
    record({ method: "metadata/released" });
    if (scenario !== "steer-pass") {
      res.writeHead(500).end("{}");
      return;
    }
  } else if (scenario === "fast-reply") {
    res.writeHead(500).end("{}");
    return;
  }
  if (scenario === "delayed-resume-fallback" && attempts === 1) {
    NodeFS.appendFileSync(log, line('Agent "' + agent + '" not found, falling back to default'));
    res.writeHead(404).end();
    return;
  }
  if (
    scenario === "hang" ||
    scenario === "interrupt" ||
    (scenario === "not-found-then-hang" && attempts > 1)
  )
    return;
  if (scenario === "delayed-not-found") {
    res.writeHead(400).end('{"code":"not_found"}');
    return;
  }
  if (scenario === "connection-error" || (scenario === "retry" && attempts === 1)) {
    req.socket.destroy();
    return;
  }
  if (scenario === "retry") {
    if (attempts === 2) {
      res.writeHead(404).end();
      return;
    }
    if (attempts === 3) {
      res.writeHead(400).end('{"code":"not_found"}');
      return;
    }
    if (attempts === 4) {
      res.end("{}");
      return;
    }
  }
  if (scenario === "404" || scenario === "not-found-then-hang") {
    res.writeHead(404).end();
    return;
  }
  if (scenario === "500") {
    res.writeHead(500).end("{}");
    return;
  }
  if (scenario === "not-json") {
    res.end("not-json");
    return;
  }
  const expected = NodeURL.pathToFileURL(
    NodePath.join(
      scenario === "shadow" ? process.cwd() : profile,
      "config",
      "agents",
      agent + ".md",
    ),
  ).href;
  const discovery = {
    agentPath:
      scenario === "non-file"
        ? "https://example.invalid/"
        : scenario === "malformed"
          ? "file:///%ZZ"
          : expected,
  };
  const list = tools.map((name) => ({ name }));
  if (scenario === "missing-tool") list.pop();
  if (scenario === "extra-tool") list.push({ name: "run_command" });
  if (scenario === "bad-name") list.push({ name: 4 });
  const agentConfig = {
    mixinConfig:
      scenario === "missing-mixin" ? undefined : { tools: scenario === "bad-list" ? {} : list },
    customizationDiscovery: ["missing-path", "short-path"].includes(scenario)
      ? undefined
      : discovery,
  };
  const agentScript =
    scenario === "default"
      ? { config: { builtinAgent: {} } }
      : {
          name:
            scenario === "no-agent-fields"
              ? undefined
              : scenario === "wrong-name"
                ? "other"
                : agent,
          config: { agentConfig },
          ...(scenario === "short-path" ? { customizationDiscovery: discovery } : {}),
        };
  res.end(JSON.stringify({ metadata: { agentScript, sections: "NF_PRIVATE_RESPONSE_MARKER" } }));
});
let opens = 0;
let port;
if (log) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
  record({ port });
}
const line = (message) => "I1212 00:00:00.000000 123 session_handlers.go:33] " + message + "\r\n";
const creationSuffix = new Map([
  ["bare", ""],
  ["lowercase-backend", " (backend=lowercase)"],
  ["frontend", " (frontend=X)"],
  ["extra-text", " (backend=X) extra"],
]);
const send = (message) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const answer = (id, result, error) => send({ id, result, error });
const ready = (sessionId) =>
  send({
    method: "session/update",
    params: {
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "ready" },
      },
    },
  });
const ask = (sessionId) =>
  send({
    id: "fixture-question",
    method: "elicitation/create",
    params: {
      sessionId,
      mode: "form",
      message: "Choose a color",
      requestedSchema: {
        type: "object",
        properties: { color: { type: "string", enum: ["Red", "Blue"] } },
        required: ["color"],
      },
    },
  });
const input = NodeReadline.createInterface({ input: process.stdin });
for await (const raw of input) {
  const { id, method, params } = JSON.parse(raw);
  if (method === undefined) continue;
  const scenario = mode();
  record({
    method,
    _meta: params?._meta,
    additionalDirectories: params?.additionalDirectories,
    sessionId: params?.sessionId,
    ...(method === "session/prompt" ? { prompt: params.prompt } : {}),
  });
  if (method === "initialize") {
    answer(id, {
      protocolVersion: 1,
      ...(scenario === "no-version"
        ? {}
        : {
            agentInfo: {
              name: "Antigravity ACP Server",
              version:
                scenario === "install"
                  ? "1.5.5"
                  : scenario === "version"
                    ? "1.5.30"
                    : scenario === "v-version"
                      ? "v1.5.29"
                      : "1.5.29",
            },
          }),
      agentCapabilities: {
        loadSession: true,
        sessionCapabilities: { resume: {}, fork: {}, additionalDirectories: {} },
        promptCapabilities: { image: true },
        auth: { logout: {} },
        mcpCapabilities: { http: true },
        _meta: { antigravity: { systemPrompt: { append: scenario !== "no-append" } } },
      },
      authMethods: [{ id: "oauth-personal", name: "Fixture" }],
    });
  } else if (["session/new", "session/load", "session/resume", "session/fork"].includes(method)) {
    const sessionId =
      method === "session/fork"
        ? NodeCrypto.randomUUID()
        : (params.sessionId ?? NodeCrypto.randomUUID());
    opens++;
    const retry = scenario === "auth-retry" && opens === 1;
    if (log && scenario !== "no-file") {
      if (scenario === "unreadable") NodeFS.mkdirSync(log);
      else {
        let segment =
          opens === 1 && scenario !== "no-port"
            ? line("Language server listening on random port at " + port + " for HTTP")
            : "";
        const request = "ACP Request received: " + method;
        segment += scenario === "no-request" ? request + "\r\n" : line(request);
        segment += line("ACP Request received: session/set_model");
        if (
          ["fallback", "other-fallback"].includes(scenario) ||
          retry ||
          (scenario === "resume-fallback" && method !== "session/new")
        )
          segment += line(
            'Agent "' +
              (scenario === "other-fallback" ? "another" : agent) +
              '" not found, falling back to default',
          );
        NodeFS.appendFileSync(log, segment);
      }
    }
    if (retry) {
      answer(id, undefined, { code: -32000, message: "Authentication required" });
      continue;
    }
    sessions.set(sessionId, { ready: method !== "session/new", attempts: 0 });
    answer(id, {
      ...(method === "session/new" || method === "session/fork" ? { sessionId } : {}),
      configOptions,
      models: {
        currentModelId: "gemini-test",
        availableModels: [{ modelId: "gemini-test", name: "Test" }],
      },
    });
  } else if (method === "session/prompt") {
    const { sessionId } = params;
    const session = sessions.get(sessionId);
    const first = !session.ready;
    if (first) {
      session.ready = true;
      if (log && !["no-file", "unreadable", "no-id"].includes(scenario)) {
        const conversationId = scenario === "wrong-id" ? "different" : sessionId;
        const suffix = creationSuffix.get(scenario) ?? " (backend=BACKEND_TYPE_UNSPECIFIED)";
        const created = line("Created conversation " + conversationId + suffix);
        if (scenario === "late" || scenario === "delayed-not-found")
          setTimeout(() => NodeFS.appendFileSync(log, created), scenario === "late" ? 5500 : 250);
        else NodeFS.appendFileSync(log, scenario === "two-ids" ? created + created : created);
      }
    }
    if (scenario === "interrupt") {
      ready(sessionId);
      continue;
    }
    if (
      first &&
      log &&
      !["normal", "bare", "retry", "auth-retry", "fast-reply"].includes(scenario)
    ) {
      session.held = id;
      continue;
    }
    if (session.held !== undefined) {
      answer(session.held, { stopReason: "end_turn" });
      delete session.held;
    }
    answer(id, { stopReason: "end_turn" });
  } else if (method === "session/cancel") {
    if (scenario === "interrupt") process.exit(0);
    const session = sessions.get(params.sessionId);
    if (session?.held !== undefined) {
      if (scenario === "cancel-error") {
        answer(session.held, undefined, { code: -32800, message: "Request cancelled" });
      } else {
        answer(session.held, { stopReason: "cancelled" });
        if (scenario === "stop-refuse") ask(params.sessionId);
      }
      delete session.held;
    }
  } else if (method === "session/set_config_option") answer(id, { configOptions });
  else if (id !== undefined) answer(id, {});
}
server.closeAllConnections();
server.close();
