# FH1 — Windows test harnesses

Base `ac41ac7bac`; tested changes `d6f5e543e8` on `o-fork-fh1`. No product changes or diagnostic tracing. All three selected cases passed on the fix; the whole GitVcs file did not. See Questions.

## Changes

- `apps/server/scripts/acp-replay-agent.ts:83` — catch status write/rename errors without skipping the reply. Report the I/O error on stderr and set exit code 1; the mismatch path at `:294` still sends JSON-RPC error `-32603`.
- `apps/server/src/orchestration-v2/testkit/OrchestratorScenario.ts:322` — for user input with answers, the existing bounded wait requires the latest `user_input_request` matching the pending request ID. At `:754` filter with the question IDs from that same projection. Approvals do not wait for questions.
- `apps/server/src/vcs/GitVcsDriverCore.test.ts:1090` — keep the four status caller fibers in the `:1037` test. Its cleanup releases the fetches and awaits all callers at `:1110` before the enclosing scope removes the clones.

## Verification

Windows, Node 26.14.0. Two copies of a base Git archive (excluding `.repos` and 11 symlinks), with only the three source files replaced in the fixed copy. Offline frozen pnpm 12.26.0 installs exited 0. Each invocation started with a new synthetic home/profile and TEMP under `D:\orch-dev\tmp\fh1`, without inherited `T3_*` or `ANTIGRAVITY_*`. Separate invocations overlapped; timings include machine load and are not a benchmark.

`node node_modules/vite-plus/bin/vp test run <file> --no-cache --maxWorkers=1 --reporter=json --outputFile=<label>.json [-t <case>]`. Reports: `D:\orch-dev\tmp\fh1\logs`. Each row gives pass/fail/skip counts, command wall time, the named case's Vitest duration and outcome, and the test command exit code. Times are rounded to ms.

- `kc` / `kf`: `KiroReplayFixtures.integration.test.ts` — `kiro_fork_from_turn` alone / whole file.
- `acp`: `AcpRegistryReplayFixtures.integration.test.ts` — whole file; focus `acp_elicitation`.
- `gc` / `gf`: `GitVcsDriverCore.test.ts` — “resolves a status waiter when Pull claims its queued fetch” alone / whole file.

| Run | P/F/S | Wall ms | Focus ms | Exit |
| --- | ---: | ---: | ---: | ---: |
| base-kc-1 | 0/1/15 | 298516 | 240025 F | 1 |
| base-kc-2 | 0/1/15 | 283886 | 240024 F | 1 |
| base-kc-3 | 0/1/15 | 264856 | 240023 F | 1 |
| fixed-kc-1 | 1/0/15 | 37292 | 5446 P | 0 |
| fixed-kc-2 | 1/0/15 | 12290 | 6738 P | 0 |
| fixed-kc-3 | 1/0/15 | 17609 | 13067 P | 0 |
| fixed-kc-4 | 1/0/15 | 25360 | 18993 P | 0 |
| fixed-kc-5 | 1/0/15 | 15584 | 9460 P | 0 |
| fixed-kc-6 | 1/0/15 | 11702 | 6275 P | 0 |
| base-kf-1 | 15/1/0 | 328610 | 240029 F | 1 |
| base-kf-2 | 15/1/0 | 319186 | 240023 F | 1 |
| base-kf-3 | 15/1/0 | 311555 | 240027 F | 1 |
| fixed-kf-1 | 16/0/0 | 54989 | 5682 P | 0 |
| fixed-kf-2 | 16/0/0 | 54393 | 5876 P | 0 |
| base-acp-1 | 14/0/0 | 69949 | 8056 P | 0 |
| base-acp-2 | 14/0/0 | 65568 | 3083 P | 0 |
| base-acp-3 | 14/0/0 | 56508 | 3094 P | 0 |
| fixed-acp-1 | 14/0/0 | 95476 | 3503 P | 0 |
| fixed-acp-2 | 14/0/0 | 49554 | 2785 P | 0 |
| fixed-acp-3 | 14/0/0 | 48595 | 3948 P | 0 |
| fixed-acp-4 | 14/0/0 | 40757 | 2651 P | 0 |
| fixed-acp-5 | 14/0/0 | 37817 | 2796 P | 0 |
| fixed-acp-6 | 14/0/0 | 40461 | 3974 P | 0 |
| base-gc-1 | 1/0/215 | 30562 | 26367 P | 0 |
| base-gc-2 | 1/0/215 | 23734 | 20845 P | 0 |
| base-gc-3 | 1/0/215 | 15029 | 12782 P | 0 |
| fixed-gc-1 | 1/0/215 | 16296 | 13984 P | 0 |
| fixed-gc-2 | 1/0/215 | 13642 | 11364 P | 0 |
| fixed-gc-3 | 1/0/215 | 12921 | 10089 P | 0 |
| fixed-gc-4 | 1/0/215 | 26983 | 21234 P | 0 |
| fixed-gc-5 | 1/0/215 | 25103 | 17881 P | 0 |
| fixed-gc-6 | 1/0/215 | 12600 | 10256 P | 0 |
| fixed-gc-7 | 1/0/215 | 14323 | 11796 P | 0 |
| fixed-gc-8 | 1/0/215 | 11125 | 8950 P | 0 |
| fixed-gc-9 | 1/0/215 | 11854 | 10007 P | 0 |
| fixed-gc-10 | 1/0/215 | 10246 | 8135 P | 0 |
| base-gf-1 | 200/11/5 | 698441 | 24477 P | 1 |
| base-gf-2 | 201/10/5 | 695561 | 16892 P | 1 |
| base-gf-3 | 200/11/5 | 698176 | 16464 P | 1 |
| fixed-gf-1 | 201/10/5 | 689599 | 13397 P | 1 |

