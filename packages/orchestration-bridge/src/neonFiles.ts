// @effect-diagnostics-next-line nodeBuiltinImport:off -- The profile writer needs exclusive creates and lstat without following Windows junctions.
import * as NodeFSP from "node:fs/promises";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- C8 uses Windows separators on every host, independently of filesystem paths.
import * as NodePath from "node:path";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- C5 hashes the exact thread bytes; concurrent writers need distinct filenames.
import * as NodeCrypto from "node:crypto";
import { builtins, type AgentSpec } from "./policy.ts";

import { Refusal } from "./refusal.ts";

export function refuse(reason: string): never {
  throw new Refusal({ message: "Orchestration launch check: " + reason });
}

export function agentFile(profile: string, slug: string) {
  return NodePath.join(profile, "config", "agents", "orchestration-" + slug + ".md");
}

export function agentBytes({ slug, tools }: AgentSpec) {
  return [
    "---",
    "name: orchestration-" + slug,
    "description: Orchestration role agent (" + slug + ")",
    "mainAgent: true",
    "subagent: false",
    "model: inherit",
    "excludeDefaultComponents: false",
    "inheritMcp: false",
    "inheritCustomizations: true",
    "tools:",
    ...tools.map((name) => "  - " + name),
    "---",
    "Orchestration role agent: " + slug + ".",
    "",
  ].join("\n");
}

export function hookBytes({ slug, tools, laneHook }: AgentSpec) {
  const names = builtins
    .filter(
      (name) =>
        name !== "call_mcp_tool" &&
        (!tools.includes(name) || ["read_file", "write_file", "edit_file"].includes(name)),
    )
    .sort();
  const matcher = "^(" + names.join("|") + ")$";
  const command = laneHook.exe + " pre-tool-use --role " + slug + " --state " + laneHook.stateRoot;
  return (
    JSON.stringify({
      "orchestration-lane": { PreToolUse: [{ matcher, hooks: [{ type: "command", command }] }] },
    }) + "\n"
  );
}

const missing = (err: unknown) => (err as NodeJS.ErrnoException).code === "ENOENT";

export async function writeAgent(profile: string, spec: AgentSpec) {
  const file = agentFile(profile, spec.slug);
  const expected = Buffer.from(agentBytes(spec));
  try {
    const current = await NodeFSP.lstat(file).catch((error) => {
      if (!missing(error)) throw error;
    });
    if (current?.isFile() && expected.equals(await NodeFSP.readFile(file))) return;
    const temp = file + "." + NodeCrypto.randomUUID() + ".tmp";
    await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
    await NodeFSP.writeFile(temp, expected, { flag: "wx" });
    try {
      await NodeFSP.rename(temp, file);
    } finally {
      await NodeFSP.unlink(temp).catch(() => undefined);
    }
  } catch {
    refuse("agent file not written");
  }
}

const emptyMcp = '{"mcpServers": {}}';
const profileEntries = [
  "AGENTS.md",
  "GEMINI.md",
  "config/hooks.json",
  "config/plugins",
  "config/plugins.json",
  "config/skills",
  "config/skills.json",
  "antigravity-cli/skills",
];

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function decode(bytes: Buffer) {
  return utf8.decode(bytes);
}

class Findings {
  readonly items: string[] = [];
  readonly root: string;
  readonly scope: string;
  constructor(root: string, scope: string) {
    this.root = root;
    this.scope = scope;
  }
  add(relative: string, reason?: string) {
    this.items.push(
      this.scope + ":" + relative.replaceAll("/", "\\") + (reason ? " (" + reason + ")" : ""),
    );
  }
  async inspect(relative: string) {
    try {
      return await NodeFSP.lstat(NodePath.join(this.root, relative));
    } catch (error) {
      if (missing(error)) return undefined;
      this.add(relative, "unreadable");
      return null;
    }
  }
  async forbid(relative: string) {
    if (await this.inspect(relative)) this.add(relative);
  }
  async list(relative: string) {
    try {
      return await NodeFSP.readdir(NodePath.join(this.root, relative), { withFileTypes: true });
    } catch (error) {
      if (!missing(error)) this.add(relative, "unreadable");
      return [];
    }
  }
}

