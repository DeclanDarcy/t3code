# B2 Hand-in: `@t3tools/orchestration-bridge` and upstream seams

Base commit: `9856991e8950606f260e5dbf7a21fd41a8795b58`
Branch: `o-b2`
Worktree: `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b2-799387c1bbe7eb79`
Scratch logs: `C:\kernritsu\cca-scratch\o-b2\baseline\`, `C:\kernritsu\cca-scratch\o-b2\after\`, `C:\kernritsu\cca-scratch\o-b2\seam2-probe.log`

## Commits

1. `7de095648d6091de51264a3daae6bb059b4cc787` `feat(orchestration-bridge): scaffold workspace package and wiring`
2. `ebc75e8db7c61f2f4d648c6d6604fc234741dfae` `feat(orchestration-bridge): enforce per-role T3 tool policy at seam 2`
3. `2b89372abaaa35c4a18386242e08872f07ad16dd` `feat(orchestration-bridge): filter tool_search results through policy at seam 3`
4. `7c7086dc28562ba8a21759cfb33d34684687980e` `feat(orchestration-bridge): register orchestration_thread_launch toolkit at seam 1`
5. `14e2df0b6380035f28483f2fe3ab32562270ba9a` `feat(orchestration-bridge): resolve T3CODE_THREAD_ID in MCP headers at seam 4`
6. `64181575a2465929b1e3f968f09efe1c9b6e5943` `feat(orchestration-bridge): add sidebar hideTaggedThreads toggle at seam 5`
7. `1a883bd41621676142b001e8126e0ff9037e0d90` `feat(orchestration-bridge): add Connect to Orchestration composer option at seam 6`
8. `45c8d4d3afc801055e5f5c17d4cc31a78a597c3a` `docs(orchestration-bridge): document all upstream seams in SEAMS.md`
9. This commit (`HEAD` on `o-b2`): `docs(orchestration-bridge): add B2 hand-in report` (`packages/orchestration-bridge/HANDIN.md`).

## Expected values (E1–E17)

| #   | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Command / Test                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | Empty output (`packages/contracts` untouched).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `git diff --stat 9856991..HEAD -- packages/contracts`                                                                                            |
| E2  | Outside `packages/orchestration-bridge/`, only these 14 files changed: seam files (`apps/server/src/mcp/McpHttpServer.ts`, `apps/server/src/mcp/McpToolExposure.ts`, `apps/server/src/orchestration-v2/ProviderSessionManager.ts`, `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`, `apps/web/src/components/ChatView.tsx`, `apps/web/src/components/chat/useComposerSend.ts`), package manifests and lockfile (`apps/server/package.json`, `apps/web/package.json`, `pnpm-lock.yaml`), and test files (`apps/server/src/mcp/OrchestrationBridge.test.ts`, `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts`, `apps/web/src/components/sidebar/SidebarThreadHeader.orchestration.browser.test.tsx`, `apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx`, `apps/web/test/fakeEnvironment.ts`). Reason for two composer files: `ChatView.tsx` renders the new-thread composer's `<BranchToolbar trailing={...} />` strip and state, while `useComposerSend.ts` owns draft thread creation and dispatch. | `git diff --name-only 9856991..HEAD`                                                                                                             |
| E3  | 29 seam-marker hits across the 6 upstream seam files; all 29 are listed 1-to-1 in `packages/orchestration-bridge/SEAMS.md` with file, line, purpose, and `9856991` site.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `git grep -n` for the seam marker (29 hits)                                                                                                      |
| E4  | Managed thread (`orchestration`, `orchestration-role:implementer`, `t3Tools: []`) receives `[]` from `tools/list` in normal, `deferred`, and `deferred-proxy` modes (no T3 tools, no `tool_search`, no `tool_call`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E4/E5/E6`), saved in `after/test-e4-e15.log`                                                 |
| E5  | Same implementer thread: direct `tools/call` of `t3_thread_list` and `t3_thread_read` and proxy `tool_call` of `t3_thread_read` each fail with JSON-RPC error `Tool '<name>' not found`; handler call list remains `[]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E4/E5/E6`)                                                                                   |
| E6  | Managed thread (`orchestration`, `orchestration-role:watcher`, `t3Tools: ["t3_thread_read"]`) lists `["t3_thread_read"]` in normal mode, `["tool_search"]` in `deferred`, `["tool_call", "tool_search"]` in `deferred-proxy`; `tool_search` for `"thread"` returns only `["t3_thread_read"]` in both deferred modes; `t3_thread_read` succeeds directly and via `tool_call`; `t3_thread_send` fails with `Tool 't3_thread_send' not found` directly and via `tool_call` (no `inputSchema` leak, handler not invoked).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E4/E5/E6`)                                                                                   |
| E7  | Unmanaged thread (no `orchestration` tag) with policy loaded receives identical tool names and exact order (`["t3_thread_list", "t3_thread_read", "t3_thread_send", "delegate_task"]`) with and without the bridge layer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E7`)                                                                                         |
| E8  | All 6 misconfiguration cases (`missing_role_tag`, `multiple_role_tags`, `unknown_role`, `policy_unset`, `policy_missing`, `policy_invalid`) plus `unreadable_thread_tags` return `[]` on `tools/list`, refuse `tools/call` with `Tool 't3_thread_read' not found`, invoke 0 handlers, and log a `Warn` entry naming the reason.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E8`) and `packages/orchestration-bridge/src/policy.test.ts`                                  |
| E9  | Outside client calls `orchestration_thread_launch` with `role: "implementer"`, `tags: ["orchestration-session:s1"]`, `toolOverrides: { mcpServers: { "orchestration-implementer": true } }`, and `message: "Start implementing."`. Read back from `ThreadManagementService.getThreadShell`: `tags` is `["orchestration", "orchestration-role:implementer", "orchestration-session:s1"]`, `toolOverrides` is `{ mcpServers: { "orchestration-implementer": true } }`. During turn 1 (`fakeAdapter.startTurn`), `tools/list` on the HTTP MCP server returns `[]` in both normal and `deferred-proxy` modes.                                                                                                                                                                                                                                                                                                                                                                                                                                          | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E9/E10/E11/E12`) and `packages/orchestration-bridge/src/launch.test.ts`                      |
| E10 | Outside client calls `orchestration_thread_launch` with no `toolOverrides`: `shell.toolOverrides` is `undefined`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E9/E10/E11/E12`) and `packages/orchestration-bridge/src/launch.test.ts`                      |
| E11 | From both a managed (`watcher`) thread and an unmanaged thread, `orchestration_thread_launch` is absent from `tools/list`, absent from `tool_search`, and refused on both direct `tools/call` and `tool_call` with `Tool 'orchestration_thread_launch' not found`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E9/E10/E11/E12`)                                                                             |
| E12 | Project registered via `ProjectService.create` on a real non-git temp directory launches with `workspaceStrategy: { type: "root" }`; `shell.worktreePath` is `null` and `threadWorkspaceRoot(threadId)` equals `project.workspaceRoot`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E9/E10/E11/E12`)                                                                             |
| E13 | HTTP MCP server configured with `X-Thread: ${T3CODE_THREAD_ID}` and `X-Thread: ${T3CODE_THREAD_ID:-fallback-thread}` expands to `thread-a` for thread A and `thread-b` for thread B via `ProviderSessionManagerV2`. With `undefined` thread id, the server without a default is omitted and reported in `missing` (`["orchestration T3CODE_THREAD_ID"]`) while the `:-fallback-thread` server expands to `fallback-thread`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts` (`E13`) and `packages/orchestration-bridge/src/headers.test.ts`                |
| E14 | Sidebar `Thread visibility` menu flips `hideTaggedThreads` via `useUpdatePrimarySettings()` (`server.updateSettings` patches `[{ hideTaggedThreads: false }, { hideTaggedThreads: true }]`). With `hiddenThreadTags: ["orchestration"]`, the `orchestration`-tagged thread is hidden when `true` and shown when `false`; the untagged thread stays visible throughout. Menu label alternates `"Show hidden threads"` / `"Hide tagged threads"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `apps/web/src/components/sidebar/SidebarThreadHeader.orchestration.browser.test.tsx` (`E14`) and `packages/orchestration-bridge/src/web.test.ts` |
| E15 | `"Connect to Orchestration"` toggle is absent when `orchestration-owner` is not in `settings.mcpServers`, visible when configured. Choosing it and sending dispatches `["thread.create", "thread.tool-overrides.set", "message.dispatch"]` with `toolOverrides: { mcpServers: { "orchestration-owner": true } }` (0 `launchThread` calls). Leaving it unchecked sends via `launchThread` unchanged (0 `thread.tool-overrides.set` dispatches).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx` (`E15`) and `packages/orchestration-bridge/src/web.test.ts`               |
| E16 | All checks that passed at baseline still pass: typecheck (bridge, server, web), lint (66 pre-existing warnings, 0 errors), fmt check, i18n check, knip check, `@t3tools/orchestration-bridge` (4/4 files, 13/13 tests), `@t3tools/web` (593/593 files, 4661/4661 tests), and all 483 baseline-passing `apps/server` test files plus `OrchestrationBridge.test.ts` (484/484 files, 4607/4607 tests). `AgentContextBudget.test.ts` passed unchanged (`mcpToolListJsonBytes: 64033`). See "Baseline vs After" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `C:\kernritsu\cca-scratch\o-b2\after\`                                                                                                           |
| E17 | Empty (`git status --porcelain --untracked-files=all` produces no output after committing this file).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `git status --porcelain --untracked-files=all`                                                                                                   |

## Seam 2 route and deciding probe output

- **Route taken:** Primary route — global `McpServer.visibility(..., { global: true })` (`McpHttpServer.ts:2188`, merged at `McpHttpServer.ts:2239`), plus a 1-line `bridgePolicy.value.isToolAllowedForThreadSync(...)` guard alongside `isToolRegistrationEnabled` in `registerToolCall`'s `InvalidParams` handler (`McpHttpServer.ts:2055`) so `tool_call` refuses policy-denied tools with JSON-RPC `InvalidParams` (`Tool '<name>' not found`) instead of wrapping them with `Expected inputSchema`.
- **Deciding probe output** (`C:\kernritsu\cca-scratch\o-b2\seam2-probe.log`, run against pinned `effect@4.2.0` + `patches/effect@4.2.0.patch` before implementing the policy layer):

```text
stdout | src/mcp/OrchestrationBridge.test.ts > seam-2 probe: global McpServer.visibility refuses an excluded tool on direct tools/call and through tool_call without running the handler
[21:09:30.132] INFO (#2): seam2-probe proxyExcluded response {
  proxyExcludedJson: `{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"Tool 'probe_excluded' not found\\nExpected inputSchema: {\\"type\\":\\"object\\",\\"properties\\":{\\"flag\\":{\\"type\\":\\"boolean\\"}}}"}],"isError":true}}`,
  excludedHandlerCalls: 0
}

 ✓ t3 src/mcp/OrchestrationBridge.test.ts (1 test) 73ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
```

Global `McpServer.visibility({ global: true })` gated both direct `tools/call` and inner `server.callTool` from `tool_call` with `excludedHandlerCalls: 0`, so the fallback per-tool `EnabledWhen` route was not needed.

## Policy thread-tag source and zero per-call I/O

- **Source:** `ThreadTagStore` (`packages/orchestration-bridge/src/policy.ts:267-373`), wired in `McpHttpServer.ts:2198-2231` (`layerOrchestrationBridgeFromOrchestrator`).
- **Lifecycle:**
  1. At MCP server layer startup, `loadInitialTags` reads `OrchestratorV2.getShellSnapshot()` once and populates an in-memory `Map<ThreadId, ReadonlyArray<string>>` from both `snapshot.threads` and `snapshot.archivedThreads`.
  2. A scoped background fiber subscribes to `OrchestratorV2.streamDomainEventsFrom(snapshot.snapshotSequence)` (`EventSink.ts:1102-1108` subscribes to the in-memory `PubSub` before replaying events since `afterSequence`, so no events between snapshot and live subscription are missed) and applies `thread.created`, `thread.tags-updated`, and `thread.deleted` updates to the in-memory `Map`.
  3. Immediately after `orchestration_thread_launch` commits `thread.tag.set` (Step 2) and before it starts the first turn (Step 3), it calls `bridgePolicy.recordThreadTags(threadId, tags)` synchronously so turn 1 cannot race the event-stream fiber.
- **Why no per-call I/O:** On every `tools/list`, `tools/call`, `tool_call`, and `tool_search` check, `evaluateThreadSync` calls `tagStore.getTags(threadId)` — a synchronous `Map.get(threadId)` in process memory with zero SQLite queries and zero filesystem reads. The policy file itself (`ORCHESTRATION_BRIDGE_POLICY`) is read and hashed (SHA-256) once at server startup in `loadPolicyFromEnvironment`. If initial load fails, the event stream fails, or a thread id is missing from the in-memory map, `getTags` returns `undefined` and policy fails closed (`unreadable_thread_tags`).

## Baseline vs After

| Check / Suite                                             | Baseline (`C:\kernritsu\cca-scratch\o-b2\baseline\`)                                                                                                  | After (`C:\kernritsu\cca-scratch\o-b2\after\`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                            | exit 0 (Node v26.12.1 warned vs `engines` 26.14.0; did not block)                                                                                     | N/A (`pnpm-lock.yaml` updated in Commit 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `vp run --filter @t3tools/orchestration-bridge typecheck` | N/A (new package)                                                                                                                                     | exit 0 (`typecheck-bridge.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `vp run --filter t3 typecheck`                            | exit 0 (`typecheck-server.log`)                                                                                                                       | exit 0 (`typecheck-server.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `vp run --filter @t3tools/web typecheck`                  | exit 0 (`typecheck-web.log`)                                                                                                                          | exit 0 (`typecheck-web.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `vp run lint`                                             | exit 0 — 66 warnings, 0 errors on 8726 files (`lint.log`)                                                                                             | exit 0 — 66 warnings, 0 errors on 8739 files (`lint.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `vp run fmt:check`                                        | exit 0 on 9150 files (`fmt-check.log`)                                                                                                                | exit 0 on 9166 files (`fmt-check.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `vp run i18n:check`                                       | not run at baseline                                                                                                                                   | exit 0 (`i18n-check.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `vp run knip:check`                                       | not run at baseline                                                                                                                                   | exit 0 (`knip-check.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `vp run --filter @t3tools/orchestration-bridge test`      | N/A (new package)                                                                                                                                     | exit 0 — 4 passed (4 files); 13 passed (13 tests) (`test-bridge.log`)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `vp run --filter @t3tools/web test`                       | exit 0 — 591 passed (591 files); 4657 passed (4657 tests) (`test-web.log`)                                                                            | exit 0 — 593 passed (593 files); 4661 passed (4661 tests) (`test-web.log`; first attempt had 1 transient 15s timeout on `src/clientPersistenceStorage.test.ts` under parallel load, clean rerun passed 593/593)                                                                                                                                                                                                                                                                                                             |
| `vp run --filter t3 test`                                 | exit 1 — 64 failed \| 483 passed \| 9 skipped (556 files); 255 failed \| 6375 passed \| 145 skipped (6775 tests); 6 errors; 7263s (`test-server.log`) | Unbounded single-command `vp run --filter t3 test *>&1 \| Out-File` hit host `C:` disk-full `IOException` (`There is not enough space on the disk`, ~19 GB free on `C:`) at 1h44m (`test-server.log`, truncated). Re-ran all 483 baseline-passing server test files plus `src/mcp/OrchestrationBridge.test.ts` in 6 bounded batches (`--maxWorkers=8`): **exit 0 — 484 passed, 0 failed (484 files); 4607 passed, 0 failed, 48 skipped** (`test-server-baseline-passing.log`, `test-server-baseline-passing.summary.json`). |

### Changed and added tests (with reasons)

- **`apps/server/src/provider/AgentContextBudget.test.ts`:** Unchanged. Measured values unchanged (`claudeSystemAppendBytes: 6272`, `codexAdditionalContextBytes: 7862`, `mcpToolListJsonBytes: 64033`) because `orchestration_thread_launch` is annotated with `McpInvocationContext.hiddenFromThreads`, which `AgentContextBudget.test.ts:180-186` excludes from agent context.
- **`apps/server/src/mcp/OrchestrationBridge.test.ts`** (added): Production-entry HTTP `/mcp` integration tests for E4, E5, E6 (including `tool_call` and `tool_search` in deferred modes), E7, E8 (all 6 misconfiguration cases + unreadable tags), and E9–E12 (real `OrchestratorV2`, `EffectWorker`, `ThreadLaunchService`, `ProjectService`, SQLite `:memory:`, non-git temp folder).
- **`apps/server/src/orchestration-v2/ProviderSessionManager.test.ts`** (modified): Added optional `threadId` parameter to existing `runBrowserAccessScenario` helper and added E13 test for per-thread `${T3CODE_THREAD_ID}` expansion and unset/`:-default` behavior without a thread id.
- **`apps/web/test/fakeEnvironment.ts`** (modified): Added optional `tags` field on `FakeThread` (forwarded in `shellOf`) and `updateFakeServerSettings` helper so E14 browser tests can seed tagged threads and apply `server.updateSettings` patches to live config snapshots.
- **`apps/web/src/components/sidebar/SidebarThreadHeader.orchestration.browser.test.tsx`** (added): Browser test for E14 (sidebar `hideTaggedThreads` toggle hiding/showing `orchestration`-tagged threads while leaving untagged threads unaffected).
- **`apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx`** (added): Browser tests for E15 (`Connect to Orchestration` absent without `orchestration-owner`, enabled dispatch order and `toolOverrides` when chosen, unchanged `launchThread` when not chosen).
- **`packages/orchestration-bridge/src/{policy,launch,headers,web}.test.ts`** (added): Unit tests for policy parsing/evaluation, tag composition/3-step launch ordering, header reference resolution, and web helpers.

## Final working tree status

`git status --porcelain --untracked-files=all` after committing this file: empty.

## Observed / Inferred notes (not changed)

- **Observed:** `apps/server/src/mcp/toolkits/project/handlers.ts` exports only `layer`, not `launchesThread` or its private helpers (`defaultWorktreeStrategy`, `projectWorktreePath`, `worktreeCheckHint`, `projectFileThreadEnvMode`). To keep `project/handlers.ts` unmodified, `packages/orchestration-bridge/src/launch.ts` reuses the underlying exported services and shared helpers (`ThreadMessageIntake.launchThread`, `ThreadLaunchService`, `ThreadManagementService`, `ProjectService`, `ManagedProjectFolders`, `ProviderRegistry`, `GitVcsDriver`, `OrchestratorMcpService`, `delegatedTaskModes`, `AttachmentClaims`, `outputRequestProblem`, `resolveProjectSettings`, `resolveNewThreadModelSelection`, `parseT3ProjectFile`) directly.
- **Observed:** `Sidebar.search.browser.test.tsx:113,130,153` asserts that the `Recent searches` menu trigger is absent from the DOM when search history is empty, and `:156-173` hit-tests the widened touch targets of `Projects` and `New thread`. Seam 5 therefore adds a dedicated compact `<Menu>` trigger inside the search-bar container rather than altering the `Recent searches` menu or the trailing button group.
- **Observed:** In `apps/server/src/mcp/McpHttpServer.ts:1821-1839` (`9856991`), `registerToolCall`'s `InvalidParams` catch block only checked `isToolRegistrationEnabled` (`EnabledWhen`), so a tool hidden by global `McpServer.visibility` returned `{ isError: true, content: "...Expected inputSchema: ..." }` instead of JSON-RPC `InvalidParams`. Adding the 1-line `bridgePolicy` check at `McpHttpServer.ts:2055` aligns `tool_call` with `EnabledWhen` refusal behavior.
- **Observed:** `apps/server` has 64 pre-existing failing test files (255 failing tests) on Windows at `9856991` (e.g. `EPERM` symlink/rename and 120s/600s CLI timeouts such as `CodexCliAuth.test.ts`). None were modified.
- **Observed:** Installed Node is `v26.12.1` while root `package.json` specifies `engines.node: 26.14.0`; `pnpm install` warned and succeeded with exit 0.
- **Observed:** `C:` had ~19 GB free during verification; running all 556 `apps/server` test files concurrently under default worker count triggered a transient `C:` disk-full `IOException` in PowerShell `Out-File`. Running the 484 baseline-passing + new server test files with `--maxWorkers=8` in 6 batches completed without disk pressure.
- **Inferred:** `packages/contracts` `ORCHESTRATION_V2_WS_METHODS.launchThread` does not accept `toolOverrides` (and E1 forbids contract edits), so Seam 6 uses existing `thread.create` + `thread.tool-overrides.set` followed by `startThreadTurn` when "Connect to Orchestration" is selected, while leaving the unchecked path on `launchThread` untouched.

---

# B2-fix1

Base commit: `a136b46cda0c270f33d4633c30c7203d9700702e` (`o-b2`)
Branch: `o-b2-fix1`
Worktree: `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b2-fix1-122962ac507aff64`
Scratch logs: `C:\kernritsu\cca-scratch\o-b2-fix1\g2-ob2-witness.log`, `C:\kernritsu\cca-scratch\o-b2-fix1\bench-f1.log`, `C:\kernritsu\cca-scratch\o-b2-fix1\after\`

## Commits

1. `b0be36996e714fd69873feaec05b9bba8abc1f5a` `fix(orchestration-bridge): read thread tags per request and filter orchestration MCP servers`
2. `8e9bdfceee6405ff681eeaed587c113a4c12d299` `fix(web): route connected sends through launchThread, guard multi-model, and translate labels`
3. `be54a4f34e4cdee319e5345b1393c6d1fee87496` `docs(orchestration-bridge): update SEAMS.md for B2-fix1 seams and i18n catalogs`
4. This commit (`HEAD` on `o-b2-fix1`): `docs(orchestration-bridge): append B2-fix1 hand-in report` (`packages/orchestration-bridge/HANDIN.md`).

## Expected values (G1–G16)

| #   | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Command / Test                                                                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | `git grep` for `ThreadTagStore`, `layerThreadTagStore`, `threadTagUpdatesFromEvents`, `threadTagSnapshotFromShells`, `recordThreadTags`, and `isToolAllowedForThreadSync` outside historical `HANDIN.md` returns 0 hits (exit 1). Instrumented `ProjectionStoreV2.getThreadShell` observes exactly **1** read per `tools/list` (across all tools, confirmed both on the 4-tool test toolkit and on the 101-tool production `layerTools` in G4: 200 reads for 200 lists), **1** read per `tool_call` round trip, and **1** read per `tool_search`.                                                                                                                                                                                                                                                                                                                     | `git grep -n -E "ThreadTagStore\|layerThreadTagStore\|threadTagUpdatesFromEvents\|threadTagSnapshotFromShells\|recordThreadTags\|isToolAllowedForThreadSync" -- ":!packages/orchestration-bridge/HANDIN.md"`, `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G1`), `packages/orchestration-bridge/src/policy.test.ts` |
| G2  | In the production HTTP `/mcp` harness with real SQLite + `OrchestratorV2` + `EventSinkV2` and `streamDomainEventsFrom` stubbed to `Stream.empty`: (1) untagged thread calls `t3_thread_send` -> succeeds (`calls: ["t3_thread_send"]`); (2) after `thread.tag.set` adds `orchestration` and `orchestration-role:implementer`, next `t3_thread_send` fails with `Tool 't3_thread_send' not found` and handler does not run (`calls` unchanged); (3) after `thread.tag.set` removes `orchestration`, next `t3_thread_send` succeeds (`calls: ["t3_thread_send", "t3_thread_send"]`). On `o-b2` (`a136b46cda`) before edits, the witness (`C:\kernritsu\cca-scratch\o-b2-fix1\g2-ob2-witness.mjs`, log `g2-ob2-witness.log`) confirmed `store.getTags(threadId)` stayed `[]` and step 2 remained allowed (`step2Allowed: true`) when `streamTagUpdates` emitted nothing. | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G2`), `C:\kernritsu\cca-scratch\o-b2-fix1\g2-ob2-witness.log`                                                                                                                                                                                                          |
| G3  | After `thread.delete`, the thread's next `tools/list` returns `[]` and `tools/call` fails with `Tool 't3_thread_send' not found` (handler not run) plus `unreadable_thread_tags` warning. Injecting a `ProjectionStoreReadError` on one thread fails that request only with `unreadable_thread_tags` warning while a second unmanaged thread succeeds on `tools/list` and `tools/call`; once the injected error is cleared, the first thread's next request succeeds.                                                                                                                                                                                                                                                                                                                                                                                                 | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G3`)                                                                                                                                                                                                                                                                   |
| G4  | Measured on a 1,000-thread SQLite DB with a 5-deep fork chain (6 threads in chain; leaf managed as `watcher`) and full 101-tool `McpHttpServer.layerTools` + `layerToolSearch`. File-backed WAL (`readerWorker: true, writerWorker: true`): 1,000 leaf `getThreadShell` reads median **3.91 ms**, p95 **6.22 ms** (flat depth-0 thread median **0.70 ms**, p95 **1.22 ms**); 200 managed `tools/list` median **5.32 ms**, p95 **8.31 ms** (200 shell reads). In-memory SQLite: 1,000 leaf reads median **3.42 ms**, p95 **6.46 ms** (flat median **0.62 ms**, p95 **1.29 ms**); 200 managed `tools/list` median **4.72 ms**, p95 **7.92 ms** (200 shell reads). All read medians are under 5 ms.                                                                                                                                                                      | `node C:\kernritsu\cca-scratch\o-b2-fix1\bench-f1.mjs` (`C:\kernritsu\cca-scratch\o-b2-fix1\bench-f1.log`)                                                                                                                                                                                                                 |
| G5  | Owner thread O (`createdBy: "user"`, `toolOverrides: { mcpServers: { "orchestration-owner": true } }`, server configured with `enabled: false`) resolves **with** `orchestration-owner`. Children created through real handlers — `OrchestratorMcpService.createThreads`, `ProjectHandlers` `t3_thread_launch`, `OrchestratorMcpService.delegateTask`, `ThreadHandlers` `t3_thread_transfer` (fork), and `makeSubagentChildThread` — each inherited `{"orchestration-owner": true}` in stored state and each resolved **without** `orchestration-owner` with a `Warn` naming `threadId`, `server`, and `reason`. O's UI fork and UI side chat (via real `ThreadForkService`, `createdBy: "user"`) each resolved **with** `orchestration-owner` and no warning.                                                                                                        | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G5/G8/G9`)                                                                                                                                                                                                                                                             |
| G6  | With `orchestration-owner` enabled globally (`enabled: true`), an agent-created thread and a managed thread both resolve without it (each logging a warning), while a user-created untagged thread resolves with it — verified on both `ProviderSessionManager.ts:625` (missing-project) and `:632` (existing-project) paths.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts` (`G6/G7/G8/G9`), `packages/orchestration-bridge/src/servers.test.ts`                                                                                                                                                                                     |
| G7  | Managed thread (`orchestration`, `orchestration-role:implementer`) with global `orchestration-implementer`, `orchestration-watcher`, and `orchestration-foo` all enabled resolves with only `orchestration-implementer` (dropping `orchestration-watcher` and `orchestration-foo` with warnings). Same thread with two role tags or zero role tags resolves with neither. `orchestration-foo` is dropped on every thread (user, agent, managed). `parsePolicyJson` marks policy files containing role `owner` or `owner-thread` as `_tag: "invalid"`. `orchestration_thread_launch` with `role: "owner"` or `role: "owner-thread"` is refused with `invalid_request` (both unit and HTTP `/mcp`).                                                                                                                                                                     | `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts` (`G6/G7/G8/G9`), `apps/server/src/mcp/OrchestrationBridge.test.ts` (`E9–E12`), `packages/orchestration-bridge/src/{servers,policy,launch}.test.ts`                                                                                                       |
| G8  | Non-Orchestration servers (`alpha-tool`, `zeta-tool`, and literal `"orchestration"` without a trailing hyphen) resolve with identical names and exact order for every thread in G5–G7.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G5/G8/G9`), `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts` (`G6/G7/G8/G9`)                                                                                                                                                                          |
| G9  | `gatewayStillAllows` and `gatewayCandidate` return the exact same allow/deny result as session resolution across every thread and server in G5–G7, with 0 log entries captured under a custom `Logger`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `apps/server/src/mcp/OrchestrationBridge.test.ts` (`G5/G8/G9`), `apps/server/src/orchestration-v2/ProviderSessionManager.test.ts` (`G6/G7/G8/G9`), `apps/server/src/mcp/mcpGatewayPolicy.test.ts`                                                                                                                          |
| G10 | **Web:** Connected send on a new root draft (git project with branch + group, and Scratch project) dispatches one `thread.create` carrying `toolOverrides: { mcpServers: { "orchestration-owner": true } }` and `group`, then calls `ORCHESTRATION_V2_WS_METHODS.launchThread` with `reuseExistingThread: true` and `workspaceStrategy: { type: "root", branch }` (or `{ type: "root" }` on Scratch), with 0 `message.dispatch` and 0 `thread.tool-overrides.set` commands. Unconnected send is unchanged (`reuseExistingThread: false`, 0 `thread.create`). **Server:** Reuse launch of an existing empty Scratch thread allocates `/scratch/folder-1` via `folderForThread`, updates `worktreePath`, and preserves `toolOverrides: { mcpServers: { "orchestration-owner": true } }`.                                                                                | `apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx` (`G10`), `packages/client-runtime/src/operations/commands.test.ts`, `apps/server/src/orchestration-v2/ThreadLaunchService.test.ts -t "G10"`                                                                                                         |
| G11 | With two models selected (`draftFanoutSelectionsAtom`), the Connect button is `disabled` and `aria-pressed="false"`, hovering its tooltip wrapper shows `"Unavailable when sending to multiple models; an owner thread is one conversation."`, and returning to one model re-enables the button with `aria-pressed="true"` restored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx` (`G11`)                                                                                                                                                                                                                                             |
| G12 | Rejecting `thread.create` shows `"Simulated create failure"`, restores the draft text in the composer, and makes 0 `launchThread` calls. Rejecting `launchThread` after `thread.create` succeeds shows `"Simulated launch failure"` (with 1 `thread.create` and 1 `launchThread` attempt).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx` (`G12`)                                                                                                                                                                                                                                             |
| G13 | All 5 new user-facing strings (`Thread visibility`, `Show hidden threads`, `Hide tagged threads`, `Connect to Orchestration`, and the multi-model tooltip) go through `gt` in `SidebarThreadHeader.tsx` and `ChatView.tsx`, with all 11 web catalogs regenerated and translated. `vp run i18n:check` and `vp run lint` (0 errors) both pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `vp run i18n:check` (`after/i18n-check.log`), `vp run lint` (`after/lint.log`), `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`, `apps/web/src/components/ChatView.tsx`                                                                                                                                          |
| G14 | All checks pass: uncached typechecks (`@t3tools/orchestration-bridge`, `@t3tools/client-runtime`, `t3`, `@t3tools/web`), `lint` (66 pre-existing warnings, 0 errors), `fmt:check`, `i18n:check`, `knip:check`, `@t3tools/orchestration-bridge` (5/5 files, 17/17 tests), `@t3tools/client-runtime` (198/198 files, 1809/1809 tests), `@t3tools/web` (593/593 files, 4665/4665 tests), 484 bounded `apps/server` files (484/484 passed, 4613 passed, 0 failed, 48 skipped), and `ThreadLaunchService.test.ts -t "G10"` (1/1 passed). `AgentContextBudget.test.ts` and `agentContextBudget.json` are unchanged (2/2 passed).                                                                                                                                                                                                                                            | `C:\kernritsu\cca-scratch\o-b2-fix1\after\`                                                                                                                                                                                                                                                                                |
| G15 | `git diff --stat o-b2..HEAD -- packages/contracts` is empty. All 44 hand-written upstream seam sites across 8 files carry `// orchestration-bridge seam` and are listed 1-to-1 in `packages/orchestration-bridge/SEAMS.md`. All 11 regenerated web catalogs are listed in `SEAMS.md` under "Regenerated, not hand-merged".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `git diff --stat o-b2..HEAD -- packages/contracts`, `git grep -n "orchestration-bridge seam"`, `packages/orchestration-bridge/SEAMS.md`                                                                                                                                                                                    |
| G16 | Empty (`git status --porcelain --untracked-files=all` produces no output after committing this file).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `git status --porcelain --untracked-files=all`                                                                                                                                                                                                                                                                             |

