# Fork B5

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

## Dedicated replay integration run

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
