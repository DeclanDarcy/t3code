# Fork B5

Base verified: `o-fork-b5` at `06782639edf63f61b5bb1552d7a78918545689e8`.

## Candidate for P-1/P-2

`454de3cdce0f938984f2fa28edb4eb9c70299095` — launch-file v1 reader and admission, Codex start/fork mode, read-only loads, per-turn sandbox, approval and question handling. The candidate's native test is in `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.test.ts` under `B5 orchestration_thread_launch`.

Unverified at commit: the offline seed marker was not yet present. Not a qualification or a P9 release. Live probes belong to the OPO.

## Questions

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
