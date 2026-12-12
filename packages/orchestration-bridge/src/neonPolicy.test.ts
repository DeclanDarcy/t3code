// @effect-diagnostics-next-line nodeBuiltinImport:off -- Read the committed policy as bytes for the digest control.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Compare against independent C3/C4 digests.
import * as NodeCrypto from "node:crypto";
import * as PlatformCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it, expect } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as Policy from "./policy.ts";
import { agentBytes, hookBytes } from "./neonFiles.ts";

const example = NodeFS.readFileSync(new URL("./testdata/neon.txt", import.meta.url), "utf8");
const sha = (value: string) => NodeCrypto.createHash("sha256").update(value).digest("hex");
const digest = "666409bbd31be46a7d408ccc0e5305ddd5e94d9af12cf841b9a52b23866100a1";
const changes = [
  ['"version": 2', '"version": 3'],
  ['"build-auditor"', '"Build-Auditor"'],
  ['"implementer"', '"owner"'],
  ['"read_file",\n          "write_file",\n          "edit_file"', ""],
  ['"update_steps"', '"read_file"'],
  ['"write_file",\n          "edit_file"', '"run_shell"'],
  [/"laneHook": \{[^}]+\},/, ""],
  [/D:.*\.exe/, "bin\\\\hook.exe"],
  ["b3b-example\\\\lane-state", "b3b example\\\\lane-state"],
  ['"version"', '"extra":1,"version"'],
  ['"tools"', '"model":"x","tools"'],
  ['"t3Tools": []', '"t3Tools":[" "]'],
  ["bin\\\\orchestration", "bin/orchestration"],
  ["lane-state", "lane;state"],
  [/D:.*\.exe/, "D:\\\\"],
  [/D:.*lane-state/, "D:\\\\"],
  ...[
    "D:\\.",
    "D:\\.\\.\\",
    "D:\\..",
    "D:\\x\\..",
    "D:\\x\\.\\..",
    "D:\\x\\\\y",
    "D:\\x\\\\",
    "D:\\CON\\x",
    "D:\\x\\nul.txt",
    "D:\\PROGRA~1\\x",
    "D:\\x.\\y",
    "D:\\x\\...",
    "D:\\PrN",
    "D:\\aux.bak.exe",
    "D:\\CONIN$",
    "D:\\conout$.txt",
    "D:\\Com1",
    "D:\\LPT9.txt",
    "D:\\com¹",
    "D:\\LPT².ext",
    "D:\\com³",
    "D:\\a~0b",
  ].flatMap((path) =>
    [/D:.*\.exe/, /D:.*lane-state/].map(
      (match) => [match, JSON.stringify(path).slice(1, -1)] as const,
    ),
  ),
] as const;
it.effect("TF6: C2 startup log, agent/hook bytes, warnings and fail-closed visibility", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(yield* fs.makeTempDirectoryScoped(), "policy.json");
    expect(sha(example)).toBe(digest);
    const laneHook = {
      exe: "D:\\x\\.\\.\\hook.exe",
      stateRoot: "D:\\CONx\\.x\\a..b\\COM0\\LPT10\\a~b\\",
    };
    const valid = example.replace(
      /"laneHook": \{[^}]+\}/,
      '"laneHook": ' + JSON.stringify(laneHook),
    );
    const loaded = Policy.parsePolicyJson(valid, file, sha(valid));
    if (loaded._tag !== "loaded") return expect.fail("C7 paths did not load");
    expect(loaded.agents?.get("optimizer")?.laneHook).toEqual(laneHook);
    for (const [i, raw] of [example, ...changes.map(([a, b]) => example.replace(a, b))].entries()) {
      yield* fs.writeFileString(file, raw);
      const recorded: string[] = [];
      const capture = Logger.make(({ logLevel, message }) =>
        recorded.push(logLevel + " " + JSON.stringify(message)),
      );
      const policy = yield* Effect.service(Policy.OrchestrationBridgePolicy).pipe(
        Effect.provide(Policy.layer),
        Effect.provideService(HostProcess.Environment, { ORCHESTRATION_BRIDGE_POLICY: file }),
        Effect.provide(Logger.layer([capture], { mergeWithExisting: false })),
      );
      const state = policy.policyState;
      const allowed = yield* policy
        .isToolAllowedForThread(ThreadId.make("managed"), "t3_thread_read")
        .pipe(
          Effect.provideService(
            Policy.RequestThreadTags,
            Policy.makeRequestThreadTags(() =>
              Effect.succeed({
                _tag: "found",
                tags: ["orchestration", "orchestration-role:watcher"],
              }),
            ),
          ),
        );
      expect(allowed, "N" + i).toBe(i === 0);
      if (i) {
        expect(state._tag, "N" + i).toBe("invalid");
        expect(recorded[0]).toContain("Warn");
        expect(recorded[0]).toContain("Invalid orchestration bridge policy file.");
        continue;
      }
      expect(recorded[0]).toContain("Loaded orchestration bridge policy.");
      expect(recorded[0]).toContain(digest);
      expect(recorded[0]).toContain('"roleCount":15');
      if (state._tag !== "loaded") return expect.fail("C2 did not load");
      for (const [slug, agent, hook] of [
        [
          "build-auditor",
          "82be70cb5d5f4c59bdc7d5313fab25d74ce34833e9d3cbbca4669578961697e3",
          "6d0542d62545f271bfe0fe75d39c0ccea3d3b64d2ff11db23eaa09f53f9b37b5",
        ],
        [
          "optimizer",
          "d2a91d2296e4a693e923baebb8cc6b87615eb011060da80267c8c9361ca01812",
          "d2112eaf71aac287f43fba9f9e071a7a2b14e26e959f669fcc50003cbe46bfda",
        ],
      ] as const) {
        const spec = state.agents!.get(slug)!;
        expect(sha(agentBytes(spec))).toBe(agent);
        expect(sha(hookBytes(spec))).toBe(hook);
      }
    }
  }).pipe(Effect.provide(Layer.merge(NodeServices.layer, PlatformCrypto.layer))),
);