async function checkMcpConfig(profile: string, findings: Findings) {
  const relative = "config/mcp_config.json";
  const file = NodePath.join(profile, relative);
  try {
    let bytes: Buffer;
    try {
      bytes = await NodeFSP.readFile(file);
    } catch (error) {
      if (!missing(error)) throw error;
      await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
      // Publish complete bytes without replacing a file created by another profile user.
      if (
        !(await NodeFSP.lstat(file).catch((statError) => {
          if (!missing(statError)) throw statError;
        }))
      ) {
        const temp = file + "." + NodeCrypto.randomUUID() + ".tmp";
        await NodeFSP.writeFile(temp, emptyMcp, { flag: "wx" });
        try {
          await NodeFSP.link(temp, file);
        } catch (linkError) {
          if ((linkError as NodeJS.ErrnoException).code !== "EEXIST") throw linkError;
        } finally {
          await NodeFSP.unlink(temp);
        }
      }
      bytes = await NodeFSP.readFile(file);
    }
    try {
      const value: unknown = JSON.parse(decode(bytes));
      if (JSON.stringify(value) !== '{"mcpServers":{}}') findings.add(relative, "not empty");
    } catch {
      findings.add(relative, "unparseable");
    }
  } catch {
    findings.add(relative, "unreadable");
  }
}

async function profileFindings(profile: string) {
  const findings = new Findings(profile, "profile");
  await Promise.all([
    ...profileEntries.map((name) => findings.forbid(name)),
    checkMcpConfig(profile, findings),
  ]);
  return findings.items;
}

function sorted(items: string[]) {
  return items.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).join(", ");
}

export async function checkProfile(profile: string) {
  const items = await profileFindings(profile);
  if (items.length)
    throw new Refusal({ message: "Orchestration profile check: refused: " + sorted(items) });
}

function ruleStatus(text: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split("\n")
    .map((line) => line.replace(/\r$/, ""));
  if (lines[0] !== "---") return "ok";
  let trigger = false;
  for (const line of lines.slice(1)) {
    if (line === "---") return trigger ? "trigger" : "ok";
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const key = /^([A-Za-z0-9_-]+):(?:\s+.*)?$/.exec(line)?.[1];
    if (!key) return "unparseable";
    if (key === "trigger") trigger = true;
  }
  return "unparseable";
}

async function inspectRules(findings: Findings, folder: string) {
  const entries = await findings.list(folder);
  await Promise.all(
    entries.map(async (entry) => {
      const relative = folder + "/" + entry.name;
      if (entry.isDirectory()) await inspectRules(findings, relative);
      else if (entry.isSymbolicLink()) findings.add(relative, "unreadable");
      else if (/\.md$/i.test(entry.name)) {
        try {
          const status = ruleStatus(
            decode(await NodeFSP.readFile(NodePath.join(findings.root, relative))),
          );
          if (status !== "ok") findings.add(relative, status === "trigger" ? undefined : status);
        } catch {
          findings.add(relative, "unreadable");
        }
      }
    }),
  );
}

export function linkReason(stat: { isSymbolicLink: () => boolean }) {
  return stat.isSymbolicLink() ? "link" : undefined;
}
async function checkHook(findings: Findings, spec: AgentSpec) {
  const relative = ".agents/hooks.json";
  const file = NodePath.join(findings.root, relative);
  try {
    const stat = await NodeFSP.lstat(file);
    if (linkReason(stat)) findings.add(relative, "link");
    else if (!stat.isFile()) findings.add(relative, "unreadable");
    else if (!Buffer.from(hookBytes(spec)).equals(await NodeFSP.readFile(file)))
      findings.add(relative, "bytes differ");
  } catch (error) {
    findings.add(relative, missing(error) ? "missing" : "unreadable");
  }
}

