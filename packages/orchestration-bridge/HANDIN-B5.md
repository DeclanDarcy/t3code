# Fork B5

Base verified: `o-fork-b5` at `06782639edf63f61b5bb1552d7a78918545689e8`.

## Candidate for P-1/P-2

`454de3cdce0f938984f2fa28edb4eb9c70299095` — launch-file v1 reader and admission, Codex start/fork mode, read-only loads, per-turn sandbox, approval and question handling. The candidate's native test is in `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.test.ts` under `B5 orchestration_thread_launch`.

Unverified at commit: the offline seed marker was not yet present. Not a qualification or a P9 release. Live probes belong to the OPO.

## Questions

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
