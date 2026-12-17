# Fork B5

The original hand-in below describes `65e2ffb7d1`. [Fix round 1](#fix-round-1) records F1–F6; [Fix round 2](#fix-round-2) records F7–F9. [Fix round 3](#fix-round-3) records F10–F13 and the live-trace rulings. [Fix round 4](#fix-round-4) records F14–F15 and the full turn-start result. [Fix round 5](#fix-round-5) records F16–F18 and the restart-note deviation.

Base verified: `o-fork-b5` at `06782639edf63f61b5bb1552d7a78918545689e8`.

## Candidate for P-1/P-2

`454de3cdce0f938984f2fa28edb4eb9c70299095` — launch-file v1 reader and admission, Codex start/fork mode, read-only loads, per-turn sandbox, approval and question handling. The candidate's native test is in `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.test.ts` under `B5 orchestration_thread_launch`.

Unverified at commit: the offline seed marker was not yet present. Not a qualification or a P9 release. Live probes belong to the OPO.

**History only.** The 2026-12-17 owner decision supersedes the candidate's Codex permissions. P-1 and P-2 are **inapplicable, not passed**. The OPO's recorded probe result was commands blocked by policy without a configured Windows sandbox. Neither the probes nor a Codex out-of-root write denial is part of B5 acceptance now. Other live checks remain with the OPO.

## What changed and what the native runs observed

The numbered sites below refer to the [B5 seam inventory](SEAMS.md#b5-seam-inventory). It gives a base line, current marker line and purpose for **each** edit. Adapter and service paths below are relative to `apps/server/src/orchestration-v2/`; bridge paths are relative to `packages/orchestration-bridge/`.

| Sites | Code and entry points |
| --- | --- |
| B5.1–48 | `Adapters/CodexAdapterV2.ts:1`, thread encoder :1863, admission :2410/2448, native events :2948/6872, turns :8792, implicit load :9230, runtime methods :9362–10847. |
| B5.49–82 | `Adapters/ClaudeAdapterV2.ts:1`, registration :2038/2075, options :2766, admission :6661/6918, query ownership :15025, turn :15635, steer :16357, runtime methods :16631–17320. |
| B5.83–90, 94–95 | `ProviderSessionManager.ts:5`, entitlement :578/603/785, cached loads :2907/3573; `src/servers.ts:3,108` (existing server export, role-only selection). |
| B5.91–93, 107–109 | `ProviderTurnStartService.ts:3,958,1516` and `ProviderTurnControlService.ts:1,453,475`: portable fork and text at the worker. |
| B5.96–106, 110 | `ContextHandoffService.ts:1,379,433,442,511,520,595,605,694`, `packages/provider-core/src/server/handoffBudget.ts:155,161` and `testkit/ProviderReplayHarness.ts:438`. Use destination status in legacy, delta, portable and recovery history. |
| New bridge implementation for B5.1/49/94 | `src/roleLaunch.ts:30,86,112,126,144,160,167,182,261,334,377` (shape, file, policy, binding and reuse); `src/rolePaths.ts:12,26,38,59,91` (ordinal comparison, spelling and containment); `src/roleHook.ts:12,49,67,76` (globs, final target, control files, installed Claude hook). |

No driver edit: `apps/server/src/server.ts:844–846` already supplies policy and projection to hydration. `apps/server/src/provider/Drivers/{CodexDriver.ts:268,CodexManagedProvider.ts:249,ClaudeDriver.ts:198}` construct the adapters there. No edit to contracts, policy schema, launch parameters, recordings or lockfile.

### Expected → observed (E1–E10)

The Windows adapter cases share `Adapters/CodexAdapterV2.testkit.ts:24`. They call the production `executeOrchestrationThreadLaunch` at :108 with a native test host, capture the generated ID and tags, put an A4d-shaped file on disk under its hash and exercise the real adapters. Doubles supply the projection and MCP session, Codex stdio and Claude query boundary. This tests the fork, not A4d publication, a live model, or OS sandbox effectiveness.

- **E1 — refuse before a provider request.** `Adapters/CodexAdapterV2.test.ts:936` goes through `openSession`, `ensureThread`, `startTurn`, `resumeTurn`, `resumeThread` and `forkThread`. The request count stays fixed on missing, malformed and mismatched input, extra and duplicate keys, invalid UTF-8, wrong roots, junctions, either home instructions file, invalid projection/tags and missing, duplicate or wrong-header MCP. Removing the file blocks live start, resume and ensure. `Adapters/ClaudeAdapterV2.test.ts:1235` exercises the corresponding Claude entries, including invalid writer options, refused tagged-source fork and loss of the file before resume without another query or prompt. The TF8 Codex-destination expectation alone changed in `apps/server/src/provider/Drivers/Neon.test.ts:2009` (six inserted lines, DEC-B5 TF8 ruling). :1992 and :2031 cover the three tagged-source refusals before target open/history, the no-role-tag control and both unchanged Antigravity destinations.
- **E2 — per-session values.** Same-role Codex threads share a runtime. Two distinct native IDs receive different prefixes, headers and fixed answers but the same full-access policy. Two same-role Claude sessions on one adapter have separate tools, prompts and headers. The tests also exercise an untagged Codex source and managed/unmanaged message controls. These native cases do not claim a live concurrent-provider probe.
- **E3 — only the entitled server.** `ProviderSessionManager.test.ts:2758` calls `ProviderSessionManagerV2.open` through the existing access scenario; managed Codex rows now assert zero or exactly one role server separately from gateway eligibility. Untagged controls, dropped-server warnings and both gateway checks remain. Both recorded configurations contain just `orchestration-implementer` with that thread's header. Only Codex supplies `omit_tools_from: ["code_mode","deferred"]`. Neither includes the foreign/T3 server. `Adapters/ClaudeAdapterV2.test.ts:3182,3279` exercises the actual SDK query runner with the native CLI double: registration error and timeout separately return a refusal, one spawn, no retry.
- **E4 — exact prefix separate from the packet; no sender note for managed destinations.** The adapter cases check text including CRLF and the separate packet. `ProviderTurnStartService.test.ts:2232` and `ProviderTurnControlService.test.ts:396` compare managed and normal start/steer with sender provenance. `ContextHandoffService.test.ts:142` calls `prepareProviderHandoff` on the same source for two targets, retaining its thread ID and omitting the note only for the managed target. No Codex role turn `additionalContext`. The destination decision also covers Neon; the launch options do not.
- **E5 — exact thread config.** Recorded start, resume and fork carry the file's developer and base text, disabled web search, multi-agent (both switches), image generation, goals, plugins, apps, sleep, agents and update-plan switches, the shell flag, disabled discovered skills and zero project-doc bytes. A valid untagged source forks with the target's file.
- **E6 — never ask the user.** The Codex test drives command, file, permission, elicitation, legacy exec and patch requests plus a pending async question. It checks the native responses, the two exact fixed texts by thread for both question IDs, and absence of UI request events through a terminal notification.
- **E7 (replaced by owner decision, 2026-12-17) — Codex full access.** `Adapters/CodexAdapterV2.test.ts:936` records `danger-full-access` and `approvalPolicy: "never"` on start, restart resume and fork. Each of the four runtime modes (approval-required, auto-accept-edits, auto and full-access) sends `sandboxPolicy: { type: "dangerFullAccess" }` and `approvalPolicy: "never"` despite a conflicting read-only override. No explicit network override, workspace roots, Windows sandbox config or `windowsSandbox/*` RPC. This is request evidence, not a live provider probe.
- **E8 — closed Claude query.** The native queries show preset plus exact prefix and custom prefix alone, `bypassPermissions`, empty setting sources, strict MCP, both memory settings off, hosted MCP disabled, explicit tools plus disallowed Agent, no launch-argument overrides, forced search, T3 wildcards, plugins or SubagentStart. Both attach PreToolUse.
- **E9 — hook-time decisions.** The installed hook in the Claude case admits Read, Grep, Glob, Edit, Write and role MCP; denies shells, Agent, foreign MCP, malformed paths, escaping search, out-of-root access and a denied write; records the three reads before permission and denies on log failure. See the exact rules below.
- **E10 — seam accounting.** 110 new numbered markers including the scoped harness change. The older marker moves are listed separately. The harness diff is limited to base :438–440 per DEC-B5's corrected replay ruling; no fixture was re-recorded. The four recording scripts are covered by `apps/server/tsconfig.json`'s `scripts` include.

## Launch file v1 as read

- `src/roleLaunch.ts` classifies the current projected thread through the existing policy decision. A managed target needs one known, nonreserved role slug, the actual driver, and a v2 lane state root. The existing snapshot stores the root on each Neon spec. With no Neon spec, only bytes matching the startup policy SHA-256 can supply it; a missing root or changed snapshot is not an alternate policy.
- The reader opens `launch/<lowercase sha256(UTF-8 threadId)>.json` under that root, checking each component without following links, requiring a single-link regular file, decoding UTF-8 strictly and rejecting duplicate object keys and unknown fields. The common object has version 1, the exact thread ID, role slug, provider, protected paths and patterns, spool root and exactly the matching provider object. Live bindings compare the file hash, resolved cwd and effective server. Publication, cleanup and lane reuse belong to A4d.
- `src/rolePaths.ts` validates local absolute drive paths and performs Windows ordinal, case-insensitive component/prefix checks. Protected paths are lexical; the instance, lane state, spool and effective Codex home are additional exclusions. A pattern has a slash-free component, exact/prefix match and a nullable lexical base. When present, the base itself is not searched. Checks precede target resolution and repeat on OS-final paths. Writable roots cannot contain a fixed protected entry. No role table or protected path list is copied into the fork.
- The Codex object carries nonblank exact developer and base text, shell switch and one of the two fixed native-question replies. `sandboxMode`, `writableRoots` and `networkAccess` are validated but **not applied: owner full-access decision 2026-12-17**. V1 still requires false for networkAccess and either workspace-write with distinct roots including cwd or read-only with no roots. The effective home cannot contain either AGENTS file. All managed Codex loads, turns and forks run full access, including the network as full access leaves it. These fields no longer confine a Codex session. Claude is unchanged.
- The Claude object carries a subset of Read, Grep, Glob, Edit and Write, optional disallowed tools plus Agent, preset_append/custom mode, nonblank exact prompt text, write roots, optional C7 write-denial globs, null or nonempty read roots and an optional thread-hashed log under reads. A write tool requires write roots. The mandatory hook checks the operation, role MCP namespace, path spelling, protected entries, final target, containing roots and write-denial globs. For a new leaf it requires an existing resolved parent and no dangling link. A configured log records time, threadId, toolUseId, tool, rawPath, resolvedPath, exists and pattern before returning permission. This is hook-time enforcement, not OS isolation or proof a file was opened.
- Both providers require the one matching HTTP role registration with its exact resolved thread header. T3 sender notes are suppressed according to the destination in start, steer and history, not by modifying stored messages. Non-role branches retain the original encoders. Neon only shares the sender-note change.


## Refusals and hook decisions

`src/neonFiles.ts:11` and `src/roleLaunch.ts:165` use the existing `OrchestrationRefusal` carrier. The exact launch message is `Orchestration launch check: ` plus one of the following details (the file name in the AGENTS check is literal). The adapters retain the refusal through their error envelopes. `beforePrompt` marks local refusal so a failed offer isn't counted as a delivered prompt.

- Projection, policy, transfer: `thread projection unavailable`, `thread lookup failed`, `thread not found`, `unreadable_thread_tags`, `policy_unset`, `policy_missing`, `policy_invalid`, `missing_role_tag`, `multiple_role_tags`, `unknown_role`, `invalid managed role`, `laneHook.stateRoot required`, `policy changed since startup`, `fork source unavailable`, `fork refused`.
- File and identity: `unsafe launch or log path`, `unsafe launch file`, `launch file missing or unreadable`, `invalid launch UTF-8 or JSON`, `duplicate launch key`, `invalid launch v1 keys or values`, `launch thread, role or provider mismatch`, `launch context unavailable`.
- Effective paths: `effective cwd required`, `ordinal comparison unavailable`, `invalid path`, `absolute local Windows path required`, `invalid path component`, `protected path`, `protected path pattern`, `directory required`, `duplicate write root`, `invalid write denial glob`, `invalid read log path`.
- Provider constraints: `isolated Codex home required`, `invalid Codex home`, `Codex home contains AGENTS.md`, `Codex home contains AGENTS.override.md`, `Codex sandbox mode, writable roots and cwd disagree`, `Claude edits require write roots`, `Codex skill list unavailable`, `Codex skill list incomplete`.
- Session and registration: `missing or ambiguous role MCP server`, `role MCP thread header mismatch`, `live launch context changed`, `native thread mismatch`, `resume thread mismatch`, `live Claude thread mismatch`, `Claude MCP registration timed out`, `Claude MCP registration failed`.
- A Claude hook denial is a native `PreToolUse` deny, not a retry. It says `Tool not permitted.`, `Path required.`, `Invalid search pattern.`, `Invalid search glob.`, `Outside allowed roots.`, `Protected write.` or `Invalid or protected path, or read log unavailable.`, followed by ` Allowed roots: ` and the resolved roots separated by comma-space, `none` or `unprotected paths`.

## E11 — checks and comparison

**E11 outcome: no remaining failure unique to head was observed. The suites are not green.** The raw server head had 250 failed assertions and two file-level errors. One was the superseded manager expectation below. The other **249 assertions and two file-level errors** also failed alone on the pinned base. This is a comparison after the targeted reruns, not a new aggregate run. The union below includes a base-only CLI assertion too. Five head failures passed on the D: base but failed on the C: base under the same drive placement as head. Two more agent-scope failures failed differently on D: and identically on C:. Both base locations are shown. The fork's stock paths were not changed to address host failures. Chromium was unavailable in the isolated profile; no download or live-browser substitution was made.

Base `06782639edf63f61b5bb1552d7a78918545689e8`; implementation `65e2ffb7d123747167e753a5027b8d26a86ff6eb` on `o-fork-b5`. Windows, Node 26.14.0, pnpm 12.26.0, Vitest 5.1.2. The checkout and pinned base archive were installed with `--offline --frozen-lockfile --ignore-scripts --store-dir D:\fork-build\b5\pnpm-store` after SEEDED, exit 0 (535.30 s checkout; 1,170.11 s D: archive; 325.51 s C: archive). No registry fetch, provider, replay recording, live instance or OPO probe. Separate synthetic profile, home and temp directories; tests used the repository's testkits.

- `vp run --no-cache lint packages/orchestration-bridge packages/provider-core apps/server`: 1,793 files, zero errors, ten warnings outside changed files, 2.9 s, exit 0. The three package typechecks (`vp run --no-cache --filter <package> typecheck`) passed: bridge 0.98 s, provider-core 2.40 s, server 8.05 s, each exit 0. Server includes the four replay recorders. Informational Effect suggestions were not errors.
- The earlier six-file targeted rerun passed 15 tests (726 filtered, 33.92 s, exit 0). After replacement of E7 the native case passed alone (3.83 s); bridge 18/18 (5.03 s), Codex adapter 211/211 (81.30 s standalone wall, **not a base comparison**) and Codex replay 28/28 (183.06 s) all exited 0. The same six-worker batch's file times were 44.30 s base / 52.13 s head for Codex (210/210 vs 211/211), 23.21 s / 27.19 s for Claude (338/2 vs 341/2) and 304.26 s / 295.98 s for Neon (117/117 each).
- **RV11 correction.** The fresh Opus [review, RV11 and Q5](C:/kernritsu/cca-scratch/o-fork-b5-review/REVIEW.md:135) compared the original `06782639ed` and `ace5167d02` with warm-up then ABBA/BAAB, same single-worker runner, summing durations only for shared names. Codex median 33.28 → 33.90 s (+0.62 s, 1.9%; all four paired increases 0.56–3.40 s, within-run-series range 23–57 s); Claude 21.09 → 16.52 s. The review found no measurable product-path slowdown. The focused Codex ranges overlapped without the new test; a same-worker after-effect was inferred, not isolated. These are the reviewer's observations at the original revisions, not new round-one measurements.
- `ProviderSessionManager.test.ts:2758` originally required foreign servers even in a managed Codex session (G6–G9). That old assertion passed alone at base (5.48 s) and failed alone in the initial head run (3.30 s). E3 changes this expectation, not the gateway's upstream eligibility check. At `1d2e165cb8` the corrected test passed alone (6.98 s) and all 68 tests in that file passed (20.65 s), both exit 0. No production change to satisfy a stale test. The separate replay harness correction is recorded under the settled question below.
- Provider-core's `src/server/instanceEnvironment.test.ts:134` expects forward slashes, but native Windows home expansion returns backslashes. Same failure alone at base (1.41 s) and head (1.16 s), one selected, exit 1 each; unchanged.
- The full package runs used `vp test run --no-cache --fileParallelism --maxWorkers=6` with explicit tracked test paths. Each report's file list was compared against its manifest. The head run was rolling: groups before a subsequent change are **not** relabelled fresh. The manager correction and final E7 results above supersede their earlier affected runs; the other files' results stand. Results below are raw observations, not a claim that a single final all-green invocation occurred. Durations are elapsed seconds including process startup; P/F/S = passed/failed/skipped. File-level setup or collection errors are not additional failed assertions.

| Package | Files | Base P/F/S · seconds · exit | Initial head P/F/S · seconds · exit |
| --- | ---: | --- | --- |
| orchestration-bridge | 6 | 18/0/0 · 30.22 s · 0 | 18/0/0 · 5.51 s · 0 |
| provider-core | 22 | 105/1/33 · 9.79 s · 1 | 105/1/33 · 3.82 s · 1 |
| server | 558 | 6528/245/164 + 2 file-level · 6143.17 s · 1 | 6531/250/164 + 2 file-level · 5973.18 s · 1 |

Server batches use consecutive files from the sorted tracked list, 35 at a time except the last. Nonzero means the individual command exited 1, not a single process spanning all batches.

| Server files (one-based) | Base P/F/S · seconds · exit | Initial head P/F/S · seconds · exit |
| --- | --- | --- |
| 1–35 | 225/3/8 · 238.79 s · 1 | 225/3/8 · 153.53 s · 1 |
| 36–70 | 218/47/6 + 1 file-level · 129.70 s · 1 | 218/47/6 + 1 file-level · 129.66 s · 1 |
| 71–105 | 201/9/4 · 33.00 s · 1 | 200/10/4 · 27.43 s · 1 |
| 106–140 | 396/3/3 · 642.51 s · 1 | 396/3/3 · 665.02 s · 1 |
| 141–175 | 281/1/0 · 102.98 s · 1 | 281/1/0 · 69.22 s · 1 |
| 176–210 | 1161/9/11 · 160.95 s · 1 | 1166/9/11 · 142.11 s · 1 |
| 211–245 | 479/7/0 · 371.37 s · 1 | 481/8/0 · 367.23 s · 1 |
| 246–280 | 433/4/0 · 430.06 s · 1 | 433/4/0 · 400.56 s · 1 |
| 281–315 | 627/5/1 · 832.69 s · 1 | 627/5/1 · 837.86 s · 1 |
| 316–350 | 121/2/0 · 318.01 s · 1 | 121/2/0 · 318.29 s · 1 |
| 351–385 | 322/12/52 + 1 file-level · 55.72 s · 1 | 319/15/52 + 1 file-level · 44.03 s · 1 |
| 386–420 | 287/37/41 · 614.47 s · 1 | 287/37/41 · 613.02 s · 1 |
| 421–455 | 372/3/9 · 43.18 s · 1 | 372/3/9 · 48.49 s · 1 |
| 456–490 | 287/33/0 · 243.97 s · 1 | 287/33/0 · 245.54 s · 1 |
| 491–525 | 421/42/0 · 391.91 s · 1 | 421/42/0 · 383.40 s · 1 |
| 526–558 | 697/28/29 · 1533.85 s · 1 | 697/28/29 · 1527.80 s · 1 |

### Dedicated replay integration run

All 11 `apps/server/src/orchestration-v2/testkit/*Replay*.integration.test.ts` files, three workers, no cache, both from C: with D: scratch. Both ran 165 tests, 164 passed, **one failed**, none skipped, exit 1; base 390.59 s wall, head 401.93 s wall. Counts below are pass/fail at **each** revision. Times per file are Vitest end minus start, not additive across workers.

| Suite | P/F | Base s | Head s |
| --- | ---: | ---: | ---: |
| AcpRegistryReplayFixtures | 14/0 | 103.93 | 81.97 |
| ClaudeReplayFixtures | 39/1 | 304.37 | 229.63 |
| CodexReplayFixtures | 28/0 | 193.77 | 151.55 |
| CursorReplayFixtures | 11/0 | 51.55 | 71.38 |
| FxReplayFixtures | 11/0 | 39.98 | 94.19 |
| KiroReplayFixtures | 16/0 | 63.69 | 141.60 |
| MuseReplayFixtures | 8/0 | 22.37 | 71.38 |
| OpenCodeReplayFixtures | 24/0 | 150.56 | 128.23 |
| OrchestratorReplayRecovery | 4/0 | 66.75 | 29.13 |
| OrchestratorReplayRestartBackgroundNote | 1/0 | 33.40 | 8.42 |
| PiReplayFixtures | 8/0 | 33.07 | 76.67 |

The failure was `command_output_streaming/claudeAgent`: the assertion expected a running command's output, got undefined. Alone it failed identically at base (9.23 s) and head (9.28 s), each one selected, exit 1. Underlying cause unknown. No fixture changed.

### Storage-cleanup cases with colliding names

`apps/server/src/storageCleanup.test.ts:2912` has four parameter rows but only two distinct full names. The runner's title filter cannot distinguish them. Used the installed `vite-plus/test/node` API, runtime collection (static collection sees only `applies %j`), `isolate: true`, one worker and a separate `runTestSpecifications` with exactly one `testIds` entry for each row. Verified that the sole executed test had that ID. An initial JSON reporter initialization error supplied no result; the following observations use the returned test states directly. Each expected worktree outcome failed its assertion on both revisions; cause unknown. Seconds by row exclude collection. Whole invocations including setup: base 133.23 s, head 70.54 s, exit 1 each.

| ID | Policy and input | Expected outcome | Base s | Head s |
| --- | --- | --- | ---: | ---: |
| `-270890370_21_24` | uncommitted-changes, .env | removed | 6.44 | 6.24 |
| `-270890370_21_25` | uncommitted-changes, notes.txt | kept | 5.49 | 4.55 |
| `-270890370_21_26` | tracked-changes, notes.txt | removed | 11.36 | 5.26 |
| `-270890370_21_27` | tracked-changes, tracked.txt | kept | 5.64 | 4.19 |

### Isolated server failures

Each named case was selected by itself with one worker. File setup/collection failures were rerun by file. Durations are seconds per invocation, including startup; F = exit 1, P = exit 0. Base means the D: archive unless a second, C: baseline is shown; C: used the same pinned archive and its own frozen offline install. The observed error category is not a claim that an underlying cause is known.

**`apps/server/scripts/migrate-dev-db.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| migrate-dev-db refuses to drop from the shared database through a symlink or a hard link | F 23.90 | F 25.45 | Symlink denied |

**`apps/server/src/assets/AssetAccess.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| AssetAccess moves an HTML preview's revision only for the page and the files it requested | F 3.27 | F 3.16 | Assertion; unknown |

**`apps/server/src/checkpointing/CheckpointDiffQuery.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| shares the turn and full-thread diff budget across real Git batches | F 133.35 | F 135.58 | Timeout (120000 ms); unknown |

**`apps/server/src/cli/install.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3 install asks npx users without a t3 command once per minor release and installs on yes | F 1.29 | F 2.21 | Assertion; unknown |
| t3 install installs the running runtime, records it, and never replaces another t3 | F 2.43 | F 2.16 | Symlink denied |

**`apps/server/src/cli/invocation.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| manual server installation ownership names the launcher that started a downloaded runtime | F 1.72 | F 1.62 | Symlink denied |
| manual server installation ownership requires the npm prefix's bin to point to the running package | F 1.65 | F 1.27 | Assertion; unknown |
| root CLI commands keeps a user-installed Node reachable when the command runs under sudo | F 1.10 | P 0.94 | Assertion; unknown |
| root CLI commands names this install's launcher when t3 is not on PATH | F 1.30 | F 1.23 | Symlink denied |

**`apps/server/src/cli/pair.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3 pair rejects a server on another protocol before opening its database | F 3.53 | F 2.95 | Assertion; unknown |

**`apps/server/src/cli/project.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| renames and removes a project added through a symlink by its real folder | F 4.42 | F 4.41 | Symlink denied |

**`apps/server/src/cli/uninstall.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3 uninstall launcher claims only a launcher that points into this home's runtime tree | F 2.46 | F 2.81 | Symlink denied |

**`apps/server/src/cli/up.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3 up keeps service changes and access settings consistent: a failed update keeps service.env match… | F 3.85 | F 4.04 | Assertion; unknown |
| t3 up keeps service changes and access settings consistent: the local network opens | F 3.84 | F 3.46 | Assertion; unknown |

**`apps/server/src/cli/update.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with a record cut short after the read | F 2.15 | F 2.17 | Symlink denied |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with an empty launcher record | F 2.12 | F 2.00 | Symlink denied |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with an unterminated launcher record | F 1.80 | F 1.93 | Symlink denied |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with no launcher records | F 1.92 | F 1.96 | Symlink denied |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with whole launcher records | F 1.90 | F 1.94 | Symlink denied |
| t3 update launcher keeps the runtime a repointed launcher off PATH points at with Windows launcher records | F 1.85 | F 1.93 | Symlink denied |
| t3 update launcher leaves a plain copy or a foreign symlink alone | F 1.90 | F 2.06 | Symlink denied |
| t3 update launcher updates the version a legacy symlink runs using a symlink to the T3 home | F 1.75 | F 1.85 | Symlink denied |
| t3 update launcher updates the version a legacy symlink runs using the physical T3 home | F 1.99 | F 2.32 | Symlink denied |

**`apps/server/src/cloud/bootService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| boot service install does not enable lingering for root under sudo | F 2.80 | F 2.91 | Unsupported service base directory |
| boot service install enables lingering before installing and repairs stopped or disabled services | F 1.46 | F 1.48 | Unsupported service base directory |
| boot service install enables lingering to bring up an unreachable user manager when logind does not know the user | F 2.60 | F 1.30 | Unsupported service base directory |
| boot service install fails before installing files or validating a runtime when lingering needs an administrator | F 1.33 | F 1.41 | Unsupported service base directory |
| boot service install hands the whole install to systemd without changing the running service | F 2.18 | F 1.78 | Unsupported service base directory |
| boot service install install with start=false rewrites files, preserves service.env, and marks a restart pending on linux | F 3.58 | F 2.38 | Unsupported service base directory |
| boot service install installs an older CLI after the newer service was uninstalled on linux | F 3.30 | F 1.58 | Unsupported service base directory |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME empty | F 2.00 | F 1.58 | Unsupported service base directory |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME manager-only | F 2.67 | F 2.02 | Assertion; unknown |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME manager-unavailable | F 2.89 | F 1.91 | Unsupported service base directory |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME relative | F 1.74 | F 1.35 | Unsupported service base directory |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME relocated | F 1.80 | F 1.48 | Unsupported service base directory |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME shell-only | F 2.47 | F 1.45 | Assertion; unknown |
| boot service install installs, discovers, restarts, and uninstalls with $XDG_CONFIG_HOME unset | F 2.26 | F 1.59 | Unsupported service base directory |
| boot service install leaves the enclosing project off the launch agent PATH from a subdirectory | F 1.40 | F 1.38 | Symlink denied |
| boot service install pauses only this home's running service for maintenance, even when it fails | F 2.73 | F 1.79 | Unsupported service base directory |
| boot service install preserves a newer version that finishes updating during stop on linux | F 3.49 | F 2.10 | Unsupported service base directory |
| boot service install puts the runtime an update installs on PATH through a symlinked T3 home | F 1.72 | F 1.43 | Symlink denied |
| boot service install puts the runtime an update installs on the launch agent PATH | P 1.57 / C: F 4.19 | F 2.11 | Assertion; unknown; differs by base location |
| boot service install queues an in-service restart without stopping the caller, even on handoff failure | F 1.57 | F 1.65 | Unsupported service base directory |
| boot service install reports failed prerequisite probes without installing: systemctl --user show-environment | F 1.88 | F 1.55 | Unsupported service base directory |
| boot service install reports the installed version across launcher protocols on linux | F 2.42 | F 1.67 | Unsupported service base directory |
| boot service install restart and install leave a service that serves another T3 home alone | F 2.30 | F 1.83 | Unsupported service base directory |
| boot service install restarts without overwriting a pending remote update | F 1.59 | F 1.36 | Unsupported service base directory |
| boot service install waits a bounded time for the user manager lingering starts when it starts after three probes | F 2.23 | F 2.08 | Assertion; unknown |

**`apps/server/src/cloud/CloudLink.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| clears and cancels pending host enrollment on unlink and skips stale host links | F 3.33 | F 2.71 | CloudLinkInternalError; unknown |
| unlinks on startup and refuses to link when the policy turns Connect off | F 3.66 | F 2.95 | Assertion; unknown |

**`apps/server/src/cloud/pinnedRuntime.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| prunePinnedRuntimes removes only completed runtimes nothing references | F 2.62 | F 2.52 | Symlink denied |

**`apps/server/src/cloud/RelayClientLedger.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| File-level failure | F 0.84 | F 0.75 | No suite collected |

**`apps/server/src/cloud/serviceLauncherClient.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| self-update launchers leaves unowned install files and PATH symlinks untouched after self-update | F 2.04 | F 1.98 | Symlink denied |
| self-update launchers updates custom install and PATH launchers, including versions older than fromVersion | F 2.42 | F 1.64 | Symlink denied |
| waits for a protocol-3 launcher to commit, then moves owned launchers using a service spelling | F 2.21 | F 1.84 | Symlink denied |
| waits for a protocol-3 launcher to commit, then moves owned launchers using a symlink to the service home | F 2.23 | F 1.89 | Symlink denied |

**`apps/server/src/cloud/userManagerOom.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| leaves the slice alone when oomd is not told to kill | F 1.10 | F 1.06 | Assertion; unknown |
| mirrors the system manager's kill policy onto the user manager's root slice | F 1.15 | F 1.08 | Assertion; unknown |

**`apps/server/src/device/LocalDeviceHost.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| configures supported emulator cameras for imagefile-capable SDK | F 1.61 | F 1.63 | Assertion; unknown |
| configures supported emulator cameras for old SDK | F 1.60 | F 1.62 | Assertion; unknown |
| keeps local Android and iOS available without ffmpeg | P 1.58 / C: F 1.86 | F 1.69 | Assertion; unknown; differs by base location |

**`apps/server/src/environment/ServerEnvironment.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ServerEnvironmentLive publishes proven install ownership only for manually updated servers | F 2.45 | F 2.46 | Symlink denied |

**`apps/server/src/git/GitManager.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| GitManager createPullRequest opens a named head branch from the worktree it is checked out in | F 17.56 | F 17.10 | Symlink denied |

**`apps/server/src/guest/GuestShareService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| serves an image on the host only when an agent reply the guest sees shows it | F 9.92 | F 9.94 | GuestShareAccessError; unknown |

**`apps/server/src/mcp/AgentMcpServers.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| lists a server several agents share once, with each file | F 2.23 | F 2.51 | Assertion; unknown |

**`apps/server/src/mcp/toolkits/worktree/handlers.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| t3_worktree_handoff from a Full access thread runs an approved layout command | F 8.48 | F 8.48 | Assertion; unknown |

**`apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| AntigravityAdapterV2 client file system serves confined reads and leaves edits to the agent's diff tools | F 5.07 | F 4.99 | Symlink denied |
| AntigravityAdapterV2 workspace changes reads the folders the policy adds until they change or are removed | F 3.48 | F 3.96 | Symlink denied |

**`apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ClaudeAdapterV2 background wake turns a model change after a Claude Code update starts the new version, and only for the model change | F 4.18 | F 4.88 | Symlink denied |
| ClaudeAdapterV2 native fork forks a session from its original directory after the workspace root changes | F 4.76 | F 5.35 | POSIX /workspace vs drive-qualified path |

**`apps/server/src/orchestration-v2/Adapters/OpenCode2AdapterV2.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| OpenCode2 adapter keeps turn and steer attachment paths w… | F 4.30 | F 4.89 | Assertion; unknown |
| OpenCode2 adapter sends only existing supported images as… | F 4.34 | F 5.06 | Assertion; unknown |

**`apps/server/src/orchestration-v2/CheckpointRestoreSafety.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| counts a task folder's repository worktrees as part of what a restore changes | F 4.64 | F 4.22 | Symlink denied |

**`apps/server/src/orchestration-v2/CheckpointRollbackService.taskFolder.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| names the repositories a rewind could not restore: one whose baseline is lost | F 7.15 | F 5.66 | Symlink denied |
| rewinds a linked project folder's repositories to how each was before the turn | F 5.91 | F 6.87 | Symlink denied |

**`apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| coordinates provider startup with cleanup-first | F 2.62 | F 2.59 | Assertion; unknown |
| coordinates provider startup with startup-first | F 3.37 | F 2.90 | Assertion; unknown |
| preserves recreation interrupts and retries, then fails the final attempt before provider start | F 2.76 | F 2.44 | Assertion; unknown |
| recovers the local or newest pushed thread tip, else the current branch, remote default, or detached HEAD | F 11.08 | F 9.82 | ProviderTurnStartError; unknown |
| restored setup respects async=false, exitCode=0, clearFails=undefined | F 123.58 | F 123.34 | Timeout (120000 ms); unknown |
| restored setup respects async=false, exitCode=1, clearFails=undefined | F 129.20 | F 127.58 | Timeout (120000 ms); unknown |
| restored setup respects async=true, exitCode=0, clearFails=undefined | F 124.63 | F 122.81 | Timeout (120000 ms); unknown |

**`apps/server/src/orchestration-v2/testkit/ClaudeReplayFixtures.integration.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| Claude Agent SDK replay fixtures runs command_output_streaming/claudeAgent through OrchestratorV2 using deterministic replay | F 8.41 | F 6.80 | No streaming output observed; unknown |

**`apps/server/src/orchestration-v2/ThreadLaunchService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| a thread started through a link below full access gets no worktree from a project's layout command | F 7.69 | F 8.13 | Assertion; unknown |
| an agent's launch runs a project's approved layout command only when the thread that asked is in Full access | F 9.53 | F 9.25 | Assertion; unknown |
| launches from stable with the fetched commit and remote PR base | F 9.39 | F 9.08 | Assertion; unknown |
| launches from upstream/release with the fetched commit and remote PR base | F 8.93 | F 9.02 | Assertion; unknown |

**`apps/server/src/os-jank.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| falls back to existing CLI dirs when probes return no PATH | F 1.41 | F 0.96 | Assertion; unknown |

**`apps/server/src/peer/handoff/HandoffGit.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| handing a thread's git work to another checkout fetches the base a bundle builds on, and refuses work over the size limit | F 15.67 | F 14.96 | VcsProcessSpawnError; unknown |
| handing a thread's git work to another checkout resolves relative submodule URLs against the destination remote and suppresses configured hooks during submodule checkout | F 31.93 | F 31.07 | HandoffGitStepError; unknown |
| handing a thread's git work to another checkout runs no repository hooks, and its undo keeps a branch someone moved since | F 2.04 | F 1.58 | VcsProcessExitError; unknown |

**`apps/server/src/preview/PortScanner.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ignores a partial Windows netstat snapshot when one query exits nonzero | F 2.68 | F 1.48 | Assertion; unknown |

**`apps/server/src/preview/PreviewBrowser.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| PreviewBrowser retains another version when installing 1.2.3 | F 2.93 | F 1.95 | Assertion; unknown |

**`apps/server/src/preview/ServerBrowser.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| a click on a native select offers its options to the viewer and takes its choice | F 2.53 | F 2.31 | Chromium executable missing |

**`apps/server/src/preview/ServerBrowserContexts.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ServerBrowserContexts clears a profile by closing its open context before deleting its storage | F 1.35 | F 1.17 | Assertion; unknown |
| ServerBrowserContexts keeps human profiles persistent without sharing their storage with agents | F 1.33 | F 1.24 | Assertion; unknown |

**`apps/server/src/preview/ServerBrowserPage.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| File-level failure | F 1.40 | F 1.22 | Missing Chromium at setup; 4 passed, 18 skipped. Confirmed with text reporter: base F 1.94, head F 1.30. |

**`apps/server/src/process/agentScope.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| AgentScope service follows a live memory or swap change at the next launch | P 3.23 / C: F 1.69 | F 3.24 | Assertion; unknown; differs by base location |
| AgentScope service Force stop kills a thread's own scope but never a shared Codex scope (OOM policy false) | F 2.94 / C: F 4.83 | F 2.38 | D: missing cgroup file; C: same assertion as head; unknown |
| AgentScope service Force stop kills a thread's own scope but never a shared Codex scope (OOM policy true) | F 2.98 / C: F 7.58 | F 2.77 | D: missing cgroup file; C: same assertion as head; unknown |
| AgentScope service keeps shared Codex scopes running without attributing their OOM to the launch thread | F 2.85 | F 2.66 | Assertion; unknown |
| AgentScope service labels a thread from its newest scope until its next session clears it | P 4.42 / C: F 1.80 | F 2.28 | Assertion; unknown; differs by base location |
| AgentScope service stops agents a killed server left before startup completes | P 3.43 / C: F 1.71 | F 2.70 | Assertion; unknown; differs by base location |
| AgentScope service stops leftover processes only in an active agent scope | F 2.87 | F 2.16 | Assertion; unknown |

**`apps/server/src/process/externalLauncher.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| discovers and launches webstorm from a versioned macOS bundle | F 1.74 | F 1.50 | Assertion; unknown |
| falls back to the PowerShell reveal whe… | F 1.66 | F 1.40 | Assertion; unknown |
| keeps the PowerShell reveal when the re… | F 1.68 | F 1.30 | Assertion; unknown |

**`apps/server/src/project/AgentSessionScanner.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| AgentSessionScanner scan folds linked git worktrees into their checkout and reports real origins | F 4.91 | F 3.22 | Symlink denied |

**`apps/server/src/project/worktreeContainer.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| isWorktreeContainer is true only for a folder of worktrees around metadata that is no checkout | F 10.01 | F 9.31 | Symlink denied |

**`apps/server/src/provider/acp/AntigravityChildWork.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| readAntigravityChildWork detects unread high-priority inbox wakes and trailing waking SYSTEM_MESSAGE steps | F 1.38 | F 1.49 | Symlink denied |
| readAntigravityChildWork reads no transcript outside the child's own profile path | F 1.53 | F 1.74 | Symlink denied |

**`apps/server/src/provider/CodexCliAuth.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| completes ChatGPT browser sign-in on the matching login notification | F 122.74 | F 123.01 | Timeout (120000 ms); unknown |
| explains how to enable device code sign-in when ChatGPT refuses it | F 1.35 | F 1.42 | Assertion; unknown |
| logs out through Codex after stopping sessions | F 1.09 | F 1.20 | ProviderSetupError; unknown |
| publishes the client callback step and cancel stops the Codex login | F 122.71 | F 122.58 | Timeout (120000 ms); unknown |
| publishes the server callback step and cancel stops the Codex login | F 122.58 | F 122.86 | Timeout (120000 ms); unknown |
| publishes the undefined callback step and cancel stops the Codex login | F 121.29 | F 121.43 | Timeout (120000 ms); unknown |
| signs in with an API key without exposing it on failure | F 121.29 | F 121.42 | Timeout (120000 ms); unknown |

**`apps/server/src/provider/CodexInstallation.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| does not install a cached update the manifest has since withdrawn | F 7.73 | F 8.02 | Assertion; unknown |
| downloads the pinned release when the local CLI is unsupported or broken: {"version":"0.155.9"} | F 1.27 | F 1.36 | Assertion; unknown |
| downloads the pinned release when the local CLI is unsupported or broken: {"version":"0.156.1","appServerFails":true} | F 1.24 | F 1.35 | Assertion; unknown |
| downloads the pinned release when the local CLI is unsupported or broken: {"version":"0.156.1","versionFails":true} | F 1.28 | F 1.43 | Assertion; unknown |
| installs the complete verified package in tools/codex/version and survives a restart | F 1.58 | F 1.72 | Assertion; unknown |
| keeps the managed install when an update fails its published checksum | F 2.07 | F 2.30 | Assertion; unknown |
| preserves the invoked name of script volta-shim launcher symlinks | F 1.09 | F 1.21 | Symlink denied |
| protects active process leases and removes the runtime after release | F 2.48 | F 2.70 | CodexInstallationError; unknown |
| re-probes a npm bin symlink Codex after a restart only when its payload can change | F 1.20 | F 1.35 | Symlink denied |
| rechecks a cached local executable when the shared manifest policy changes | F 1.16 | F 1.28 | CodexInstallationError; unknown |
| rechecks compatibility after the local executable is replaced | F 1.12 | F 1.25 | CodexInstallationError; unknown |
| recognizes an installed Codex after a temporary local probe failure clears | F 1.14 | F 1.25 | Symlink denied |
| requires an update before running an older activated managed installation | F 2.38 | F 2.69 | CodexInstallationError; unknown |
| returns a managed install the manifest withdraws to the pinned release | F 10.52 | F 11.46 | Assertion; unknown |
| reuses installed Codex 0.156.0 without downloading or taking ownership of it | F 1.17 | F 1.28 | Assertion; unknown |
| updates a managed install to OpenAI's newest release and never downgrades it | F 1.94 | F 2.19 | Assertion; unknown |
| updates an older supported managed installation to the pinned release on startup | F 2.83 | F 3.21 | CodexInstallationError; unknown |

**`apps/server/src/provider/CodexManagedRuntime.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| local Codex additional account shares home state without routing owned tokens through ambient CLI overrides | F 5.76 | F 5.89 | ProviderSetupError; unknown |
| managed Codex additional account shares home state without routing owned tokens through ambient CLI overrides | F 3.95 | F 4.78 | ProviderSetupError; unknown |

**`apps/server/src/provider/Drivers/ClaudeExecutable.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| claudeProgramReader follows a bare command name through PATH | F 3.31 | F 3.76 | Symlink denied |

**`apps/server/src/provider/Drivers/ClaudeMaintenance.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ClaudeMaintenance advertises the installable version for malformed feed | F 1.79 | F 1.89 | Symlink denied |
| ClaudeMaintenance advertises the installable version for new native release | F 3.46 | F 3.73 | Symlink denied |
| ClaudeMaintenance advertises the installable version for npm install | F 1.37 | F 1.53 | Assertion; unknown |
| ClaudeMaintenance advertises the installable version for stable channel | F 3.33 | F 4.32 | Symlink denied |
| ClaudeMaintenance advertises the installable version for unavailable feed | F 1.64 | F 1.93 | Symlink denied |
| ClaudeMaintenance bounds stalled feed bodies and skips disabled update checks | F 1.22 | F 1.32 | Symlink denied |

**`apps/server/src/provider/Drivers/ClaudeSkills.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| discoverClaudeSkills merges plugin enablement and selects installs in native registry order | F 1.34 | F 1.61 | Symlink denied |

**`apps/server/src/provider/Drivers/CodexDriver.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| CodexDriver managed catalog keeps its account label and token together: during-probe | F 123.30 | F 123.71 | Timeout (120000 ms); unknown |
| CodexDriver managed catalog keeps its account label and token together: unchanged | F 2.42 | F 2.97 | Assertion; unknown |
| CodexDriver points a shadow home's bundled marketplace at the shadow CODEX_HOME | F 2.99 | F 3.45 | ProviderDriverError; unknown |

**`apps/server/src/provider/ProviderRegistry.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ProviderRegistry ProviderRegistry.layer rebuilds only instances missing their CLI when a refresh finds a new login-shell PATH | F 8.42 | F 8.85 | Assertion; unknown |

**`apps/server/src/resourceTelemetry/HostResources.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| HostResources.layer keeps T3 pressure readable while discovery mounts are pending or stalled | F 1.91 | F 2.05 | Assertion; unknown |

**`apps/server/src/review/ReviewService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| ReviewService allows a project's tracked folders outside the project folder | F 2.41 | F 2.68 | Symlink denied |
| ReviewService allows previous custom worktree locations but never a filesystem root | F 2.84 | F 3.09 | Symlink denied |

**`apps/server/src/serverSettings.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| publishes edits made before the restored settings watch is registered | F 4.42 | F 4.80 | Symlink denied |
| server settings saves through a symlinked settings file without replacing the link | F 4.04 | F 4.87 | Symlink denied |

**`apps/server/src/serviceLauncher.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| service state persistence adopts a legacy install record without rewriting it | F 3.36 | F 2.38 | Unknown |
| service state persistence backs up a delete database and restores its final state | F 7.67 | F 8.63 | Symlink denied |
| service state persistence backs up a wal database and restores its final state | F 7.39 | F 6.22 | Symlink denied |
| service state persistence backs up a wal-crash database and restores its final state | F 2.98 | F 4.91 | Symlink denied |
| service state persistence commits and repoints launchd only after the trial reports prepared | F 1.38 | F 1.43 | PlatformError; unknown |
| service state persistence commits and repoints systemd after a protocol-3 local upgrade only after the trial reports prepared | F 1.43 | F 1.70 | PlatformError; unknown |
| service state persistence commits and repoints Task Scheduler only after the trial reports prepared | F 1.57 | F 1.70 | PlatformError; unknown |
| service state persistence holds its lock while it serves and stops the server over IPC, marker set | F 1.81 | F 1.92 | Unknown |
| service state persistence keeps a durable commit through unit failure and retries a failed reload on restart | F 1.80 | F 1.86 | PlatformError; unknown |
| service state persistence keeps a pending update while owned and rolls a failed resumed trial back to the other owner's writes | F 124.19 | F 124.56 | Timeout (120000 ms); unknown |
| service state persistence recovers a rolled-back update with unit 1.0.0 and preserves an intentional downgrade | F 4.42 | F 3.50 | Unsupported service base directory |
| service state persistence refuses a backup that cannot fit and leaves the server running | F 1.79 | F 1.99 | PlatformError; unknown |
| service state persistence repoints the systemd unit the manager loads when environment.d moves XDG_CONFIG_HOME | F 1.97 | F 2.29 | Unsupported service base directory |
| service state persistence restores the database when a migrating trial exits, with the database a dangling symlink | F 6.75 | F 7.99 | Symlink denied |
| service state persistence restores the database when a migrating trial exits, with the database a file | F 2.91 | F 2.81 | Assertion; unknown |
| service state persistence restores the database when a migrating trial exits, with the database a symlink | F 6.95 | F 7.74 | Symlink denied |
| service state persistence rolls back invalid trials with the startup environment | F 1.80 | F 1.94 | Unsupported service base directory |
| service state persistence starts no trial when stopped during the pre-update backup | F 1.89 | F 1.99 | Unknown |
| service state persistence starts the installed runtime when the service state file is missing | F 5.37 | F 5.84 | Unknown |
| service state persistence waits for disk recovery during database probe error without losing the update lifecycle | F 5.32 | F 4.79 | Unknown |
| service state persistence waits for disk recovery during failed trial start without losing the update lifecycle | F 1.56 | F 1.75 | Unknown |
| service state persistence waits for disk recovery during home probe error without losing the update lifecycle | F 5.03 | F 5.84 | Unknown |
| service state persistence waits for disk recovery during log write fails without losing the update lifecycle | F 5.21 | F 4.70 | Unknown |
| service state persistence waits for disk recovery during pending update without losing the update lifecycle | F 2.95 | F 3.01 | Unknown |
| service state persistence waits for disk recovery during startup without losing the update lifecycle | F 3.89 | F 4.97 | Unknown |
| service state persistence waits for disk recovery during trial exit without losing the update lifecycle | F 1.69 | F 1.72 | Unknown |
| service state persistence waits for disk recovery during update handoff without losing the update lifecycle | F 2.54 | F 2.92 | Unknown |
| service state persistence waits without exiting and restarts once the other owner releases the T3 home | F 123.72 | F 124.17 | Timeout (120000 ms); unknown |

**`apps/server/src/speech/SpeechModelStore.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| fetches a file from its own URL and keeps a repository subfolder out of the store | F 3.16 | F 5.81 | Assertion; unknown |

**`apps/server/src/storageCleanup.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| deleted thread worktrees removes a deleted No project thread's scratch folder | F 8.23 | F 8.42 | Assertion; unknown |
| finishes deleting a task folder after edits in the outer checkout are reverted | F 16.43 | F 17.01 | TaskFolderError; unknown |
| keeps a merged task folder whose checkout has files inside another repository's gitlink | F 17.67 | F 17.68 | TaskFolderError; unknown |
| keeps a merged task folder whose tracke… | F 14.05 | F 13.32 | TaskFolderError; unknown |
| keeps a worktree holding an ignored nested bare | F 9.12 | F 8.64 | Assertion; unknown |
| keeps a worktree holding an ignored nested repository | F 14.63 | F 13.76 | Assertion; unknown |
| keeps a worktree holding an ignored nested uppercase | F 12.31 | F 12.49 | Assertion; unknown |
| keeps nested submodule files protected by the current keep rule | F 27.54 | F 21.10 | Assertion; unknown |
| keeps unpushed submodule history after checkout and deinitialization | F 47.33 | F 54.03 | Assertion; unknown |
| orphan worktree reports on a git worktree's dev home, a custom worktrees folder ends kept | F 7.57 | F 7.47 | Assertion; unknown |
| orphan worktree reports on an installed home, a custom worktrees folder ends removed | F 7.80 | F 8.09 | Assertion; unknown |
| orphan worktree reports reports a linked orphan's size without removing its files (annexed) | F 6.73 | F 6.84 | Symlink denied |
| orphan worktree reports reports a linked orphan's size without removing its files (direct) | F 6.78 | F 7.17 | Symlink denied |
| orphan worktree reports reports a linked orphan's size without removing its files (nested) | F 6.84 | F 6.53 | Symlink denied |
| orphan worktree reports uses the worktree-path index and tolerates malformed payloads | F 6.00 | F 6.55 | Assertion; unknown |
| removes a merged task folder whose outer repository records a tracked folder as a gitlink | F 15.64 | F 14.95 | TaskFolderError; unknown |
| removes a task folder detached at the h… | F 14.18 | F 13.52 | TaskFolderError; unknown |
| removes a task folder whose thread's pu… | F 12.82 | F 12.43 | TaskFolderError; unknown |
| removes a task folder's clean worktrees and keeps the one with uncommitted work | F 14.15 | F 14.30 | TaskFolderError; unknown |
| removes clean submodules recursively, including deinitialized repositories | F 90.52 | F 90.92 | Assertion; unknown |
| storage cleanup reports and local file policies applies "any-local-files" | F 8.18 | F 7.62 | Assertion; unknown |
| storage cleanup reports and local file policies automatically removes an eligible archived thread checkout | F 5.88 | F 5.41 | Assertion; unknown |
| storage cleanup reports and local file policies does not measure a worktree kept for an open provider session | F 6.04 | F 6.61 | Assertion; unknown |
| storage cleanup reports and local file policies keeps a thread's worktree folder that lost its .git link | F 4.69 | F 4.57 | Assertion; unknown |
| storage cleanup reports and local file policies keeps a worktree protected by a missing project root (before-check, symlinked parent spelling) | F 5.16 | F 5.61 | Symlink denied |
| storage cleanup reports and local file policies keeps a worktree protected by a missing project root (while-measuring, symlinked parent spelling) | F 5.02 | F 5.12 | Symlink denied |
| storage cleanup reports and local file policies keeps an idle No project thread's scratch folder with a Git repository in a subfolder | F 4.96 | F 4.87 | Assertion; unknown |
| storage cleanup reports and local file policies keeps an idle No project thread's scratch folder with a scheduled task | F 4.65 | F 4.88 | Assertion; unknown |
| storage cleanup reports and local file policies keeps an idle No project thread's scratch folder with files under the default keep rule | F 4.80 | F 4.69 | Assertion; unknown |
| storage cleanup reports and local file policies removes an eligible worktree whose ignored files take over 30 seconds to walk | F 123.28 | F 124.42 | Timeout (120000 ms); unknown |
| storage cleanup reports and local file policies removes an idle No project thread's scratch folder past the retention | F 5.53 | F 5.89 | Assertion; unknown |
| storage cleanup reports and local file policies rotated logs behind a symlinked home are removed | F 6.96 | F 6.59 | Symlink denied |
| storage cleanup reports and local file policies rotated logs behind a symlinked logs folder are kept | F 16.96 | F 13.60 | Symlink denied |

**`apps/server/src/telemetry/AnalyticsService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| AnalyticsService test flush drains all buffered events across multiple batches | F 6.50 | F 6.85 | Assertion; unknown |
| AnalyticsService test sends an anonymous event under its own id and without the install id | F 6.73 | F 9.58 | Assertion; unknown |
| AnalyticsService test sends nothing when a managed policy turns telemetry off, despite the environment | F 11.29 | F 6.92 | Assertion; unknown |

**`apps/server/src/textGeneration/CodexTextGeneration.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| CodexTextGeneration passes Codex a canonical output path when the temp directory is a symlink | F 2.96 | F 3.98 | Symlink denied |

**`apps/server/src/usage/UsageService.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| UsageService answers cold provisional reads from the persisted summary snapshot, omits secrets from its cache key, and invalidates it when rates change | F 14.32 | F 16.47 | Assertion; unknown |

**`apps/server/src/vcs/GitVcsDriver.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| checkpoint bulk staging cleans operation-owned packs after interrupt and can retry | F 24.62 | F 24.63 | PlatformError; unknown |
| checkpoint bulk staging cleans operation-owned packs after success and can retry | F 17.67 | F 20.00 | PlatformError; unknown |
| checkpoint bulk staging cleans operation-owned packs after timeout and can retry | F 25.06 | F 25.49 | PlatformError; unknown |
| restores empty checkpoints without changing paths outside the workspace | F 22.82 | F 22.65 | VcsProcessExitError; unknown |

**`apps/server/src/vcs/GitVcsDriverCore.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| GitVcsDriver core integration repository status counts many untracked files exactly while collapsing their directory in status | F 132.70 | F 133.35 | Timeout (120000 ms); unknown |

**`apps/server/src/watchDirectoryReplacements.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| reports a parent rename event for a replacement: true | F 1.14 | F 1.24 | PlatformError; unknown |
| reports a parent rename event for a same-mode chmod: false | F 1.15 | F 1.24 | Assertion; unknown |

**`apps/server/src/workflows/WorkflowRuntime.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| a load that cannot find a helper counts it among the files it imports | F 6.75 | F 7.59 | Assertion; unknown |
| every file in the folder defines workflows, and a saved file is verified before it runs | F 126.95 | F 128.10 | Timeout (120000 ms); unknown |

**`apps/server/src/workflows/Workflows.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| one run moving sends a watcher an update about that run, not the whole list | F 129.51 | F 129.82 | Timeout (120000 ms); unknown |

**`apps/server/src/workspace/TaskFolders.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| adds a repository to an existing task folder on the thread's branch | F 4.09 | F 4.33 | Symlink denied |
| adopts the checkouts a project's own layout command makes, and runs its teardown | F 5.29 | F 5.40 | TaskFolderError; unknown |
| keeps a checkout that gained work while its folder's remove command waited its turn | F 4.33 | F 5.05 | TaskFolderError; unknown |
| keeps a repository git will not remove and removes the rest | F 4.42 | F 4.36 | Symlink denied |
| keeps a worktree while another project's folder lies inside it | F 3.83 | F 4.52 | Symlink denied |
| lays a plain wrapper out as links around its repositories' worktrees | F 12.13 | F 13.18 | Symlink denied |
| leaves a layout command unrun when its approval is withdrawn while it waits its turn | F 3.51 | F 3.89 | TaskFolderError; unknown |
| leaves a project's layout commands out for a request that may not run them | F 4.03 | F 4.67 | TaskFolderError; unknown |
| removes and restores a thread folder without layout commands nobody approved | F 3.47 | F 4.03 | TaskFolderError; unknown |
| removes what a failed layout command checked out, and refuses a checkout it cannot own | F 5.45 | F 5.60 | Assertion; unknown |
| removes what it created when one repository fails | F 3.95 | F 4.50 | Assertion; unknown |
| runs a project's layout command only once its exact text is approved | F 3.87 | F 4.02 | TaskFolderError; unknown |
| runs the layout command of a project that tracks no other repository, linked worktree=false | F 3.86 | F 4.17 | TaskFolderError; unknown |

**`apps/server/src/workspace/WorkspaceFolders.test.ts`**

| Case | Base | Head | Observation |
| --- | --- | --- | --- |
| WorkspaceFolders finds the repositories inside a project folder from disk each time | F 1.60 | F 1.84 | Symlink denied |
| WorkspaceFolders gives a task folder thread its worktrees, never the checkouts they came from | F 1.64 | F 1.82 | Symlink denied |
| WorkspaceFolders reports each tracked folder's state and grants a thread the ones outside | F 1.76 | F 1.89 | Symlink denied |
| WorkspaceFolders scans child repositories and the folders a code-workspace file lists | F 2.02 | F 2.18 | Symlink denied |

## Questions

### Settled replay-harness scope question (`c6a4bec9d8`)

**Answer and change.** DEC-B5 “OPO ruling on the builder's replay-harness scope question”, including the correction on recording scripts: `f07151278d` changes only the handoff construction at base `apps/server/src/orchestration-v2/testkit/ProviderReplayHarness.ts:438–440` (B5.110). It supplies the existing, optionally wrapped replay projection and the ID allocator to `layerFromProjection`. No orchestrator edit, missing-store fallback, script edit, re-recording or expectation change. The harness's fixture helper and four recording scripts compile under the server typecheck. The previously failing Codex Stop/received=true case passed alone on base and head (26.92 s and 8.41 s, 1 passed and 27 filtered each, exit 0). The failed intermediate result below predates that change.

**Original [scope] question:** May B5 wire the existing projection store into the replay harness's handoff service?

At `b73926045551114a22c7a21396adfb5dd307fb8e`, `b5-design/BRIEF.md:117` (E4) requires the **destination** role through `ContextHandoffService` to `historicalMessage` for portable and recovery history. `apps/server/src/orchestration-v2/Orchestrator.ts:3192,3239,7543,9332,9921–9936,10048,10090,10199–10214` prepares histories at dispatch, before the turn worker. The portable fork inputs include the destination ID and the **source** runs and items, not destination tags. A check in `ProviderTurnStartService.ts` alone misses histories already rendered there. `ContextHandoffService.ts:380–399,434–443,512–521,596–606` looks up the destination via `ProjectionStoreV2`. Its default layer (:695–699) supplies `ProjectionStore.layer`, which requires SQL and Digest (`ProjectionStore.ts:2611–2617`).

At base `06782639ed` and this revision, `apps/server/src/orchestration-v2/testkit/ProviderReplayHarness.ts:373–389` constructs `layerStores` with the replay database, crypto and the optional projection wrapper. Its separate handoff layer (:438–440) only provides the ID allocator. Merging stores and the handoff layer as siblings (:490–493,566–567) does not supply SQL to the latter. E11 (`BRIEF.md:124,155`) is blocked: server typecheck exits 2 at :641 and :665 (TS2375, TS377034: missing SqlClient).

At head, the isolated native replay `testkit/CodexReplayFixtures.integration.test.ts:55` (“records prompt delivery after Stop (received: true)”) fails with `Service not found: effect/sql/SqlClient` before the recorded scenario runs (1 failed, 27 filtered, 21.07 s, exit 1).

- Allow an edit to `apps/server/src/orchestration-v2/testkit/ProviderReplayHarness.ts:438–440` to use `ContextHandoffService.layerFromProjection` with the existing `layerStores` and `IdAllocator.layer`. This uses the harness's own projection, including any wrapper. No replay expectation changes. The filename is not a `*.testkit.ts` or `*.test.ts` under `BRIEF.md:102–110`.
- Alternatively, allow `apps/server/src/orchestration-v2/Orchestrator.ts` to pass destination role information into the handoff calls above. The turn worker's separate recovery calls (`ProviderTurnStartService.ts:1760,1813,2065`) would also pass it. That changes the handoff inputs instead of its layer dependencies. The orchestrator is not listed either.
- Treating an unavailable store as an untagged destination would not distinguish the managed and untagged histories required by E2/E4. A production hook just for tests is excluded by `BRIEF.md:145–146`.

**Status at this question, not a final hand-in.** The seed arrived. The frozen offline install at head used the seeded store with zero downloads (535.30 s, exit 0). The original P-1/P-2 candidate predates the type and native-test corrections; `b739260455` is the corrected implementation tested here. No live probes run by the builder.

- Touched-package lint: 1,793 files, 10 warnings outside the changed files, 0 errors, 5.1 s, exit 0. Typechecks: bridge 2.21 s and provider-core 2.40 s exit 0; server 15.48 s exit 2 as above.
- Focused adapter, turn start, steer, history and TF8 (both directions) rerun: 6 files, 15 passed, 726 filtered, 71.52 s, exit 0. The TF8 file differs from base by six added lines only.
- Head bridge: 6 files, 18 passed, 5.51 s wall, exit 0. Head provider-core: 22 files, 105 passed, 33 skipped, 1 failed, 3.82 s wall, exit 1. The failure at `packages/provider-core/src/server/instanceEnvironment.test.ts:134` also fails alone at head (1.16 s, exit 1): the native Windows home path uses backslashes; the assertion expects forward slashes.
- The pinned base archive's separate frozen offline install and queued base suites were still pending when this question was prepared (command session 4199; reports under `D:\fork-build\b5`). No baseline result, isolated base comparison, full server head suite or E11 pass claimed. Neither off-list file changed. Stopping under `BRIEF.md:157–162`.

### Settled TF8 scope question (`fd4f7bc13c`)

**Answer and change.** “OPO ruling on the builder's TF8 fork question” in `b5-design/DECISIONS.md`, items 1–3: Claude and Codex destinations refuse any current `orchestration-role:*` source, independently of its provider, policy, general tag, prior run or target tags. Antigravity destinations remain outside B5. The only change in `apps/server/src/provider/Drivers/Neon.test.ts` is the Codex-destination expectation at base :2009. For the TF8 rows with a role tag it checks one failed attempt, the launch refusal, no target open, no delivered history and no target turn. The general-tag-only control and the Antigravity cases keep their original expectations.

**Original [scope] question:** May B5 update the TF8 fork expectations in `apps/server/src/provider/Drivers/Neon.test.ts`? Which cross-provider cases are covered by E1?

At base `06782639edf63f61b5bb1552d7a78918545689e8`, `Neon.test.ts:1987,1996–2012` runs a parent, adds `orchestration` and `orchestration-role:implementer`, forks, removes both tags on the target, and dispatches to Codex. It requires completion, one Codex open and delivery of “Visible parent history”. The normal policy includes implementer (`packages/orchestration-bridge/src/testdata/neon.txt:8`). The fixture dispatches real fork and tag commands (:346–374) and substitutes a capturing Codex adapter (:208–212). Other Codex rows (:1986,1989–1990) use unset policy, no role tag or multiple role tags. The reverse case (:2025–2043) explicitly requires a managed Codex implementer's history to reach an unmanaged Antigravity target.

- `b5-design/BRIEF.md:114` says a fork from a role thread to an unmanaged one is refused. At `206ee7c6cb5509ce4a6baf247b3897b3499f2851`, `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:958–974` checks consumed transfers before opening Claude or Codex, including portable history. The tagged-source Codex path conflicts with the expected success above. The guard does not cover an Antigravity destination. This is a source comparison, not a test result.
- Applying E1 by the current source tags to Claude/Codex destinations would require changing the conflicting success expectations to refusal, no target open and no history delivery. Applying it also to a managed Claude/Codex source regardless of destination changes the reverse case. `BRIEF.md:100,102–110` limits Neon changes and does not list this test file. E11 (:124,155) does not exempt newly failing existing tests.
- Distinguishing a source previously run without the role from one previously run as a managed writer would retain the first success expectation. The source gets its tags **after** the completed parent run (:1996–2000). E1 does not specify a prior-run exception. Checking only at the native adapter would not check the worker's portable transfer before open.

Stopped under `BRIEF.md:157–162`. The post-candidate code and tests at `206ee7c6cb` are unverified. The OPO seed marker was absent when the waiting installer was stopped, before pnpm started. No formatter, lint, typecheck, suite, isolate or live probe result is claimed. `git diff --check` passed. No change to `Neon.test.ts`.

### Settled first questions

Both questions below were recorded at `e483e6d908` and settled by “OPO rulings on the builder's first questions” in `b5-design/DECISIONS.md`: exact three-key pattern objects, and the OPO-seeded B5 store for offline frozen installs.

### [derivation] What exact JSON does A4d emit for `protected.patterns`, and what makes an entry valid?

`b5-design/BRIEF.md:75,114,122,130,182` requires the candidate to reject unsafe write roots and malformed v1 files before a provider request. `b5-design/DECISIONS.md:55–61` requires the server's patterns “verbatim” and forbids a fork copy. `a4d-design/BRIEF.md:212–215` names the same source.

At Orchestration `83220f9` and qualified `ba7536f`, `src/bin/orchestration-lane-hook/protected.rs:38–45,115–117,136–138` implements two predicates, not serialized patterns: a component equal to `orchestration-client` anywhere, and a component beginning with `t3-home-` **only below** `D:\orch-dev`. The two literal names alone do not encode equality versus prefix or the second rule's scope.

- Structured entries could carry the comparison, component and optional base. Both briefs require rejecting unknown keys; neither defines those entry keys.
- String patterns would need a shared grammar for the base and component matching. The write-glob grammar in `design/briefs/B3b.md:518–522` is root-relative and rejects the colon in a drive-qualified base.
- Reconstructing the two predicates in the fork would duplicate the server's list, excluded by ruling 1. Ignoring patterns would omit checks used by both Rust functions above.

### [ops] What offline dependency source is available for the B5 store?

At fork `06782639ed`, `package.json:78` pins pnpm 12.26.0; `packages/orchestration-bridge/package.json:40–41` and `apps/server/package.json:25` require installed tooling for E11 (`b5-design/BRIEF.md:124,155`). The checkout, bridge and server have no `node_modules`. The permitted tool directory contains Node and pnpm, but `D:\fork-build\b5` did not exist at inspection.

- A pre-seeded store under `D:\fork-build\b5` or a permitted local dependency archive would allow a frozen offline install. No seed location is named.
- The earlier offline install in `packages/orchestration-bridge/HANDIN.md:307` used `D:\orch-dev\pnpm-store`. P11 and `b5-design/BRIEF.md:30–31,40` exclude that store and connections to other machines, including a registry fetch. No install or suite was run.

## Git evidence

Implementation snapshot on `o-fork-b5` before this evidence-only commit: `65e2ffb7d123747167e753a5027b8d26a86ff6eb`. `git status --porcelain --untracked-files=all` produced no output; `git diff --check 06782639ed...HEAD` exited 0. `git diff --stat 06782639ed...HEAD`:

```text
 .../Adapters/ClaudeAdapterV2.test.ts               | 332 ++++++++++++---
 .../orchestration-v2/Adapters/ClaudeAdapterV2.ts   | 302 +++++++++++---
 .../Adapters/CodexAdapterV2.test.ts                | 459 +++++++++++++++++++++
 .../Adapters/CodexAdapterV2.testkit.ts             | 167 ++++++++
 .../orchestration-v2/Adapters/CodexAdapterV2.ts    | 368 +++++++++++++----
 .../orchestration-v2/ContextHandoffService.test.ts |  51 ++-
 .../src/orchestration-v2/ContextHandoffService.ts  |  63 ++-
 .../ProviderSessionManager.test.ts                 |  15 +-
 .../src/orchestration-v2/ProviderSessionManager.ts |  49 ++-
 .../ProviderTurnControlService.test.ts             | 187 +++++----
 .../orchestration-v2/ProviderTurnControlService.ts |  17 +-
 .../ProviderTurnStartService.test.ts               |  23 ++
 .../orchestration-v2/ProviderTurnStartService.ts   |  41 +-
 .../testkit/ProviderReplayHarness.ts               |   5 +-
 apps/server/src/provider/Drivers/Neon.test.ts      |   6 +
 packages/orchestration-bridge/HANDIN-B5.md         | 142 +++++++
 packages/orchestration-bridge/SEAMS.md             | 148 +++++++
 packages/orchestration-bridge/src/roleHook.ts      | 168 ++++++++
 packages/orchestration-bridge/src/roleLaunch.ts    | 380 +++++++++++++++++
 packages/orchestration-bridge/src/rolePaths.ts     | 135 ++++++
 packages/orchestration-bridge/src/servers.ts       |  14 +
 packages/provider-core/src/server/handoffBudget.ts |   5 +-
 22 files changed, 2768 insertions(+), 309 deletions(-)
```

FORK-B5-DONE 65e2ffb7d123747167e753a5027b8d26a86ff6eb

## Fix round 1

Implementation `bde90e0b802eb4bc93dba576bf6af090b75f670b` on `o-fork-b5`, from the reviewed `ace5167d02`. F1–F6 addressed; all runs finished. No outstanding question. The owner's 2026-12-17 full-access E7 remains unchanged: Codex v1 `sandboxMode`, `writableRoots`, `networkAccess` validated but not applied. P-1/P-2 remain inapplicable. P9 and live verification stay with the OPO.

Paths below use the same prefixes as the original hand-in. The earlier code references and measurements above describe their original snapshots, not new runs. See [B5 seams](SEAMS.md#b5-seam-inventory) for updated current and base lines.

### Changes and entry points

- **F1 / RV1 — recursive search.** `src/roleHook.ts:49,129` uses the descendant-aware check on both the lexical search base (before I/O) and the final target, including the existing-parent/new-leaf path. `src/rolePaths.ts:105` protects fixed entries, the instance, the lane state root, the spool and the base of every scoped pattern. A denial names the allowed roots. The installed Claude hook test (`Adapters/ClaudeAdapterV2.test.ts:1499`) checks both tools for restricted and unrestricted readers, including junctions in both directions, and retains normal and omitted-base controls.
- **Accepted residual (DEC-B5 RY2–RY3, 2026-12-17).** Recursive Claude Grep or Glob can reach a **scoped or unscoped** protected pattern component below an allowed search base. With `readRoots: null`, writers can search from any unprotected base, not just A4d's worktree, scratch and launch roots. This can reach any `orchestration-client` directory or a `t3-home-*` directory nested below `D:\orch-dev\<x>` outside fixed and extra protected entries. The OPO reports an `orchestration-client` directory in the probe home `D:\fork-build\b5-probe\home`. The hook blocks direct matches and refuses bases at or above fixed entries, the instance, state root, spool and scoped `under` paths, but does not inspect all descendants. DEC-B5 RY2–RY3 accepts this residual: the owner left reads unconfined except for the hook's path checks (`design/content/tools/auditor.md:411`, open point 7 “Read confinement”, 2026-12-15), and Codex roles already run full access (2026-12-17).
- **F2 / RV2 — glob grammar.** `src/rolePaths.ts:28,36,45` shares component checks between ordinary paths and globs. Short-name spellings, trailing dots/spaces and device names are rejected without removing valid wildcards. The installed hook test at `ClaudeAdapterV2.test.ts:1538` exercises both `Glob.pattern` and `Grep.glob`, preserving regex semantics for `Grep.pattern`.
- **F3 / RV3 — effective Codex MCP config.** `Adapters/CodexAdapterV2.ts:1843,2661,8859,8873,9770` reads the admitted cwd's effective config before launching or resuming the native thread and on turns. Non-role entries, HTTP and stdio alike, get `mcp_servers.<name>.enabled = false`. The entitled entry is explicitly enabled with the resolved URL, thread header and omit list. Codex splits dotted keys on every dot, so a literal dotted name uses one structured table with the same per-entry flags; no overlapping parent and child overrides. A newly discovered name causes a fresh load before the turn. On-demand and rollback reloads use the role cwd, not the shared process's first cwd. No change to untagged config fallback. `CodexAdapterV2.test.ts:1120,1208` checks start, resume, fork, a changed config at turn start and refusal on failed or malformed reads. The failure check requires **no request after the discovery `config/read`**. No live-provider evidence is claimed.
- **F4 / RV4 — owner check.** `src/roleLaunch.ts:371` compares requested and owning IDs at admission. Both resumes, and start/steer for both providers, reject a crossing if either is managed. This happens before Codex rebinds the native ID. `CodexAdapterV2.test.ts:1251` and `ClaudeAdapterV2.test.ts:1583` exercise an unmanaged requested ID over a managed provider thread. The Claude case checks both additional turn paths and the offered-packet count.
- **F5 / RV9 — stock behavior.** `src/roleLaunch.ts:278` treats a missing, untagged soft-deleted or null-id row as unmanaged unless the configured policy is missing or invalid. F7 below supersedes round one for a tagged soft-deleted row. A failed lookup is not an absent row. `CodexAdapterV2.ts:9744` routes untagged `/goal` outside the regular start/error/cleanup path. `CodexAdapterV2.test.ts:1296,12727` covers all R4 states for both drivers and the single error wrapper on a rejected goal.
- **F6 / RV5, RV6, RV10.** `ClaudeAdapterV2.ts:15769,16473` drops MCP app notes from managed start and steer only. At :2030–2058 strict boot timeouts log the boot phase and refuse with `Claude boot timed out`, separate from MCP registration timeout. `CodexAdapterV2.ts:9279,10587` keeps the refusal in both `cause` and `payload` for MCP apps and sign-in. Tests: `ClaudeAdapterV2.test.ts:1604,3465` (recorded query offers and SDK initialization via the native fake CLI); `CodexAdapterV2.test.ts:1269` (file removed, no further RPCs). New Codex refusal details: `Codex config unavailable`, `Codex config has an unreadable MCP table`, `Codex config has an unreadable MCP entry`. These and the boot refusal use the existing `Orchestration launch check: ` prefix.
- **RV8.** Corrected B5.13/B5.14 to base :4479/:4483. B5.111–130 cover new sites; the other 110 entries keep their IDs. All 130 mapped to unique marked locations across nine files and to base hunks. B2 and B3b-NF untouched.

### Remaining notes (RV7 / B5-A06)

1. Claude's existing-target check passes realpath to `lexical` rather than stripping a verbatim prefix as `local` does. Such a prefix would fail closed; the audit's long-path probe did not return one.
2. C7's control list does not include `CLAUDE.md` or `.claude`. A4d's `denyWriteGlobs` would need to protect them for other sessions sharing a worktree.
3. The hook admits role MCP names before consulting `disallowedTools`; the SDK still receives the deny list.
4. A whitespace-only pattern component still satisfies the frozen slash-free, nonempty component schema.
5. The live Claude MCP app and sign-in methods use the already-admitted query; they do not re-check a file replacement until a later activation.
6. `ProviderTurnStartService.ts:1686` still uses stock `historicalMessage` for a token estimate only, not provider delivery.

Other RV10 observations are unchanged: the managed Codex shell does not receive the stock T3 thread-id environment override, and Codex plan mode can add its own instructions. See `o-fork-b5-audit/AUDIT.md:95–103` and `o-fork-b5-review/REVIEW.md:67–89` in the OPO scratch area.

### Regression and suite evidence

Windows, the existing offline installs, synthetic profile and test home under `D:\fork-build\b5`, Node 26.14.0. The clean-profile installation used by the independent reviewers additionally required `--config.minimum-release-age=0` for offline metadata (Opus Q6). No network fetch, provider, live T3 instance, probe, fixture recording or expectation change to Neon/replay. Durations in this section are wall seconds unless labelled otherwise. `vp test run --no-cache --reporter=json`, one worker per file invocation; the four services shared one three-worker run. For every suite failure the individual case was selected by itself on head, and if still failing, by itself at the pinned `06782639ed` base. The two base test files were checked against the pinned Git blobs.

**Before production edits** (new tests on `ace5167d02`): Claude 0 passed / 5 failed / 343 filtered (21.28 s, exit 1); Codex 0/6/211 (4.37 s, exit 1). F1 and F2 returned allow, F3 omitted masks and continued to skills/thread work after a failed config read, F4 admitted the mismatched resume, F5 refused absent stock rows and wrapped the goal error twice, F6 leaked context, lost the refusal cause and called a boot timeout a registration timeout. The original Codex F4 failure used a flipped successful effect; a direct result assertion was rerun before editing production and showed `Success` instead of `Failure` (3.14 s, exit 1). **After fixes:** Claude 5/0/343 (5.27 s), Codex 7/0/210 (6.18 s and 10.16 s after adding the dynamic-config check, includes original B5 case), all exit 0. All 11 new cases passed in the complete adapter runs below.

| Check | Passed / failed / skipped or result | Seconds | Exit |
| --- | --- | ---: | ---: |
| Lint, three packages | 1,793 files; 0 errors, 10 warnings outside changed files | 4.80 | 0 |
| Typecheck bridge | clean | 0.96 | 0 |
| Typecheck provider-core | clean | 0.95 | 0 |
| Typecheck server including scripts | clean | 8.79 | 0 |
| Bridge, 6 files | 18 / 0 / 0 | 19.34 | 0 |
| Codex adapter | 217 / 0 / 0 | 24.90 | 0 |
| Claude adapter | 346 / 2 / 0 | 38.61 | 1 |
| Codex replay | 28 / 0 / 0 | 304.23 | 0 |
| Session manager, turn start/control and handoff | 131 / 7 / 0 | 379.46 | 1 |
| Neon (TF8 file), first run | 116 / 1 / 0 | 394.39 | 1 |
| Neon rollback case alone | 1 / 0 / 116 | 8.78 | 0 |
| Neon (TF8 file), full recheck | 117 / 0 / 0 | 572.45 | 0 |

On the first run `Neon.test.ts:1561`, “TF7 TF8: no retry after rollback evidence refusal”, saw zero cancellations, expected one. It passed alone at head and then in a fresh full-file run. Cause unknown. No base isolate required for this non-reproducing case.

The service file counts and file times were 68/0 session manager (6.55 s), 53/7 turn start (366.99 s), 3/0 turn control (0.01 s) and 7/0 handoff (0.01 s). Initial server typecheck failed on two Effect function-style diagnostics (11.61 s, exit 2); corrected and clean (16.29 s) before the final Claude warning change. Earlier lint was clean with the same warnings (6.48 s). Before that warning-label refinement Claude was also 346/2/0 (27.45 s), with the same two failures alone (head/base 3.45/5.19 and 3.14/2.35 s, exit 1 each).

**Failed in isolation on both sides.** Each cell is a separate one-test invocation, exit 1. No assertion changed to eliminate a host failure.

| File / case | Head s | Base s | Observation |
| --- | ---: | ---: | --- |
| Claude / original fork directory | 3.93 | 3.37 | Both compare `/workspace` and `C:\workspace` |
| Claude / version change | 3.21 | 2.70 | Symlink EPERM |
| Turn start / recover pushed thread tip | 7.73 | 7.01 | ProviderTurnStartError; cause unknown |
| Turn start / restored setup, synchronous exit 0 | 123.65 | 123.30 | 120 s timeout; cause unknown |
| Turn start / restored setup, synchronous exit 1 | 123.65 | 123.31 | 120 s timeout; cause unknown |
| Turn start / restored setup, asynchronous exit 0 | 123.65 | 123.31 | 120 s timeout; cause unknown |
| Turn start / recreation interrupts and retries | 2.67 | 2.35 | Expected Failure, observed Success; cause unknown |
| Turn start / cleanup-first | 2.66 | 2.49 | Head: no expected worktree creation call. Base: ProviderTurnStartError. Same case fails, **different failure**, cause unknown. |
| Turn start / startup-first | 2.66 | 2.40 | Expected false, observed true; cause unknown |

The final non-green suites are Claude and turn start. Each remaining failed case also failed alone at base, subject to the cleanup-first distinction above. Lint and all three typechecks exited 0. No new deployment, remote action or P9 release.

FORK-B5-FIX1-DONE bde90e0b802eb4bc93dba576bf6af090b75f670b

## Fix round 2

Implementation `06fc7fecacdd7ea4a0578f23c0ae0b7c64d11a82` on `o-fork-b5`, following `5899f9311b` (round-one hand-in only over `bde90e0b80`). F7–F9 follow the OPO's DEC-B5 re-check rulings of 2026-12-17. No change to E7, live qualification or P9.

### Changes and entry points

- **F7 / RY1 — soft deletion.** Bridge `src/roleLaunch.ts:285,304` keeps rows tagged `orchestration` for policy evaluation. A policy denial still gives its specific reason. Policy evaluates tags, not deletion, so even an otherwise entitled row must then fail with `Orchestration launch check: managed thread deleted`. In `Adapters/CodexAdapterV2.test.ts:1329`, both Claude and Codex admission refuse `taggedDeleted` with `policy_unset`; the live, missing, deleted and null-id untagged controls stay unmanaged. At :1388, Codex `openSession` refuses even with valid policy, file and MCP, with no RPC. The projection fixture in `CodexAdapterV2.testkit.ts:53,170` supplies a deletion timestamp, not a production hook.
- **F8 / RY4–RY5 — role server collision.** B5.113, `Adapters/CodexAdapterV2.ts:2674`: any own entry with the role server's name in the effective config fails with `Orchestration launch check: Codex config defines the role server`. The F3 control at `CodexAdapterV2.test.ts:1120` still disables foreign servers. At :1206, `resumeThread` refuses both C2's command/header entry and F3's formerly accepted disabled URL. The live criterion is **no request after the discovery `config/read`**. Initialization can precede discovery. This was checked with the native test client, not a live provider.
- **F9 / RY6 — retired Codex server.** B5.39, `Adapters/CodexAdapterV2.ts:9765–9769`: `checkTurn` precedes goal dispatch. The regular retirement check follows dispatch; unmanaged goals use their own check at :9193. `CodexAdapterV2.test.ts:1052,1406` drives process exit, drains the event stream, then calls `startTurn`. A stock `/goal` keeps one `ProviderAdapterTurnStartError` with direct `CodexAppServerRetiredError` cause. A mismatched managed owner gives `Orchestration launch check: native thread mismatch` instead of being masked by retirement. Neither makes a request.
- **RY2–RY3:** the [accepted search residual](#fix-round-1) and `SEAMS.md:138` now cover scoped and unscoped descendants under any allowed base, citing `design/content/tools/auditor.md:411`. No hook change.
- **RY7 — intended small E2 deviation.** Codex `mcpAppsError` and `mcpSignIn.start` (`CodexAdapterV2.ts:9281,10588`) preserve `cause` alongside `payload` for unmanaged threads too. The curated cause walk can now surface a more specific curated inner message instead of the wrapper category. No further change.

### Verification

Windows, Node 26.14.0, existing offline installs and isolated test profile. `vp test run --no-cache --maxWorkers=1 --reporter=json`; times are wall seconds. No real provider, live T3 instance, replay recording or fixture change.

**Regressions.** The final F7–F9 selection (`-t 'F[789] '`) used real UTC deletion timestamps. On the pinned `bde90e0b80` source with just the two current Codex test files overlaid: 0 passed / 4 failed / 216 filtered (25.37 s, exit 1). All 20 TypeScript paths changed from base were checked against Git or the two test inputs, and the scratch archive was restored and verified. Both providers returned unmanaged, the valid deleted session opened, C2 proceeded past discovery, and retirement hid the owner mismatch. On the fix: 4/0/216 (3.83 s, exit 0).

**RY6 distinction.** The red assertion was the order of checks, not an extra wrapper. Base `06782639ed` also maps the raw retirement error inside `runGoalCommand` (`CodexAdapterV2.ts:8972,9046`; now :9193,9267). An isolated base test overlay called `startTurn("/goal")` after retirement in both existing process-exit cases: 2/0/208 (4.48 s, exit 0), confirming exactly one wrapper. The test file was restored and checked against its Git blob. The same shape also passed on `bde90e0b80` before the mismatch assertion failed.

| Check | Result | Seconds | Exit |
| --- | --- | ---: | ---: |
| Lint: bridge, provider-core, server | 0 errors, 10 warnings outside these edits | 2.81 | 0 |
| Bridge typecheck | pass | 2.08 | 0 |
| Provider-core typecheck | pass | 1.25 | 0 |
| Server typecheck, including scripts | pass | 7.61 | 0 |
| Bridge (6 files) | 18 passed | 21.18 | 0 |
| CodexAdapterV2.test.ts | 220 passed | 27.76 | 0 |
| ClaudeAdapterV2.test.ts | 346 passed, 2 failed | 13.55 | 1 |
| CodexReplayFixtures.integration.test.ts | 28 passed | 73.42 | 0 |
| Neon.test.ts including TF8 | 117 passed | 277.18 | 0 |

**Failures rerun alone.** Each selected exactly one case, 0 passed / 1 failed (347 filtered on head, 339 at `06782639ed`), exit 1 each time. The base Claude test file matched its Git blob.

| Claude case | Head (s) | Base (s) | Same failure on both |
| --- | ---: | ---: | --- |
| forks a session from its original directory after the workspace root changes | 2.83 | 2.55 | Received `/workspace`, expected `C:\workspace` |
| starts the new version, and only for the model change | 2.47 | 2.20 | Windows `EPERM` creating a symlink |

Before replacing the original test's deletion sentinel with UTC timestamps, the same four cases ran 0/4/216 (21.00 s, exit 1) then 4/0/216 (5.45 s, exit 0). Initial lint and server typecheck passed (6.53 and 8.62 s, exit 0); Codex 220/0 (21.05 s, exit 0) and Claude 346/2 (10.58 s, exit 1). The same two isolated failures then took 3.43/2.83 and 2.62/2.35 s (head/base, exit 1 each). The table reports the last run for each check. Bridge and provider-core inputs were unchanged by the test-only refinement.

All 130 seam IDs checked against unique markers in nine files and the base diff; no new seam. At the implementation commit, `git diff --stat 06782639ed...HEAD`: 22 files, +4342/−386. Round 2 against `5899f9311b`: 5 files, +155/−54. `git status --porcelain --untracked-files=all` was empty. The following evidence commit changes only this hand-in.

FORK-B5-FIX2-DONE 06fc7fecacdd7ea4a0578f23c0ae0b7c64d11a82

## Fix round 3

Completed on `o-fork-b5` at `d4e36220f4029bb94659426f65814d321dc99b8c`, including the F11 and E6 fixes at `e85825bc6b`. Fast-forwarded to local main `dd72ebb651` before edits; the tree matches `4fc94b4f90`. All questions in `C:\kernritsu\cca-scratch\o-fork-b5\QUESTIONS-FR3.md` were ruled. Live evidence below is the OPO's `b5-live/REPORT.md` and `b5-live/TRACE-REPORT.md` (Codex 0.177.4 with a scripted model). The builder ran only native testkits. No P9 change or claim of live requalification.

### Findings and changes

- **F10 / X6.** X6 used the same cwd twice. T10 showed that the effective view omits untrusted project config. Full-access start persists trust and activates the layer; T10b sees it even from a fresh process. B5.113 (`CodexAdapterV2.ts:2664`) now requests `includeLayers: true` at the admitted cwd. No nonempty project layer may pass, even disabled or containing no MCP table. Other layers and the effective config may not define the role server. Unrelated effective servers are still disabled. Refusals include `Codex project config is not empty`, `Codex config layers unavailable`, `Codex config has an unreadable layer`, and the existing `Codex config defines the role server` and unreadable-table checks, all with the `Orchestration launch check: ` prefix. Initialization can precede discovery; **no request after the discovery `config/read`** on refusal.
- **F11 / X3.** The exact strategy header came from delivery, not the sender-note code. Delivery added stored coverage, then `selectHistory` added guidance and inline delivery added a user label. Under the OPO's scope addition, B5.93 and B5.131–134 (`ProviderTurnStartService.ts:1516,2344,2361,2766,2820`) pass the same framing decision through both fit checks and delivery. B5.135–140 (`ContextHandoffDelivery.ts:29,43,65,90,94,161`) and B5.141–145 (`handoffBudget.ts:210,231,255,289,301`) remove framing, empty context items and their budget reservations for managed Claude and Codex, not Neon. Historical text, item provenance, omission records and the attachment path stay. The four refused turns in X3 are real history: four user messages and four assistant error items with the refusal texts, not four new model requests. They are not filtered.
- **F12 / X3.** The first Default settings echo is not model input (T12a). Plan does deliver mode text, and returning to Default adds a developer message (T12c). T12e3 removes both. B5.7 (`CodexAdapterV2.ts:1892,1918`) sets `include_collaboration_mode_instructions: false` on managed start, resume, fork and internal loads, leaving turn `collaborationMode` unchanged.
- **F13 / X4–X5.** T13 showed that both async tools return accepted immediately, emitting async `agentMessage` notifications with no response ID. Only the nested Plan input tool issued `item/tool/requestUserInput`; B5.22 (`CodexAdapterV2.ts:7568`) still answers each native question ID with the launch-file text. B5.7 (:1917) sets `tools.experimental_request_user_input.enabled: false`, removing async input, the nested tool and deferred input text. It does not remove async sends. B5.146–147 (:5876,6562) keep managed async starts and deltas out of user events, including terminal flush. B5.15 and B5.148 (:6953,1594) suppress async completions and send one `turn/steer` per active send item, not per notification. The only input is the launch-file reply (`Nobody answers here. Use ask.` for the writer). The native thread must match, and `expectedTurnId` prevents steering a later turn. The request runs off the notification reader. No steer after settlement, for a question notification or for a duplicate. No retry or new turn on rejection. The trace did not test the steer itself; the native testkit records the outgoing RPC.

### Initial verification at `e85825bc6b`

Node 26.14.0, isolated offline testkit profile. `vp test run --no-cache --maxWorkers=1 --reporter=json`; wall seconds. Per-run pass/fail/filtered counts. Pinned comparisons used a scratch archive, verifying all 20 TypeScript changes from `06782639ed` to `4fc94b4f90` by blob, then restoring and verifying the original archive. Only the test under comparison was overlaid for the pinned regressions.

| Entry or check | Result | Seconds | Exit |
| --- | --- | ---: | ---: |
| F11 `ProviderTurnStartService.test.ts:2306,2334` at 4fc | 3/2/60: extra native header and framed inline prompt; unmanaged and Neon controls green | 3.00 | 1 |
| Same at head plus existing B5 turn-start cases | 7/0/58 | 2.98 | 0 |
| Existing B5 turn-start cases at 4fc | 2/0/58 | 3.16 | 0 |
| Handoff budget + service at 4fc / head | 24/0/0 each | 2.30 / 1.94 | 0 / 0 |
| E6 `CodexAdapterV2.test.ts:1436,1691,1724` through openSession/startTurn at 4fc / head | 0/1/219 (streamed question published) → 1/0/219 | 8.63 / 6.92 | 1 / 0 |
| Lint: bridge, provider-core, server | 1,793 files, 10 warnings outside edits, 0 errors | 6.72 | 0 |
| Typechecks: bridge / provider-core / server including scripts | clean | 1.17 / 1.16 / 9.96 | 0 each |
| Bridge | 18/0/0 | 24.21 | 0 |
| Codex adapter | 220/0/0 | 8.72 | 0 |
| Claude adapter | 346/2/0 | 28.33 | 1 |
| Codex replay | 28/0/0 | 65.97 | 0 |
| Neon including TF8 | 117/0/0 | 250.17 | 0 |

The turn-start run was focused, not the full service suite. Codex adapter and replay ran again after the E6 edit (before it: 220/0/0 and 28/0/0, 18.76 and 120.82 s, exit 0). The other suites cover the F11 change. No fixture re-recording.

Both Claude failures reproduced alone on head and 4fc, 0/1/347 and exit 1 each: original-directory fork saw `/workspace` instead of `C:\workspace` (32.74 / 6.29 s); model-version switch failed creating a symlink with Windows `EPERM` (3.82 / 3.55 s).

Separate scratch E6 probes at that stage: two initial attempts lacking lifecycle timestamps failed to observe async classification (3.91 / 3.86 s, exit 1); excluded as malformed. With valid timestamps, a nonblocking request got its fixed reply and a plain async message emitted both message and turn-item updates (4.39 s, exit 0). Adding question deltas showed the leak at 4fc (4.00 s, exit 1); with the first E6 fix the same probe passed (3.76 s, exit 0). Each selected one adapter case, 219 filtered. Plain async sends still published at that stage, before the T13 ruling and final fix.

At `e85825bc6b`, 147 B5 markers in ten files were verified against the base hunks; `git diff --stat 06782639ed...HEAD` totaled 23 files, +4616/−424. Round 3 against `dd72ebb651`: seven files, +295/−104. Clean porcelain status before the partial hand-in.

### Verification after the OPO traces

Same offline environment and wall-time convention as above. The pinned archive was checked and restored again. The final Codex test file alone was overlaid at `4fc94b4f90`: **0 passed / 8 failed / 220 filtered** (8.93 s, exit 1). All eight passed in the complete head run below. The testkit at `CodexAdapterV2.test.ts:977,1045` returns layers only when requested and records the native messages.

| Entry and cases | At 4fc | At the fix |
| --- | --- | --- |
| F10 `ensureThread` (:1134), T10, hooks-only, other-layer collision and missing layers | Effective-only discovery proceeded to skills and start | Initialization, discovery with layers, specific refusal and nothing further |
| F10 `ensureThread`, T10b trusted | Already refused the visible collision, but requested no layers | Layer-aware refusal before startup |
| F12 and F13 `ensureThread`, `resumeThread`, `forkThread` (:1190), one test per key | Both keys absent on all loads | Both false on the three managed loads, absent on stock. No project and empty project allowed; unmanaged read keeps layers off |
| F13 `startTurn` (:1232), T13 async start/completion | No steer | One exact fixed-reply steer for active send despite duplicate completion; late send after terminal issues nothing. Only the stock message appears in message and turn-item events. No UI request or new turn |

| Check | Result | Seconds | Exit |
| --- | --- | ---: | ---: |
| Lint, three packages | 1,793 files, 0 errors and 10 warnings outside edits | 4.83 | 0 |
| Typechecks: bridge / provider-core / server including scripts | clean | 1.36 / 1.84 / 10.79 | 0 each |
| Bridge | 18/0/0 | 20.79 | 0 |
| Codex adapter | 228/0/0 | 16.51 | 0 |
| Claude adapter | 346/2/0 | 15.79 | 1 |
| Codex replay | 28/0/0 | 68.43 | 0 |
| Neon (TF8 file) | 117/0/0 | 523.77 | 0 |

Both Claude failures were selected alone on head and at `4fc94b4f90`. Each run had 0/1/347, exit 1. The workspace-root fork returned `/workspace` instead of `C:\workspace` on both (4.05 / 3.90 s); the model-version switch encountered Windows symlink `EPERM` on both (3.35 / 3.07 s).

Earlier runs: the eight regressions failed at base before and after accounting for initialization before discovery (5.71 / 6.81 s, exit 1). Focused config and combined Codex selections passed 10/0/218 and 9/0/219 (5.83 and 6.54 s, exit 0). Initial lint and full Codex passed (5.27 and 12.13 s). Server typecheck caught a test-fixture spread of an unknown value (TS2698, 11.18 s, exit 2); comparing the request flag to `true` fixed it. The final runs above include the correction.

All 148 B5 markers in ten files verified against their source and original base hunks. At the final implementation commit, `git diff --stat 06782639ed...HEAD`: 23 files, +4903/−424; against `dd72ebb651`: eight files, +609/−131. `git status --porcelain --untracked-files=all` empty. No re-recording or changes to Neon expectations.

FORK-B5-FIX3-DONE d4e36220f4029bb94659426f65814d321dc99b8c

## Fix round 4

Implementation `3e83d961a147c0a09b0b55dfd876533cd68f6902` on `o-fork-b5`, fast-forwarded first to `d1ae625124` (same tree as `7cc9778c83`). The preceding sections record earlier snapshots. The red runs below used this unchanged production tree with the new assertions only.

### Changes and entry points

- **F14 / RQ1.** Without a label the current packet followed an arbitrary last history item, including a refusal, separated only by blank lines. The formatter at `handoffBudget.ts:201` supports historical items only. Under the OPO ruling in `o-fork-b5/QUESTIONS-FR4.md`, B5.134 (`ProviderTurnStartService.ts:2820`) uses exactly `history\n\n[Current user; user_message]\npacket` for managed Claude with inline history. The label carries no IDs or instructions. No SDK block split. No history means no change. The Codex injection path, Neon and stock framing are unchanged. Tests at `ProviderTurnStartService.test.ts:2307,2332` exercise the first prompt and the no-history control.
- **F15 / RQ2.** A managed item starting with null delivery was tracked as a possible final answer. Its deltas entered the coalescer, then an async completion skipped normal completion and left the buffer for terminal flush. B5.15 (`Adapters/CodexAdapterV2.ts:6953`) records the async ID and completes only that buffer with an explicit empty replacement and emission disabled before any early return or steer. The former final-answer ID is removed; B5.149–150 (:7035,7061) share the same per-item cleanup with the existing stock paths. This cleared buffered text but left an already published partial running. The existing discarded-update path can retract it; F17 below applies that path to a single item. T13 observed async classification at start on 0.177.4; the late-classification case is synthetic.
- **F15 test.** `CodexAdapterV2.test.ts:1231,1331` uses `startTurn`, null delivery at start, a delta and an async completion. The extra managed message at base was `active` beside `stock`. At head only the stock message and its async assistant item appear. The one turn-fenced fixed-reply steer remains; no extra steer on a duplicate or late send, no new turn or user-input request.

### Verification

Windows, Node 26.14.0, existing offline install, isolated synthetic profile. `vp test run --maxWorkers=1 --no-cache --reporter=json`. Counts are passed / failed / skipped or filtered, times wall seconds.

| Check | Result | Seconds | Exit |
| --- | --- | ---: | ---: |
| F11/F14 selection before → after | 5/1/60 → 6/0/60; only managed Claude with history was red | 4.70 / 3.44 | 1 / 0 |
| F13/F15 selection before → after | 1/1/227 → 2/0/227; only late async classification was red | 5.18 / 4.25 | 1 / 0 |
| Lint, three packages | 1,793 files, 0 errors, 10 warnings outside changes | 7.85 | 0 |
| Typechecks: bridge / provider-core / server including scripts | clean | 1.33 / 2.31 / 13.21 | 0 each |
| Bridge | 18/0/0 | 24.06 | 0 |
| Handoff budget and service | 24/0/0 | 2.67 | 0 |
| Codex adapter | 229/0/0 | 42.85 | 0 |
| Claude adapter | 346/2/0 | 21.68 | 1 |
| Codex replay | 28/0/0 | 175.95 | 0 |
| Neon (TF8 file) | 117/0/0 | 514.03 | 0 |
| **Full ProviderTurnStartService.test.ts (RQ3)** | **59/7/0** | **381.07** | **1** |

Both Claude failures repeated alone at head and `4fc94b4f90` (0/1/347, exit 1 each). Original-directory fork: received `/workspace`, expected `C:\workspace` (4.52 / 5.30 s). Version change: Windows symlink `EPERM` (4.08 / 3.66 s).

### RQ3 — individual reruns

Each failed title was selected by itself in a separate single-worker run per revision, with head and base in separate directories. The comparison archive's 20 changed TypeScript paths relative to `06782639ed` were verified by Git blob against `4fc94b4f90`. These are new runs, not the re-checker's counts.

All seven failed alone on both revisions, with the same isolated symptoms (head 0/1/65, base 0/1/59; exit 1 each). The underlying causes are unknown. The comparison archive was restored and verified after the runs.

| Turn-start case | Head (s) | Base (s) | Observed in isolation |
| --- | ---: | ---: | --- |
| Recover local or newest pushed thread tip | 10.16 | 13.47 | ProviderTurnStartError |
| Restored setup, synchronous, exit 0 | 124.36 | 124.01 | 120 s timeout |
| Restored setup, synchronous, exit 1 | 123.94 | 123.74 | 120 s timeout |
| Restored setup, asynchronous, exit 0 | 123.60 | 123.73 | 120 s timeout |
| Preserve recreation interrupts and retries | 4.89 | 5.19 | Expected Failure, received Success |
| Coordinate startup, cleanup-first | 5.06 | 5.20 | Expected worktree creation, zero calls. Full head file instead reported ProviderTurnStartError for this case. |
| Coordinate startup, startup-first | 5.48 | 4.85 | Expected cleanupEntered false, received true |

All 150 B5 seam markers in ten files checked against their base hunks. At the implementation commit, `git diff --stat 06782639ed...HEAD` totals 23 files, +4992/−449. Against `d1ae625124`: five files, +150/−113. Clean `git status --porcelain --untracked-files=all` before this evidence-only hand-in. No live providers, fixture re-recording, merge, push or P9 change.

FORK-B5-FIX4-DONE 3e83d961a147c0a09b0b55dfd876533cd68f6902

## Fix round 5

Implementation `c6ddcc72c873fb5885e7b0e34be3bbd743bcc9f8` on `o-fork-b5`. Fast-forwarded to `dd0341e6f4` before edits (same tree as `5541c7d336`). The OPO's `o-fork-b5/QUESTIONS-FR5.md` settles F17 and revises F18 under the advisor's interim decision of 2026-12-17. That decision is reversible by the owner, not a quotation from the owner.

### Changes and entry points

- **F16 / R6.3–4.** A hooks-only folder appears as a disabled project layer with empty config. The OPO's live trace showed that full-access start trusted it, not that the hook actually ran. This is config isolation, not the accepted read/search residual. B5.113 (`Adapters/CodexAdapterV2.ts:2665,2678`) now refuses every reported project layer, even disabled, trusted or empty, with `Orchestration launch check: Codex project config present: <dotCodexFolder>`. There is no request after discovery. The no-layer path remains admitted, and other-layer and effective role-server collisions remain refused. `CodexAdapterV2.test.ts:1174` exercises `ensureThread` through the native client. Both empty cases reached skills/start before the fix; three nonempty cases already refused but lacked the folder-specific reason.
- **F17 / RP1.** A managed item can be marked async only at completion. If the first 50 ms flush already published text, F15 cleared the remaining buffer but left a running item and node visible. B5.148 and B5.151 (`CodexAdapterV2.ts:1594,4956`) track actual publication, not item start, buffer presence or the latest dirty flag. B5.15 (:6960) calls the single-item discard before steering or returning. B5.152–155 (`ProviderTextDeltaCoalescer.ts:27,66,77,166`, scope granted) check publication under the same lock as flush, and remove just the requested turn/item pair. A published partial gets one completed discarded update: the original node and item become cancelled, text empty, no `message.updated`. Unpublished text disappears without creating an item. Retraction clears the visible item; it does not prevent earlier transient visibility.
- **F17 evidence.** `CodexAdapterV2.test.ts:1414` drives `startTurn` with null delivery, a delta, 60 ms of test time, a second delta, async completion and a duplicate. A notification barrier after the adapter's handler ensures that the timer has been scheduled. Base kept the running partial, head cancels it and still issues exactly one fixed-reply steer. The unchanged F15 behaviour (:1410) and stock delivery are controls. The coalescer test (:132) repeats discard and verifies that another buffered item in the turn still completes intact.
- **F18 / RP2.** B5.156 and B5.134 (`ProviderTurnStartService.ts:2801,2827`) put the retained note(s) first only for managed Claude with inline history: note, history, `[Current user; user_message]`, packet. No new label or prose. Codex receives history separately via `inject_items` and retains the note in turn text. `ProviderTurnStartService.test.ts:2352` drives the failed-run/interrupted-turn condition through start, with controls for Codex injection, managed Claude without history, unmanaged Claude and Neon.

### E4 deviation — restart notes retained

The advisor's interim decision keeps the T3-authored restart note **in every case**. It is the only notice in two reachable cases: server-failure interruption on native reuse, and background cancellation after a completed run. They cannot be cheaply separated from cases where other evidence is delivered. The status in `handoffBudget.ts:201–202` and run status from `ContextHandoffService.ts:590–617` help only when an appropriate item is rendered, selected and actually delivered.

| Case in `RestartBackgroundNote.ts` | Managed reachability | Visibility and disposition |
| --- | --- | --- |
| Previous failed run's turn interrupted by T3 (:244–267) | Claude and Codex; see abandoned-turn recovery in `ProviderTurnStartService.ts:1229–1285`. | A selected item may show interrupted status or failed run status. On native reuse an already accepted prompt counts as delivered even after interruption (`contracts/src/orchestrationV2.ts:1490`). No missed-run history is required (:1709–1762). Claude can attribute it to user rejection. The note preserves the server-failure explanation. |
| Cancelled work, server restart or provider exit (:44–153,574–647) | Both: Codex shell when enabled, dynamic tools on both. T3 records command, monitor, task and subagent work. Managed Claude excludes shell, Monitor and Agent but Read/Grep/Glob can be dynamic tools. A persistent tool input can be classified as monitor; no managed monitor observed live. Native subagents are disabled. | A selected cancelled command can show status. A completed run's label does not show subsequent cancellation; dynamic tools are not rendered and roster tasks need not have a historical item. The note can be the only record delivered to the role. Sources: `ProviderRuntimeRecoveryService.ts:868–889,942–952,990–1009` and `ProviderSessionManager.ts:1252–1295,1516–1574`. |
| Stop disposed delegated tasks (:156–242) | Not reachable through the managed role tool set. The predicate specifically requires interrupted, disposed **app-owned** children, not just native subagents. Roles lack T3/direct delegation tools (E3); Claude denies Agent and Codex also disables multi-agent. The predicate itself is not a tag check. | No role-generated cohort identified. Existing notice retained if such state is present. |
| Separate continuation message (:517–572) | Conditional on settings and source eligibility for restart or provider exit; `RestartContinuation.ts:260–278,321–360`. | Can itself carry the cancelled-work text, not guaranteed for every loss. It is a separate packet, not the turn-start append, and remains out of scope and unchanged. |

`RESUME_PROMPT` (“Continue where you left off.”) is T3-written, not new user input. It remains the packet for a prompted empty resume and keeps the current-user label when preceded by managed Claude inline history (`ProviderTurnStartService.ts:369,2825–2830`).

### Verification

Windows, Node 26.14.0, isolated offline testkit profile. Red tests ran before the respective code edits on the tree shared by `5541c7d336` and `dd0341e6f4`. Counts below are passed / failed / skipped or filtered; wall seconds. `vp test run --maxWorkers=1 --no-cache --reporter=json`.

- F18: 4/1/66 (21.01 s, exit 1), only managed Claude with history red; final F11/F14/F18 selection 11/0/60 (5.40 s, exit 0).
- Initial Codex selection 5/6/221 (12.36 s, exit 1): five project-layer assertions red. The first F17 attempt advanced time before the delta was buffered, so that failure was not evidence of RP1. After adding the deterministic barrier, F17 alone on base produced the running item but no cancellation (0/1/231, 3.54 s, exit 1). F16 with config controls passed 10/0/222 (4.22 s, exit 0); final combined F16/F17 selection including F13/F15 controls passed 12/0/221 (8.32 s, exit 0).

| Check | Result | Seconds | Exit |
| --- | --- | ---: | ---: |
| Lint (three packages) | 1,793 files, 0 errors, 10 warnings outside edits | 5.94 | 0 |
| Typechecks: bridge / provider-core / server including scripts | clean | 1.41 / 2.19 / 11.72 | 0 each |
| Bridge | 18/0/0 | 16.41 | 0 |
| Handoff budget and service | 24/0/0 | 2.63 | 0 |
| Codex adapter and coalescer | 233/0/0 | 36.96 | 0 |
| Claude adapter | 346/2/0 | 24.16 | 1 |
| Full turn-start file | 64/7/0 | 365.89 | 1 |
| Codex replay | 28/0/0 | 124.67 | 0 |
| Neon (TF8 file) | 117/0/0 | 360.68 | 0 |

### Isolated failure comparisons

Each failed case was run alone, one worker and one selected test per invocation, on the implementation and a separate `5541c7d336` archive. All 21 TypeScript paths changed since `06782639ed` were checked against the base Git blobs. The other two changes were documentation. Wall seconds; head and base are independent runs.

| Case | Head | Base | Observed in isolation |
| --- | ---: | ---: | --- |
| Claude: fork after workspace change | 5.01 | 7.25 | Received `/workspace`, expected `C:\workspace` |
| Claude: version change | 4.77 | 4.38 | Windows symlink EPERM |
| Turn start: recover local or newest pushed thread tip | 7.01 | 7.65 | ProviderTurnStartError |
| Restored setup, synchronous, exit 0 | 124.26 | 123.98 | 120 s timeout |
| Restored setup, synchronous, exit 1 | 123.25 | 123.25 | 120 s timeout |
| Restored setup, asynchronous, exit 0 | 123.25 | 122.93 | 120 s timeout |
| Recreation interrupts/retries | 3.39 | 3.18 | Expected Failure, received Success |
| Cleanup-first | 3.39 | 3.04 | Head ProviderTurnStartError; base expected worktree creation but saw no call |
| Cleanup-first, second comparison | 3.68 | 3.19 | Both saw no worktree creation call, also the full head file's symptom |
| Startup-first | 3.60 | 3.39 | Expected cleanupEntered false, received true |

Every isolated run exited 1 and selected exactly one test. Counts: Claude 0/1/347 on both revisions; turn start 0/1/70 at head, 0/1/65 at base. All nine failures also occurred at base, with the cleanup-first distinction above. The underlying causes of the turn-start failures are unknown. The scratch archive was restored and verified.

All 156 B5 markers in eleven files verified against base hunks. At the implementation commit, `git diff --stat 06782639ed...HEAD`: 24 files, +5216/−450; against `dd0341e6f4`: six files, +403/−230. `git status --porcelain --untracked-files=all` was empty before this evidence-only hand-in. No live instance or provider, fixture re-recording, push, merge to main or P9 change. Live qualification stays with the OPO.

FORK-B5-FIX5-DONE c6ddcc72c873fb5885e7b0e34be3bbd743bcc9f8