## Isolated reruns

There were 40 primary runs and 48 isolated reruns. Each primary failure was rerun once in its own invocation at the same revision. Kiro labels retain their original run prefix. The six earlier full-name filter attempts (base kc 1–3 then kf 1–3: 5076, 5091, 5087, 5210, 4597, 4543 ms) each selected 0/16 and exited 0. Excluded those attempts and verified the corrected filters executed exactly the failed test.

| Kiro rerun | P/F/S | Wall ms | Case ms | Exit |
| --- | ---: | ---: | ---: | ---: |
| base-kc-1-iso | 1/0/15 | 12294 | 7611 P | 0 |
| base-kc-2-iso | 0/1/15 | 244699 | 240014 F | 1 |
| base-kc-3-iso | 0/1/15 | 244697 | 240018 F | 1 |
| base-kf-1-iso1 | 0/1/15 | 245404 | 240024 F | 1 |
| base-kf-2-iso1 | 0/1/15 | 243992 | 240024 F | 1 |
| base-kf-3-iso1 | 0/1/15 | 244030 | 240020 F | 1 |

GitVcs: columns identify the original file run. Each cell gives **isolated result, wall ms / test ms / exit**. All 42 reruns failed (F = 0/1/215). A dash means the case passed in that file and needed no rerun. Lines refer to the fixed file.

| GitVcs case | Base 1 | Base 2 | Base 3 | Fixed 1 |
| --- | ---: | ---: | ---: | ---: |
| G1 Git lane starts (:186) | F 4425 / 180 / 1 | F 1636 / 38 / 1 | F 1677 / 38 / 1 | F 10734 / 124 / 1 |
| G2 Fake SSH refused key (:2430) | F 6385 / 2206 / 1 | F 2040 / 407 / 1 | F 2045 / 413 / 1 | F 4958 / 2186 / 1 |
| G3 Fake SSH untrusted host (:2430) | F 8633 / 3487 / 1 | F 3997 / 1693 / 1 | F 3885 / 1598 / 1 | F 4173 / 1079 / 1 |
| G4 Nested project commit (:5748) | F 8248 / 1223 / 1 | F 2007 / 474 / 1 | F 2039 / 477 / 1 | F 3741 / 1170 / 1 |
| G5 Ref snapshot (:6045) | F 153849 / 147903 / 1 | F 131638 / 130109 / 1 | F 131657 / 130124 / 1 | F 132659 / 129383 / 1 |
| G6 Cancel before claim, main (:6881) | F 8021 / 4076 / 1 | F 9268 / 5451 / 1 | F 8999 / 5443 / 1 | F 17893 / 5760 / 1 |
| G7 Cancel before claim, linked (:6881) | F 7573 / 2832 / 1 | F 5940 / 1879 / 1 | F 6184 / 1964 / 1 | F 10314 / 1684 / 1 |
| G8 Parallel worktrees (:7078) | F 7705 / 4677 / 1 | — | F 5286 / 3032 / 1 | — |
| G9 Non-owning repo removal (:7876) | F 5563 / 2590 / 1 | F 3136 / 1108 / 1 | F 3768 / 1285 / 1 | F 4400 / 1494 / 1 |
| G10 Nested merge, conflict=true, UTF-8 (:8167) | F 6825 / 3979 / 1 | F 5230 / 3358 / 1 | F 3986 / 1689 / 1 | F 4808 / 2335 / 1 |
| G11 Other files conflicted (:8433) | F 8344 / 5524 / 1 | F 5317 / 3066 / 1 | F 6239 / 4584 / 1 | F 6094 / 4404 / 1 |

