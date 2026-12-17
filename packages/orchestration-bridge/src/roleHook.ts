// @effect-diagnostics-next-line nodeBuiltinImport:off -- C7 distinguishes dangling links from new files and requires append-before-read.
import * as NodeFSP from "node:fs/promises";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- C7 operates on lexical Windows paths.
import * as NodePath from "node:path";
import * as Predicate from "effect/Predicate";
import * as DateTime from "effect/DateTime";
import type { ClaudeActivation } from "./roleLaunch.ts";
import { lexical, noLinks, validGlob } from "./rolePaths.ts";

type Rules = ClaudeActivation["rules"];

function glob(pattern: string, relative: string, same: Rules["same"]) {
  const names = relative.split("\\").filter(Boolean);
  const matches = (part: string, name: string) => {
    if (!part.includes("*")) return same(part, name);
    const runs = part.split("*");
    const first = runs.shift()!;
    const last = runs.pop()!;
    const end = name.length - last.length;
    if (
      first.length > end ||
      !same(name.slice(0, first.length), first) ||
      !same(name.slice(end), last)
    )
      return false;
    let start = first.length;
    for (const run of runs) {
      while (start + run.length <= end && !same(name.slice(start, start + run.length), run))
        start++;
      start += run.length;
      if (start > end) return false;
    }
    return true;
  };
  const prefixes = new Array<boolean>(names.length + 1).fill(false);
  prefixes[0] = true;
  for (const part of pattern.split("/")) {
    if (part === "**") {
      for (let i = 0; i < names.length; i++) prefixes[i + 1] ||= prefixes[i]!;
    } else {
      for (let i = names.length; i > 0; i--)
        prefixes[i] = prefixes[i - 1]! && matches(part, names[i - 1]!);
      prefixes[0] = false;
    }
  }
  return prefixes[names.length]!;
}

async function resolveTarget(target: string, rules: Rules, search: boolean) {
  try {
    const resolved = await NodeFSP.realpath(target);
    return { resolvedPath: rules.check(lexical(resolved), search), exists: true };
  } catch (error) {
    if (!Predicate.hasProperty(error, "code") || error.code !== "ENOENT") throw error;
    const entry = await NodeFSP.lstat(target).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "ENOENT") throw cause;
    });
    if (entry) throw error;
    const parent = await rules.directory(NodePath.win32.dirname(target));
    return {
      resolvedPath: rules.check(lexical(NodePath.win32.basename(target), parent), search),
      exists: false,
    };
  }
}

function control(relative: string, same: Rules["same"]) {
  return (
    ["AGENTS.md", "GEMINI.md"].some((name) => same(relative, name)) ||
    [".agents", ".agent", "_agents", ".orchestration", ".gemini"].some((name) =>
      same(relative.split("\\", 1)[0]!, name),
    )
  );
}

export async function preToolUse(
  launch: ClaudeActivation,
  tool: string,
  input: unknown,
  toolUseId: string,
) {
  const { rules, claude, writes, reads } = launch;
  const write = tool === "Edit" || tool === "Write";
  const roots = write ? writes : reads;
  const deny = (reason: string) => ({
    hookSpecificOutput: {
      hookEventName: "PreToolUse" as const,
      permissionDecision: "deny" as const,
      permissionDecisionReason:
        reason +
        " Allowed roots: " +
        (roots === null ? "unprotected paths" : roots.join(", ") || "none"),
    },
  });
  const allow = {
    hookSpecificOutput: {
      hookEventName: "PreToolUse" as const,
      permissionDecision: "allow" as const,
    },
  };
  const prefix = "mcp__" + launch.server.name + "__";
  if (tool.startsWith(prefix) && /^[A-Za-z0-9_.-]+$/.test(tool.slice(prefix.length))) return allow;
  if (
    !claude.tools.some((name) => tool === name) ||
    claude.disallowedTools?.includes(tool) ||
    !Predicate.isObject(input)
  )
    return deny("Tool not permitted.");
  try {
    const search = tool === "Glob" || tool === "Grep";
    const rawPath = search
      ? Object.hasOwn(input, "path")
        ? input.path
        : launch.cwd
      : input.file_path;
    if (typeof rawPath !== "string") return deny("Path required.");
    const pattern = search ? input.pattern : null;
    if (
      search &&
      (typeof pattern !== "string" || !pattern || (tool === "Glob" && !validGlob(pattern)))
    )
      return deny("Invalid search pattern.");
    if (
      tool === "Grep" &&
      Object.hasOwn(input, "glob") &&
      (typeof input.glob !== "string" || !validGlob(input.glob))
    )
      return deny("Invalid search glob.");
    const target = rules.check(lexical(rawPath, launch.cwd), search);
    const { resolvedPath, exists } = await resolveTarget(target, rules, search);
    const relative = roots?.flatMap((root) => {
      const tail = rules.relative(resolvedPath, root);
      return tail === undefined ? [] : [tail];
    });
    if (relative?.length === 0) return deny("Outside allowed roots.");
    if (write) {
      const local = rules.relative(resolvedPath, launch.directory);
      if (
        (local !== undefined && control(local, rules.same)) ||
        relative?.some(
          (tail) =>
            control(tail, rules.same) ||
            claude.denyWriteGlobs?.some((p) => glob(p, tail, rules.same)),
        )
      )
        return deny("Protected write.");
    } else if (claude.readLogPath) {
      const log = lexical(claude.readLogPath);
      await noLinks(log, false, true);
      await NodeFSP.appendFile(
        log,
        JSON.stringify({
          time: DateTime.formatIso(DateTime.nowUnsafe()),
          threadId: launch.threadId,
          toolUseId,
          tool,
          rawPath,
          resolvedPath,
          exists,
          pattern,
        }) + "\n",
      );
    }
    return allow;
  } catch {
    return deny("Invalid or protected path, or read log unavailable.");
  }
}
