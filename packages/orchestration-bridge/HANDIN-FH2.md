# FH2 — Windows GitVcs driver

## Questions

**[scope] G8: Which mutating invocations may be retried when the config-read
failure can come from a post-checkout hook after checkout succeeded?**

At `e5ab59b48f`, BRIEF.md:45–46 requires retry on win32/128 plus either
diagnostic, conditional on pre-mutation failure and no worktree residue.
Neither condition holds for every matching `git worktree add`. RB32:1
covers parallel creation; the two runs below distinguish the failure stages.

- `apps/server/src/vcs/GitVcsDriverCore.ts:8936` creates the branch separately.
  The stock checkout at :8974 uses that branch and passes the creation lock
  at :8983. Hooks run by default (`GitVcsDriver.ts:413`, core :1546);
  `GitVcsDriverCore.test.ts:6919` exercises a post-checkout hook running Git.
- `executeRaw` collects the parent exit and output at core :1665, before the
  nonzero check at :1729. A retry there runs **before** the outer error
  handling at :9067 (failed hooks keep the worktree) and unlock at :9085.
  A hook's Git child can fail at its own startup, not the parent's.

### Observed on Git 2.47.1.windows.2, win32

Two isolated single-command probes in fresh temporary repos, synthetic
HOME/USERPROFILE and TEMP, one tracked file, pre-created `feature/topic`.
Both used `git -c checkout.workers=0 worktree add --lock --reason t3-create-fh2 -- <path> feature/topic`.
Held the common config open with FileShare.None during the selected Git
process to force a real read denial; no stderr or exit code was fabricated.
Both parent commands returned 128 with `unable to access '…config': Permission denied`
and `unknown error occurred while reading the configuration files`.

| Denial point | CPU % before | Probe ms / exit | Add ms / exit | Trace2 and state immediately after add |
| --- | --- | --- | --- | --- |
| Parent startup | 15.3 / 13.4 | 1707 / 0 | 237 / 128 (includes wrapper) | No child started. No target, registration or lock. Pre-created branch present, not checked out. |
| Hook's `git remote` | 37.8 / 17.2 | 1785 / 0 | 663 / 128 | Child `reset --hard --no-recurse-submodules` exited 0, then post-checkout → remote 128 → hook 128 → add 128. Tracked file and registration present; porcelain lists `refs/heads/feature/topic` at the target and `locked t3-create-fh2`. |