- G1: fewer than six starts at the queue assertion; cause unknown.
- G2–3: `remote_unreachable` instead of `authentication_failed` or `host_key_unverified` with the fake SSH script; cause unknown.
- G4: Git failed to spawn in the fixture's trailing-space `repo ` directory. G5: 120 s test timeout. Underlying causes unknown.
- G6, G7, G9: the test expects a Windows backslash path in Git worktree output that uses forward slashes.
- G8: parallel creation failed in Git worktree/remote commands; cause unknown.
- G10: Git returned nonzero in `review.emptyTree`. G11: generic nonzero Git error instead of the expected unresolved-conflict message. Underlying causes unknown.

## Interpretation

- Base Kiro: all six failures were the fork case, each with `TestTimeoutError` and `HookTimeoutError` (120 s each). Five of six isolated repeats reproduced both errors. All 11 timeouts left one status temp file; the passing repeat left none. The status rename collision prevents the base agent from answering `session/close` (diagnosis §1). Fixed: all eight runs passed, five despite an orphaned status temp file. All eight fork statuses still showed a mismatch at 40/93 or 88/93. A passing run proves no hang, **not** complete replay. Per-process cursors and enforcement of `assertComplete` are outside FH1.
- In a temporary direct check, forced write and rename failures after initialization each preserved both the normal reply and the mismatch error (four cases, ID 0, agent exit 1; check exit 0).
- ACP registry passed uninstrumented on both revisions. With a controlled projection returning only an unrelated question until read three, the actual base scenario sent all three answer keys on read two. Fixed waited for read three and sent only `schema_vs_ui_flexibility`. Immediate input and approval also passed (check exit 0 at both revisions).
- GitVcs: the selected cleanup race did not reproduce at base in this sample. All fixed whole-file failures occurred in every base run; no new failing test names.
- Scoped checks: `vp fmt --check` and `vp lint` on the three files and `effect-tsgo tsrs --noEmit` in `apps/server` exited 0. Formatting was corrected before the runs. The initial typecheck wrapper failed to open a mistyped log path (ENOENT, no file created); the check ran with an absolute path inside FH1 scratch.

## Repository

`git diff --stat ac41ac7bac` including this hand-in:

```text
 apps/server/scripts/acp-replay-agent.ts            |  25 ++--
 .../testkit/OrchestratorScenario.ts                |  37 +++---
 apps/server/src/vcs/GitVcsDriverCore.test.ts       |  12 +-
 packages/orchestration-bridge/HANDIN-FH1.md        | 127 +++++++++++++++++++++
 4 files changed, 175 insertions(+), 26 deletions(-)
```

`git status --porcelain`: empty after commit. No push.

## Questions

**[derivation] Which whole-file GitVcs result governs FH1?** BRIEF.md:60 expects all tests to pass. At `d6f5e543e8`, `apps/server/src/vcs/GitVcsDriverCore.test.ts:1037` passed 10/10 isolated and in the file, but the file exited 1 (201 passed, 10 failed, 5 skipped; 689.599 s). G1–G7 and G9–G11 also failed in all three files at `ac41ac7bac`; G8 failed only at base. The five skips are explicit Windows exclusions at `:2198` and `:6291`.

- Keep the literal all-pass expectation: it remains unmet. The ten other failing cases and the two Windows exclusions are outside the three specified changes (BRIEF.md:46–51). No repair cost has been measured.
- Use the selected case and no additional failing names versus base: the selected case passed and the fixed failure set equals base run 2, a subset of runs 1 and 3. This changes the acceptance condition, not the file result.
