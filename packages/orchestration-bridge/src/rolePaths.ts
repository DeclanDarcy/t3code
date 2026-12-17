// @effect-diagnostics-next-line nodeBuiltinImport:off -- lstat must distinguish a dangling link from a missing leaf.
import * as NodeFSP from "node:fs/promises";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Launch files always use Windows drive paths.
import * as NodePath from "node:path";

import { refuse } from "./neonFiles.ts";

type Kernel = {
  func: (signature: string) => (...args: never[]) => unknown;
};

export function windowsNames(kernel: Kernel) {
  const compare = kernel.func(
    "int __stdcall CompareStringOrdinal(const char16_t *, int, const char16_t *, int, int)",
  ) as (a: string, n: number, b: string, m: number, fold: number) => number;
  return (a: string, b: string) => {
    if (a.length !== b.length) return false;
    if (a === b) return true;
    const result = compare(a, a.length, b, b.length, 1);
    if (!result) refuse("ordinal comparison unavailable");
    return result === 2;
  };
}

type Same = ReturnType<typeof windowsNames>;
const device = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])$/i;

function validComponent(part: string) {
  return (
    part.length > 0 &&
    !/[. ]$|[:?"<>|\x00-\x1f]|~[0-9]/.test(part) &&
    !device.test(part.split(".", 1)[0]!.replace(/ +$/, ""))
  );
}

export function validGlob(pattern: string) {
  return (
    !/[\\[\]{}]/.test(pattern) &&
    pattern
      .split("/")
      .every((part) => validComponent(part) && (part === "**" || !part.includes("**")))
  );
}

export function lexical(raw: string, cwd?: string) {
  if (!raw.trim() || /^[\\/]/.test(raw) || /[\uD800-\uDFFF]/u.test(raw)) refuse("invalid path");
  const input = raw.replaceAll("/", "\\");
  const absolute = /^[a-z]:\\/i.test(input);
  let base = absolute ? input.slice(0, 3) : cwd;
  if (!base) refuse("absolute local Windows path required");
  const rest = absolute ? input.slice(3) : input;
  if (!rest) return base;
  for (const part of rest.replace(/\\$/, "").split("\\")) {
    if (part === ".") continue;
    if (part.includes("*") || !validComponent(part)) refuse("invalid path component");
    base += (base.endsWith("\\") ? "" : "\\") + part;
  }
  return base;
}

export async function noLinks(file: string, directory: boolean, allowMissingLeaf = false) {
  let current = file.slice(0, 3);
  const components = file.slice(3).split("\\");
  for (const [index, part] of components.entries()) {
    current = NodePath.win32.join(current, part);
    const last = index === components.length - 1;
    const stat = await NodeFSP.lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (!last || !allowMissingLeaf || error.code !== "ENOENT") throw error;
    });
    if (
      stat &&
      (stat.isSymbolicLink() ||
        (last && !directory ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()))
    ) {
      refuse("unsafe launch or log path");
    }
  }
}

function local(final: string) {
  return lexical(final.startsWith("\\\\?\\") ? final.slice(4) : final);
}

type Protection = {
  readonly paths: readonly string[];
  readonly patterns: readonly {
    readonly component: string;
    readonly match: "exact" | "prefix";
    readonly under: string | null;
  }[];
};

export function pathRules(same: Same, protectedList: Protection, additional: readonly string[]) {
  const fixed = [...protectedList.paths, ...additional].map((p) => lexical(p));
  const patterns = protectedList.patterns.map((p) => ({
    ...p,
    under: p.under === null ? null : lexical(p.under),
  }));
  function relative(target: string, root: string) {
    if (!same(target.slice(0, root.length), root)) return undefined;
    if (target.length === root.length) return "";
    if (root.endsWith("\\")) return target.slice(root.length);
    return target[root.length] === "\\" ? target.slice(root.length + 1) : undefined;
  }
  function check(target: string, includeDescendants = false) {
    if (
      fixed.some(
        (p) =>
          relative(target, p) !== undefined ||
          (includeDescendants && relative(p, target) !== undefined),
      )
    )
      refuse("protected path");
    for (const rule of patterns) {
      if (includeDescendants && rule.under !== null && relative(rule.under, target) !== undefined)
        refuse("protected path pattern");
      const tail = rule.under === null ? target : relative(target, rule.under);
      if (
        tail &&
        tail
          .split("\\")
          .some((part) =>
            same(
              rule.match === "prefix" ? part.slice(0, rule.component.length) : part,
              rule.component,
            ),
          )
      )
        refuse("protected path pattern");
    }
    return target;
  }
  async function directory(raw: string, writeRoot = false) {
    const p = check(lexical(raw), writeRoot);
    const resolved = check(local(await NodeFSP.realpath(p)), writeRoot);
    if (!(await NodeFSP.stat(resolved)).isDirectory()) refuse("directory required");
    return resolved;
  }
  return { same, relative, check, directory };
}