The second add also printed `HEAD is now at …` on stdout and
`Preparing worktree …` on stderr. The requested substring match accepts
both runs. The path is already populated and the branch in use in the
second run. No retry attempted. This does not test a denial inside reset.
Evidence under `D:\orch-dev\tmp\fh2\`: `proof.cjs:26`, `logs/startup.log`,
`logs/hook.log`, and the corresponding `trace.json` in each logged repo's
parent directory.

### Scope options

- Exclude `worktree add` from the retry in `executeRaw` and limit retries
  to reads and independently established safe writes. This leaves the
  parent-startup add failure uncovered in G8 (the diagnosis observed add
  failures); the 0/20 target is not established.
- Include add only with a discriminator for pre-mutation failure or proven
  cleanup. This changes the predicate at :1729 and needs evidence for the
  checkout child and hook cases. The observed stdout/stderr differences
  distinguish these two runs only. The hook case already has a worktree;
  removing it would change the failure behavior at :9067.

### Answer — RB33 (2026-12-13T02:51:19Z)

Limit the `executeRaw` retry to one explicit allowlist of hook-free,
child-free reads (including nonzero-tolerant reads) and idempotent writes:
config sets/unsets, index refresh and worktree unlock. Keep all other
commands unchanged. In `createWorktree` only, retry a matching 128 from
add only if **both** the unique target and its registration are absent;
otherwise retain the existing failure handling. Prove both branches with
fake spawns in addition to the read tests. Expected values stand; report a
parallel-test failure outside the list with its trace as a new derivation
question rather than widening the list.

### [derivation] G10/G11: eight merge rows plus G11 here and in probe B, not nine plus G11

Which count governs BRIEF.md:65 (unchanged by RB33:4)? The stated target
is ten passes. At `6acfaa5510`, `GitVcsDriverCore.test.ts:8296` declares
eight unconditional rows (six root/nested/worktree × conflict yes/no
in UTF-8, two root UTF-16LE including large). Line 8300 adds symlinked,
no conflict, UTF-8 only if `symlinksSupported`. Line 8363 creates the
link. G11 at :8511 is separate. At base `e5ab59b48f` the conditional
is :8159. The probe in `packages/shared/src/testing/symlinks.ts:7`
does not register that row on this host: isolated Node symlink creation
returned EPERM (CPU 39.7/44.1, 281 ms, probe exit 0 reporting denial).

- Count the registered cases here: **8 + 1**. The source cited in the
  brief, DIAGNOSIS.md:84,158, says 9 + 1, but the investigator's
  `logs/pb-set.json` has **eight** matching merge titles and G11, all
  passed; `logs/e3-head-file.json` also has eight plus G11. Neither
  contains a symlinked merge. Our head-set JSON has those same nine
  passes. No symlink result exists, not even a skipped assertion.
- Require **9 + 1**: the missing row requires a symlink-capable environment
  (the shared probe names Developer Mode or elevation on Windows).
  Changing host permissions or the shared probe is outside the brief.
  A different fixture would not prove the existing symlink case.

### Answer — 8 + 1 governs on this host

BRIEF.md:65 is corrected to every registered merge row (eight here)
plus G11. The symlinked row is **not registered on this host (no symlink
privilege)**: the isolated Node probe returned EPERM as recorded above.
No change to host permissions or the shared probe.

## G8 write checks

Same isolated Windows/Git setup as above. In a new temporary repository,
`D:\orch-dev\tmp\fh2\writes.cjs` created a tracked file, an existing config
key and a locked linked worktree. It held the common config open with
FileShare.None across each command. For **all five** Trace2 shows a config
access error before `cmd_name`, a fatal configuration read, no child start
and exit 128. After each, SHA-256 and mtime of config, index and the
registration's locked file, plus the presence/absence of their lockfiles,
were unchanged. This tests startup denial, not arbitrary failures of hooks.

| Invocation | ms including wrapper |
| --- | ---: |
| `config probe.item new` | 359 |
| `config --unset probe.item` | 366 |
| `update-index -q --refresh --force-write-index` | 571 |
| status refresh with three config overrides, `update-index -q --ignore-submodules --refresh` | 287 |
| `worktree unlock -- <target>` | 656 |

Probe: CPU 38.4/53.7%, 4,272 ms, exit 0; `logs/writes.log`.
For add, the two probes above disprove unconditional replay. RB33 replaces
that premise with an absence check after each matching failure, including
a failure in checkout. The existing branch is not created a second time.

## Changes at bab5f179a3

- `apps/server/src/vcs/GitVcsDriverCore.ts`: G8 matching and command
  selection :666,677, fresh scoped attempts inside the existing timeout
  at :1847, shared exit error at :650,1955. Schedule :100,8006 (ten
  retries, 50 ms apart). Even nonzero-tolerant reads fail on exhaustion.
  Registration enumeration and relative backlinks :8653, unlock :8673,
  state guard :9099, add :9136. The add must report the matching 128,
  target lstat must say NotFound, and a known common dir must have no
  registration pointing at the target. Inspection errors don't authorize
  retry. A missing backlink during registration retries inspection at
  :9112, not add. At :9245 a failed unlock after success is surfaced; on prior
  failure cleanup preserves the original error. A hook's own replacement
  lock stays its own. G10/G11 :6065 hash the empty tree via empty stdin.
- `apps/server/src/vcs/GitVcsDriverCore.test.ts`: G1 :185 real-time bound
  on six queue starts; G2/3 :2621 shell quote; G4 :5946 Windows skip;
  G5 :6326 sorted packed refs; G6/7/9 :7065,7078,7086,7100,8060,8089
  positive and negative porcelain checks; :7080 handle the hook's reset
  only at cancellation. G8 :2199 fake spawns for reads,
  exhaustion, excluded rename and add with neither, path only or registration
  only, :2314 registering sibling versus registering target, :2343 owned versus replaced lock; :7334 check
  all eight locks before rename; :7362 real retry clock.

### Allowlisted invocations at bab5f179a3 (see Fix round 1 for changes)

The list is by argv, not caller identity. Core call lines (including
forwarded argument arrays; the operation strings do not authorize retry):

| Command | GitVcsDriverCore.ts |
| --- | --- |
| rev-parse | 1488,2125,2396,2606,2642,2669,2994,3173,3303,3623,3772,4205 (4216,4230),4599,4621,4632,4793,4859,4927,4958,4967,5038,5156,5222,5273,5764,5801,5836,5955,5971,6189,6421,7948,8040,8080,8148,8566,8890,8969,8978,9342,9422,9612,9675,10203,10226 |
| show-ref; symbolic-ref reads | 2068,2889,3017,3288,3908,9958,9967,10017; 2659,2900,2960,3658,5795,9371 |
| for-each-ref; branch display/list | 2083,2967,3868,6731,8132,9628,9982; 10111,10150 |
| remote list/URLs | 2149,2784,3027,3043,3207,3213,3235,8164,10002 |
| config reads; set | 1435,2295,3106,3116,3444,3784,5789,6721,7920,7999,8827; 8017 |
| worktree list; add help only; unlock | 2002,2007 (2015,10171); 9040; 8693 |
| status; update-index refresh | 4272,9391; 4138,8579 |
| count-objects; version; merge-base | 2229,2452,4806; 4576; 3143,3192,5280,6184,9400 |
| rev-list; log; show | 3603,3699,4069,5222; 5860,6438; 6401,7829,8523,8744 |
| diff; diff-index | 4689,4698,4733,4850,4872,5101,5146,5255,5289,5300,5877,5894,5937,7468,7494,7545,7562,7599; 4288,6294 |
| ls-files; ls-tree; check-attr | 4971,6087,6878; 8725,8865; 6837,7911 |
| cat-file; hash-object without path filters | 6366,6376,6384,8540; 6066,7396 (no path only) |

Other callers of the same argv gate (not separate allowlists):

- `worktreeCheckoutCache.ts` :142,156,195 (var GIT_ATTR_SYSTEM),206,408
  (diff-tree),458,460,474,629; `worktreeRemoval.ts` :210,218,223,270,276.
- `GitManager.ts` :924,1172,2006,2304,2338,2369,2469,3294 (config
  --unset),3473,3493,3728,3744,3813,4053,4130,4214,4231,4292,4442;
  `GitWorkflowService.ts` :330,346,380,429. Its :310 calls the supplied
  GitManager operation after ensureGit, not git.execute.
- `storageCleanup.ts` :787,876,894,970,985,1013,1034,1054,1174,1214,
  1371,1384,1913,1931,1989,1999,2095,2318,2345 (only matching reads
  at multi-command sites); `PullRequestReviewGuideService.ts`
  :152,168,199,255 (check-ref-format),328,341; `TriageService.ts` :164.
- `WorkspaceFolders.ts` :648, `mcp/toolkits/project/handlers.ts` :170,185,
  `McpHttpServer.ts` :1832 (pass-through), `SourceControlRepositoryService.ts`
  :611, `AzureDevOpsSourceControlProvider.ts` :113,
  `TanStackSourceSourceControlProvider.ts` :625, `BitbucketApi.ts` :926,
  `GitHubSourceControlProvider.ts` :900 (config read at :962).
- Providers also pass git.execute by value for change-request templates:
  `azureDevOpsChangeRequestTemplate.ts` :16,38,63 (AzureDevOpsSourceControlProvider:121),
  `forgejoChangeRequestTemplate.ts` :19,44 (ForgejoSourceControlProvider:570),
  `gitHubChangeRequestTemplate.ts` :75,173 (GitHubSourceControlProvider:1120),
  and `gitLabChangeRequestTemplate.ts` :16,35 (GitLabSourceControlProvider:245).
  These invoke ls-tree and cat-file blob. GitHub :143 uses grep, not allowlisted.

Not included: branch creation/tracking/rename, config --add, remote
mutations, fetch/push, checkout, or actual worktree add. Only the stock
add in createWorktree gets the separate state check.

## Verification

Used an archive of `e5ab59b48f` without vendored .repos and symlinks,
under `D:\orch-dev\tmp\fh2\head`. Node 26.14.0, pnpm 12.26.0, synthetic
per-run profiles and temp directories, explicit environment (no inherited
T3 or Antigravity settings). CPU is two pre-run total processor % samples.
Frozen offline install against the local store: CPU 99.2/63.6, 7,724 ms,
exit 1, ERR_PNPM_NO_OFFLINE_META. Before using --trust-lockfile, archive
and fork main lockfile SHA-256 both matched:
`c56be7e7242ed16a7c1872e3c04aa6930c3cdd17531502f5fc3fefa629f0be12`.

Trusted offline install: 57.4/75.5, 564,263 ms, exit 0. Vitest runs used
`vp test run apps/server/src/vcs/GitVcsDriverCore.test.ts --no-cache --maxWorkers=1`
and JSON reports under `D:\orch-dev\tmp\fh2\logs`. Skips include filtered rows.

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip |
| --- | --- | ---: | ---: | --- |
| base-g8-1 | 57.8/37.9 | 38930 | 1 | 0/1/215 |
| base-g8-2 | 97/92.8 | 27303 | 1 | 0/1/215 |
| base-g8-3 | 32.8/49.2 | 9564 | 1 | 0/1/215 |
| base-g8-4 | 25.5/33.3 | 11241 | 0 | 1/0/215 |
| base-g8-5 | 44/27.2 | 10947 | 1 | 0/1/215 |
| base-g8-6 | 32.8/23.1 | 14079 | 1 | 0/1/215 |
| base-g8-7 | 81.1/51.2 | 13982 | 1 | 0/1/215 |
| base-g8-8 | 100/93.4 | 16519 | 1 | 0/1/215 |
| base-g8-9 | 50.1/29.4 | 13588 | 1 | 0/1/215 |
| base-g8-10 | 42.9/40.2 | 10005 | 1 | 0/1/215 |
| red | 99.9/100 | 5397 | 1 | 4/4/216 |
| format | 79.1/97.7 | 5951 | 0 | — |
| head-new | 100/100 | 10561 | 0 | 8/0/216 |
| lint | 81.4/76.9 | 8117 | 0 | — |
| types | 53.1/37.2 | 17803 | 2 | — |
| types2 | 41.6/46.6 | 15559 | 0 | — |
| head-set | 39.7/34.6 | 128203 | 1 | 25/0/199 |
| head-g4 | 41.8/41.6 | 6984 | 0 | 0/0/224 |
| head-merges | 41.9/38 | 71475 | 0 | 9/0/215 |

- Base G8 alone: 9/10 failures. Add failed in runs 1,2,5,6,9,10; remote
  listing in 3,7,8. The base reports mask stderr; specific cause unknown
  in these runs, consistent with the diagnosis. Run 4 passed.
- Red = base driver plus new tests. Windows remote, real config value,
  exhaustion and add with no state failed (no retry; config reads gave
  null). Linux remote, excluded rename and both existing-state cases
  passed. All eight passed on head-new and again in head-set.
- Format covered only the two TypeScript files. pnpm exec vp lint
  apps/server: 0 errors, 10 warnings in unchanged files. pnpm exec vp run
  typecheck from apps/server: TS377120 on the flatMap at :1955; replaced
  with filterOrFail. types2 passed. Head-new and lint preceded that
  change; head-set, head-g4 and head-merges used the committed sources.
- head-set: JSON success=true, 25 passes, no assertion or suite failures,
  **exit 1**. G1, G2/3, G5 (10,020 ms), G6/7, G9, removal
  from inside the worktree, all eight deterministic cases, eight merge
  rows and G11 passed. G4 skipped. Verbose reruns: head-g4 skipped
  normally, head-merges passed 8 + G11. No symlinked row in either set.
- Exact filter rerun with JSON + verbose on the same sources:
  `head-set-repeat.json` again says success=true, 25/0/199, but
  `head-set-repeat.log:249` reports two **uncaught read ECONNRESET**
  errors at TCP.onStreamRead (-4077), one each with main and linked
  cancellation last. This explains exit 1 on the reproduction; the
  original JSON-only log did not capture the exceptions. Before the
  socket change each test alone passed its assertions and exited 1 with
  one such uncaught error. Each exited 0 after accepting only that reset
  on the connected gate socket just before interrupting the hook.

### Parallel creation: interim failures and controls

These batches are separate, not pooled with the final acceptance series.

- `head-g8-1..3` (driver 6acfaa5510, socket test fix): 2/3. In
  `head-g8-3-trace.jsonl`, PID suffix a994 added feature/parallel-2;
  child 7500 reset died at config read, and the parent exited 128.
  No second add for that target. Parallel-5, by contrast, retried twice
  and succeeded. Branch cleanup for parallel-2 succeeded. Paired rerun
  passed at head, failed at base (child reset of parallel-4, same fatal).
  `child.cjs` denied a config include conditional on the new branch,
  not the main checkout. Child reset and parent both exited 128 with the
  permission warning (fatal referred to the include line); no target,
  registration or lock remained. This one probe does not prove cleanup
  for all failures. Six scratch G8 runs logging the state guard passed
  (nine absence checks true); these are not acceptance runs.
- The trace overlapped three sibling adds. It does not show the exact
  failed filesystem observation. A controlled missing sibling gitdir
  followed by publication reproduced an unnecessary refusal in
  guard-before. The same ordering for a target registration must still
  refuse. At be2112cc35 both controls pass after rechecking the snapshot.
  No unconditional checkout replay or direct reset replay.
- `head-g8-final-1..20` at be2112cc35: 19/20. In run 20, Trace2
  03:29:30.522–.578 UTC, 776c unlocking parallel-5 exited 128:
  `failed to read .git/worktrees/feature-parallel-6/commondir: No error`.
  Sibling 6's add ran .425–.825. Not the config diagnostic. Rerun passed
  at head, failed on base remote listing (e4c8, config denial 128).
  Direct Windows repro `commondir.cjs`: an empty sibling commondir
  produced exactly this error (152 ms, 128); config, index and lock
  unchanged. Completing the sibling file allowed the same unlock to
  succeed (227 ms, 0), lock gone. At :8699 only this Windows unlock
  failure retries inside releaseWorktreeRegistration; ownership and
  backlink are read afresh. No change to the executeRaw allowlist.

### Final G8 result

**20/20** in fresh profiles at bab5f179a3, against 1/10 at base. Same
eight creation, lock absence, rename, tracking and base-ref checks on
every final run. Trace2 JSONL from these 20 runs contained 40 process
exits of 128 with the config-read diagnostic (not necessarily distinct
operations). Nine failed locked adds, including seven with a reset child
reporting the config fatal, and four failed unlocks were each followed by
exit 0 for an identical argument list in the same run. No direct reset
retries. No claim about frequency on other loads.

`guard-before` tested the new ordering against the first guard; `guard-after`
ran the ten deterministic cases at be2112cc35. `unlock-after` ran all
twelve at bab5f179a3. types3/lint2 and types4/lint3 cover those respective
versions; both typechecks exited 0, both lints 0 errors and 10 warnings
in untouched files. No repo-wide checks.

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip |
| --- | --- | ---: | ---: | --- |
| head-set-repeat | 22.9/13 | 82938 | 1 | 25/0/199 |
| before-socket-main | 16.9/14.9 | 12372 | 1 | 1/0/223 |
| before-socket-linked | 15.7/17.1 | 10389 | 1 | 1/0/223 |
| after-socket-main | 24.4/24.7 | 10764 | 0 | 1/0/223 |
| after-socket-linked | 30.4/20.8 | 11227 | 0 | 1/0/223 |
| head-g8-1 | 35.2/39.6 | 18458 | 0 | 1/0/223 |
| head-g8-2 | 25.7/22.9 | 18327 | 0 | 1/0/223 |
| head-g8-3 | 38.3/40.1 | 18875 | 1 | 0/1/223 |
| rerun-g8-head | 91.2/75.4 | 14430 | 0 | 1/0/223 |
| rerun-g8-base | 21.4/20.9 | 6223 | 1 | 0/1/215 |
| child | 29/28.4 | 2100 | 0 | — |
| probe-g8-1 | 27.2/18.7 | 7803 | 0 | 1/0/223 |
| probe-g8-2 | 24.9/9.6 | 12207 | 0 | 1/0/223 |
| probe-g8-3 | 11.7/10.5 | 18816 | 0 | 1/0/223 |
| probe-g8-4 | 41.6/62.7 | 16557 | 0 | 1/0/223 |
| probe-g8-5 | 22.2/24.7 | 13705 | 0 | 1/0/223 |
| probe-g8-6 | 27/36 | 11773 | 0 | 1/0/223 |
| guard-before | 27.7/32.1 | 2770 | 1 | 1/1/224 |
| format2 | 36/27.1 | 570 | 0 | — |
| guard-after | 29.2/30 | 6938 | 0 | 10/0/216 |
| types3 | 60.6/49.6 | 16175 | 0 | — |
| lint2 | 30.6/55.5 | 4255 | 0 | — |
| rerun-g8-unlock-head | 39/32 | 12439 | 0 | 1/0/225 |
| rerun-g8-unlock-base | 21.6/19.1 | 7503 | 1 | 0/1/215 |
| commondir | 29.3/19.1 | 5227 | 0 | — |
| format3 | 23.9/19.3 | 849 | 0 | — |
| unlock-after | 28.2/19.3 | 3742 | 0 | 12/0/216 |
| types4 | 24.6/26.7 | 11140 | 0 | — |
| lint3 | 26.2/27.7 | 4436 | 0 | — |

G8 series: each cell is P/F/S; exit · wall ms · CPU % before. The log labels are
head-g8-final-N (be2112cc35) and head-g8-checked-N (bab5f179a3), respectively.

| N | Before commondir fix | With commondir fix |
| --- | --- | --- |
| 1 | 1/0/225; 0 · 17089 · 23.9/14.4 | 1/0/227; 0 · 11820 · 27.5/25.4 |
| 2 | 1/0/225; 0 · 16364 · 22.5/13.4 | 1/0/227; 0 · 7281 · 16/30.8 |
| 3 | 1/0/225; 0 · 13954 · 28/22.7 | 1/0/227; 0 · 6789 · 27.3/39.4 |
| 4 | 1/0/225; 0 · 13466 · 25.8/31.3 | 1/0/227; 0 · 6636 · 18.1/36.7 |
| 5 | 1/0/225; 0 · 11887 · 50.3/26.2 | 1/0/227; 0 · 7313 · 19.3/26 |
| 6 | 1/0/225; 0 · 8250 · 8.9/15.4 | 1/0/227; 0 · 7150 · 25/30.1 |
| 7 | 1/0/225; 0 · 7120 · 14.8/11.4 | 1/0/227; 0 · 6316 · 25.3/19.1 |
| 8 | 1/0/225; 0 · 6170 · 20.2/10 | 1/0/227; 0 · 6405 · 19.2/16.9 |
| 9 | 1/0/225; 0 · 6330 · 7.1/7.2 | 1/0/227; 0 · 6338 · 19.5/22.5 |
| 10 | 1/0/225; 0 · 6332 · 19/22.3 | 1/0/227; 0 · 8899 · 35/41.9 |
| 11 | 1/0/225; 0 · 6660 · 10.1/14 | 1/0/227; 0 · 6339 · 24.8/20.6 |
| 12 | 1/0/225; 0 · 6381 · 14.1/12.4 | 1/0/227; 0 · 6681 · 28/30.1 |
| 13 | 1/0/225; 0 · 6756 · 11/20.5 | 1/0/227; 0 · 6773 · 31.9/30.1 |
| 14 | 1/0/225; 0 · 6878 · 24.9/30.1 | 1/0/227; 0 · 6833 · 27.1/31.5 |
| 15 | 1/0/225; 0 · 7787 · 13.2/8.9 | 1/0/227; 0 · 11382 · 56.6/66.7 |
| 16 | 1/0/225; 0 · 12506 · 46.2/45.9 | 1/0/227; 0 · 11075 · 73.7/32.7 |
| 17 | 1/0/225; 0 · 7843 · 49.2/37 | 1/0/227; 0 · 17697 · 37.2/29.5 |
| 18 | 1/0/225; 0 · 9519 · 24.6/17.8 | 1/0/227; 0 · 8750 · 40.2/37.6 |
| 19 | 1/0/225; 0 · 9058 · 30.9/34.1 | 1/0/227; 0 · 15518 · 33.2/35.8 |
| 20 | 0/1/225; 1 · 11128 · 31.1/22.2 | 1/0/227; 0 · 11079 · 36.6/31.3 |

### Whole-file runs

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip | Untracked ms | G5 ms | G8 ms |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: |
| base-file | 13.8/25.8 | 567758 | 1 | 200/11/5 | 90906.8 | 122559.3 | 1435.3 |
| head-file-1 | 9.5/15.6 | 267995 | 0 | 222/0/6 | 19748.5 | 2732.7 | 3302.0 |
| head-file-2 | 11.7/4 | 253600 | 0 | 222/0/6 | 13590.2 | 2827.9 | 1822.2 |

Both source files were hash-checked against the respective commits. The
base failed G1–G11 only. Both head runs passed all eight registered merge
rows plus G11; their identical skip sets were the existing SIGTERM case,
four upstream object-transfer cases, and G4. Both JSON reports and process
exits agree, with no unhandled errors. G5 includes the >1 MB and ref-change
checks. Untracked is unchanged; these are observations, not speedup claims.

### Standalone failure comparisons

P/F/S; exit · wall ms · CPU % before. Each invocation selects one title;
G4 at head is selected but skipped. Labels alone-{base,head}-gN, except
rerun-g8-checked-{base,head}; fake-{red,head}-ID for the new tests.
The untouched base file has no new rows, so red uses its driver with
the new test file. All tests used the default timeout.

| Case | Base | Head |
| --- | --- | --- |
| G1 | 0/1/215; 1 · 1387 · 9.6/11.4 | 1/0/227; 0 · 1263 · 17.9/17.2 |
| G2 | 0/1/215; 1 · 1539 · 14.8/8.4 | 1/0/227; 0 · 1597 · 18.5/32.7 |
| G3 | 0/1/215; 1 · 1483 · 8.1/9.6 | 1/0/227; 0 · 1684 · 28.3/13.4 |
| G4 | 0/1/215; 1 · 1378 · 9/8.3 | 0/0/228; 0 · 1251 · 18.1/13.7 |
| G5 | 1/0/215; 0 · 59832 · 8.4/5.1 | 1/0/227; 0 · 5011 · 16.7/11.9 |
| G6 | 0/1/215; 1 · 2401 · 7.6/10.7 | 1/0/227; 0 · 2808 · 16.4/12.7 |
| G7 | 0/1/215; 1 · 2110 · 10.6/9.2 | 1/0/227; 0 · 2650 · 16.7/13.7 |
| G8 | 1/0/215; 0 · 5511 · 6.7/8.7 | 1/0/227; 0 · 5770 · 13.2/13.1 |
| G9 | 0/1/215; 1 · 2015 · 12.2/6.1 | 1/0/227; 0 · 2007 · 12.8/13.9 |
| G10 | 0/1/215; 1 · 2314 · 6.2/5.4 | 1/0/227; 0 · 2974 · 15.7/16 |
| G11 | 0/1/215; 1 · 3563 · 8.4/10.6 | 1/0/227; 0 · 3491 · 25.4/18.5 |

| Deterministic rerun | Base driver, new tests | Head |
| --- | --- | --- |
| remote | 0/1/227; 1 · 1329 · 17.3/21.8 | 1/0/227; 0 · 2706 · 91.8/100 |
| get | 0/1/227; 1 · 1635 · 20.9/31.5 | 1/0/227; 0 · 1522 · 46/31.8 |
| exhaust | 0/1/227; 1 · 1278 · 24.5/18.3 | 1/0/227; 0 · 2054 · 33.5/32.5 |
| add | 0/1/227; 1 · 3632 · 15.8/71.6 | 1/0/227; 0 · 1493 · 33.4/48.6 |
| sibling | 0/1/227; 1 · 3126 · 100/99.5 | 1/0/227; 0 · 3011 · 44.9/78.6 |
| owned | 0/1/227; 1 · 2977 · 96.9/100 | 1/0/227; 0 · 2904 · 99.8/100 |
| replaced | 1/0/227; 0 · 1817 · 67.1/59.1 | 1/0/227; 0 · 2189 · 75.6/47.6 |

- G1: the base sample after advancing test time did not include all six
  real starts. The Windows executable lookup is real async I/O.
- G2/G3: unquoted fake SSH path passed to sh; both returned
  remote_unreachable instead of authentication_failed / host_key_unverified.
- G4: spawn failed with the trailing-space cwd. Only this fixture is skipped.
- G5: 120 s timeout on base-file during expensive ref setup (still 16,000
  loose entries and no packed-refs at the ~100 s check). Passed alone,
  58,613 ms test time on base, 3,704 ms at head.
- G6/G7/G9: base compared D:/ porcelain with native backslashes. Both
  cancellation cases additionally require the gate socket handling above.
- G8: base-file failed on listRemoteNames, cause not shown in that
  error. The final standalone rerun passed on both; earlier isolated
  base traces above independently show matching config fatalities in
  remote and add. The final pair is outside the 10/20 comparisons.
- G10/G11: from nested cwd, the NUL argument makes Git open nested/NUL
  (DIAGNOSIS.md G10/G11). Base G10 failed in review.emptyTree; G11
  got a generic Git exit instead of the expected unresolved conflict.
- New rows: base returned the first 128 (remote, add, sibling), returned
  null instead of a value or an exhausted failure (get, exhaust), or
  logged one unlock failure instead of retrying (owned). Replaced is
  the control: neither driver should clear a replacement lock.

### Delivery

Code at bab5f179a3. Only this hand-in changes afterward.
`git status --porcelain` empty after the hand-in commit.
`git diff --stat e5ab59b48f`:

```
 apps/server/src/vcs/GitVcsDriverCore.test.ts | 258 ++++++++++++++--
 apps/server/src/vcs/GitVcsDriverCore.ts      | 349 +++++++++++++++------
 packages/orchestration-bridge/HANDIN-FH2.md  | 440 +++++++++++++++++++++++++++
 3 files changed, 939 insertions(+), 108 deletions(-)
