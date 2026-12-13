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

No driver or test changes, package checks or Vitest runs before this stop.
Only this hand-in differs from base.