async function inspectRoot(root: string, scope: string, spec: AgentSpec) {
  const findings = new Findings(root, scope);
  const inspectFolder = async (folder: string) => {
    const own = scope === "cwd" && folder === ".agents";
    const stat = await findings.inspect(folder);
    if (!stat) {
      if (own && stat === undefined) findings.add(".agents/hooks.json", "missing");
      return;
    }
    if (own && stat.isSymbolicLink()) {
      findings.add(folder, "link");
      return;
    }
    const [entries] = await Promise.all([
      findings.list(folder),
      own ? checkHook(findings, spec) : Promise.resolve(),
    ]);
    const subchecks: Promise<void>[] = [];
    for (const entry of entries) {
      const name = entry.name.toLowerCase();
      if (
        ["plugins", "plugins.json", "skills", "skills.json"].includes(name) ||
        (!own && name === "hooks.json")
      ) {
        findings.add(folder + "/" + entry.name);
      }
      if (name === "agents") {
        subchecks.push(
          findings.list(folder + "/agents").then((files) => {
            for (const file of files) {
              if (!file.isDirectory() && /^orchestration-.*\.md$/i.test(file.name))
                findings.add(folder + "/agents/" + file.name);
            }
          }),
        );
      }
      if (name === "rules") subchecks.push(inspectRules(findings, folder + "/rules"));
    }
    if (subchecks.length) await Promise.all(subchecks);
  };
  await Promise.all([
    ...["AGENTS.md", "GEMINI.md", ".gemini/skills"].map((name) => findings.forbid(name)),
    ...[".agents", ".agent", "_agents"].map(inspectFolder),
  ]);
  return findings;
}

async function prefix(findings: Findings) {
  const folder = ".orchestration";
  const relative = folder + "/prefix.md";
  try {
    const directory = await NodeFSP.lstat(NodePath.join(findings.root, folder));
    if (directory.isSymbolicLink()) {
      findings.add(folder, "link");
      return;
    }
    if (!directory.isDirectory()) refuse("prefix unreadable");
    const file = NodePath.join(findings.root, relative);
    if (linkReason(await NodeFSP.lstat(file))) {
      findings.add(relative, "link");
      return;
    }
    return decode(await NodeFSP.readFile(file));
  } catch (error) {
    if (!missing(error)) refuse("prefix unreadable");
  }
}

export async function checkLaunch(
  profile: string,
  cwd: string,
  extraRoots: readonly string[],
  threadId: string,
  spec: AgentSpec,
) {
  await writeAgent(profile, spec);
  const session = NodePath.join(
    spec.laneHook.stateRoot,
    NodeCrypto.createHash("sha256").update(threadId).digest("hex") + ".json",
  );
  const prefixFindings = new Findings(cwd, "cwd");
  const checkFile = (name: string, file: string) =>
    NodeFSP.stat(file).then(
      (s) => (s.isFile() ? undefined : name + " (missing)"),
      () => name + " (missing)",
    );
  const [cwdFindings, extraFindings, profileItems, exeMissing, sessionMissing, prefixResult] =
    await Promise.all([
      inspectRoot(cwd, "cwd", spec),
      Promise.all(extraRoots.map((root, i) => inspectRoot(root, "extra" + (i + 1), spec))),
      profileFindings(profile),
      checkFile("laneHook.exe", spec.laneHook.exe),
      checkFile("session file", session),
      prefix(prefixFindings).then(
        (append) => ({ ok: true as const, append }),
        (error: unknown) => ({ ok: false as const, error }),
      ),
    ]);
  if (!prefixResult.ok) throw prefixResult.error;
  const items = [
    ...cwdFindings.items,
    ...extraFindings.flatMap((f) => f.items),
    ...profileItems,
    ...(exeMissing ? [exeMissing] : []),
    ...(sessionMissing ? [sessionMissing] : []),
    ...prefixFindings.items,
  ];
  if (items.length) refuse("refused: " + sorted(items));
  return prefixResult.append;
}

export async function prepareLog(file: string) {
  try {
    await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
  } catch {
    throw new Refusal({ message: "Orchestration agent check: evidence unreadable" });
  }
}
