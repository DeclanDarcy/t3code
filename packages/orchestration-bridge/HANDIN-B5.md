# Fork B5

Base verified: `o-fork-b5` at `06782639edf63f61b5bb1552d7a78918545689e8`.

## Candidate for P-1/P-2

`454de3cdce0f938984f2fa28edb4eb9c70299095` — launch-file v1 reader and admission, Codex start/fork mode, read-only loads, per-turn sandbox, approval and question handling. The candidate's native test is in `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.test.ts` under `B5 orchestration_thread_launch`.

Unverified at commit: the offline seed marker was not yet present. Not a qualification or a P9 release. Live probes belong to the OPO.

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