```

## Fix round 1

Base `81d03fccb6` on o-fork-fh2. Code `033c84b28c`. This section
supersedes the original retry and unlock rules above. Line numbers here
refer to the round-one code; the old call-site table retains its original
revision.

### Changes and witnesses

- **F1** — `GitVcsDriverCore.ts:736,8732,8753,8766,8777`. Raw worktree
  unlock no longer repeats. Only releaseWorktreeRegistration retries a
  matching Windows 128 (config read or sibling commondir), under a single
  initial attempt + ten retries spaced 50 ms. Every attempt rereads the
  reason, checks ownership and resolves the backlink. The rollback unlock
  in `worktreeCheckoutCache.ts:629` therefore has no retry, as at fork base.
  `GitVcsDriverCore.test.ts:2327,2452,2499,2553` checks raw exclusion,
  config failure followed by replacement (P4/W1), and retains both
  commondir controls. A replacement remains user-kept; no second unlock.
- **F2** — core :8732,8753 and callers :9273,9322,9343. A missing lock
  is skipped. For another read error, a valid backlink to a different
  physical worktree permits skipping that sibling, not our own or an
  unidentifiable registration. Both prefixed and bare commondir errors
  qualify. Test :2453,2477,2515,2549: bare path, PermissionDenied on the
  first (sibling) registration (P6/W2), and an unreadable own lock.
- **F3** — core :8783,9307,9348. After successful claim, exhaustion
  logs the path and last stderr and preserves success. **No creation lock
  after success except when unlock keeps failing throughout the bound.**
  A user replacement lock is never ours to clear. Test :2496,2535,2556
  alternates the two errors (P5): 11 attempts total, one unchanged claim,
  lock still present, success and warning. Inspection failures are not
  converted into exhausted unlocks.
- **F4** — core :8703,8719,9186. Reject empty, NUL-containing or invalid
  backlinks, require final component .git, and compare both the lexical
  target and its nearest-existing-ancestor real path plus missing suffix.
  Test :2373,2385,2411: zero bytes, malformed backlink and a real junction
  above a missing directory, one add attempt each (P3-extra).
- **F5** — core :716,738. Accept typed/local/default config reads,
  including the implicit read in `storageCleanup.ts:883`, and both
  --set-upstream-to forms including Git's -- separator (:8090,9854,10169).
  No new retry for --no-track or unknown options. Tests :2280,2305,2327
  cover five reads, two tracking writes and negative controls. W4's
  `config --type=path --get core.attributesFile` recovers via the core's
  allowNonZeroExit API. The same argv in `checkpointCaptureIndex.ts:151`
  receives the separate VcsProcess executor (`GitVcsDriver.ts:809,1319`);
  this is not a claim to change that route.
- **F6** — core :1720,1914,1983. One exit-error construction now receives
  the internal fallback detail on ordinary failure and exhaustion. Test
  :2341 (P2) verifies the snapshot message after 11 failed enumerations.
- **F7** — test :197,6122,6145,6156,6161. Live yield then assert zero
  remaining starts before opening the gate. P7 was a scratch-only extra
  queue offer immediately after the first six: pinned G1 passed, fixed G1
  failed with one leftover instead of zero. Neither injected copy is in
  the checkout. The non-space nested fixture runs the rootPath and commit
  assertions on Windows; the trailing-space variant uses skipIf.
- **F8** — the earlier caller list now includes the four template modules
  and corrects `GitWorkflowService.ts:310` (routeGitManager, not execute).
  RB33 as amended allows repeatable local operations even when they may
  run helpers; no A05 exclusions added.

### Runs

Reused the isolated FH2 archive and installed dependencies. The only
source changes from its original archive to 81d03fccb6 are the two driver
files and this hand-in. Pinned driver and tests matched the 81d03fccb6
Git blobs by SHA-256 (also identical at bab5f179a3); the final test copies
matched 033c84b28c. Per-run synthetic profiles, TEMP, Node, pnpm and Git
as above. Sequential, --no-cache --maxWorkers=1, verbose + JSON. Counts
include filtered-out tests as skipped. Two pre-run CPU samples per command.
Reports: D:\orch-dev\tmp\fh2\logs\f1-*. Labels below match runs.txt.

**Focused:** all 12 existing deterministic rows + 19 new deterministic
rows, G1 and the new nested test passed (33); G4 skipped without
VITEST_PENDING. Red used the pinned driver with the new tests, selecting
the 31 deterministic cases only. Its 16 failures are compared individually
below. P7 is the intentional negative control described above. Format
covered only the two TypeScript files. Checks 1 and 2 were development
runs; format3, types3, lint3 and det-final used the final implementation.
pnpm exec vp run typecheck in apps/server: no errors; pnpm exec vp lint
apps/server: 0 errors, 10 existing warnings, none in changed files.

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip |
| --- | --- | ---: | ---: | --- |
| f1-p7-base | 9.2/38.3 | 1636 | 0 | 1/0/227 |
| f1-red | 35.9/39.2 | 5918 | 1 | 15/16/217 |
| f1-p7-head | 17.2/11.7 | 2575 | 1 | 0/1/247 |
| f1-format | 35/16.2 | 609 | 0 | — |
| f1-det | 34.8/27.7 | 5946 | 0 | 33/0/215 |
| f1-types | 23/46.5 | 17990 | 0 | — |
| f1-lint | 73.5/78.6 | 3413 | 0 | — |
| f1-format2 | 17.6/15.6 | 263 | 0 | — |
| f1-det2 | 12.5/10.2 | 5496 | 0 | 33/0/215 |
| f1-types2 | 58.5/17.4 | 8613 | 0 | — |
| f1-lint2 | 17.8/11.9 | 2921 | 0 | — |
| f1-format3 | 8.8/6 | 404 | 0 | — |
| f1-types3 | 15.5/10.4 | 8205 | 0 | — |
| f1-lint3 | 14.1/6 | 2844 | 0 | — |
| f1-det-final | 6.3/8.3 | 5282 | 0 | 33/0/215 |

**Parallel worktrees:** 20/20 successful, including the lock check before
renaming, upstream tracking and branch-base assertions. Trace2 showed
matching config-read exits 128 during one add (run 10) and two unlocks
(runs 12 and 18); each had a subsequent successful command with identical
arguments in the same run. The replacement and exhaustion guarantees are
tested by the forced schedules, not inferred from timing.

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip |
| --- | --- | ---: | ---: | --- |
| f1-g8-1 | 7.2/8.6 | 6313 | 0 | 1/0/247 |
| f1-g8-2 | 5.7/4.9 | 6081 | 0 | 1/0/247 |
| f1-g8-3 | 7/6.3 | 6491 | 0 | 1/0/247 |
| f1-g8-4 | 9.5/7.2 | 6297 | 0 | 1/0/247 |
| f1-g8-5 | 6.8/6.7 | 6711 | 0 | 1/0/247 |
| f1-g8-6 | 8/10.5 | 6652 | 0 | 1/0/247 |
| f1-g8-7 | 8.3/5.3 | 6433 | 0 | 1/0/247 |
| f1-g8-8 | 4.8/8.1 | 5740 | 0 | 1/0/247 |
| f1-g8-9 | 5.5/8.9 | 5962 | 0 | 1/0/247 |
| f1-g8-10 | 6.4/4.3 | 6230 | 0 | 1/0/247 |
| f1-g8-11 | 7.1/5.4 | 6848 | 0 | 1/0/247 |
| f1-g8-12 | 6.7/5.7 | 5603 | 0 | 1/0/247 |
| f1-g8-13 | 18.3/15.9 | 5754 | 0 | 1/0/247 |
| f1-g8-14 | 19.8/15.9 | 5791 | 0 | 1/0/247 |
| f1-g8-15 | 30.3/77.1 | 8443 | 0 | 1/0/247 |
| f1-g8-16 | 24.6/81.9 | 11348 | 0 | 1/0/247 |
| f1-g8-17 | 62.2/28.9 | 6908 | 0 | 1/0/247 |
| f1-g8-18 | 35.7/11.5 | 5902 | 0 | 1/0/247 |
| f1-g8-19 | 7.3/4.4 | 5602 | 0 | 1/0/247 |
| f1-g8-20 | 6.7/8.6 | 5695 | 0 | 1/0/247 |

**Whole file:** 222 prior passes + 20 new passes, twice. All 12 original
deterministic titles were matched individually in both full runs and
the final focused run. Same six skips by full title, no VITEST_PENDING,
ERROR or unhandled exception in either verbose log. Typecheck and lint
had no diagnostics in the edited files.

| Label | CPU % before | Wall ms | Exit | Pass/fail/skip |
| --- | --- | ---: | ---: | --- |
| f1-file-1 | 7.4/6.4 | 275350 | 0 | 242/0/6 |
| f1-file-2 | 8.5/3.5 | 279054 | 0 | 242/0/6 |

**Paired standalone failures:** N maps to f1-solo-red-N (81d03fccb6
driver, new test cases) and f1-solo-head-N (033c84b28c). Each cell is
pass/fail/skip; exit · wall ms · CPU % before. New tests do not exist
on the pinned commit; the red runs keep the driver byte-identical to
that commit and bab5f179a3. P7 above was separately run alone on both
sides, with its expected failure only on the corrected assertion.

| N | Case | Pinned driver + round tests | Round head |
| --- | --- | --- | --- |
| 1 | typed config (W4) | 0/1/247; 1 · 1439 · 16.3/20.8 | 1/0/247; 0 · 2929 · 98/100 |
| 2 | implicit typed read | 0/1/247; 1 · 1289 · 97.5/23.3 | 1/0/247; 0 · 2687 · 100/100 |
| 3 | local path with default | 0/1/247; 1 · 1369 · 13.6/22.9 | 1/0/247; 0 · 1410 · 100/84.9 |
| 4 | all integers | 0/1/247; 1 · 1425 · 23/26.7 | 1/0/247; 0 · 1469 · 22/46.5 |
| 5 | boolean regexp | 0/1/247; 1 · 1516 · 29.2/23.5 | 1/0/247; 0 · 1305 · 26.7/15.6 |
| 6 | tracking =ref | 0/1/247; 1 · 1568 · 37.4/39.5 | 1/0/247; 0 · 1290 · 9.7/10.1 |
| 7 | tracking ref | 0/1/247; 1 · 1658 · 41/41.4 | 1/0/247; 0 · 1284 · 10.3/14.6 |
| 8 | raw unlock | 0/1/247; 1 · 3002 · 89.7/100 | 1/0/247; 0 · 1222 · 13.9/11.6 |
| 9 | snapshot detail (P2) | 0/1/247; 1 · 4629 · 100/100 | 1/0/247; 0 · 1815 · 8.7/11.3 |
| 10 | empty gitdir | 0/1/247; 1 · 2707 · 100/100 | 1/0/247; 0 · 1257 · 9.5/10.1 |
| 11 | malformed gitdir | 0/1/247; 1 · 3353 · 98.3/100 | 1/0/247; 0 · 1216 · 12.1/9.2 |
| 12 | junction parent | 0/1/247; 1 · 4338 · 100/100 | 1/0/247; 0 · 1256 · 5.7/6 |
| 13 | replaced lock (P4/W1) | 0/1/247; 1 · 3655 · 100/100 | 1/0/247; 0 · 1317 · 9.7/5.6 |
| 14 | bare commondir | 0/1/247; 1 · 3272 · 100/100 | 1/0/247; 0 · 1274 · 7/6.8 |
| 15 | unreadable sibling (P6/W2) | 0/1/247; 1 · 2582 · 100/89 | 1/0/247; 0 · 1224 · 7.4/11.2 |
| 16 | exhausted after claim (P5) | 0/1/247; 1 · 3558 · 99.9/100 | 1/0/247; 0 · 1897 · 8.7/5.6 |

Causes at the pinned driver:

- 1–7: unmatched config or tracking argv, returning the first 128.
- 8: the raw unlock retried instead of returning 128 to its caller.
- 9: the raw exhaustion error preempted the caller's fallback.
- 10–12: the failed add was replayed instead of refusing an empty,
  malformed or physically matching registration.
- 13: the inner retry unlocked a replacement without inspecting it.
- 14: the bare path did not match the commondir retry expression.
- 15: the first sibling's PermissionDenied aborted release.
- 16: exhausted unlock surfaced as a failure after the claim.

Only the three authorized files changed since 81d03fccb6. Final
`git status --porcelain` empty after the hand-in commit.