## Inheriting routes and `createdBy` (confirming `REVIEW-OPUS.md` B04 table)

Every route in `REVIEW-OPUS.md`'s B04 table was checked against the current source on `o-b2-fix1`:

| Route                                     | `createdBy`                               | Copies `tags` | Copies `toolOverrides` | Source                                                                                                                                                                 | F2 result for `orchestration-owner`                                                     |
| ----------------------------------------- | ----------------------------------------- | ------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| UI fork (`forkThreadFromRun`)             | `"user"`                                  | Yes           | Yes                    | `packages/client-runtime/src/operations/commands.ts:1210-1222`, `apps/server/src/ws.ts:2718-2722`, `ThreadManagementService.ts:94-118`, `ThreadForkService.ts:105-123` | Allowed (if untagged; owner's own UI fork per OPO reading)                              |
| UI side chat (`forkSideChat`)             | `"user"`                                  | Yes           | Yes                    | `packages/client-runtime/src/operations/commands.ts:1229-1245`, `ThreadForkService.ts:105-135`                                                                         | Allowed (if untagged; owner's own UI side chat)                                         |
| Client `delegated_task.request` over WS   | `"user"`                                  | Yes           | Yes                    | `apps/server/src/ws.ts:2718-2722`, `ThreadManagementService.ts:113-114`, `makeSubagentChildThread` (grep confirms no shipped client sends it)                          | Allowed if untagged, dropped if managed; unreachable from shipped clients               |
| MCP `create_threads`                      | `"agent"`                                 | No            | Yes                    | `apps/server/src/mcp/OrchestratorMcpService.ts:3651,3663-3665`                                                                                                         | Dropped with warning                                                                    |
| MCP `t3_thread_launch`                    | `"agent"`                                 | No            | Yes                    | `apps/server/src/mcp/toolkits/project/handlers.ts:507,521`                                                                                                             | Dropped with warning                                                                    |
| MCP `delegate_task`                       | `"agent"`                                 | Yes           | Yes                    | `OrchestratorMcpService.ts:3281`, `Orchestrator.ts:10860-10872`, `packages/provider-core/src/server/subagentProjection.ts:66-71`                                       | Dropped with warning                                                                    |
| Native subagent projection (Codex/Claude) | `"agent"`                                 | Yes           | Yes                    | `CodexAdapterV2.ts:4088,4109-4132`, `ClaudeAdapterV2.ts:8909-8920,9576-9595`, `subagentProjection.ts:66-71`                                                            | Dropped with warning                                                                    |
| MCP transfer fork (`t3_thread_transfer`)  | `"agent"`                                 | Yes           | Yes                    | `apps/server/src/mcp/toolkits/thread/handlers.ts:238-247`, `ThreadForkService.ts:105-123`                                                                              | Dropped with warning                                                                    |
| Handoff import                            | `"agent"`                                 | No            | No                     | `apps/server/src/orchestration-v2/ThreadImportService.ts:141-143`                                                                                                      | Dropped if enabled globally/project; known one-way door                                 |
| Scheduled task (unbound, new thread/run)  | Task author (`"user"` UI / `"agent"` MCP) | No            | No                     | `ScheduledTaskService.ts:1272-1290,1831`, `OrchestratorMcpService.ts:2674`                                                                                             | User-authored untagged allowed only if globally/project enabled; agent-authored dropped |
| Bridge `orchestration_thread_launch`      | `"agent"`                                 | Explicit only | Explicit only          | `apps/server/src/mcp/McpHttpServer.ts` (`layerOrchestrationBridgeToolkit`)                                                                                             | Dropped (always `"agent"` and tagged `orchestration`)                                   |

## F1 measurements (`G4`)

Script: `C:\kernritsu\cca-scratch\o-b2-fix1\bench-f1.mjs` (log: `C:\kernritsu\cca-scratch\o-b2-fix1\bench-f1.log`).
Setup: real SQLite database seeded with **1,000 threads** (994 flat threads + 6 threads forming a **5-deep fork chain** via real `thread.fork` dispatches, verified by SQL count `1000` and fork-hop walk `5`), leaf thread tagged `["orchestration", "orchestration-role:watcher"]`, full production `McpHttpServer.layerTools` + `layerToolSearch` + `layerOrchestrationBridgeVisibility` (**101 registered tools**, returning `["t3_thread_read"]`), warmed up with 20 reads and 10 lists before timing.

| SQLite mode                                                | Operation                                             | Samples | Min (ms) | Median (ms) | p95 (ms) | p99 (ms) | Max (ms) | Mean (ms) | `getThreadShell` calls |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------: | -------: | ----------: | -------: | -------: | -------: | --------: | ---------------------: |
| File-backed WAL (`readerWorker: true, writerWorker: true`) | `getThreadShell` on 5-deep fork leaf                  |   1,000 |   3.3912 |      3.9122 |   6.2206 |   8.4064 |  12.6937 |    4.2813 |                  1,000 |
| File-backed WAL (`readerWorker: true, writerWorker: true`) | `getThreadShell` on flat (depth-0) thread (reference) |   1,000 |   0.6209 |      0.7011 |   1.2170 |   1.9148 |   2.8858 |    0.7802 |                  1,000 |
| File-backed WAL (`readerWorker: true, writerWorker: true`) | Whole HTTP `tools/list` on managed 5-deep fork leaf   |     200 |   4.4268 |      5.3248 |   8.3125 |   9.1250 |   9.6861 |    5.8244 |                    200 |
| In-memory (`:memory:`, test harness)                       | `getThreadShell` on 5-deep fork leaf                  |   1,000 |   3.1537 |      3.4234 |   6.4571 |   9.5901 |  16.2109 |    4.1307 |                  1,000 |
| In-memory (`:memory:`, test harness)                       | `getThreadShell` on flat (depth-0) thread (reference) |   1,000 |   0.5852 |      0.6245 |   1.2884 |   2.3127 |   2.9344 |    0.7801 |                  1,000 |
| In-memory (`:memory:`, test harness)                       | Whole HTTP `tools/list` on managed 5-deep fork leaf   |     200 |   4.1120 |      4.7242 |   7.9242 |  10.4474 |  11.5998 |    5.3236 |                    200 |

Both modes' request-scoped read medians (`3.91 ms` WAL, `3.42 ms` in-memory on the 5-deep fork leaf) are under the 5 ms threshold, so no `QUESTIONS.md` entry was needed.

## F3 route chosen and why

- **Chosen:** additive opt-in fields on `startThreadTurn` in `packages/client-runtime/src/operations/commands.ts` (`existingThread.reuseForLaunch`, `existingThread.branch`, `existingThread.worktreePath`), alongside additive `toolOverrides` and `group` forwarding on `createThread`.
- **Why:** `startThreadTurn` already owns attachment persistence, message-context remapping, `resendAfterSocketLoss`, and the `ORCHESTRATION_V2_WS_METHODS.launchThread` RPC call. Keeping the reuse-launch route inside `commands.ts` avoids duplicating attachment/retry plumbing in React (`useComposerSend.ts`), honors `AGENTS.md`'s rule to keep raw RPC clients inside `packages/client-runtime` rather than components, and leaves every caller that omits the new optional fields completely unchanged.

## Verification counts per suite (`G14`)

Logs saved under `C:\kernritsu\cca-scratch\o-b2-fix1\after\`.

| Check / Suite                                                                                      | Result                                                                                                    | Log                                                         |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `vp run --no-cache --filter @t3tools/orchestration-bridge typecheck`                               | exit 0                                                                                                    | `after/typecheck-bridge.log`                                |
| `vp run --no-cache --filter @t3tools/client-runtime typecheck`                                     | exit 0                                                                                                    | `after/typecheck-client-runtime.log`                        |
| `vp run --no-cache --filter t3 typecheck`                                                          | exit 0                                                                                                    | `after/typecheck-server.log`                                |
| `vp run --no-cache --filter @t3tools/web typecheck`                                                | exit 0                                                                                                    | `after/typecheck-web.log`                                   |
| `vp run lint`                                                                                      | exit 0 — 66 pre-existing warnings, 0 errors on 8,741 files                                                | `after/lint.log`                                            |
| `vp run fmt:check`                                                                                 | exit 0 on 9,169 files                                                                                     | `after/fmt-check.log`                                       |
| `vp run i18n:check`                                                                                | exit 0 (`i18n catalogs match the source in apps/web, apps/mobile, apps/desktop.`)                         | `after/i18n-check.log`                                      |
| `vp run knip:check`                                                                                | exit 0                                                                                                    | `after/knip-check.log`                                      |
| `vp run --filter @t3tools/orchestration-bridge test`                                               | exit 0 — 5 passed (5 files); 17 passed (17 tests)                                                         | `after/test-bridge.log`                                     |
| `vp run --filter @t3tools/client-runtime test`                                                     | exit 0 — 198 passed (198 files); 1,809 passed (1,809 tests)                                               | `after/test-client-runtime.log`                             |
| `vp run --filter @t3tools/web test`                                                                | exit 0 — 593 passed (593 files); 4,665 passed (4,665 tests)                                               | `after/test-web.log`                                        |
| 484 `apps/server` files (6 bounded batches, `--maxWorkers=8`)                                      | exit 0 — 484 passed, 0 failed (484 files); 4,613 passed, 0 failed, 48 skipped                             | `after/test-server-baseline-passing.log`, `...summary.json` |
| `vp test run apps/server/src/orchestration-v2/ThreadLaunchService.test.ts -t "G10" --maxWorkers=8` | exit 0 — 1 passed \| 55 skipped (56 tests)                                                                | `after/test-server-g10-launch.log`                          |
| `apps/server/src/provider/AgentContextBudget.test.ts`                                              | Unchanged (`git diff o-b2..HEAD` empty); passed inside Batch 5 (2/2 tests, `mcpToolListJsonBytes: 64033`) | `after/test-server-baseline-passing.log`                    |

### Changed and added tests (with reasons)

- **`packages/orchestration-bridge/src/servers.test.ts`** (added): Unit tests for F2 (`evaluateOrchestrationServerEntitlement`, `filterOrchestrationMcpServers`, reserved roles, exact non-Orchestration order preservation).
- **`packages/orchestration-bridge/src/policy.test.ts`** (modified): Updated for F1 (`makeRequestThreadTags` lazy memoization, single-flight coalescing, failure isolation) and added F2 reserved-role (`owner`, `owner-thread`) invalid-policy checks.
- **`packages/orchestration-bridge/src/launch.test.ts`** (modified): Updated for F1 (removed `recordThreadTags` expectation) and added F2 reserved-role (`owner`, `owner-thread`) launch-refusal checks.
- **`packages/orchestration-bridge/src/web.test.ts`** (modified): Removed assertions for deleted plain-English string constants after F6 moved copy to `gt` calls in `apps/web`.
- **`packages/client-runtime/src/operations/commands.test.ts`** (modified): Added tests for F3 (`createThread` forwarding `toolOverrides` & `group`; `startThreadTurn` routing `existingThread.reuseForLaunch: true` to `launchThread` with `reuseExistingThread: true` for root+branch and Scratch).
- **`apps/server/src/mcp/OrchestrationBridge.test.ts`** (modified): Updated test harness to provide `ProjectionStoreV2` (F1), added G7 reserved-role HTTP refusal checks to E9–E12, and added full production HTTP/SQLite tests for G1 (1 `getThreadShell` per `tools/list`/`tool_call`/`tool_search`), G2 (silent `streamDomainEventsFrom` live retag), G3 (deleted thread + single-request failure isolation & recovery), and G5/G8/G9 (all 7 real inheritance routes -> `ProviderSessionManagerV2.open` + warnings + silent `gatewayStillAllows`/`gatewayCandidate`).
- **`apps/server/src/orchestration-v2/ProviderSessionManager.test.ts`** (modified): Added G6/G7/G8/G9 tests covering both `ProviderSessionManager.ts:625` (missing project) and `:632` (existing project) resolution paths, warnings, non-Orchestration order preservation, and silent gateway parity.
- **`apps/server/src/mcp/mcpGatewayPolicy.test.ts`** (modified): Added G9 unit test verifying `gatewayStillAllows` and `gatewayCandidate` apply F2 entitlement silently.
- **`apps/server/src/orchestration-v2/ThreadLaunchService.test.ts`** (modified): Added G10 server test proving reuse launch of an existing empty Scratch thread allocates its own folder via `folderForThread` and preserves `toolOverrides`.
- **`apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx`** (modified): Updated E15 connected send assertions for F3 (single `thread.create` with `toolOverrides` + `group` -> `launchThread` with `reuseExistingThread: true`, 0 `message.dispatch` / `thread.tool-overrides.set`), and added browser tests for G10 (git root+branch+group and Scratch), G11 (multi-model disable/uncheck/tooltip + restore), and G12 (failed create restores draft with 0 launch calls; failed launch shows error).
- **`apps/web/src/components/sidebar/SidebarThreadHeader.orchestration.browser.test.tsx`** (modified): Adjusted menu label lookup formatting (no behavior change; passes E14 + G13).
- **`apps/server/src/provider/AgentContextBudget.test.ts`**: Unchanged.

## Final working tree status (`G16`)

`git status --porcelain --untracked-files=all` after committing this file: empty.

## Observed / Inferred notes

- **Observed (F2 — stored overrides vs resolved session servers):** Stored `thread.toolOverrides` are intentionally left untouched by F2. As a result, thread settings UI or `t3_thread_read` may still display an `orchestration-*` MCP server as toggled on (for example on an agent child that inherited overrides) even though `ProviderSessionManager` and `mcpGatewayPolicy` drop it at resolution/gateway time.
- **Observed (F5 — leftover state when launch fails after create):** If step 1 (`thread.create` carrying `toolOverrides: { mcpServers: { "orchestration-owner": true } }` and optional `group`) succeeds and step 2 (`launchThread` with `reuseExistingThread: true`) fails, the error is shown and the draft stays in the composer, while on the server an empty/idle user-created thread now exists with `toolOverrides: { mcpServers: { "orchestration-owner": true } }` (and `group` if set) and zero messages or runs.
- **Observed (F2 — owner's own UI forks and side chats, OPO reading for owner review):** Because UI forks (`forkThreadFromRun`) and UI side chats (`forkSideChat`) have `createdBy: "user"` and no `orchestration` tag, F2 keeps `orchestration-owner` enabled on them; under A3 each becomes its own owner-thread session on first call.
- **Observed (F2 — known one-way door):** Handoff imports (`ThreadImportService.ts:141-143`) are `createdBy: "agent"` and copy no overrides, so an imported thread cannot reconnect to `orchestration-owner`; the owner starts a new owner thread instead.
- **Observed (`mcpGatewayPolicy.ts` seam):** F2 explicitly directs widening `thread` and filtering in `apps/server/src/mcp/mcpGatewayPolicy.ts` (`:57-70`, `:78-91` at `o-b2`). All 5 edits there are marked with `// orchestration-bridge seam` and recorded in `SEAMS.md` alongside the 7 other hand-written seam files. All production callers (`McpGatewayHttp.ts:106` and `McpSignIn.ts:202,204,376,781`) pass full `getThreadShell` objects carrying `createdBy` and `tags`.
- **Observed (F1 — fork-chain read cost):** On the 1,000-thread file-backed WAL database, `getThreadShell` median latency is `0.70 ms` on a flat (depth-0) thread vs `3.91 ms` on a 5-deep fork leaf (~5.6x slower) because `ProjectionStore.ts:12139-12191` walks all ancestor `forked_from_run_source_thread_id` links and fetches fork run/item rows even though policy only inspects `deletedAt` and `tags`. Median stays under the 5 ms threshold, so no optimization was attempted.
- **Observed (F6 — generated web catalog diff size):** Running `vp run i18n:generate` added exactly 5 new translation keys (`11,120 -> 11,125`, 0 removed, 0 changed across `en.json` and the 10 localized catalogs) while `gt generate` re-ordered existing keys across the JSON files.
- **Observed (`ThreadLaunchService.test.ts` on Windows):** `apps/server/src/orchestration-v2/ThreadLaunchService.test.ts` is not part of B2's 483 baseline-passing Windows server files due to 4 pre-existing Windows-only failures (lines 1420, 2671, 2765: path separator and shell layout checks). The new G10 test inside it passes (`-t "G10"`).
- **Observed (Node version):** Installed Node is `v26.12.1` vs `engines.node: 26.14.0`; `vp i` warned and exited 0.
- **Inferred (F1 — concurrency):** `makeRequestThreadTags` uses a per-request `Map` + `Deferred` single-flight table so even if future `McpServer.visibility` or parallel callers check multiple tools concurrently within one HTTP request, `getThreadShell` still executes at most once per `(request, threadId)`.

---

# B2-fix1b

Base commit: `771fc78e765aab997549bb76d2831d781fce0021` (B2-fix1 hand-in on `o-b2-fix1`)
Branch: `o-b2-fix1`
Worktree: `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b2-fix1-122962ac507aff64`
Scratch logs: `C:\kernritsu\cca-scratch\o-b2-fix1\fix1b\` (all tests run with `TEMP` and `TMP` set to `C:\kernritsu\cca-scratch\o-b2-fix1\tmp`)

## Commits

1. `6de9d6588da0c70a1e9279d8437238d1ff1b6b1a` `fix(web): preserve upstream key order in i18n catalogs with only the 5 new keys appended`
2. This commit (`HEAD` on `o-b2-fix1`): `docs(orchestration-bridge): append B2-fix1b hand-in report` (`packages/orchestration-bridge/HANDIN.md`).

## Corrections to B2-fix1 wording (`P2`)

The earlier B2-fix1 section above is left unchanged; three statements in it are corrected here:

- **D03 (thread-shell reads per MCP request):** The request-scoped memo performs at most **one policy read** of `ProjectionStoreV2.getThreadShell` per MCP HTTP request (`apps/server/src/mcp/McpHttpServer.ts:474-501`, `packages/orchestration-bridge/src/policy.ts:215-253`). On a forge-cache miss (at most once per minute per thread under the 1-minute TTL), upstream's `forgeOfThread` cache adds one more `getThreadShell` read before the policy memo is constructed (`apps/server/src/mcp/McpHttpServer.ts:388-403`, called during authentication at `apps/server/src/mcp/McpHttpServer.ts:444-453`).
- **D06 (`orchestration-<role>` entitlement scope):** Entitlement follows F2's tag rule in `packages/orchestration-bridge/src/servers.ts:30-78`: any non-reserved `orchestration-<role>` server is kept on a managed thread carrying `orchestration` and exactly one role tag (`orchestration-role:<role>`) naming that same role (reserved roles `owner` and `owner-thread` are rejected at `packages/orchestration-bridge/src/servers.ts:57-59`). That includes `orchestration-foo` on a managed thread tagged `orchestration` and `orchestration-role:foo` (`packages/orchestration-bridge/src/servers.ts:52-77`). The B2-fix1 G7 sentence "`orchestration-foo` is dropped on every thread (user, agent, managed)" was too broad: it held for the tested user, agent, and `implementer`/unroled/multi-roled managed threads, not for a thread explicitly tagged `orchestration-role:foo`.
- **D09 (leftover server state when connected launch fails after create):** After step 1 (`thread.create` with `toolOverrides: { mcpServers: { "orchestration-owner": true } }` and optional `group`, `apps/web/src/components/chat/useComposerSend.ts:1622-1648`) succeeds and step 2 (`launchThread` with `reuseExistingThread: true`) fails, the server thread is not always empty/idle:
  - **Failure before `message.dispatch` commits** — during `validateReusableThread`, `folderForThread`, `launchBranch`, `ids.allocate.message`, `thread.metadata.update { expectedEmpty: true }`, the `committedThread` project check, or `message.dispatch` itself rejecting (`apps/server/src/orchestration-v2/ThreadLaunchService.ts:1562-1700`) — leaves the user-created thread empty (zero messages, zero runs) with `toolOverrides` and optional `group` intact (on a Scratch project, `folderForThread` at `apps/server/src/orchestration-v2/ThreadLaunchService.ts:1569-1575` may already have allocated a managed folder on disk).
  - **Failure after `message.dispatch` commits** (`apps/server/src/orchestration-v2/ThreadLaunchService.ts:1677-1715`) — during preparation scheduling (`apps/server/src/orchestration-v2/ThreadLaunchService.ts:1728-1815`), the final `getThreadProjection` read (`apps/server/src/orchestration-v2/ThreadLaunchService.ts:1817-1819`), or a client/transport failure after server acceptance — leaves the user-created thread **non-empty**, already containing the initial message and its `preparing` (or scheduled) run, with `toolOverrides` and optional `group` intact.

## Expected values (`P1`–`P3`)

| #   | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Command / Test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1  | All 11 catalogs under `apps/web/src/i18n/translations/{en,de,es,fr,ja,ko,pl,pt-BR,ru,sv,zh}.json` were rebuilt byte-for-byte from `o-b2` with only the 5 B2-fix1 keys (`189870440dbf4cc9`, `e188e6015a3bd079`, `9af184d9a8844495`, `f402d7268a343647`, `4bd42943d1cba8dc`) appended together at the end. For every catalog: `git diff o-b2..HEAD -- <catalog>` is `+6/-1` lines (1 joining comma on the last `o-b2` entry + 5 key lines; `11 files changed, 66 insertions(+), 11 deletions(-)` total), key count is `11120 + 5 = 11125`, every old key stays in identical position with identical value. `vp run i18n:check` exits 0 (`i18n catalogs match the source in apps/web, apps/mobile, apps/desktop.`), `vp run fmt:check` exits 0 on 9,169 files, and web i18n/catalog tests pass (`locales.test.ts` 3/3, `composerContextRecords.test.ts` 12/12, `Sidebar.browser.test.tsx` 30/30). | `git diff --stat o-b2..HEAD -- apps/web/src/i18n/translations/`, `C:\kernritsu\cca-scratch\o-b2-fix1\fix1b\catalogs-diff-vs-ob2.patch`, `vp run i18n:check` (`fix1b/i18n-check.log`), `vp run fmt:check` (`fix1b/fmt-check.log`), `fix1b/test-web-i18n-browser.log`                                                                                                                                                                                                                                                                                                                                                                                          |
| P2  | This `B2-fix1b` section corrects D03 (`McpHttpServer.ts:388-403,444-453,474-501`, `policy.ts:215-253`), D06 (`servers.ts:30-78`), and D09 (`useComposerSend.ts:1622-1648`, `ThreadLaunchService.ts:1562-1715,1728-1819`) without editing the earlier B2-fix1 text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `packages/orchestration-bridge/HANDIN.md`, `git diff 771fc78e76..HEAD -- packages/orchestration-bridge/HANDIN.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P3  | Bridge package tests: **5/5 files, 17/17 tests passed**. `packages/client-runtime/src/operations/commands.test.ts`: **1/1 file, 24/24 tests passed**. Browser tests (`ConnectToOrchestration.browser.test.tsx` 7/7 + `SidebarThreadHeader.orchestration.browser.test.tsx` 1/1): **2/2 files, 8/8 tests passed** (run alongside `locales.test.ts`, `composerContextRecords.test.ts`, `Sidebar.browser.test.tsx`: **5/5 files, 53/53 tests passed**). `git diff --stat 771fc78e76..HEAD` lists only the 11 web catalogs, `packages/orchestration-bridge/SEAMS.md`, and `packages/orchestration-bridge/HANDIN.md` (no code changes). `git diff --stat o-b2..HEAD -- packages/contracts` is empty. `git status --porcelain --untracked-files=all` is empty.                                                                                                                                        | `vp test run packages/orchestration-bridge/src packages/client-runtime/src/operations/commands.test.ts --maxWorkers=8` (`fix1b/test-bridge-client.log`), `vp test run apps/web/src/i18n/locales.test.ts apps/web/src/lib/composerContextRecords.test.ts apps/web/src/components/Sidebar.browser.test.tsx apps/web/src/components/chat/ConnectToOrchestration.browser.test.tsx apps/web/src/components/sidebar/SidebarThreadHeader.orchestration.browser.test.tsx --maxWorkers=8` (`fix1b/test-web-i18n-browser.log`), `git diff --stat 771fc78e76..HEAD`, `git diff --stat o-b2..HEAD -- packages/contracts`, `git status --porcelain --untracked-files=all` |

## Final working tree status

`git status --porcelain --untracked-files=all` after committing this file: empty.

## Observed / Inferred notes

- **Observed:** `scripts/i18n-check.ts` runs `gt generate --check`, which checks key/value parity against source and `en.json` rather than rejecting `o-b2`'s upstream key ordering; keeping `o-b2`'s order with the 5 new keys appended at the end passes both `vp run i18n:check` (exit 0) and `vp run fmt:check` (exit 0) while reducing the catalog diff vs `o-b2` from >80,000 changed lines to 66 insertions and 11 deletions across all 11 files (`+6/-1` per file).
- **Observed:** Updated the prose sentence under `## Regenerated, not hand-merged` in `packages/orchestration-bridge/SEAMS.md` (`:58`) so future upstream rebases preserve the tail-append layout instead of re-introducing whole-file key-order churn via `vp run i18n:generate`.
- **Inferred:** Placing all 5 new keys together at the tail of each catalog means future upstream syncs that insert or edit keys earlier in the catalog will merge cleanly without conflicts, and only upstream additions right at the very last key will produce a 1-line tail-comma conflict.

---

# B3b-NF

Branch `o-b3b-fork`, from `81bb9eddb423d4785960b35e2ef0590e45801cb8`. Authority: Orchestration `c97077c:design/briefs/B3b.md` draft 3e. Implementation: `935144d29f6d033e4632c4d767deae4be6af2af7`; the following record-only commit adds this section and the inventory. NF only. The other parts' live checks and launcher, composer and hook wiring are not part of this result.

## What the fork does

- **NF1.** V1 keeps its original decoder. V2 has a closed schema, checks slugs, tools and the lane command paths, and retains both T3 allowlists and ordered specs. Server hydration and MCP provide the same layer by reference, not a per-spawn policy read. See `src/policy.ts:72`, `apps/server/src/server.ts:845` and `apps/server/src/mcp/McpHttpServer.ts:2217`. The C2 fixture is 1,244 bytes (LF), sha256 `666409bbd31be46a7d408ccc0e5305ddd5e94d9af12cf841b9a52b23866100a1`; TF6 checks the load record, 15 roles, N1–N14 warnings and denial for a watcher that would otherwise have a T3 tool.
- **NF2–NF3.** At instance construction the bridge writes both agent files, then checks the selected file on each activation, publishing changed bytes by same-folder rename. A preparation failure is retried at use only, never a fallback to stock agy. The projection lookup uses the adapter's server thread id, not the agent or the MCP connection. Role changes require a new process. Both fork endpoints are checked. See `src/neon.ts:81`, `src/neonFiles.ts:57`, and the driver and ACP entries in SEAMS.
- **NF4–NF5.** Policy presence isolates helper and conversational profiles. The file check only examines named profile paths; it refuses an existing dirty configuration rather than cleaning it. The user skill roots and skills.json lookup are redirected together, leaving workspace discovery available. The lane check verifies C4 bytes, the executable and hashed session-file presence, rules and customization entries in cwd and extra roots, and the four cwd link checks. It does not validate the session-file contents or implement the lane hook. See `src/neonFiles.ts:129`, `src/neonFiles.ts:282`.
- **NF6.** Each session-opening request gets the current uncut UTF-8 prefix if present. The role prompt excludes T3 instructions, runtime info, feedback and PR linking. It keeps user content, attachments, workspace folders, app context and the existing user-turn banner. Untagged sessions retain the upstream prompt and append. See `src/neon.ts:213`, `packages/provider-acp/src/server/adapter.ts:11214`.
- **NF7.** The guarded ACP client checks the exact initialized version and append support, counts the actual opens including auth retries and hidden starts, and waits for both checks before returning an opening response. NF7a is **negative evidence**, not a tools list: a bound log segment with no recorded fallback on 1.5.29. NF7b checks name, profile file URI, absence of the builtin marker and the exact set of declared built-ins from the local language server. It does not compare MCP servers. Only the new process's named log is read, line by line; neither it nor the metadata response is returned or logged. See `src/neonEvidence.ts:28`, `src/neonEvidence.ts:181`. The local refusal is not an ACP auth challenge or an RPC method failure; it survives the provider wrappers without triggering recovery. These are fixture observations, not live evidence that agy answers before prompt or reapplies the agent on resume. NL owns those observations.

## Test and fixture files outside the seam inventory

- `apps/server/src/provider/Drivers/Neon.test.ts` — synthetic settings and provider registry, SQLite projections, production tag dispatch, session manager/ACP and a first-message dispatch through the worker.
- `apps/server/scripts/neon-fixture.mjs` — executable target of the synthetic instance's Windows shim; ACP stdio, synthetic per-process log and loopback HTTP metadata. No provider, account or external service.
- `apps/server/src/provider/Drivers/neonCases.testkit.ts`, `apps/server/src/provider/AntigravityInstallation.test.ts` — common contamination inputs and the real default validation path with a synthetic download and substituted executable.
- `packages/orchestration-bridge/src/neonPolicy.test.ts`, `src/testdata/neon.txt` — pinned C2 example, load/deny and independent C3/C4 digests.

## Verification

Windows, Node `26.14.0` from `D:\orch-dev\tools\node-v26.14.0-win-x64`, pnpm `12.26.0` via `D:\orch-dev\tools\pnpm-12.26.0\node_modules\pnpm\bin\pnpm.mjs`, local Vite+ 1.9.0. Commands below use `node node_modules/vite-plus/bin/vp` for `vp`.

- Install: `node <pnpm.mjs> install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0`, exit 0, 2,106 packages, 100% reused. The first offline attempt lacked registry publication-age metadata; this one-command override kept resolution frozen and offline. No lockfile edit. Worktree-local node_modules.
- **EF1 expected:** TF1–TF8 pass. **Observed:** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts -t TF --fileParallelism --maxWorkers=3` exited 0 on `935144d29f`. Three files, 68 passed, 23 nonmatching tests skipped, 146.93 s (`tf-final.log`). The 66 driver cases include TF1/2/5 concurrency and untagged controls (:483), TF1/6 refusal classes (:548, :559), agent write failure (:588), TF3 preparation and skill controls (:613, :1118), TF4 roots, rules, exact hook and links (:661–816), TF5 prefix and capability errors (:817), TF7 log and HTTP decisions (:873, :887), TF8 lifecycle and no-retry cases (:920, :1004, :1062) and TF7's message-dispatch failure with a single attempt and no prompt (:1085). Plus TF3 default install validation (`AntigravityInstallation.test.ts:1444`) and TF6 policy (`neonPolicy.test.ts:37`). The HTTP response marker did not occur in captured test output. C3 and C4 digests both matched for each role.
- **Observed TF4 limitation:** Windows refused a test file symlink with EPERM. Both directory junctions ran for real. For the two file links, the test used RB9's allowed test-made link attributes; it does not claim end-to-end file-link runs.
- **Observed TF8:** the Antigravity flavor does not force a fresh process after every normal cancel. The fixture exits on the real interrupt request. The test waits for the adapter's subsequent launch phase, then verifies a second process, hidden new and resume, or a checked failure. It does not use a second ordinary launch as proof.
- **Affected tests in failing files:** `vp test run apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts -t "session-open failure|provider session cannot open|interrupted during session opening|native side chat fork|unsupported resume|resumes the session|carries PR linking|holds the first prompt" --fileParallelism --maxWorkers=2`: 10 passed, 92 nonmatching, exit 0 (`affected.log`).
- **EF3 expected:** typecheck, lint without new errors, fmt, Knip and i18n pass. **Observed:** `vp run --no-cache --filter <package> typecheck` exited 0 individually for `@t3tools/orchestration-bridge`, `t3`, `@t3tools/web`, `@t3tools/provider-acp`, `@t3tools/provider-core` (`bridge-final.log`, `server-final.log`, `web-final.log`, `acp-final.log`, `core-final.log`). `vp run --no-cache lint` exited 0: 66 warnings, zero errors at both base and candidate. `vp run --no-cache knip:check` and `vp run --no-cache i18n:check` both exited 0; catalogs matched web, mobile and desktop. `vp run --no-cache fmt:check` exited 0 on 9,177 files.
- **EF4 expected:** no contracts diff; marked production edits map one-to-one. **Observed:** `git diff 81bb9eddb4...HEAD -- packages/contracts` empty. The 37 new `// orchestration-bridge seam` locations in nine upstream production files equal the sorted file:line entries at `SEAMS.md:78`; tests/fixtures are listed separately above. `git diff --check 81bb9eddb4...HEAD` clean.
- **EF2 expected:** bridge suite and every server file at base and candidate, no previously passing file failing, affected cases pass. **Observed: mismatch in the batched run.** Complete coverage of both manifests; no missing or duplicate reports. Bridge 5/5 files (17/17 cases) at base and 6/6 (18/18) at candidate. Server: 482 passed / 66 failed / 9 entirely skipped out of 557 at base (6,367 passed / 257 failed / 163 skipped cases); 483 / 66 / 9 out of 558 at head (6,434 / 257 / 163 cases). The equal failure totals hide two changes each way. The existing driver and runtime-health files were entirely skipped on Windows; the new Windows executable tests ran. The ten focused upstream cases above passed.
- **Observed:** `AcpRegistryReplayFixtures.integration.test.ts` went from pass to fail in head batch 00 (`acp_elicitation`, unknown answer key at `Orchestrator.ts:12792`). The entire file passed 14/14 alone on the same code (`acp-registry-rerun.log`). **Inferred, not proved:** `testkit/OrchestratorScenario.ts:736–766` can see a pending request before its item, send all providers' answer keys when no IDs are visible, and then encounter the item at dispatch. This fixture uses the ACP registry replay factory, not the Neon binding. No harness change.
- **Observed:** `GitVcsDriverCore.test.ts:1037` added a failure within a baseline-failing file. The status-waiter test failed again alone (`git-waiter-rerun.log`): Windows EBUSY removing the scope's temporary Git repository. No VCS files changed. `ThreadHandoff.test.ts` moved from failed to passed. The Git fingerprint-budget case also went from failed to passed.
- **EF5 expected:** empty `git status --porcelain --untracked-files=all`. **Observed:** empty after the implementation commit. Only HANDIN and SEAMS in the record commit; final status checked after that commit.

## Execution boundary and evidence

- `git ls-files 'apps/server/*.test.ts' 'packages/orchestration-bridge/*.test.ts'` at each revision. Seventeen batches each, up to 35 files per invocation: `vp test run --fileParallelism --maxWorkers=6 --reporter=json --outputFile=<batch>.json <files>`. Base in manifest order; candidate grouped longest baseline files first. Individual failing batches exited 1; the batch launcher continued through every file. Outputs are not a green suite. `D:\orch-dev\b3b-logs\nf\{base,head}\` holds manifests, batch JSON and logs. Secret-free per-file comparison: `C:\kernritsu\cca-scratch\o-b3b\nf\by-file.tsv`. Reruns: `vp test run apps/server/src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts --maxWorkers=1`; `vp test run apps/server/src/vcs/GitVcsDriverCore.test.ts -t "resolves a status waiter when Pull claims its queued fetch" --maxWorkers=1`.
- Batch process IDs in order (exited): base `30876 61888 79156 66216 53904 3064 77656 63264 72908 25764 75196 77940 25880 70816 38400 62024 19028`; candidate `30252 69140 84576 80512 87984 67240 85840 68664 60108 86052 75440 67684 44220 21628 40548 25664 82700`. No manual process stops. No live T3 instance, owner session, provider sign-in or fixed listening port. The synthetic metadata fixture binds loopback port 0. Test children are scoped to the runner; their PIDs and ephemeral port assignments are not in the fixture's permitted transcript.
- Worktree `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-fork-8e7924880f929043`; TEMP and TMP `D:\orch-dev\tmp`, synthetic runner profile `D:\orch-dev\tmp\nf-user`, per-test roots beneath TEMP. Raw logs in `D:\orch-dev\b3b-logs\nf\`. Runner environment names: PATH, PATHEXT, SystemRoot, SystemDrive, WINDIR, ComSpec, NUMBER_OF_PROCESSORS, PROCESSOR_ARCHITECTURE, USERPROFILE, APPDATA, LOCALAPPDATA, TEMP, TMP, CI, DO_NOT_TRACK, VP_HOME, PNPM_HOME, npm_config_cache, pnpm_config_store_dir, VITE_PLUS_HOME, VITE_PLUS_NO_AUTO_INSTALL, VITE_PLUS_TELEMETRY_DISABLED, VP_REMOTE_CACHE, GIT_TERMINAL_PROMPT, GIT_CONFIG_NOSYSTEM, GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL, T3CODE_HOME. Synthetic instance overrides: HOME, USERPROFILE; policy tests provide ORCHESTRATION_BRIDGE_POLICY to the host. Driver supplies the child environment, including GEMINI_HOME; T3CODE_THREAD_ID comes from the upstream MCP session environment when present (adapter.ts:1374), not from the classifier. Only environment names are recorded. No paid model evals or live probes; external submissions are outside the brief.
- During the baseline, draft checks used a temporary local compiler/loader overlay, not the baseline process. Only worktree reruns are counted here. The diagnostic fixture initially lacked model options, the first restart check did not account for the process exit, and a synthetic home set only on the host did not exercise instance skill discovery. Those controls were corrected before the recorded run.

## QUESTIONS

- **EF2 disposition.** `apps/server/src/orchestration-v2/testkit/OrchestratorScenario.ts:736`, `apps/server/src/orchestration-v2/Orchestrator.ts:12792`, `apps/server/src/vcs/GitVcsDriverCore.test.ts:1037`: the batched ACP pass-to-fail and Git temporary-directory error above are observed, not attributed to a product cause. I reran the former file and latter test, preserved both results and did not change unrelated tests. OPO: decide whether to accept the mixed EF2 evidence or commission a separate investigation. I do not claim a clean EF2.

B3B-NF-DONE 935144d29f6d033e4632c4d767deae4be6af2af7

---

# B3b-NF-fix1

`o-b3b-fork` at `7c8c0ff5cb667e3ec6cb4ae29a5e8bbda0a9d1de` (code and tests), starting from `628494563c`. Authority: Orchestration `464ae30:design/briefs/B3b-NF-fix1.md`, `c97077c:design/briefs/B3b.md` and RB11. The record commit changes only HANDIN and SEAMS.

## K1–K7

Paths below use `src/` for this package, `TurnStart` for `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`, and `Neon.test` for `apps/server/src/provider/Drivers/Neon.test.ts`. The worker cases use `message.dispatch`, the real session manager, driver and ACP adapter, the synthetic executable, and persisted run events plus worker drains (`Neon.test:307, :320, :1148`). Test and fixture changes outside the seam inventory: `Neon.test`, `apps/server/scripts/neon-fixture.mjs` and `src/neonPolicy.test.ts`.

- **K1 — NF-A01.** `TurnStart:2881` excludes refusals before the lost-native-session recovery predicate. TF8 (`Neon.test:1212`) removes the role on a loaded thread and plants a synthetic profile finding. The manager skips the adapter resume; the restart in `startTurn` fails through `ProviderSetupError` → `AcpTransportError`. Observed: the original profile refusal, one ensure across both runs, no fresh session, one prompt total.
- **K2 — NF-A02.** `src/neonEvidence.ts:191` reads the bound segment every poll; the port is local to that poll. TF7 (`Neon.test:935`, `neon-fixture.mjs:60`) appends the fallback during the first resume metadata request before replying 404. Even though the next HTTP answer would pass, the log refuses with `agent not applied`; normal resume passes. This log check is negative evidence, not a tools list.
- **K3 — NF-A03.** `packages/provider-acp/src/server/adapter.ts:12514` binds a getter for the current runtime. `TurnStart:2017` calls `src/neon.ts:225` before reading fork history; it runs the same `checkFork` as native forks. TF8 (`Neon.test:1287`) plans a native fork, then commits a newer active source run before worker execution. Either role endpoint gives `fork refused`, no target ensure, no hand-off or target prompt. The unmanaged pair still delivers a full-thread summary with source history.
- **K4 — NF-A05.** TF8 (`Neon.test:1236, :1287, :1251`) exercises `TurnStart:1462, :1991, :2345`. For load, the test requests a guarded fresh `session/new` inside the first ensure after a successful open; the fixture refuses that load. The idle role fork reaches native fork handling. Forgetting the loaded key and switching roles forces the adapter resume after a hidden new. Each refusal settles once, without replay or a fallback session.
- **K5 — NF-A07.** `src/policy.ts:175` supplies the trimmed path predicate. `src/neon.ts:65, :82, :155, :314` distinguishes the internal empty-string marker by a private symbol. TF3 (`Neon.test:1369`) checks absent, empty and two-space controls: personal and configured skills remain visible, a synthetic dirty profile does not block the conversation or helper, and no isolated MCP config is created.
- **K6 — NF-A09.** `src/policy.ts:52` rejects drive roots for either lane path (TF6, `src/neonPolicy.test.ts:36`). `src/neonFiles.ts:267` checks the prefix parent without following links; a regular file refuses as `prefix unreadable` (TF5, `Neon.test:862`), while an absent parent still needs no append.
- **K7 — NF-A12.** `src/neon.ts:74` and `apps/server/src/provider/antigravityUsageLimits.ts:132, :157` disable the user-home fallback under policy. TF3 (`Neon.test:1408`, `neon-fixture.mjs:19`) has no instance token in either branch: unavailable with no spawn under policy; without policy the substitute verifies both synthetic home variables and returns a test bucket. Only names, not environment values, are recorded.

## Verification

`vp` means `node node_modules/vite-plus/bin/vp` with Node 26.14.0 from `D:\orch-dev\tools`. Raw logs, manifests, JSON and the PID/exit ledger (`runs.txt`): `D:\orch-dev\b3b-logs\nf\fix1`.

- **EK1 — all TF and bridge tests pass. Observed:** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --fileParallelism --maxWorkers=3 -t TF --reporter=default --reporter=json --outputFile.json=<logs>\tf.json`: exit 0, 80 passed (78 + 1 + 1), 23 nonmatching skipped. No private response marker in captured stdout/stderr. `vp test run packages/orchestration-bridge/src --no-cache --fileParallelism --maxWorkers=3 --reporter=json --outputFile=<logs>\<revision>-bridge.json` matched the Git manifests: 5 files, 17/17 at base; 6 files, 18/18 at head; both exit 0. The existing TF4 file-link test allows RB9's synthetic attribute fallback on EPERM; this count doesn't establish that file symlinks were permitted.
- **EK2 — all checks exit 0. Observed:** `vp run --no-cache --filter <package> typecheck` for `@t3tools/orchestration-bridge`, `t3`, `@t3tools/web`, `@t3tools/provider-acp` and `@t3tools/provider-core`: 5/5 exit 0. `vp run --no-cache <script>`: `lint` 66 warnings, zero errors (8,749 files), `fmt:check` 9,177 files, `knip:check` clean, `i18n:check` web/mobile/desktop matched, each exit 0.
- **EK3 — EF2 by file.** Expected: complete coverage at `81bb9eddb4` and `7c8c0ff5cb`; no previously passing file newly failing except the RB11 pair; new and affected tests pass. `git ls-tree -r --name-only <revision> -- apps/server` filtered to `*.test.ts`, compared with `set-*.txt` and each report. `vp test run --no-cache --fileParallelism --maxWorkers=10 --reporter=json --outputFile=<logs>\<revision>-set-NN.json <files>`. The two runners overlapped. The parallel override differs from upstream's serial default but is identical for both. Same ordered shared batches 00–08, 70 files maximum; no cached results, descending size with no ties in each batch at either revision. Parallel completion order is not prescribed. Head-only `Neon.test.ts` runs separately as 99. A file with no failing or passing cases is counted separately from passed files.
- **Observed:** every shared report matched its manifest exactly. Server batches 00–07 exited 1 each at both revisions, 08 exited 0 at both. Base: **482 passed / 66 failed / 9 entirely skipped files** of 557; **6,372 / 252 / 163 tests**. Head: **483 / 66 / 9 files** of 558; **6,446 / 257 / 163 tests**. Batch 99 exited 0, 78/78 passed. The only pass-to-fail file was RB11's ACP replay (`acp_elicitation`, 14/0 → 13/1, `OrchestratorDispatchError` at `Orchestrator.ts:12792:25`). The static HTTP revalidation case went the other way (file now passes); the CLI invocation sudo/Node case passed at head in a still-failing file. `AntigravityInstallation.test.ts` gained one passing TF3 case (19 → 20, 4 skipped each). The remaining case differences and reruns are below. **EK3 meets the stated file criterion with RB11, not a green server suite.**
- **Observed, affected files:** `vp test run apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts -t "session-open failure|provider session cannot open|interrupted during session opening|native side chat fork|unsupported resume|resumes the session|carries PR linking|holds the first prompt" --fileParallelism --maxWorkers=2`: 10 passed, 92 nonmatching, exit 0. All 3 + 7 also passed inside the head batches. The two files had the same failures at both revisions (42/2 including two Windows symlink permission errors, and 51/7 respectively).
- **Observed, RB11 isolated reruns.** `vp test run <file> --no-cache --maxWorkers=1 --reporter=json --outputFile=<logs>\<revision>-only-<key>.json` in separate invocations (other batches on the host, not a quiet-machine claim). `apps/server/src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts` including `acp_elicitation`: 14/14 passed, exit 0 each. With `-t acp_elicitation` alone: 1/1, 13 nonmatching, exit 0 each. `apps/server/src/vcs/GitVcsDriverCore.test.ts:1037` with `-t "resolves a status waiter when Pull claims its queued fetch"`: base 0/1 (exit 1, `PlatformError: Busy` during temporary-directory cleanup), head 1/1 (exit 0), 215 nonmatching each.
- **Observed, additional failed case in a failing file.** `apps/server/src/device/LocalDeviceHost.test.ts:445`, “keeps local Android and iOS available without ffmpeg” (`:480`). Batch 00 and the same isolated-file command both gave 12 passed / 2 failed at base and 11 / 3 at head (both exit 1). The two SDK camera path failures are common. A supplemental `7c8c0ff5cb` archive on D: gave 12 / 2, exit 1, the availability case passing. The test, `LocalDeviceHost.ts` and `packages/shared/src/shell.ts` are byte-identical in all three trees. **Inferred:** the simulated Darwin PATH (`LocalDeviceHost.test.ts:462`) splits the D: temp path at the colon (`shell.ts:21, :542, :915`); the root-relative remainder resolves on the runner's current drive. The primary C: result stands.
- **Observed, other additional failures in already failing files:** `apps/server/src/cloud/bootService.test.ts:1167` (launch-agent update PATH, `:1183`) gave 13 passed / 24 failed at base vs 12 / 25 at head; `apps/server/src/process/agentScope.test.ts:208, :291, :347` (newest scope label, live memory/swap change, startup cleanup) gave 5 / 4 vs 2 / 7. The same isolated-file runs reproduced those counts; D: head controls returned 13 / 24 and 5 / 4 respectively. All six isolates exited 1. **Inferred:** same drive dependency: simulated Darwin installer PATH splits at `bootService.ts:891`; the Linux fixture (`agentScope.test.ts:120`) resolves fake commands through `agentScope.ts:144` and the same POSIX delimiter. No cloud, process or device production edit.
- **Observed, additional Git failure:** `apps/server/src/vcs/GitVcsDriverCore.test.ts:7070`, “creates parallel worktrees in one repository without racing on its config” failed in head batch 04, not base (file 202/9/5 vs 201/10/5 passed/failed/skipped). With `-t` and that title, both isolates failed 0/1 with `GitCommandError` in `GitVcsDriver.listRemoteNames` (215 nonmatching, exit 1 each). The RB11 waiter passed in both batches.
- **EK4 — protected paths and seam inventory. Observed:** `git diff --exit-code 81bb9eddb4...HEAD -- packages/contracts pnpm-lock.yaml` empty, exit 0. `git grep -n -F '// orchestration-bridge seam'` in the ten changed upstream production files vs the sorted file:marker-line entries under B3b-NF in SEAMS: 43 and 43, zero differences. `git diff --check 81bb9eddb4...HEAD` and `git diff --check` clean, exit 0.
- **EK5 — empty porcelain.** `git status --porcelain --untracked-files=all`: zero entries, exit 0 after the implementation commit. The record commit contains only HANDIN and SEAMS; the same zero-entry, exit-0 check is repeated after it.

## Execution boundary

- **Observed:** Windows, worktree `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-fork-8e7924880f929043`. Temp `D:\orch-dev\tmp`, synthetic runner home `nff1\user` there, per-test synthetic homes, fixture HTTP on loopback port 0. No live instance, real provider, sign-in or fixed listener. The ACP executable logs only fixture-safe fields. The runner owns test children and their ephemeral ports; their PIDs are not in the fixture transcript. No manual stops.
- **Observed:** `git archive` baseline in `D:\orch-dev\tmp\nff1\base`; Windows tar could not create unrelated skills, reference and mobile symlinks. All 4,068 Git entries under apps/server, packages and scripts were present. The supplemental D: head control in `nff1\control` omitted those unrelated archive areas. Both used `node <tools>\pnpm-12.26.0\node_modules\pnpm\bin\pnpm.mjs install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0` (exit 0). Existing worktree dependencies for head. The first staged-hook backup failed before tasks; carrying the checkout's long-path, CRLF and symlink Git settings into the isolated commit environment succeeded with both staged checks.
- **Observed runner environment names:** PATH, PATHEXT, SystemRoot, SystemDrive, WINDIR, ComSpec, NUMBER_OF_PROCESSORS, PROCESSOR_ARCHITECTURE, USERPROFILE, HOME, APPDATA, LOCALAPPDATA, TEMP, TMP, CI, DO_NOT_TRACK, VP_HOME, PNPM_HOME, npm_config_cache, pnpm_config_store_dir, VITE_PLUS_HOME, VITE_PLUS_NO_AUTO_INSTALL, VITE_PLUS_TELEMETRY_DISABLED, VP_REMOTE_CACHE, GIT_TERMINAL_PROMPT, GIT_CONFIG_NOSYSTEM, GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL, T3CODE_HOME. The synthetic instance overrides HOME and USERPROFILE; the fixture host supplies ORCHESTRATION_BRIDGE_POLICY for the policy cases. No instance launched outside tests.
- **Observed:** directly launched install, check, test and implementation commit runner PIDs in start order (exited; `runs.txt` maps each to its command label and exit): `79616 39640 68016 79980 70020 86444 2116 80424 41540 32136 20892 78024 55460 60460 54764 75096 22904 53964 83988 63024 41892 79996 52120 81396 81512 42996 59164 58496 4100 29824 26072 71488 84248 59036 12472 21848 63064 87800 77776 63228 82868 80620 48652 48624 67880 56316 70252 76176 64676 58104 13656 80736 40648 24288 19676 49524 48500 57212 30012`. The record commit itself follows this list.

## QUESTIONS

None. RB11 covers the sole file regression; the other case-level differences and isolated results are recorded above.

B3B-NF-FIX1-DONE 7c8c0ff5cb667e3ec6cb4ae29a5e8bbda0a9d1de

---

# B3b-NF-fix2

`o-b3b-fork`, starting at `e9d27760e4`. Implementation and tests: `487fec6fe5f39fca789668681741b007bdd1c9de`. Authority: Orchestration `4b2067e:design/briefs/B3b-NF-fix2.md`, RB14, and the unchanged portions of `c97077c` and `464ae30`. Records follow in a separate commit.

## M1–M5

Here `src/` is relative to this package. `TurnStart` means `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`, `Neon.test` means `apps/server/src/provider/Drivers/Neon.test.ts` and `adapter` means `packages/provider-acp/src/server/adapter.ts`.

- **M1. Observed:** `apps/server/src/orchestration-v2/runtimeLayer.ts:194` provides the same policy layer as the driver. `TurnStart:438, :947` use the live thread lookup and the selected run, hand-offs and side-chat context before opening any target session. `src/neon.ts:99, :223, :251` classify both endpoints once per selected fork transfer, regardless of provider. Selection includes a transfer already consumed by dispatch and a prior transfer whose undelivered hand-off is carried to this run. A refusal settles the run; a prepared portable summary can exist in the projection but is not delivered. `TurnStart:1987` passes the approved native endpoint pair to `adapter:13402`; `src/neon.ts:235` checks direct calls without that decision and refuses a newly bound role runtime.
- **TF8. Observed:** `Neon.test:1332` dispatches through the orchestrator and worker. Cases cover busy before dispatch, busy after planning, copied role tags, either endpoint, idle native forks, a different provider (`:293`, no target open), second messages and all three unmanaged routes. Refusals check one failed attempt and one fixed error per run, no delivery, no target ensure or prompt. `:1383` retags a target after the run check but before open to keep K4's native-fork fallback seam exercised. The upstream partial projection in `apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts:656, :1486` initially failed three side-chat controls; it now models live, distinct source and target rows without changing the assertions.
- **M2. Observed:** `src/neon.ts:211` compares thread IDs only for role bindings, still replacing on a role change. TF8 (`Neon.test:1419`) checks two spawns, `session/new, session/new, session/fork` and two prompts with policy set and unset. `apps/server/scripts/neon-fixture.mjs:189, :229` returns a new fork session ID.
- **M3. Observed:** `src/policy.ts:52` rejects empty, dot and parent components after the drive. TF6 (`src/neonPolicy.test.ts:38`) checks the five named forms and a trailing separator on each field, in addition to bare roots, the C2 positive and original negative controls.
- **M4. Observed:** `apps/server/src/provider/Drivers/AntigravityDriver.ts:777` passes the final spawn to `src/neon.ts:175`. Role environments get the classified thread ID; conflicting non-empty values, including case aliases, refuse. Unmanaged spawns pass through. TF8 (`Neon.test:1002, :1067, :1144`) checks the opening spawn without MCP, the restart with MCP and a conflicting instance override, including an unmanaged control. The initial host-only conflict did not reach the child; the instance override exercises the final environment. `neon-fixture.mjs:17` records names and only allowlisted synthetic IDs, not other values.
- **M5. Observed:** `src/neon.ts:167` uses `Symbol.for` for activation. Readers through `binding`: `guardClient` (`AcpSessionRuntime.ts:1819`), `roleRuntime` (`adapter:11215, :11226`), `mustReplace` (`adapter:10010, :11282`), `checkNativeFork` (`adapter:13402`). The session-bound `forkRuntime` getter and `bindFork` were removed with K3's late check. The replacement pair marker is `Symbol.for` (`src/neon.ts:233, :246`), read by `checkNativeFork`. Only `neon.ts` reads the private `isolation` symbol (`:67, :81`, `isolatedProfile`); `AntigravityDriver.ts:653` and `antigravityAuthSupport.ts:575` only forward the environment or call the helper.

## Verification

`vp` = Node 26.14.0 `node node_modules/vite-plus/bin/vp`. Raw logs, PID/exit ledger `runs.txt`, manifests and JSON: `D:\orch-dev\b3b-logs\nf\fix2`.

- **EK1 — TF and bridge suites pass. Observed:** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --no-cache --fileParallelism --maxWorkers=3 -t TF --reporter=default --reporter=json --outputFile.json=<logs>\tf.json`: 88 passed (86 + 1 + 1), 23 nonmatching, exit 0. No private-response marker in captured TF output. The inherited TF4 test permits RB9's synthetic attribute fallback on file-link EPERM; passing it does not establish file symlink privileges. `vp test run packages/orchestration-bridge/src --no-cache --fileParallelism --maxWorkers=3 --reporter=json --outputFile=<logs>\<label>-bridge.json` matched both Git manifests: base 5 files, 17/17; head 6 files, 18/18; both exit 0.
- **EK2 — all exit 0. Observed:** `vp run --no-cache --filter <package> typecheck` for `@t3tools/orchestration-bridge`, `t3`, `@t3tools/web`, `@t3tools/provider-acp` and `@t3tools/provider-core`: 5/5 exit 0. `vp run --no-cache <script>`: `lint` 66 warnings, 0 errors on 8,749 files; `fmt:check` 9,177 files; `knip:check` clean; `i18n:check` web/mobile/desktop matched. Each exited 0.
- **EK3 — complete comparison on D:, no passing base file failing at head except RB11.** `git ls-tree -r --name-only <revision> -- apps/server` filtered to `*.test.ts`, checked against each report. Same ordered manifests `set-00.txt` through `set-09.txt` (up to 67 files; the first group is the 21 longest from the previous baseline). `vp test run --no-cache --fileParallelism --maxWorkers=10 --reporter=json --outputFile=<logs>\<label>-set-NN.json <files>`. Both runners overlapped. Same override of upstream's serial default, no result cache, descending size with no ties within a batch at either revision. Parallel completion order is not prescribed. Head-only Neon in 99.
- **Observed — EK3 mismatch.** Base: 480 passed / 68 failed / 9 entirely skipped files of 557; 6,369 passed / 255 failed / 163 skipped tests. Head: 482 / 67 / 9 files of 558; 6,457 / 254 / 163 tests. All files accounted for exactly once. Batches 00–08 each exited 1, 09 exited 0 at both; head 99 exited 0 (86/86). The only pass-to-fail file was `ThreadHandoff.test.ts`, outside RB11. `McpGateway.test.ts` and `Workflows.test.ts` went from failing to passing. `AntigravityInstallation.test.ts` gained one pass; ACP replay had the same `acp_elicitation` failure at both (13/14). No same-drive differential in device, boot-service or agent-scope cases.
- **Observed — affected controls.** `vp test run apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts -t "session-open failure|provider session cannot open|interrupted during session opening|native side chat fork|unsupported resume|resumes the session|carries PR linking|holds the first prompt" --no-cache --fileParallelism --maxWorkers=2`: first run 7 passed / 3 failed, exit 1, due to the partial projection above; corrected run 10 passed, 92 nonmatching, exit 0. All 3 + 7 passed in batch 00 at both revisions. The other failures matched (adapter 42 passed / 2 failed; turn-start 51 / 7).
- **Observed — isolates.** `vp test run <file> --no-cache --maxWorkers=1 --reporter=json --outputFile=<logs>\<label>-only-<key>.json`, adding `-t "<case>"` for a single case; independent invocations, not a quiet-host claim. RB11 `apps/server/src/vcs/GitVcsDriverCore.test.ts:1037` (“resolves a status waiter when Pull claims its queued fetch”): base 0/1, exit 1 (`PlatformError: Busy` in temporary-directory cleanup); head 1/1, exit 0; 215 nonmatching apiece. Both passed it in the batch. `apps/server/src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts`: `-t acp_elicitation` failed at both, 0/1, 13 nonmatching, exit 1 (`Orchestrator.ts:12792:25`); the whole file alone passed at both, 14/14, exit 0.
- **Observed — unexcepted EK3 difference.** `apps/server/src/peer/handoff/ThreadHandoff.test.ts:1019` (“a thread still held to a limited link cannot be moved on until it is adopted”): 16/16 at base vs 15/16 at head in batch 00. Head reported `PeerLinkError: http://127.0.0.1:10080 did not answer.` (`PeerLinks.ts:216, :226, :309`). With the exact title filter, 1/1 passed at both, 15 nonmatching each, exit 0. Whole file alone: 16/16 at both, exit 0. No diff under `apps/server/src/peer`. The synthetic peer builds its URL from the bound address (`PeerLinks.testkit.ts:169`) and uses `FetchHttpClient` (`:214`). Node 26.14.0 `--input-type=module -e` with a throwing, no-network fetch dispatcher (`port-control.log`, exit 0) rejected loopback port 10080 with `bad port` before dispatch; control 10081 reached the dispatcher. **Inferred:** this explains the head transport failure; the exact underlying cause was not captured by the failing fixture. The reruns do not replace the failed primary observation.
- **EK4 — expected no protected changes, exact seam inventory, clean diff. Observed:** `git diff --exit-code 81bb9eddb4...HEAD -- packages/contracts pnpm-lock.yaml` empty, exit 0. `git grep -n -F '// orchestration-bridge seam'` across the changed upstream production files vs the B3b-NF inventory's sorted file:marker-line entries: 46 markers in 11 files, 46 entries, zero differences. `git diff --check 81bb9eddb4...HEAD` and `git diff --check` clean, exit 0.
- **EK5 — empty porcelain.** `git status --porcelain --untracked-files=all`: zero entries, exit 0 after the implementation commit; repeat after the record-only HANDIN and SEAMS commit.

## Execution boundary

- **Observed:** Windows checkout `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-fork-8e7924880f929043` for coding, TF and EK2. EK3 and all isolates used `D:\orch-dev\tmp\nff2\base` and `...\head`. Git archives of `81bb9eddb4` and `e9d27760e4` omitted unrelated reference, skill and mobile link areas; head then received the ten-file delta from `487fec6fe5`, each blob checked against Git. In both: `node <tools>\pnpm-12.26.0\node_modules\pnpm\bin\pnpm.mjs install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0` exited 0, 2,106 packages, 100% reused.
- **Observed:** synthetic homes under `D:\orch-dev\tmp` (runner `nff2\user`), loopback test fixtures on dynamically assigned ports. No live T3 instance, real provider or sign-in. Runner variables by name: PATH, PATHEXT, SystemRoot, SystemDrive, WINDIR, ComSpec, NUMBER_OF_PROCESSORS, PROCESSOR_ARCHITECTURE, USERPROFILE, HOME, APPDATA, LOCALAPPDATA, TEMP, TMP, CI, DO_NOT_TRACK, VP_HOME, PNPM_HOME, npm_config_cache, pnpm_config_store_dir, VITE_PLUS_HOME, VITE_PLUS_NO_AUTO_INSTALL, VITE_PLUS_TELEMETRY_DISABLED, VP_REMOTE_CACHE, GIT_TERMINAL_PROMPT, GIT_CONFIG_NOSYSTEM, GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL, T3CODE_HOME. Synthetic overrides HOME, USERPROFILE, ORCHESTRATION_BRIDGE_POLICY, T3CODE_THREAD_ID. No manual stops; test children are scoped to their runners.
- **Observed:** install, implementation-commit, verification and control PIDs, all exited (see `runs.txt` for labels and exits): `76868 76936 85460 40408 69456 84532 74616 74324 57548 62884 15148 81812 84328 73596 71296 77844 70548 69560 65152 70408 67464 48516 13560 67572 83380 52464 22492 38544 75616 57456 87188 64488 1648 36624 86584 31568 4328 79424 56196 70212 71032 69792 13700 6052 68304 61588 25136 74912 85168 4388 64624 12596 14324 86380 82672 78140 43300 74532 76684`. The record commit follows this list.

## QUESTIONS

- **EK3 disposition:** will the OPO accept the `ThreadHandoff.test.ts:1019` synthetic peer-port failure as an upstream fixture exception, or commission separate work on that fixture? It is not covered by RB11. Both the case and the file passed alone at both revisions. I left the upstream peer code and fixture unchanged and do not claim a clean EK3.

B3B-NF-FIX2-DONE 487fec6fe5f39fca789668681741b007bdd1c9de

---

# B3b-NF-fix3

`o-b3b-fork` from `8e56567e77`. Implementation and tests: `84b7ee6e6c17bd043a0eb67292dd208271d130d3`. Authority: Orchestration `6fd9975:design/briefs/B3b-NF-fix3.md`, RB16 (superseding RB14 on fork scope) and the unchanged requirements from B3b, fix1 and fix2. Record-only commit follows.

## P1–P5

`src/` below is relative to this package. `Neon.test` denotes `apps/server/src/provider/Drivers/Neon.test.ts`. The only test edits are there and in `src/neonPolicy.test.ts`; fixture binaries remain synthetic.

- **P1 — deleted endpoints.** `src/neon.ts:102, :150, :284` use the retained `findThread` row for worker and direct fork checks, not the live-only shell. A tombstone still has tags. A missing row or ID remains `thread not found`, a failed lookup remains `thread lookup failed`. The normal Antigravity classifier still rejects a deleted thread. **Observed:** TF8 (`Neon.test:1531`) interrupts a portable fork before delivery, deletes the parent and drains the worker. With policy set and unset, unmanaged targets complete messages two and three; the second receives parent history inline, the third does not repeat it. With a deleted Neon parent both are refused without delivery.
- **P2 — only Neon specs block forks.** `src/neon.ts:102, :252, :264` use the loaded policy's agent spec, not the Antigravity activation errors, for fork classification. `packages/provider-acp/src/server/adapter.ts:13405` calls `src/neon.ts:280`: the Antigravity native fork checks the target for activation, so a non-Neon source doesn't trigger its own activation refusal during the restart check. Other ACP flavors keep their original argument. **Observed:** TF8 (`Neon.test:1420, :1588, :1621`) covers the P7 tags, unset policy, missing and multiple role tags, a Codex implementer, and both native and cross-provider outcomes. The in-memory capturing Codex adapter (`:201`) completes allowed turns and records their text; a Neon fork still refuses before opening that adapter. C8 activation controls remain in TF1/TF6.
- **P3 — environment origin.** `apps/server/src/provider/Drivers/AntigravityDriver.ts:777` supplies the explicit instance and thread environments to `src/neon.ts:190`. Role spawns refuse conflicting non-empty explicit IDs, remove inherited aliases and set the classified ID. Unmanaged spawns are untouched. **Observed:** TF8 (`Neon.test:1182, :1210, :1232`) covers an inherited worker value without MCP and with MCP on restart, unmanaged inheritance, and separate instance and thread conflicts. The first draft directly assigned `process.env` inside Effect and hit TS377077; `vi.stubEnv` changes the actual worker environment and is restored in `finally`.
- **P4 — lexical paths.** `src/policy.ts:52` rejects reserved stems with or without extensions (including CONIN$, CONOUT$ and COM/LPT suffixes 1–9 and ¹²³), a tilde immediately followed by an ASCII digit anywhere, and trailing dots. This follows `6fd9975:src/bin/orchestration-lane-hook/paths.rs:11` while retaining M3's stricter treatment of dot and empty components. **Observed:** TF6 (`src/neonPolicy.test.ts:38, :72`) tests both fields against all five probe-k6-3 spellings and additional reserved variants and checks nearby valid names.
- **P5 — carried history.** **Observed:** TF8 (`Neon.test:1643`) refuses a busy parent's side chat and its next message on another provider instance and provider thread, with no delivery or second-provider open. The worker rows (`:1478, :1514`) now include third messages: role history stays refused and the unmanaged control continues.

## Verification

`vp` = Node 26.14.0 `node node_modules/vite-plus/bin/vp`. Raw outputs, per-command PID/exit records, manifests and JSON: `D:\orch-dev\b3b-logs\nf\fix3`.

- **EK1 — all TF and bridge tests pass. Observed:** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --no-cache --fileParallelism --maxWorkers=3 -t TF --reporter=default --reporter=json --outputFile.json=<logs>\tf.json` exited 0: 100 passed (98 + 1 + 1), 23 nonmatching. No private-response marker in captured TF output. The inherited TF4 link test permits RB9's synthetic attribute fallback on EPERM; its result doesn't establish Windows file-symlink privileges. `vp test run packages/orchestration-bridge/src --no-cache --fileParallelism --maxWorkers=3 --reporter=json --outputFile=<logs>\<label>-bridge.json`: base 17/17 (5 files), head 18/18 (6 files), both exit 0.
- **EK2 — all exit 0. Observed:** `vp run --no-cache --filter <package> typecheck` for `@t3tools/orchestration-bridge`, `t3`, `@t3tools/web`, `@t3tools/provider-acp` and `@t3tools/provider-core`: 5/5 exit 0. `vp run --no-cache <script>`: `lint` 66 warnings, 0 errors on 8,749 files; `fmt:check` 9,177 files; `knip:check` clean; `i18n:check` web/mobile/desktop matched. Each exited 0.
- **EK3 — expected no pass-to-fail file except RB11/RB15; one mismatch.** `git ls-tree -r --name-only <revision> -- apps/server` filtered to `*.test.ts` vs the reports. `vp test run --no-cache --fileParallelism --maxWorkers=10 --reporter=json --outputFile=<logs>\<label>-set-NN.json <files>`. Same ordered lists `set-00.txt` through `set-09.txt` from fix2, rechecked against both revisions (67 files maximum); head-only Neon in 99. The runners overlapped. Identical override of upstream's serial default, no result cache, descending file size without ties per batch at either revision. Parallel completion order is not prescribed.
- **Observed — EK3 mismatch.** Base: 481 passed / 67 failed / 9 entirely skipped files of 557; 6,367 passed / 257 failed / 163 skipped tests. Head: 481 / 68 / 9 files of 558; 6,467 / 256 / 163 tests. Each file accounted for exactly once. Batches 00–08 each exited 1 and 09 exited 0 on both; head 99 exited 0 (98/98). The only pass-to-fail file was `CodexChatGptAuth.test.ts` below, outside RB11/RB15. `AntigravityInstallation.test.ts` gained one pass. Two cases in the still-failing `GitVcsDriverCore.test.ts` passed only at head (the RB11 status waiter and the 1 MiB fingerprint-budget case). ACP replay passed 14/14 and ThreadHandoff passed 16/16 in both batches. No other case differences among the 557 shared files.
- **Observed — isolated runs.** `vp test run <file> --no-cache --maxWorkers=1 --reporter=json --outputFile=<logs>\<label>-only-<key>.json`, adding `-t "<case>"` for one case. Separate invocations, not a quiet-host claim. RB11 `apps/server/src/vcs/GitVcsDriverCore.test.ts:1037` (“resolves a status waiter when Pull claims its queued fetch”): base 1/1, exit 0; head 0/1, exit 1 (`PlatformError: Busy` removing the temporary directory), 215 nonmatching each. `apps/server/src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts`: `-t acp_elicitation` passed 1/1 at both, 13 nonmatching, exit 0; the whole file failed that case at `Orchestrator.ts:12792:25` at both, 13/14, exit 1. RB15 `apps/server/src/peer/handoff/ThreadHandoff.test.ts:1019` (“a thread still held to a limited link cannot be moved on until it is adopted”): 1/1 at both, 15 nonmatching, exit 0.
- **Observed — affected cases.** `vp test run apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts apps/server/src/orchestration-v2/ProviderTurnStartService.test.ts -t "session-open failure|provider session cannot open|interrupted during session opening|native side chat fork|unsupported resume|resumes the session|carries PR linking|holds the first prompt" --no-cache --fileParallelism --maxWorkers=2`: 10 passed, 92 nonmatching, exit 0. All 3 + 7 passed in batch 00 at both revisions. Other failures matched (adapter 42 passed / 2 failed; turn-start 51 / 7).
- **Observed — new failure, batch 08.** `apps/server/src/provider/CodexChatGptAuth.test.ts:984`, “reconnects after Disconnect and restart with the same client and host on an available port”: 37/37 at base vs 36/37 at head. Base case 195 ms, head `TestTimeoutError: Test timed out in 120000ms`. Same isolated command above with the exact title filter: 1/1 at both, 36 nonmatching each, exit 0; whole file alone 37/37 at both, exit 0. Synthetic in-memory fixture; `git diff --exit-code 81bb9eddb4...HEAD -- apps/server/src/provider/CodexChatGptAuth.test.ts apps/server/src/provider/CodexChatGptAuth.ts` empty, exit 0. **Inferred:** the timeout is not reliably reproducible in isolation. Its cause is undetermined. The reruns do not replace the primary result.
- **EK4 — expected no protected changes, exact seam inventory, clean diff. Observed:** `git diff --exit-code 81bb9eddb4...HEAD -- packages/contracts pnpm-lock.yaml` empty, exit 0. `git grep -n -F '// orchestration-bridge seam'` across the changed upstream production files vs the sorted file:marker-line inventory under B3b-NF in SEAMS: 47 markers in 11 files, 47 entries, zero differences. `git diff --check 81bb9eddb4...HEAD` and `git diff --check` clean, exit 0.
- **EK5 — empty porcelain.** `git status --porcelain --untracked-files=all`: zero entries, exit 0 after the implementation commit; repeat after the HANDIN and SEAMS record commit.

## Execution boundary

- **Observed:** Windows checkout `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-fork-8e7924880f929043` for coding, TF and EK2. EK3 and isolates in `D:\orch-dev\tmp\nff3\base` and `...\head`: Git archives of `81bb9eddb4` and `8e56567e77` omitted unrelated reference, skill and mobile link areas. Head then received the six changed files from `84b7ee6e6c`, verified blob-for-blob against Git. In both: `node <tools>\pnpm-12.26.0\node_modules\pnpm\bin\pnpm.mjs install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0` exited 0. The two install wrappers contended on the shared log; the head wrapper exited 1 and its output was not retained. I waited on the original install PID 12692 and observed exit 0; subsequent commands used separate log files.
- **Observed:** synthetic homes under `D:\orch-dev\tmp` (runner `nff3\user`), loopback test fixtures on dynamically assigned ports. No live T3 instance, real provider or sign-in. Runner variables by name: PATH, PATHEXT, SystemRoot, SystemDrive, WINDIR, ComSpec, NUMBER_OF_PROCESSORS, PROCESSOR_ARCHITECTURE, USERPROFILE, HOME, APPDATA, LOCALAPPDATA, TEMP, TMP, CI, DO_NOT_TRACK, VP_HOME, PNPM_HOME, npm_config_cache, pnpm_config_store_dir, VITE_PLUS_HOME, VITE_PLUS_NO_AUTO_INSTALL, VITE_PLUS_TELEMETRY_DISABLED, VP_REMOTE_CACHE, GIT_TERMINAL_PROMPT, GIT_CONFIG_NOSYSTEM, GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL, T3CODE_HOME. Synthetic overrides HOME, USERPROFILE, ORCHESTRATION_BRIDGE_POLICY, T3CODE_THREAD_ID. No manual stops; test children are scoped to their runners.
- **Observed:** install, implementation-commit, verification and control PIDs, all exited (labels and exits in `runs.txt` and `*.run`): `12692 80416 65016 8348 64508 86156 79972 85680 61876 14392 47308 69680 65060 82684 81284 79164 68444 85852 86408 68960 79960 70300 77312 65216 85816 30244 72860 85592 72788 88020 30576 85376 41528 15948 15628 77012 41452 87708 72160 81260 59000 73200 83964 65960 43872 48460 76304 41680 41480 32252 72068 40576 53136 69956 79416 82240 85820 23356 87468`. The record commit follows this list.

## QUESTIONS

- **EK3 disposition:** Does the OPO accept the synthetic reconnect timeout at `CodexChatGptAuth.test.ts:984` as an additional exception, or request a separate investigation? Neither RB11 nor RB15 covers it. The case and file both passed alone at both revisions. I left the upstream fixture and implementation unchanged.

B3B-NF-FIX3-DONE 84b7ee6e6c17bd043a0eb67292dd208271d130d3

---

# B3b-NF-fix4

`o-b3b-nf-fix4` from `78518c853f`. Implementation and tests: `480cda8439b315143e2e48d382dca510e117b65e`. Authority: Orchestration `e0e7f0a:design/briefs/B3b-NF-fix4.md` and RB18. The record commit changes only this file.

## Q1–Q3

`src/` is relative to this package. `Neon.test` is `apps/server/src/provider/Drivers/Neon.test.ts`. Those tests and `src/neonPolicy.test.ts` are the only test edits; no fixture or upstream production changes.

- **Q1 (E1) — lane paths.** `src/policy.ts:53, :81` drops one trailing separator and skips exact `.` components for validation of both fields. At least one name must remain. Empty components, `..`, trailing dots, reserved devices and tilde-digit components still fail. **Observed:** at Orchestration main `cc259ec465`, `ops/fork-instance/common.py:447` and `src/bin/orchestration-lane-hook/paths.rs:25, :61` with `config.rs:24` make that lexical check; `config.rs:84` still emits the original command spelling. The schema preserves it for the matching hook bytes (`src/neonFiles.ts:47`). TF6 (`src/neonPolicy.test.ts:38, :67, :73`) covers normalized roots, doubled separators, valid dot segments and a trailing separator.
- **Q2 (E5) — inherited ID cleanup.** `Neon.test:1182, :1203` runs `vi.unstubAllEnvs()` in an `Effect.ensuring` finalizer, including on Effect failure. TF8 retains the role restart and unmanaged inheritance checks.
- **Q3 (E4) — direct adapter fork.** `Neon.test:1240` creates a real projected unmanaged source, opens it against the synthetic fixture, deletes it and calls the target adapter's `forkThread` with only the source provider thread and target ID. TF8 checks the returned target and the actual `session/fork` request. There is no worker-supplied checked pair.
- **Observed — focused controls.** `vp test run apps/server/src/provider/Drivers/Neon.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --no-cache --fileParallelism --maxWorkers=2 -t "TF6: C2|inherited host thread id|the adapter can fork a deleted unmanaged" --reporter=json --outputFile=<logs>\focus.json`: 3 passed, 97 nonmatching, exit 0. In the head scratch copy only, forced `Effect.fail` immediately after the stub and changed `src/neon.ts:150` back to the live-only lookup. `vp test run apps/server/src/provider/Drivers/Neon.test.ts --no-cache --maxWorkers=1 -t "inherited host thread id|cleanup probe|the adapter can fork a deleted unmanaged" --reporter=json --outputFile=<logs>\negative-controls.json`: expected exit 1. The injected failure fired; the next same-worker check for an absent ID passed; the direct fork failed with `ProviderAdapterForkThreadError`. Both scratch files restored and verified against Git before EK3.

## Verification

`vp` = Node 26.14.0 `node node_modules/vite-plus/bin/vp`. Logs, command/PID/exit records (`*.run`), ordered manifests and JSON: `D:\orch-dev\b3b-logs\nf\fix4`.

- **EK1 — expected zero NH differences; observed 0/86.** `python -I -B <review>\nh_forms.py <tmp>\valid_hook_path.py <review>\forms.json` (isolated LibreOffice Python; `<review>` = `D:\opo-scratch\nf-review\logs3`; function extracted unchanged from main) exited 0. Its 43 decisions also matched the reviewer's saved results. `node <tmp>\matrix.mjs` put every spelling, unmodified, into each C2 field independently via `parsePolicyJson`: 16 accepted, 27 refused, 0 differences per field; exit 0.
- **EK1 — expected every TF and bridge test to pass; observed pass.** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --no-cache --fileParallelism --maxWorkers=3 -t TF --reporter=default --reporter=json --outputFile.json=<logs>\tf.json`: 101 passed (99 + 1 + 1), 23 nonmatching, exit 0. Overlapping title counts TF1–TF8: 7, 2, 9, 4, 2, 6, 37, 47. TF4 permits RB9's file-link attribute fallback on EPERM; no claim of Windows file-symlink privileges. `vp test run packages/orchestration-bridge/src --no-cache --fileParallelism --maxWorkers=3 --reporter=json --outputFile=<logs>\<side>-bridge.json`: 18/18 in 6 files on each side, both exit 0. Vitest reported a close timeout after both suites had completed; both processes exited.
- **EK2 — expected all exit 0; observed 9/9 exit 0.** `vp run --no-cache --filter <package> typecheck` for `@t3tools/orchestration-bridge`, `t3`, `@t3tools/web`, `@t3tools/provider-acp`, `@t3tools/provider-core`: 5/5 passed. Initial invocations exited 1 before compilation: the runner's remote-cache switch needed `off`, not `false`. `vp run --no-cache <script>`: `lint` 8,749 files, 66 warnings, zero errors; `fmt:check` 9,177 files; `knip:check` clean; `i18n:check` matched web/mobile/desktop.

### EK3 — server import closure

Expected each affected server test file to pass at head or retain only its baseline failures; RB11, RB15 and RB18 E3 are the accepted exceptions.

- **Selection.** `git ls-tree -r --name-only 78518c853f -- apps/server` filtered to test files: 558. `node <tmp>\ast.cjs <tree> <logs>\tests.txt <logs>\<manifest>` on both trees: TypeScript 6.0.3 AST with the reviewer's workspace package resolver, walking static, type and literal dynamic imports, re-exports and literal requires. Included both Vite configs and the five server/shared setup files. Both scans exited 0: 2,297 files visited, no unresolved local or workspace imports, identical 199-file lists reaching `src/policy.ts`. The first text scan picked the same files; its four unresolved strings were diff-parser and workflow fixture text.
- **Execution.** `vp test run --no-cache --fileParallelism --maxWorkers=<n> --reporter=json --outputFile=<logs>\<side>-set-NN.json <files>`. Identical `set-00.txt` through `set-03.txt` on D: at both revisions. 00 (nine longer files, nine workers) ran alongside 01–03 (64, 63, 63 files in sequence, six workers each). Both revisions overlapped. Same override of upstream's serial default, uncached, strictly descending size per batch without ties at both revisions. Parallel finish order is not fixed. No full-suite run.
- **Observed — EK3 not met.** `node <tmp>\report.cjs` compared reports by file and full test title (including duplicate occurrence); exit 0 for the comparison, not for the test batches. Every file accounted for once on each side. 3,818 cases passed on both sides, 89 failed on both, 62 skipped on both, 2 passed only at base, and the one new TF8 passed at head. No missing cases. Base files: 173 passing / 23 failing / 3 entirely skipped; head: 172 / 24 / 3. The wholly skipped files were `AntigravityDriver.test.ts`, `AntigravityRuntimeHealth.test.ts`, `providerProcesses.test.ts` at both. No exception used. ACP registry replay passed 14/14 and ThreadHandoff 16/16 at both; GitVcsDriverCore and CodexChatGptAuth were outside the closure.

| Set   | Files | Base pass / fail / skip | Head pass / fail / skip | Base / head exit |
| ----- | ----- | ----------------------- | ----------------------- | ---------------- |
| 00    | 9     | 570 / 47 / 0            | 570 / 48 / 0            | 1 / 1            |
| 01    | 64    | 1,118 / 5 / 28          | 1,117 / 6 / 28          | 1 / 1            |
| 02    | 63    | 1,300 / 9 / 23          | 1,300 / 9 / 23          | 1 / 1            |
| 03    | 63    | 832 / 28 / 11           | 832 / 28 / 11           | 1 / 1            |
| Total | 199   | 3,820 / 89 / 62         | 3,819 / 91 / 62         | All 1            |

- **Observed — new failure, not an accepted exception.** `apps/server/src/peer/PeerClientPairing.test.ts:161`, “a auto link cannot pair a client, even when the linking environment is bypassed”: 4/4 at base (case 808 ms), 3/4 at head (`TestTimeoutError`, limit 120,000 ms). `vp test run <file> --no-cache --maxWorkers=1 --reporter=json --outputFile=<logs>\<label>.json` with `-t "<exact title>"` passed 1/1 at each revision, 3 nonmatching each. The same command without the filter passed 4/4 at each revision. All four isolates exited 0. `git diff --exit-code 78518c853f...HEAD -- apps/server/src/peer` was empty, exit 0. The batched timeout's cause is unestablished; these reruns neither replace it nor extend the accepted exceptions.
- **Observed — second new case failure, also outside the exceptions.** `apps/server/src/workflows/WorkflowRuntime.test.ts:101`, “every file in the folder defines workflows, and a saved file is verified before it runs”: 114.3 s at base, `TestTimeoutError` at head (120 s limit). Batch file 10/11 vs 9/11; both already failed the missing-helper assertion at `:508`. Same isolate command as for pairing, with this exact title: 1/1 at both, 10 nonmatching, both exit 0 (98.8 s base, 44.5 s head). Whole file alone: 10/11 each, both exit 1 solely at `:508`; `:101` passed at both (68.8 s, 45.0 s). No workflow diff (`git diff --exit-code 78518c853f...HEAD -- apps/server/src/workflows`, exit 0). No cause established.

<details>
<summary>EK3: 199 files at both revisions, relative to apps/server/</summary>

```text
integration/transferBudgetV2.integration.test.ts
integration/wireTransferBenchmark.integration.test.ts
src/assets/AssetAccess.test.ts
src/auth/McpOAuth.test.ts
src/auth/replayMarkers.test.ts
src/checkpointing/CheckpointDiffQuery.test.ts
src/cli/app.test.ts
src/cli/connect.test.ts
src/cli/deferredImports.test.ts
src/cli/environment.test.ts
src/cli/pair.test.ts
src/cli/project.test.ts
src/cli/theme.test.ts
src/cloud/CloudLink.lifecycle.test.ts
src/cloud/CloudLink.test.ts
src/cloud/http.test.ts
src/feedback/FeedbackReport.test.ts
src/feedback/FeedbackService.test.ts
src/git/GitManager.test.ts
src/git/GitWorkflowService.test.ts
src/git/linkCreatedPullRequest.test.ts
src/git/sharedCheckoutGuard.test.ts
src/guest/GuestShareService.test.ts
src/guest/http.test.ts
src/http.test.ts
src/httpCompression.test.ts
src/mcp/McpDeviceToolkit.test.ts
src/mcp/McpHttpServer.test.ts
src/mcp/McpToolAccess.race.test.ts
src/mcp/McpToolAccess.test.ts
src/mcp/OrchestrationBridge.test.ts
src/mcp/OrchestratorMcpService.activity.test.ts
src/mcp/OrchestratorMcpService.schedules.test.ts
src/mcp/OrchestratorMcpService.test.ts
src/mcp/OrchestratorMcpToolkit.integration.test.ts
src/mcp/TaskCancelNativeSubagent.integration.test.ts
src/mcp/TaskCancelUsageLimit.integration.test.ts
src/mcp/WorktreeMcpService.test.ts
src/mcp/advertisedJsonSchema.test.ts
src/mcp/linkOrigin.test.ts
src/mcp/threadAccess.test.ts
src/mcp/toolkits/core.test.ts
src/mcp/toolkits/device/handlers.test.ts
src/mcp/toolkits/environment/handlers.test.ts
src/mcp/toolkits/issues/handlers.test.ts
src/mcp/toolkits/orchestrator/tools.test.ts
src/mcp/toolkits/preview/handlers.test.ts
src/mcp/toolkits/preview/tools.test.ts
src/mcp/toolkits/previewControls/handlers.test.ts
src/mcp/toolkits/project/handlers.test.ts
src/mcp/toolkits/pullRequests/handlers.test.ts
src/mcp/toolkits/thread/handlers.test.ts
src/mcp/toolkits/workflow/handlers.test.ts
src/mcp/toolkits/worktree/handlers.test.ts
src/mcpApps/McpAppRequests.test.ts
src/mcpApps/McpSignIn.test.ts
src/milestones/MilestoneEvents.test.ts
src/milestones/OrchestrationMilestones.test.ts
src/observability/DefectReporter.test.ts
src/orchestration-v2/Adapters/AcpAdapterV2.test.ts
src/orchestration-v2/Adapters/AcpRegistryAdapterV2.test.ts
src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts
src/orchestration-v2/Adapters/ClaudeAdapterV2.test.ts
src/orchestration-v2/Adapters/ClaudeAgentSdkQueryRunner.test.ts
src/orchestration-v2/Adapters/CodexAdapterV2.test.ts
src/orchestration-v2/Adapters/FxAdapterV2.test.ts
src/orchestration-v2/Adapters/KiroAdapterV2.test.ts
src/orchestration-v2/Adapters/OpenCode2AdapterV2.test.ts
src/orchestration-v2/BackgroundWorkStop.integration.test.ts
src/orchestration-v2/CheckpointCaptureService.test.ts
src/orchestration-v2/CheckpointRestoreSafety.test.ts
src/orchestration-v2/CheckpointRollbackService.taskFolder.test.ts
src/orchestration-v2/CheckpointRollbackService.test.ts
src/orchestration-v2/CheckpointScopeOwnership.test.ts
src/orchestration-v2/ClaudeAutomaticDelivery.integration.test.ts
src/orchestration-v2/CommandPolicy.test.ts
src/orchestration-v2/DelegatedChildTerminalRetry.test.ts
src/orchestration-v2/DelegatedCompletionDelivery.test.ts
src/orchestration-v2/DispatchModeLimit.test.ts
src/orchestration-v2/EffectWorker.test.ts
src/orchestration-v2/FoundationPersistence.test.ts
src/orchestration-v2/GuestShare.test.ts
src/orchestration-v2/IdleCompaction.test.ts
src/orchestration-v2/NativeChildWorkQuery.test.ts
src/orchestration-v2/OpenCode2OrchestratorV2.integration.test.ts
src/orchestration-v2/Orchestrator.control-reads.test.ts
src/orchestration-v2/Orchestrator.pull-request-fold.test.ts
src/orchestration-v2/Orchestrator.receipt-race.test.ts
src/orchestration-v2/ProjectSettingsUpgrade.integration.test.ts
src/orchestration-v2/ProjectionRecovery.test.ts
src/orchestration-v2/ProjectionSettlement.test.ts
src/orchestration-v2/ProviderContinuationService.test.ts
src/orchestration-v2/ProviderEventIngestor.test.ts
src/orchestration-v2/ProviderRuntimeRecoveryService.test.ts
src/orchestration-v2/ProviderTurnStartService.test.ts
src/orchestration-v2/PullRequestSyncReactor.test.ts
src/orchestration-v2/RemoteDelegatedTask.test.ts
src/orchestration-v2/RestartContinuation.test.ts
src/orchestration-v2/RunExecutionService.test.ts
src/orchestration-v2/RunFinalizationQueue.test.ts
src/orchestration-v2/RunFinalizationService.test.ts
src/orchestration-v2/SecretRequestRecord.test.ts
src/orchestration-v2/SelectionRestart.integration.test.ts
src/orchestration-v2/SteeringCompletion.integration.test.ts
src/orchestration-v2/ThreadFork.execution.test.ts
src/orchestration-v2/ThreadImportService.test.ts
src/orchestration-v2/ThreadLaunchService.test.ts
src/orchestration-v2/ThreadManagementService.test.ts
src/orchestration-v2/ThreadMessageIntake.test.ts
src/orchestration-v2/ThreadPullRequestService.test.ts
src/orchestration-v2/ThreadSettlementService.test.ts
src/orchestration-v2/ThreadStop.test.ts
src/orchestration-v2/ThreadTitleRegenerationService.test.ts
src/orchestration-v2/UsageLimitRecoveryWorker.test.ts
src/orchestration-v2/WorktreeBranchSync.test.ts
src/orchestration-v2/boundedSnapshotTransport.test.ts
src/orchestration-v2/http.test.ts
src/orchestration-v2/legacy/LegacyV1Cutover.integration.test.ts
src/orchestration-v2/runtimeLayer.test.ts
src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/ClaudeReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/CodexReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/CursorReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/FxReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/KiroReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/MuseReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/OpenCodeReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/OrchestratorReplayRecovery.integration.test.ts
src/orchestration-v2/testkit/OrchestratorReplayRestartBackgroundNote.integration.test.ts
src/orchestration-v2/testkit/PiReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/ProviderSwitch.integration.test.ts
src/orchestration-v2/testkit/ThreadFork.integration.test.ts
src/orchestration-v2/testkit/ThreadMergeBack.integration.test.ts
src/peer/PeerClientPairing.test.ts
src/peer/PeerForwarding.test.ts
src/peer/PeerLinkRequests.test.ts
src/peer/PeerLinks.test.ts
src/peer/PeerMcpClient.test.ts
src/peer/PeerThreadRelay.test.ts
src/peer/RemoteDelegation.test.ts
src/peer/handoff/HandoffImport.test.ts
src/peer/handoff/ThreadHandoff.test.ts
src/policy/ManagedPolicy.test.ts
src/preview/ServerBrowserStream.test.ts
src/process/agentScope.test.ts
src/process/providerProcesses.test.ts
src/project/AgentSessionImporter.test.ts
src/project/ManagedProjectFolders.test.ts
src/project/ProjectService.test.ts
src/project/ProjectSetupScriptRunner.test.ts
src/provider/AcpRegistryProbe.test.ts
src/provider/AgentContextBudget.test.ts
src/provider/AntigravityAuth.test.ts
src/provider/AntigravityInstallation.test.ts
src/provider/AntigravityProvider.test.ts
src/provider/Drivers/AntigravityDriver.test.ts
src/provider/Drivers/AntigravityRuntimeHealth.test.ts
src/provider/Drivers/Neon.test.ts
src/provider/KiroProvider.test.ts
src/provider/ProviderAuthService.test.ts
src/provider/ProviderInstanceRegistry.test.ts
src/provider/ProviderInstanceRegistryHydration.test.ts
src/provider/ProviderOrchestrationAdapterInfrastructure.test.ts
src/provider/ProviderRegistry.test.ts
src/provider/acp/AcpJsonRpcConnection.test.ts
src/provider/acp/AcpSessionRuntime.processTree.test.ts
src/provider/acp/AntigravityAcpSupport.test.ts
src/provider/acp/AntigravityChildWork.test.ts
src/provider/acp/AntigravityProtocol.test.ts
src/provider/acp/AntigravitySessionFiles.test.ts
src/provider/antigravityAuthSupport.test.ts
src/provider/antigravityUsageLimits.test.ts
src/provider/providerInstallation.test.ts
src/provider/userInputAttachments.test.ts
src/pullRequest/PullRequestWatchService.test.ts
src/relay/AgentAwarenessRelay.test.ts
src/scheduledTasks/ScheduledTaskService.interval.test.ts
src/scheduledTasks/ScheduledTaskService.schedule.test.ts
src/scheduledTasks/ScheduledTaskService.test.ts
src/scheduledTasks/ScheduledTaskService.webhook.test.ts
src/scheduledTasks/webhookRoute.test.ts
src/secrets/SecretRequests.test.ts
src/serverLogger.test.ts
src/serverRuntimeStartup.autoPull.test.ts
src/serverRuntimeStartup.test.ts
src/storageCleanup.test.ts
src/terminal/Manager.clear.test.ts
src/terminal/Manager.metadata.test.ts
src/terminal/Manager.startup.test.ts
src/terminal/Manager.test.ts
src/textGeneration/AntigravityTextGeneration.test.ts
src/textGeneration/ClaudeTextGeneration.test.ts
src/textGeneration/OpenCode2TextGeneration.test.ts
src/usage/UsageService.test.ts
src/vcs/VcsStatusBroadcaster.test.ts
src/workflows/WorkflowAgentLinks.test.ts
src/workflows/WorkflowRuntime.test.ts
src/workspace/TaskFolders.test.ts
src/ws.test.ts
```

</details>

### EK4–EK5

- **EK4 — expected no protected changes, exact inventory and clean diff. Observed:** `git diff --exit-code 78518c853f...HEAD -- packages/contracts pnpm-lock.yaml` empty, exit 0. `git grep -n -F '// orchestration-bridge seam' HEAD` over app and package TypeScript, filtered to B3b-NF's production sites and compared by file and marker line against SEAMS: 47 markers across 11 files, 47 entries, 0 differences. `git diff --check 78518c853f...HEAD` and `git diff --check` clean, exit 0.
- **EK5 — expected empty porcelain after the record commit.** `git status --porcelain --untracked-files=all`: 0 entries, exit 0 after implementation; repeated after the record-only commit as the final hand-in check.

## Execution boundary

- **Observed:** worktree `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-nf-fix4-d1d9cd989f778a85` for implementation, TF, head bridge and EK2. TEMP/TMP `D:\orch-dev\tmp`; `<tmp>` = `D:\orch-dev\tmp\nff4`. EK3 used `<tmp>\base` and `<tmp>\head`. Git archives of `78518c853f` omitted unrelated reference, skill and mobile link paths. Applied the three-file Git archive delta from `480cda8439` to head, checked each blob. No new worktrees.
- **Observed:** `node D:\orch-dev\tools\pnpm-12.26.0\node_modules\pnpm\bin\pnpm.mjs install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0` exited 0 in all three trees. Initial base attempt exited 1 because the archive omitted a mobile workspace dependency; restored the workspace packages from the pinned revision, not a lockfile change. The first commit attempt stopped at the pre-commit backup because isolated Git lacked Windows long paths. `git -c core.longpaths=true commit` ran both staged checks and exited 0.
- **Observed:** synthetic runner home `<tmp>\user`, temporary test homes and dynamically assigned loopback fixtures only. No running fork instance, provider login or real provider. Runner variable names: PATH, PATHEXT, SystemRoot, SystemDrive, WINDIR, ComSpec, NUMBER_OF_PROCESSORS, PROCESSOR_ARCHITECTURE, USERPROFILE, HOME, APPDATA, LOCALAPPDATA, TEMP, TMP, CI, DO_NOT_TRACK, VP_HOME, PNPM_HOME, npm_config_cache, pnpm_config_store_dir, VITE_PLUS_HOME, VITE_PLUS_NO_AUTO_INSTALL, VITE_PLUS_TELEMETRY_DISABLED, VP_REMOTE_CACHE, GIT_TERMINAL_PROMPT, GIT_CONFIG_NOSYSTEM, GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL, T3CODE_HOME. Synthetic overrides HOME, USERPROFILE, ORCHESTRATION_BRIDGE_POLICY, T3CODE_THREAD_ID. No manual stops.
- **Observed:** direct run PIDs (through verification, all exited; labels and exit codes in the logs): `77380 56720 82760 50216 53268 19764 55144 38680 62148 22956 39228 81588 60292 70760 56596 86804 73992 66164 65476 48516 73900 39356 28492 54540 27304 54764 75028 54732 7128 79380 61664 54468 87668 49548 64040 69524 31360 18112 77324 86448 83888 87860 75700 18100 39484 62984 60860 47572 49028 85956 87748 16596 78800 48912 66728 66116 79548`. Test children scoped to those runners. Record commit follows.

## QUESTIONS

- **EK3 disposition:** Does the OPO accept the two head-only batch timeouts (`PeerClientPairing.test.ts:161` and `WorkflowRuntime.test.ts:101`) as additional exceptions, or request a separate investigation? Neither is named in RB11, RB15 or RB18 E3. Both passed in case and file isolates at both revisions. I left the upstream code, fixtures and timeouts unchanged and do not claim EK3 passed.

B3B-NF-FIX4-DONE 480cda8439b315143e2e48d382dca510e117b65e

---

# B3b-NF-opt

`o-b3b-nf-opt` from fork main `85d1c9f4e3`. Implementation and new tests: `39046346302fd4e54d93da6ed5a91139c039fc12`. Authority: Orchestration `fd366d9:design/briefs/B3b-NF-opt.md` and `AUDIT.md` `NF-A11` (`:31`, §9.2 `:395-419`). Three zero-seam optimizations inside `packages/orchestration-bridge/src/` (`neonEvidence.ts`, `neon.ts`, `neonFiles.ts`); zero upstream production edits, zero existing test edits, zero contract or lockfile changes. The record commit changes only this file.

## EO1 — Interleaved harness measurements (`85d1c9f4e3` vs candidate)

- **Harness:** `apps/server/src/provider/Drivers/NeonPerf.test.ts` (new file), run identically against pure `85d1c9f4e3` (`D:\orch-dev\tmp\nfopt\base`, verified blob-for-blob against `85d1c9f4e3`) and the candidate (`D:\orch-dev\tmp\nfopt\cand`) on the same drive (`D:`) via `vp test run apps/server/src/provider/Drivers/NeonPerf.test.ts --no-cache --maxWorkers=1` in a scrubbed synthetic environment (`TEMP`/`TMP`/`HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA` under `D:\orch-dev\tmp\nfopt`, `CI=1`, `VP_REMOTE_CACHE=off`).
- **Schedule:** 4 ABBA interleaved pairs (`base-1, cand-1, cand-2, base-2, base-3, cand-3, cand-4, base-4`), 1 warmup + 20 timed samples per case per run (80 pooled samples per side per case), nearest-rank p50, p95, and max. Host load (`CPU% / cargo / rustc / node`) sampled via `Win32_Processor` + `Get-Process` immediately before and after each run. Raw JSONL, logs, and `summary.json`: `D:\orch-dev\b3b-logs\nf\opt\ab-v2\` (an earlier 3-pair ABAB campaign `ab-v1`, N=60/side, confirmed the same directional deltas across all cases).
- **Observed:** Sibling `cargo`/`rustc` builds ran on the shared host during pairs 1–4 (`cargo=2`, `rustc=0–2`, CPU spikes to 59–85% on `cand-2`, `base-2`, `base-3`, `base-4`). Both pooled (N=80) and median-of-runs statistics are reported so load-spiked runs remain visible without hiding tail samples.

### Case 1: `first-role-open` (`neon-fixture.mjs` `"normal"`, 120 KiB `prefix.md`, 1 extra root)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |   max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ---------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     119.58 |     133.67 |     138.67 |     120.41 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     122.89 |     149.25 |     152.02 |     126.46 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     139.75 |     162.08 |     342.69 |     151.03 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     368.59 |     971.31 |     984.43 |     443.01 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     133.03 |     165.19 |     166.71 |     139.26 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     117.72 |     128.99 |     134.25 |     120.28 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     119.39 |     128.94 |     156.16 |     122.06 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     123.13 |     155.01 |     168.21 |     129.24 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **127.64** | **649.10** | **984.43** | **207.98** | median-of-runs p50=123.13, p95=155.01, max=166.71 |                  |
| **cand pooled (N=80)** | cand |      80 | **124.26** | **156.16** | **342.69** | **129.96** | median-of-runs p50=119.39, p95=128.99, max=152.02 |                  |

Delta (cand − base, pooled): p50 **−3.38 ms (−2.6%)**, p95 **−492.94 ms (−75.9%)** (median-of-runs p50 **−3.74 ms / −3.0%**, p95 **−26.02 ms / −16.8%**; `base-2` caught a 59% CPU cargo burst).

### Case 2: `first-role-open-retry` (`neon-fixture.mjs` `"retry"`, 4 transient metadata retries)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |    max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ----------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     554.73 |     562.92 |      578.82 |     555.59 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     206.19 |     221.84 |      226.44 |     207.86 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     245.70 |    1012.56 |     1320.53 |     454.83 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     568.85 |    1065.91 |     1994.19 |     692.13 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     561.76 |     591.28 |      596.85 |     565.65 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     210.47 |     232.63 |      233.14 |     209.78 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     210.45 |     228.86 |      420.59 |     220.59 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     556.66 |     584.55 |      591.55 |     559.38 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **560.73** | **667.63** | **1994.19** | **593.19** | median-of-runs p50=556.66, p95=584.55, max=591.55 |                  |
| **cand pooled (N=80)** | cand |      80 | **214.62** | **599.16** | **1320.53** | **273.27** | median-of-runs p50=210.45, p95=228.86, max=233.14 |                  |

Delta (cand − base, pooled): p50 **−346.11 ms (−61.7%)**, p95 **−68.47 ms (−10.3%)** (median-of-runs p50 **−346.21 ms / −62.2%**, p95 **−355.69 ms / −60.8%**; `cand-2` caught the 79% CPU `cargo`/`rustc` burst mid-run).

### Case 3: `restart-plus-resume` (`neon-fixture.mjs` `"normal"`, interrupt -> `forgetLoadedProviderThread` -> `resumeThread`)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |   max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ---------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     133.23 |     146.73 |     159.09 |     135.35 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     124.21 |     130.12 |     141.53 |     125.39 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     178.31 |     642.98 |     930.91 |     299.01 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     129.11 |     143.60 |     154.70 |     131.99 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     138.78 |     153.82 |     200.38 |     142.75 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     124.10 |     128.88 |     129.59 |     124.27 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     123.64 |     138.34 |     140.34 |     125.66 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     141.84 |     173.38 |     174.44 |     147.70 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **135.93** | **165.99** | **200.38** | **139.45** | median-of-runs p50=133.23, p95=146.73, max=159.09 |                  |
| **cand pooled (N=80)** | cand |      80 | **125.10** | **396.55** | **930.91** | **168.58** | median-of-runs p50=124.10, p95=130.12, max=140.34 |                  |

Delta (cand − base, pooled): p50 **−10.83 ms (−8.0%)**, p95 **+230.57 ms (+138.9%)** (median-of-runs p50 **−9.13 ms / −6.9%**, p95 **−16.61 ms / −11.3%**; `cand-2` caught the 79% CPU `cargo`/`rustc` spike across samples 1–5).

### Case 4: `restart-plus-resume-retry` (`neon-fixture.mjs` `"retry"`)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |   max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ---------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     563.99 |     580.46 |     581.70 |     565.36 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     221.37 |     240.17 |     241.26 |     218.90 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     227.94 |     240.88 |     275.02 |     229.99 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     570.92 |     664.64 |     811.11 |     597.10 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     570.79 |     609.06 |     666.26 |     578.13 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     219.78 |     228.24 |     248.99 |     217.98 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     209.91 |     226.12 |     239.53 |     212.79 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     571.38 |     597.27 |     611.91 |     572.60 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **568.51** | **637.91** | **811.11** | **578.30** | median-of-runs p50=570.79, p95=597.27, max=611.91 |                  |
| **cand pooled (N=80)** | cand |      80 | **220.75** | **240.75** | **275.02** | **219.91** | median-of-runs p50=219.78, p95=228.24, max=241.26 |                  |

Delta (cand − base, pooled): p50 **−347.75 ms (−61.2%)**, p95 **−397.16 ms (−62.3%)**.

### Case 5: `fork-turn-start-refused` (unchanged fork-guard control — two `findThread` reads, settled refusal)

| Run                    | Side | Samples | p50 (ms) | p95 (ms) | max (ms) | mean (ms) | Load start (CPU% / cargo / rustc / node)    | Load end         |
| ---------------------- | ---- | ------: | -------: | -------: | -------: | --------: | ------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     2.60 |     2.99 |     3.31 |      2.64 | 21% / 0 / 0 / 11                            | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     6.82 |     8.19 |     8.58 |      6.88 | 26% / 0 / 0 / 11                            | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     2.95 |     3.22 |     3.28 |      3.01 | 29% / 2 / 2 / 11                            | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     2.56 |     3.11 |     3.37 |      2.69 | 59% / 2 / 1 / 9                             | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     2.54 |     3.59 |     3.62 |      2.69 | 35% / 2 / 0 / 9                             | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     2.64 |     3.03 |     3.31 |      2.67 | 34% / 2 / 0 / 9                             | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     2.29 |     2.56 |     2.81 |      2.36 | 28% / 2 / 0 / 9                             | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     2.91 |     4.14 |     4.17 |      3.09 | 40% / 2 / 0 / 9                             | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **2.72** | **3.62** | **4.17** |  **2.78** | median-of-runs p50=2.56, p95=3.11, max=3.37 |                  |
| **cand pooled (N=80)** | cand |      80 | **2.86** | **7.56** | **8.58** |  **3.73** | median-of-runs p50=2.64, p95=3.03, max=3.28 |                  |

Delta (cand − base, pooled): p50 **+0.14 ms (+5.2%)**, p95 **+3.93 ms (+108.5%)** (median-of-runs p50 **+0.08 ms**, p95 **−0.08 ms**; fork guard is unchanged; `cand-1` coincided with sibling `cargo=2 rustc=2` startup).

### Case 6: `fork-turn-start-unmanaged` (unchanged unmanaged native fork control)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |   max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ---------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     190.65 |     202.93 |     221.31 |     193.06 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     293.46 |     405.35 |     444.25 |     293.51 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     209.90 |     256.32 |     267.67 |     217.48 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     215.35 |     243.14 |     400.67 |     222.16 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     192.48 |     212.76 |     304.06 |     198.58 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     271.71 |     388.89 |     455.41 |     290.21 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     198.09 |     238.16 |     240.79 |     204.63 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     204.00 |     233.47 |     353.22 |     213.59 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **197.18** | **233.47** | **400.67** | **206.85** | median-of-runs p50=192.48, p95=212.76, max=304.06 |                  |
| **cand pooled (N=80)** | cand |      80 | **219.66** | **388.89** | **455.41** | **251.46** | median-of-runs p50=209.90, p95=256.32, max=267.67 |                  |

Delta (cand − base, pooled): p50 **+22.49 ms (+11.4%)**, p95 **+155.42 ms (+66.6%)**. **Observed / Inferred:** Neither `neonEvidence.ts`, `neon.ts` `initial`, nor `checkLaunch` runs on unmanaged forks; the only changed function executed is `checkProfile` (via `Neon.isolatedProfile`), which measured `0.288 → 0.078 ms` in ablation. In `cand-1` (`cargo=0/0 → 2/2`) and `cand-3` (right after `base-3`'s 85% CPU burst), samples 1–11 spiked to 269–455 ms before settling back to 196–204 ms on samples 12–19; quiet `cand-4` (`198.09 ms`) beat `base-2` (`215.35 ms`) and `base-4` (`204.00 ms`).

### Case 7: `bridge-first-open-immediate` (isolated NF bridge activation, pre-created log, 0 ms loopback HTTP metadata)

| Run                    | Side | Samples | p50 (ms) | p95 (ms) |  max (ms) | mean (ms) | Load start (CPU% / cargo / rustc / node)    | Load end         |
| ---------------------- | ---- | ------: | -------: | -------: | --------: | --------: | ------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     3.29 |     4.20 |      4.71 |      3.44 | 21% / 0 / 0 / 11                            | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |     1.39 |     2.65 |      7.44 |      2.01 | 26% / 0 / 0 / 11                            | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |     1.47 |     1.70 |      1.88 |      1.50 | 29% / 2 / 2 / 11                            | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     4.71 |     6.72 |      7.19 |      5.18 | 59% / 2 / 1 / 9                             | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     4.16 |     7.31 |     11.77 |      4.64 | 35% / 2 / 0 / 9                             | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |     1.29 |     1.61 |      1.81 |      1.33 | 34% / 2 / 0 / 9                             | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |     1.28 |     2.27 |      2.30 |      1.45 | 28% / 2 / 0 / 9                             | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     4.37 |     7.12 |      7.41 |      4.86 | 40% / 2 / 0 / 9                             | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **4.20** | **7.12** | **11.77** |  **4.53** | median-of-runs p50=4.16, p95=6.72, max=7.19 |                  |
| **cand pooled (N=80)** | cand |      80 | **1.40** | **2.47** |  **7.44** |  **1.57** | median-of-runs p50=1.29, p95=1.70, max=1.88 |                  |

Delta (cand − base, pooled): p50 **−2.80 ms (−66.7%)**, p95 **−4.66 ms (−65.4%)** — 3.0× faster across all 4 pairs.

### Case 8: `bridge-first-open-60ms-metadata` (isolated NF bridge activation, 60 ms delayed loopback HTTP metadata per `B3b.md:900`)

| Run                    | Side | Samples |   p50 (ms) |   p95 (ms) |   max (ms) |  mean (ms) | Load start (CPU% / cargo / rustc / node)          | Load end         |
| ---------------------- | ---- | ------: | ---------: | ---------: | ---------: | ---------: | ------------------------------------------------- | ---------------- |
| base-1                 | base |      20 |     108.57 |     109.57 |     110.07 |     108.10 | 21% / 0 / 0 / 11                                  | 25% / 0 / 0 / 11 |
| cand-1                 | cand |      20 |      76.16 |      90.89 |      92.17 |      74.59 | 26% / 0 / 0 / 11                                  | 22% / 2 / 2 / 11 |
| cand-2                 | cand |      20 |      77.96 |      92.85 |      93.38 |      81.78 | 29% / 2 / 2 / 11                                  | 79% / 2 / 1 / 9  |
| base-2                 | base |      20 |     107.53 |     121.75 |     124.31 |     108.84 | 59% / 2 / 1 / 9                                   | 27% / 2 / 0 / 9  |
| base-3                 | base |      20 |     108.16 |     122.00 |     122.55 |     109.39 | 35% / 2 / 0 / 9                                   | 85% / 2 / 0 / 9  |
| cand-3                 | cand |      20 |      76.27 |      92.56 |      92.62 |      78.24 | 34% / 2 / 0 / 9                                   | 28% / 2 / 0 / 9  |
| cand-4                 | cand |      20 |      75.84 |      90.94 |      91.20 |      74.35 | 28% / 2 / 0 / 9                                   | 35% / 2 / 0 / 9  |
| base-4                 | base |      20 |     108.36 |     122.65 |     129.83 |     110.76 | 40% / 2 / 0 / 9                                   | 76% / 2 / 0 / 9  |
| **base pooled (N=80)** | base |      80 | **108.04** | **122.00** | **129.83** | **109.27** | median-of-runs p50=108.16, p95=121.75, max=122.55 |                  |
| **cand pooled (N=80)** | cand |      80 |  **76.59** |  **92.25** |  **93.38** |  **77.24** | median-of-runs p50=76.16, p95=90.94, max=92.17    |                  |

Delta (cand − base, pooled): p50 **−31.46 ms (−29.1%)**, p95 **−29.75 ms (−24.4%)** — every candidate run beats every base run by >30 ms (`ab-v1` pooled: `108.84 → 63.43 ms`, **−45.41 ms / −41.7%**).

## EO2 — Per-change breakdown, ablation, and unchanged items

All paths below are relative to `packages/orchestration-bridge/src/`. Quiet-host (`cpu=7%`) interleaved micro-ablation persisted at `D:\orch-dev\b3b-logs\nf\opt\probe-ablation.json`.

### Change 1: `neonEvidence.ts:182, :192-198` — stepped backoff in `verify()`

- **What it does:** Replaces the fixed `100 ms` poll delay (`setTimeout(100, ...)`) in `verify()` with a capped stepped schedule `const pollDelays = [10, 10, 15, 15, 15, 25, 40, 60, 100] as const`.
- **Why behaviour is unchanged:** Keeps the exact `AbortSignal.any([cancel, AbortSignal.timeout(5000)])` 5 s ceiling, full-segment `evidence()` re-read on every poll (K2), `metadata()` check, decision strictly before the first prompt, and all refusal texts (`agent not applied`, `no evidence`, `evidence unreadable`, `declared tools differ: ...`). On a full 5 s timeout, runs ~56 polls instead of ~50 (~6 extra polls over 5 s). Covered by `neonOpt.test.ts:350-397` (retries + K2 delayed resume fallback) and TF7 (`Neon.test.ts`).
- **Rows moved:**
  - `first-role-open-retry` (N=80): pooled p50 `560.73 → 214.62 ms` (**−346.11 ms, −61.7%**); median-of-runs p50 `556.66 → 210.45 ms` (**−346.21 ms, −62.2%**), p95 `584.55 → 228.86 ms` (**−355.69 ms, −60.8%**).
  - `restart-plus-resume-retry` (N=80): pooled p50 `568.51 → 220.75 ms` (**−347.75 ms, −61.2%**); pooled p95 `637.91 → 240.75 ms` (**−397.16 ms, −62.3%**).
  - `bridge-first-open-60ms-metadata` (N=80): pooled p50 `108.04 → 76.59 ms` (**−31.46 ms, −29.1%**); pooled p95 `122.00 → 92.25 ms` (**−29.75 ms, −24.4%**).
  - Interleaved micro-ablation (`probe-ablation.json`, N=20): `verify(0ms)` `0.490 → 0.415 ms` (no regression); `verify(15ms)` `107.503 → 15.863 ms` (**−91.64 ms, −85.2%**); `verify(60ms)` `108.306 → 62.761 ms` (**−45.55 ms, −42.1%**).
- **Weight by frequency:** Warm path (1× per first role open, 2× per restart+resume). Saves **0 ms** when metadata is ready at `t=0`, **31.5–45.5 ms** per delayed `verify` at ~60 ms readiness (up to **~63–91 ms** on restart+resume, or **~25–36%** of a ~125 ms fixture activation; **~61%** under 4 transient retries). Against multi-second model turns it removes 31–92 ms of pure idle sleep before the first prompt.

### Change 2: `neon.ts:166-175, :363-370` — single-use within-activation reuse of pre-spawn `checkLaunch`

- **What it does:** Keeps `{ roots: new Set(roots), append }` from `neon.spawn`'s pre-spawn `checkLaunch` on the activation binding (`current.initial`). On the first `guardClient.open` call of that activation, consumes and clears `current.initial = undefined` **before** calling `send`, reusing `prechecked.append` only when every root in `request.additionalDirectories ?? []` was already checked in `prechecked.roots`.
- **Why behaviour is unchanged:** Strictly within one activation; never cached across activations. Pre-spawn `checkLaunch` still executes before spawn and refuses identically on any violation. Clearing `current.initial` before `send` guarantees that every subsequent open on the same runtime (second open on `restart + resume`, `forceNewNativeThread`, or ACP `-32000` auth-retry) re-runs `checkLaunch` fresh and observes any newly planted forbidden file or edited `prefix.md`. Any unseen extra root in `additionalDirectories` bypasses reuse and runs `checkLaunch` fresh. Covered by `neonOpt.test.ts:148-292` and TF8 (`Neon.test.ts`).
- **Rows moved:** Eliminates 1 full `checkLaunch` (`writeAgent`, `inspectRoot`×2, `profileFindings`, 2 `stat`s, 120 KiB `prefix.md` read & UTF-8 decode) on every first role open (`2× → 1×`) and restart+resume (`3× → 2×`).
  - Standalone saving (`probe-ablation.json`, N=40): **0.86 ms** at base speed (**0.35 ms** after Change 3's parallelization).
  - Combined with Change 3: `bridge-first-open-immediate` p50 `4.20 → 1.40 ms` (**−2.80 ms, −66.7%**), p95 `7.12 → 2.47 ms` (**−4.66 ms, −65.4%**); `first-role-open` p50 `127.64 → 124.26 ms` (**−3.38 ms, −2.6%**; median-of-runs `123.13 → 119.39 ms`, **−3.74 ms, −3.0%**); `restart-plus-resume` p50 `135.93 → 125.10 ms` (**−10.83 ms, −8.0%**; median-of-runs `133.23 → 124.10 ms`, **−9.13 ms, −6.9%**).
- **Weight by frequency:** Warm path (1× per activation). Saves **~0.35–0.86 ms** on quiet host (**~0.5–1.3 ms** under load, **~0.3–1.0%** of a ~125 ms fixture activation, **~20–30%** of base's NF bridge overhead) and eliminates the discarded 120 KiB `prefix.md` read.

### Change 3: `neonFiles.ts:65, :90-93, :130-176, :205-224, :243-288, :311-352` — parallel FS checks, fast-path `mcp_config.json` read, lazy UUID, shared `TextDecoder`

- **What it does:** Runs independent `fs/promises` calls concurrently with `Promise.all` inside `profileFindings`, `inspectRules`, `inspectRoot`, and `checkLaunch`; fast-paths `checkMcpConfig` with `readFile(file)` before falling back to `mkdir`/`lstat`/`writeFile(temp)`/`link`/`unlink` on `ENOENT`; defers `NodeCrypto.randomUUID()` in `writeAgent` until a write is actually needed; reuses a module-level `TextDecoder("utf-8", { fatal: true, ignoreBOM: true })`.
- **Why behaviour is unchanged:** `checkLaunch` still awaits `writeAgent` before launching parallel checks (preserving `agent file not written` precedence and avoiding `mcp_config.json` creation if `writeAgent` fails). `prefix()` errors are caught into a tagged result and rethrown before sorted findings aggregation (preserving `prefix unreadable` > `refused: ...` precedence). All findings are still sorted byte-lexicographically (`Buffer.compare`) before formatting, so async completion order cannot change refusal strings. `checkMcpConfig` preserves exact `ENOENT`, broken-symlink (`readFile` `ENOENT` → `lstat` truthy → skips creation → second `readFile` throws `unreadable`), directory (`EISDIR` → `unreadable`), and concurrent-creator (`link` `EEXIST`) semantics. Covered by `neonOpt.test.ts:294-348` and TF1–TF8.
- **Rows moved:**
  - Interleaved micro-ablation (`probe-ablation.json`, N=40): `checkProfile` p50 `0.288 → 0.078 ms` (**−0.210 ms, −72.9%**, 3.7× faster; p95 `0.508 → 0.124 ms`); `checkLaunch` (120 KiB `prefix.md`, 1 extra root) p50 `0.857 → 0.353 ms` (**−0.504 ms, −58.8%**, 2.4× faster; p95 `1.284 → 0.696 ms`).
  - Combined with Change 2 on `bridge-first-open-immediate` (`ab-v2`, N=80): p50 `4.20 → 1.40 ms` (**−2.80 ms, −66.7%**), p95 `7.12 → 2.47 ms` (**−4.66 ms, −65.4%**).
- **Weight by frequency:** Warm path (`checkLaunch` runs 1× per first open, 2× per restart+resume; `checkProfile` also runs in `prepareAntigravityProfile` and text-generation helpers). Saves **~0.7–1.1 ms** on first open and **~1.2–1.9 ms** on restart+resume (**~0.6–1.4%** of a ~125–136 ms fixture activation; together with Change 2, **−2.80 ms / −66.7%** of NF's own immediate-open overhead).

### Items investigated and intentionally left unchanged

1. **Fork guard (`neon.ts:256-326`, two `findThread` reads per fork-consuming run):** Measured directly on `ProjectionStore.layer` + `Sqlite.layerMemory` (`D:\orch-dev\b3b-logs\nf\opt\probe-findthread.json`, N=50): 1 `findThread` = **0.010 ms** (p95 `0.014 ms`), 2 `findThread`s = **0.021 ms** (p95 `0.037 ms`), which is **0.8%** of `fork-turn-start-refused` (`2.72 ms`) and **0.011%** of `fork-turn-start-unmanaged` (`197.18 ms`), on a **cold** path. Does not measurably matter; left unchanged.
2. **Extra `profileFindings` in `prepareAntigravityProfile` (`AntigravityDriver.ts:653` / `antigravityAuthSupport.ts:575`):** After Change 3, `checkProfile` takes **0.078 ms** (**0.06%** of a ~125 ms activation). Bypassing it when `neon.spawn` already ran `checkLaunch` would require new upstream seam markers in `AntigravityDriver.ts` for an unmeasurable `0.08 ms` gain; left unchanged.
3. **Remaining 2nd `checkLaunch` on `restart + resume` (`AcpSessionRuntime.ts:2793-2810`):** Existing tests (`Neon.test.ts:1098-1102, :1174-1176, :1415-1419`) assert the hidden `session/new` followed by `session/resume`, and `verify` must never be skipped. Eliminating the `session/resume` `checkLaunch` after Change 3 would save only **0.35 ms** (**0.26%** of `135.93 ms`, well inside run-to-run noise) while weakening per-open freshness and adding upstream seams; left unchanged.

## EO3 — TF, bridge suite, and server import-closure comparison

- **TF suite (`D:\orch-dev\b3b-logs\nf\opt\eo4\tf.json`, `tf.log`):** `vp test run apps/server/src/provider/Drivers/Neon.test.ts apps/server/src/provider/AntigravityInstallation.test.ts packages/orchestration-bridge/src/neonPolicy.test.ts --no-cache --fileParallelism --maxWorkers=3 -t TF --reporter=default --reporter=json` — **101 passed** (`99` in `Neon.test.ts`, `1` in `AntigravityInstallation.test.ts`, `1` in `neonPolicy.test.ts`), `0` failed, `23` nonmatching skipped, exit `0`. Overlapping title counts TF1–TF8: `7, 2, 9, 4, 2, 6, 37, 47`. Zero occurrences of `NF_PRIVATE_RESPONSE_MARKER` in `tf.log`.
- **Bridge suite (`D:\orch-dev\b3b-logs\nf\opt\eo4\bridge-{head,base}.json`):**
  - Head (worktree): **7/7 files, 21/21 tests passed**, `0` failed, exit `0` (includes 3 new tests in `packages/orchestration-bridge/src/neonOpt.test.ts`).
  - Base (`D:\orch-dev\tmp\nfopt\base`): **6/6 files, 18/18 tests passed**, `0` failed, exit `0`.
- **Server import closure (same drive `D:`):**
  - **Selection:** `node C:\kernritsu\cca-scratch\o-b3b-nf-opt\import-closure.mjs <tree> packages/orchestration-bridge/src/neon.ts packages/orchestration-bridge/src/neonFiles.ts packages/orchestration-bridge/src/neonEvidence.ts` (TypeScript 6.0.3 AST scan including workspace exports, Vite configs, and server setup files): **199** shared test files at base (`558` total server tests, `1,910` files visited; exact 199/199 match to fix4's closure) and **200** at head (`+1`: `apps/server/src/provider/Drivers/NeonPerf.test.ts`).
  - **Execution:** `vp test run --no-cache --fileParallelism --maxWorkers=6 --reporter=json --outputFile=D:\orch-dev\b3b-logs\nf\opt\eo3\<side>-set-NN.json <files>`, sorted strictly descending by base file size into 4 batches (`60, 60, 60, 19`), run sequentially (`base` then `head`) per batch on `D:\orch-dev\tmp\nfopt\{base,cand}`, plus head-only `set-99` (`NeonPerf.test.ts`).
  - **Observed — EO3 comparison (`D:\orch-dev\b3b-logs\nf\opt\eo3-diff-full.json`):** Every file accounted for once on each side (`199` base / `200` head). Shared cases: **3,818** passed at both, **90** failed at both, **62** skipped at both, **1** failed at base and passed at head (`AcpRegistryReplayFixtures.integration.test.ts` `acp_elicitation`, RB11 exception), **1** passed at base and failed at head (`MilestoneEvents.test.ts:459`, below). Head-only `NeonPerf.test.ts` passed **7/7** (exit `0`). Wholly skipped files at both revisions: `AntigravityDriver.test.ts`, `AntigravityRuntimeHealth.test.ts`, `providerProcesses.test.ts`. `Neon.test.ts` passed 99/99 at both; `ThreadHandoff.test.ts` passed 16/16 at both; `PeerClientPairing.test.ts` passed 4/4 at both; `WorkflowRuntime.test.ts` matched 10/11 at both (only baseline `:508`); `GitVcsDriverCore.test.ts` and `CodexChatGptAuth.test.ts` were outside the closure.

| Set            |         Files | Base pass / fail / skip | Head pass / fail / skip | Base / head exit |
| -------------- | ------------: | ----------------------- | ----------------------- | ---------------- |
| 00             |            60 | 2,750 / 73 / 39         | 2,750 / 73 / 39         | 1 / 1            |
| 01             |            60 | 666 / 14 / 13           | 665 / 15 / 13           | 1 / 1            |
| 02             |            60 | 308 / 3 / 10            | 309 / 2 / 10            | 1 / 1            |
| 03             |            19 | 95 / 1 / 0              | 95 / 1 / 0              | 1 / 1            |
| 99 (head-only) |             1 | —                       | 7 / 0 / 0               | — / 0            |
| **Total**      | **199 / 200** | **3,819 / 91 / 62**     | **3,826 / 91 / 62**     |                  |

- **Observed — single unexcepted batch timeout (`apps/server/src/milestones/MilestoneEvents.test.ts:459`):** `"verifies a webhook endpoint and refuses one that does not echo the challenge"` — 7/7 at base (`24 ms`) vs 6/7 at head (`TestTimeoutError: Test timed out in 120000ms.`, `120,007 ms`). Isolated reruns on `D:` (`vp test run apps/server/src/milestones/MilestoneEvents.test.ts --no-cache --maxWorkers=1`, `D:\orch-dev\b3b-logs\nf\opt\eo3-iso\`): exact case `-t` passed **1/1** at both base (`2.8 s`) and head (`2.8 s`), 6 nonmatching each; whole file alone passed **7/7** at both base (`2.8 s`) and head (`2.8 s`), all 4 exit `0`. `git diff --exit-code 85d1c9f4e3...HEAD -- apps/server/src/milestones apps/server/src/mcp` empty, exit `0`. Neither `neon.ts`, `neonFiles.ts`, nor `neonEvidence.ts` executes during milestone webhook tests (`MilestoneEvents.test.ts` uses `NodeHttpServer.layerTest` on a dynamically assigned loopback port). The batched timeout's cause is unestablished; these isolates do not replace the primary batch result or extend the accepted exceptions, so EO3 is not claimed fully clean without OPO disposition (see `QUESTIONS`).

<details>
<summary>EO3: 199 shared files at both revisions + 1 head-only file (`NeonPerf.test.ts`), relative to apps/server/</summary>

```text
integration/transferBudgetV2.integration.test.ts
integration/wireTransferBenchmark.integration.test.ts
src/assets/AssetAccess.test.ts
src/auth/McpOAuth.test.ts
src/auth/replayMarkers.test.ts
src/checkpointing/CheckpointDiffQuery.test.ts
src/cli/app.test.ts
src/cli/connect.test.ts
src/cli/deferredImports.test.ts
src/cli/environment.test.ts
src/cli/pair.test.ts
src/cli/project.test.ts
src/cli/theme.test.ts
src/cloud/CloudLink.lifecycle.test.ts
src/cloud/CloudLink.test.ts
src/cloud/http.test.ts
src/feedback/FeedbackReport.test.ts
src/feedback/FeedbackService.test.ts
src/git/GitManager.test.ts
src/git/GitWorkflowService.test.ts
src/git/linkCreatedPullRequest.test.ts
src/git/sharedCheckoutGuard.test.ts
src/guest/GuestShareService.test.ts
src/guest/http.test.ts
src/http.test.ts
src/httpCompression.test.ts
src/mcp/McpDeviceToolkit.test.ts
src/mcp/McpHttpServer.test.ts
src/mcp/McpToolAccess.race.test.ts
src/mcp/McpToolAccess.test.ts
src/mcp/OrchestrationBridge.test.ts
src/mcp/OrchestratorMcpService.activity.test.ts
src/mcp/OrchestratorMcpService.schedules.test.ts
src/mcp/OrchestratorMcpService.test.ts
src/mcp/OrchestratorMcpToolkit.integration.test.ts
src/mcp/TaskCancelNativeSubagent.integration.test.ts
src/mcp/TaskCancelUsageLimit.integration.test.ts
src/mcp/WorktreeMcpService.test.ts
src/mcp/advertisedJsonSchema.test.ts
src/mcp/linkOrigin.test.ts
src/mcp/threadAccess.test.ts
src/mcp/toolkits/core.test.ts
src/mcp/toolkits/device/handlers.test.ts
src/mcp/toolkits/environment/handlers.test.ts
src/mcp/toolkits/issues/handlers.test.ts
src/mcp/toolkits/orchestrator/tools.test.ts
src/mcp/toolkits/preview/handlers.test.ts
src/mcp/toolkits/preview/tools.test.ts
src/mcp/toolkits/previewControls/handlers.test.ts
src/mcp/toolkits/project/handlers.test.ts
src/mcp/toolkits/pullRequests/handlers.test.ts
src/mcp/toolkits/thread/handlers.test.ts
src/mcp/toolkits/workflow/handlers.test.ts
src/mcp/toolkits/worktree/handlers.test.ts
src/mcpApps/McpAppRequests.test.ts
src/mcpApps/McpSignIn.test.ts
src/milestones/MilestoneEvents.test.ts
src/milestones/OrchestrationMilestones.test.ts
src/observability/DefectReporter.test.ts
src/orchestration-v2/Adapters/AcpAdapterV2.test.ts
src/orchestration-v2/Adapters/AcpRegistryAdapterV2.test.ts
src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts
src/orchestration-v2/Adapters/ClaudeAdapterV2.test.ts
src/orchestration-v2/Adapters/ClaudeAgentSdkQueryRunner.test.ts
src/orchestration-v2/Adapters/CodexAdapterV2.test.ts
src/orchestration-v2/Adapters/FxAdapterV2.test.ts
src/orchestration-v2/Adapters/KiroAdapterV2.test.ts
src/orchestration-v2/Adapters/OpenCode2AdapterV2.test.ts
src/orchestration-v2/BackgroundWorkStop.integration.test.ts
src/orchestration-v2/CheckpointCaptureService.test.ts
src/orchestration-v2/CheckpointRestoreSafety.test.ts
src/orchestration-v2/CheckpointRollbackService.taskFolder.test.ts
src/orchestration-v2/CheckpointRollbackService.test.ts
src/orchestration-v2/CheckpointScopeOwnership.test.ts
src/orchestration-v2/ClaudeAutomaticDelivery.integration.test.ts
src/orchestration-v2/CommandPolicy.test.ts
src/orchestration-v2/DelegatedChildTerminalRetry.test.ts
src/orchestration-v2/DelegatedCompletionDelivery.test.ts
src/orchestration-v2/DispatchModeLimit.test.ts
src/orchestration-v2/EffectWorker.test.ts
src/orchestration-v2/FoundationPersistence.test.ts
src/orchestration-v2/GuestShare.test.ts
src/orchestration-v2/IdleCompaction.test.ts
src/orchestration-v2/NativeChildWorkQuery.test.ts
src/orchestration-v2/OpenCode2OrchestratorV2.integration.test.ts
src/orchestration-v2/Orchestrator.control-reads.test.ts
src/orchestration-v2/Orchestrator.pull-request-fold.test.ts
src/orchestration-v2/Orchestrator.receipt-race.test.ts
src/orchestration-v2/ProjectSettingsUpgrade.integration.test.ts
src/orchestration-v2/ProjectionRecovery.test.ts
src/orchestration-v2/ProjectionSettlement.test.ts
src/orchestration-v2/ProviderContinuationService.test.ts
src/orchestration-v2/ProviderEventIngestor.test.ts
src/orchestration-v2/ProviderRuntimeRecoveryService.test.ts
src/orchestration-v2/ProviderTurnStartService.test.ts
src/orchestration-v2/PullRequestSyncReactor.test.ts
src/orchestration-v2/RemoteDelegatedTask.test.ts
src/orchestration-v2/RestartContinuation.test.ts
src/orchestration-v2/RunExecutionService.test.ts
src/orchestration-v2/RunFinalizationQueue.test.ts
src/orchestration-v2/RunFinalizationService.test.ts
src/orchestration-v2/SecretRequestRecord.test.ts
src/orchestration-v2/SelectionRestart.integration.test.ts
src/orchestration-v2/SteeringCompletion.integration.test.ts
src/orchestration-v2/ThreadFork.execution.test.ts
src/orchestration-v2/ThreadImportService.test.ts
src/orchestration-v2/ThreadLaunchService.test.ts
src/orchestration-v2/ThreadManagementService.test.ts
src/orchestration-v2/ThreadMessageIntake.test.ts
src/orchestration-v2/ThreadPullRequestService.test.ts
src/orchestration-v2/ThreadSettlementService.test.ts
src/orchestration-v2/ThreadStop.test.ts
src/orchestration-v2/ThreadTitleRegenerationService.test.ts
src/orchestration-v2/UsageLimitRecoveryWorker.test.ts
src/orchestration-v2/WorktreeBranchSync.test.ts
src/orchestration-v2/boundedSnapshotTransport.test.ts
src/orchestration-v2/http.test.ts
src/orchestration-v2/legacy/LegacyV1Cutover.integration.test.ts
src/orchestration-v2/runtimeLayer.test.ts
src/orchestration-v2/testkit/AcpRegistryReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/ClaudeReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/CodexReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/CursorReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/FxReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/KiroReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/MuseReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/OpenCodeReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/OrchestratorReplayRecovery.integration.test.ts
src/orchestration-v2/testkit/OrchestratorReplayRestartBackgroundNote.integration.test.ts
src/orchestration-v2/testkit/PiReplayFixtures.integration.test.ts
src/orchestration-v2/testkit/ProviderSwitch.integration.test.ts
src/orchestration-v2/testkit/ThreadFork.integration.test.ts
src/orchestration-v2/testkit/ThreadMergeBack.integration.test.ts
src/peer/PeerClientPairing.test.ts
src/peer/PeerForwarding.test.ts
src/peer/PeerLinkRequests.test.ts
src/peer/PeerLinks.test.ts
src/peer/PeerMcpClient.test.ts
src/peer/PeerThreadRelay.test.ts
src/peer/RemoteDelegation.test.ts
src/peer/handoff/HandoffImport.test.ts
src/peer/handoff/ThreadHandoff.test.ts
src/policy/ManagedPolicy.test.ts
src/preview/ServerBrowserStream.test.ts
src/process/agentScope.test.ts
src/process/providerProcesses.test.ts
src/project/AgentSessionImporter.test.ts
src/project/ManagedProjectFolders.test.ts
src/project/ProjectService.test.ts
src/project/ProjectSetupScriptRunner.test.ts
src/provider/AcpRegistryProbe.test.ts
src/provider/AgentContextBudget.test.ts
src/provider/AntigravityAuth.test.ts
src/provider/AntigravityInstallation.test.ts
src/provider/AntigravityProvider.test.ts
src/provider/Drivers/AntigravityDriver.test.ts
src/provider/Drivers/AntigravityRuntimeHealth.test.ts
src/provider/Drivers/Neon.test.ts
src/provider/Drivers/NeonPerf.test.ts (head-only)
src/provider/KiroProvider.test.ts
src/provider/ProviderAuthService.test.ts
src/provider/ProviderInstanceRegistry.test.ts
src/provider/ProviderInstanceRegistryHydration.test.ts
src/provider/ProviderOrchestrationAdapterInfrastructure.test.ts
src/provider/ProviderRegistry.test.ts
src/provider/acp/AcpJsonRpcConnection.test.ts
src/provider/acp/AcpSessionRuntime.processTree.test.ts
src/provider/acp/AntigravityAcpSupport.test.ts
src/provider/acp/AntigravityChildWork.test.ts
src/provider/acp/AntigravityProtocol.test.ts
src/provider/acp/AntigravitySessionFiles.test.ts
src/provider/antigravityAuthSupport.test.ts
src/provider/antigravityUsageLimits.test.ts
src/provider/providerInstallation.test.ts
src/provider/userInputAttachments.test.ts
src/pullRequest/PullRequestWatchService.test.ts
src/relay/AgentAwarenessRelay.test.ts
src/scheduledTasks/ScheduledTaskService.interval.test.ts
src/scheduledTasks/ScheduledTaskService.schedule.test.ts
src/scheduledTasks/ScheduledTaskService.test.ts
src/scheduledTasks/ScheduledTaskService.webhook.test.ts
src/scheduledTasks/webhookRoute.test.ts
src/secrets/SecretRequests.test.ts
src/serverLogger.test.ts
src/serverRuntimeStartup.autoPull.test.ts
src/serverRuntimeStartup.test.ts
src/storageCleanup.test.ts
src/terminal/Manager.clear.test.ts
src/terminal/Manager.metadata.test.ts
src/terminal/Manager.startup.test.ts
src/terminal/Manager.test.ts
src/textGeneration/AntigravityTextGeneration.test.ts
src/textGeneration/ClaudeTextGeneration.test.ts
src/textGeneration/OpenCode2TextGeneration.test.ts
src/usage/UsageService.test.ts
src/vcs/VcsStatusBroadcaster.test.ts
src/workflows/WorkflowAgentLinks.test.ts
src/workflows/WorkflowRuntime.test.ts
src/workspace/TaskFolders.test.ts
src/ws.test.ts
```

</details>

## EO4 — Typecheck, lint, fmt, Knip, i18n

All 9 checks run uncached (`--no-cache`, `VP_REMOTE_CACHE=off`) in scrubbed synthetic env (`D:\orch-dev\b3b-logs\nf\opt\eo4\`):

| Check                                       | Command                                                              | Result                                                   | Exit |
| ------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- | ---: |
| Typecheck (`@t3tools/orchestration-bridge`) | `vp run --no-cache --filter @t3tools/orchestration-bridge typecheck` | clean (2.0 s)                                            |    0 |
| Typecheck (`t3`)                            | `vp run --no-cache --filter t3 typecheck`                            | clean, 0 diagnostics on `NeonPerf.test.ts` (8.4 s)       |    0 |
| Typecheck (`@t3tools/web`)                  | `vp run --no-cache --filter @t3tools/web typecheck`                  | clean (4.7 s)                                            |    0 |
| Typecheck (`@t3tools/provider-acp`)         | `vp run --no-cache --filter @t3tools/provider-acp typecheck`         | clean (1.0 s)                                            |    0 |
| Typecheck (`@t3tools/provider-core`)        | `vp run --no-cache --filter @t3tools/provider-core typecheck`        | clean (0.9 s)                                            |    0 |
| Lint                                        | `vp run --no-cache lint`                                             | 8,751 files, 66 pre-existing warnings, 0 errors (11.9 s) |    0 |
| Format                                      | `vp run --no-cache fmt:check`                                        | 9,179 files formatted (1.1 s)                            |    0 |
| Knip                                        | `vp run --no-cache knip:check`                                       | clean (36.4 s)                                           |    0 |
| i18n                                        | `vp run --no-cache i18n:check`                                       | catalogs match web, mobile, desktop (26.5 s)             |    0 |

## EO5–EO6 — Protected paths, tests, seams, cleanliness

- **EO5 — Protected paths:** `git diff --exit-code 85d1c9f4e3...HEAD -- packages/contracts pnpm-lock.yaml` empty, exit `0`.
- **EO5 — Existing tests untouched; new test files:** Zero existing test files modified (`Neon.test.ts`, `neonPolicy.test.ts`, `neon-fixture.mjs`, and all upstream tests unchanged). Two new test files added:
  - `apps/server/src/provider/Drivers/NeonPerf.test.ts` (wall-time benchmark harness)
  - `packages/orchestration-bridge/src/neonOpt.test.ts` (3 targeted unit/integration tests for single-use reuse/invalidation, parallel `checkLaunch` error precedence & concurrent `mcp_config.json` creation, and stepped `verify` backoff + K2 delayed resume fallback)
- **EO5 — Seam markers:** `node C:\kernritsu\cca-scratch\o-b3b-nf-opt\check-seams.mjs` compared `git grep -n -F '// orchestration-bridge seam' -- apps/ packages/` (excluding `packages/orchestration-bridge/`) against `packages/orchestration-bridge/SEAMS.md`: **91 actual, 91 listed, 0 missing, 0 extra**, exit `0`. Zero upstream production files changed.
- **EO5 — Whitespace/conflict check:** `git diff --check 85d1c9f4e3...HEAD` clean, exit `0`.
- **EO6 — Clean worktree:** `git status --porcelain --untracked-files=all` empty (`0` lines, exit `0`) after the record-only commit.

## Observations & Execution boundary

- **Observed (Windows timer granularity):** On this host, Node `setTimeout` for `1/5/10/15 ms` resolves to ~`15.5 ms` (one 15.625 ms Windows timer tick), `20 ms` to ~`31 ms` (two ticks), and `100 ms` to ~`108.9 ms` (seven ticks). **Inferred:** That quantization explains both why base `verify()` slept `~108 ms` on a 60 ms delay (`~435 ms` across 4 retries) and why `[10, 10, 15, 15, 15, 25, 40, 60, 100]` lands in the `62–78 ms` band on a 60 ms delay (with occasional `~91 ms` when a `15 ms` sleep straddles two ticks) and cuts 4-retry latency by `~346–348 ms`.
- **Observed (upstream activation floor):** Fixture-backed `first-role-open` spends ~120 ms in child-process spawns (`prepareAntigravityProfile`'s `node -e browserHelperSource` at `antigravityAuthSupport.ts:510-547` plus `agy.cmd → node neon-fixture.mjs`), while NF's own immediate-open work dropped from `4.20 ms` (~3.3%) to `1.40 ms` (~1.1%).
- **Observed (environment isolation):** Running `Neon.test.ts` inside an agent shell that inherits `T3_ACP_MCP_ENDPOINT` fails 13 TF8 tests asserting clean child env; all verification, benchmark, and EO3 runs scrubbed `^(T3_|T3CODE_|ORCHESTRATION_|ANTIGRAVITY_|GEMINI_)` and passed 101/101 TF tests.
- **Observed (execution boundary):** Worktree `C:\Users\dfdar\.t3\worktrees\orchestration_t3code\o-b3b-nf-opt-fb25f6c2651ae069`. Same-drive trees on `D:`: `D:\orch-dev\tmp\nfopt\base` (pure `git archive 85d1c9f4e3` minus the 26 repo symlinks; verified blob-for-blob against `85d1c9f4e3`) and `D:\orch-dev\tmp\nfopt\cand` (same archive plus the 5 implementation/new-test files, SHA-256 verified). Offline `pnpm install --offline --frozen-lockfile --store-dir D:\orch-dev\pnpm-store --config.minimumReleaseAge=0` exited `0` in all three trees using `D:\orch-dev\tools\node-v26.14.0-win-x64\node.exe` and `D:\orch-dev\tools\pnpm-12.26.0`. Logs in `D:\orch-dev\b3b-logs\nf\opt\`, scratch scripts in `C:\kernritsu\cca-scratch\o-b3b-nf-opt\`. No fork instance started, no `agy` or real provider launched, no protected directories read, no manual process stops.
- **Observed (direct run PIDs, all exited):**
  - `ab-v2` (4 ABBA pairs): `76000 77624 16268 51780 77668 82388 69228 60244` (all exit `0`)
  - `ab-v1` (3 ABAB pairs): `73976 15508 73244 70576 60524 74216` (all exit `0`)
  - `eo4` (12 checks): `83844 59788 77172 57316 82064 80696 75080 82952 42344 63228 55336 46540` (all exit `0`)
  - `eo3` (4 base batches + 4 head batches + `set-99`): `66572 71040 71124 87616 81904 42820 77716 79448 32640`
  - `eo3-iso` (`MilestoneEvents.test.ts` isolates): `40912 77496 69088 74520` (all exit `0`)

## QUESTIONS

- **EO3 disposition (`apps/server/src/milestones/MilestoneEvents.test.ts:459`):** Does the OPO accept the single head-only batch timeout (`"verifies a webhook endpoint and refuses one that does not echo the challenge"`, `24 ms` at base vs `120,007 ms` `TestTimeoutError` at head) as an exception unrelated to NF-opt, or request a separate investigation? It is not named in RB11, RB15, RB18 E3, or RB19. Both the isolated case (1/1, `2.8 s`) and the whole file (7/7, `2.8 s`) passed at base and head on `D:`, zero diff touches `apps/server/src/milestones` or `apps/server/src/mcp`, and none of the changed Neon modules run during milestone webhook tests. Upstream code and tests were left unchanged, and EO3 is not claimed fully clean without this disposition.

NF-OPT-DONE 39046346302fd4e54d93da6ed5a91139c039fc12
