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

## Changes at 6acfaa5510

- `apps/server/src/vcs/GitVcsDriverCore.ts`: G8 matching and command
  selection :666,677, fresh scoped attempts inside the existing timeout
  at :1847, shared exit error at :650,1955. Schedule :100,8006 (ten
  retries, 50 ms apart). Even nonzero-tolerant reads fail on exhaustion.
  Registration enumeration and relative backlinks :8653, unlock :8673,
  state guard :9082, add :9111. The add must report the matching 128,
  target lstat must say NotFound, and a known common dir must have no
  registration pointing at the target. Inspection errors don't authorize
  retry. At :9220 a failed unlock after success is surfaced; on prior
  failure cleanup preserves the original error. A hook's own replacement
  lock stays its own. G10/G11 :6065 hash the empty tree via empty stdin.
- `apps/server/src/vcs/GitVcsDriverCore.test.ts`: G1 :185 real-time bound
  on six queue starts; G2/3 :2552 shell quote; G4 :5876 Windows skip;
  G5 :6257 sorted packed refs; G6/7/9 :6996,7009,7013,7027,7985,8014
  positive and negative porcelain checks. G8 :2199 fake spawns for reads,
  exhaustion, excluded rename and add with neither, path only or registration
  only; :7260 check all eight locks before rename; :7289 real retry clock.

### Allowlisted invocations

The list is by argv, not caller identity. Core call lines (including
forwarded argument arrays; the operation strings do not authorize retry):

| Command | GitVcsDriverCore.ts |
| --- | --- |
| rev-parse | 1488,2125,2396,2606,2642,2669,2994,3173,3303,3623,3772,4205 (4216,4230),4599,4621,4632,4793,4859,4927,4958,4967,5038,5156,5222,5273,5764,5801,5836,5955,5971,6189,6421,7948,8040,8080,8148,8566,8873,8952,8961,9317,9397,9587,9650,10178,10201 |
| show-ref; symbolic-ref reads | 2068,2889,3017,3288,3908,9933,9942,9992; 2659,2900,2960,3658,5795,9346 |
| for-each-ref; branch display/list | 2083,2967,3868,6731,8132,9603,9957; 10086,10125 |
| remote list/URLs | 2149,2784,3027,3043,3207,3213,3235,8164,9977 |
| config reads; set | 1435,2295,3106,3116,3444,3784,5789,6721,7920,7999,8810; 8017 |
| worktree list; add help only; unlock | 2002,2007 (2015,10146); 9023; 8690 |
| status; update-index refresh | 4272,9366; 4138,8579 |
| count-objects; version; merge-base | 2229,2452,4806; 4576; 3143,3192,5280,6184,9375 |
| rev-list; log; show | 3603,3699,4069,5222; 5860,6438; 6401,7829,8523,8727 |
| diff; diff-index | 4689,4698,4733,4850,4872,5101,5146,5255,5289,5300,5877,5894,5937,7468,7494,7545,7562,7599; 4288,6294 |
| ls-files; ls-tree; check-attr | 4971,6087,6878; 8708,8848; 6837,7911 |
| cat-file; hash-object without path filters | 6366,6376,6384,8540; 6066,7396 (no path only) |

Other callers of the same argv gate (not separate allowlists):

- `worktreeCheckoutCache.ts` :142,156,195 (var GIT_ATTR_SYSTEM),206,408
  (diff-tree),458,460,474,629; `worktreeRemoval.ts` :210,218,223,270,276.
- `GitManager.ts` :924,1172,2006,2304,2338,2369,2469,3294 (config
  --unset),3473,3493,3728,3744,3813,4053,4130,4214,4231,4292,4442;
  `GitWorkflowService.ts` :310 (pass-through),330,346,380,429.
- `storageCleanup.ts` :787,876,894,970,985,1013,1034,1054,1174,1214,
  1371,1384,1913,1931,1989,1999,2095,2318,2345 (only matching reads
  at multi-command sites); `PullRequestReviewGuideService.ts`
  :152,168,199,255 (check-ref-format),328,341; `TriageService.ts` :164.
- `WorkspaceFolders.ts` :648, `mcp/toolkits/project/handlers.ts` :170,185,
  `McpHttpServer.ts` :1832 (pass-through), `SourceControlRepositoryService.ts`
  :611, `AzureDevOpsSourceControlProvider.ts` :113,
  `TanStackSourceSourceControlProvider.ts` :625, `BitbucketApi.ts` :926,
  `GitHubSourceControlProvider.ts` :900 (config read at :962).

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
  **exit 1, cause unknown**. G1, G2/3, G5 (10,020 ms), G6/7, G9, removal
  from inside the worktree, all eight deterministic cases, eight merge
  rows and G11 passed. G4 skipped. Verbose reruns: head-g4 skipped
  normally, head-merges passed 8 + G11. No symlinked row in either set.
- At the derivation stop: not yet run the 20 isolated head G8 launches,
  the three whole-file runs (including untracked timings), or all paired
  standalone reruns. No claim of overall pass.

`git diff --stat e5ab59b48f` at this stop:

```
 apps/server/src/vcs/GitVcsDriverCore.test.ts | 179 ++++++++++++++--
 apps/server/src/vcs/GitVcsDriverCore.ts      | 310 ++++++++++++++++++++-------
 packages/orchestration-bridge/HANDIN-FH2.md  | 242 +++++++++++++++++++++
 3 files changed, 633 insertions(+), 98 deletions(-)
```
