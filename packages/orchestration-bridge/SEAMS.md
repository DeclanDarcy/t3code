# Orchestration Bridge Seams

Base upstream commit: `9856991e8950606f260e5dbf7a21fd41a8795b58`.

Every hand-written upstream edit outside `packages/orchestration-bridge/` (excluding package wiring in `apps/server/package.json`, `apps/web/package.json`, `pnpm-lock.yaml`, regenerated i18n catalogs listed below, and test files) is marked in source with `// orchestration-bridge seam` and listed below with its current file and line, seam group, purpose, and the `9856991` site it replaces or extends.

## B2 seam inventory (44 marked sites across 8 files)

| Seam      | File                                                         | Line   | Purpose                                                                                                                                                                                                                                                                                 | `9856991` site                                                                  |
| --------- | ------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1, 2, 3   | `apps/server/src/mcp/McpHttpServer.ts`                       | `130`  | Import `@t3tools/orchestration-bridge/{launch,policy,visibility}` and upstream service modules required by the launch toolkit adapter.                                                                                                                                                  | `McpHttpServer.ts:129` (after toolkit imports `:79-129`)                        |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `474`  | Create per-request lazily memoized `requestThreadTags` via `makeRequestThreadTags` over `ProjectionStoreV2.getThreadShell` (missing/deleted -> `missing`; read errors/defects -> `failed`, confined to one request).                                                                    | `McpHttpServer.ts:457` (`makeMcpAuthMiddleware` request wrapper)                |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `500`  | Provide `OrchestrationBridgePolicy.RequestThreadTags` alongside `McpInvocationContext` on each authenticated MCP HTTP request.                                                                                                                                                          | `McpHttpServer.ts:460` (`makeMcpAuthMiddleware` `provideService`)               |
| 1         | `apps/server/src/mcp/McpHttpServer.ts`                       | `1710` | Define `OrchestrationBridgeToolkit` (`orchestration_thread_launch` with `McpInvocationContext.hiddenFromThreads`) and `layerOrchestrationBridgeToolkit`.                                                                                                                                | `McpHttpServer.ts:1667` (before `layerTools` `:1669-1686`)                      |
| 1         | `apps/server/src/mcp/McpHttpServer.ts`                       | `1912` | Register `layerOrchestrationBridgeToolkit` in `layerTools`.                                                                                                                                                                                                                             | `McpHttpServer.ts:1685` (`layerTools` merge `:1669-1686`)                       |
| 3         | `apps/server/src/mcp/McpHttpServer.ts`                       | `1939` | Read optional `OrchestrationBridgePolicy` service in `layerToolExposure`.                                                                                                                                                                                                               | `McpHttpServer.ts:1711` (`layerToolExposure` `:1709-1724`)                      |
| 3         | `apps/server/src/mcp/McpHttpServer.ts`                       | `1952` | Pass `bridgePolicy` into `McpToolExposure.make(...)` so `tool_search` filters disallowed tools.                                                                                                                                                                                         | `McpHttpServer.ts:1720` (`McpToolExposure.make` call)                           |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `1965` | Read optional `OrchestrationBridgePolicy` service in `registerToolCall`.                                                                                                                                                                                                                | `McpHttpServer.ts:1732` (`registerToolCall` `:1731-1840`)                       |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `2064` | Check `bridgePolicy.isToolAllowedForThread(...)` (using the request-scoped tag memo) beside `isToolRegistrationEnabled` in `registerToolCall`'s `InvalidParams` handler so refused tools return clean JSON-RPC `InvalidParams` not-found without leaking `inputSchema`.                 | `McpHttpServer.ts:1825` (`registerToolCall` `InvalidParams` guard `:1821-1839`) |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `2200` | Define `layerOrchestrationBridgeVisibility` (`McpServer.visibility(..., { global: true })`).                                                                                                                                                                                            | `McpHttpServer.ts:1951` (before `export const layer` `:1952-1956`)              |
| 2         | `apps/server/src/mcp/McpHttpServer.ts`                       | `2216` | Merge `layerOrchestrationBridgeVisibility` and provide `OrchestrationBridgePolicy.layer` in `export const layer`.                                                                                                                                                                       | `McpHttpServer.ts:1952-1956` (`export const layer`)                             |
| 3         | `apps/server/src/mcp/McpToolExposure.ts`                     | `2`    | Import `OrchestrationBridgePolicy` type, `filterSearchTools`, `Option`, and `McpInvocationContext`.                                                                                                                                                                                     | `McpToolExposure.ts:1-5`                                                        |
| 3         | `apps/server/src/mcp/McpToolExposure.ts`                     | `86`   | Accept optional `bridgePolicy` third parameter on `McpToolExposure.make`.                                                                                                                                                                                                               | `McpToolExposure.ts:79` (`make` parameter list `:77-80`)                        |
| 3         | `apps/server/src/mcp/McpToolExposure.ts`                     | `113`  | Read calling `threadId` from `McpInvocationContext` and await `filterSearchTools(...)` to filter `tool_search` candidates through the request-scoped policy evaluation.                                                                                                                 | `McpToolExposure.ts:104-110` (`search` candidate filter)                        |
| F2        | `apps/server/src/mcp/mcpGatewayPolicy.ts`                    | `2`    | Import `OrchestrationV2Actor` type from `@t3tools/contracts`.                                                                                                                                                                                                                           | `mcpGatewayPolicy.ts:1`                                                         |
| F2        | `apps/server/src/mcp/mcpGatewayPolicy.ts`                    | `7`    | Import `filterOrchestrationMcpServers` from `@t3tools/orchestration-bridge/servers`.                                                                                                                                                                                                    | `mcpGatewayPolicy.ts:1`                                                         |
| F2        | `apps/server/src/mcp/mcpGatewayPolicy.ts`                    | `69`   | Widen `gatewayStillAllows` (and transitively `gatewayCandidate`) `thread` parameter type with optional `createdBy` and `tags`.                                                                                                                                                          | `mcpGatewayPolicy.ts:61` (`gatewayStillAllows` `thread` type)                   |
| F2        | `apps/server/src/mcp/mcpGatewayPolicy.ts`                    | `76`   | Silently filter `orchestration-*` MCP servers through `filterOrchestrationMcpServers` in `gatewayStillAllows`.                                                                                                                                                                          | `mcpGatewayPolicy.ts:65-70` (`gatewayStillAllows` `resolveAgentTools` call)     |
| F2        | `apps/server/src/mcp/mcpGatewayPolicy.ts`                    | `99`   | Silently filter `orchestration-*` MCP servers through `filterOrchestrationMcpServers` in `gatewayCandidate`.                                                                                                                                                                            | `mcpGatewayPolicy.ts:86-91` (`gatewayCandidate` `resolveAgentTools` call)       |
| 4, F2     | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `2`    | Import `resolveThreadHeaderReference` from `@t3tools/orchestration-bridge/headers` and `filterOrchestrationMcpServers` from `@t3tools/orchestration-bridge/servers`.                                                                                                                    | `ProviderSessionManager.ts:1`                                                   |
| 4         | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `516`  | Exclude names resolved by `resolveThreadHeaderReference(name, threadId)` from `unset` login-shell variable lookup.                                                                                                                                                                      | `ProviderSessionManager.ts:513` (`withEnvironmentReferences` `:506-531`)        |
| 4         | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `530`  | Resolve `${T3CODE_THREAD_ID}` via `resolveThreadHeaderReference(name, threadId)` before `environment[name] ?? shell[name]`.                                                                                                                                                             | `ProviderSessionManager.ts:523` (`expandEnvironmentReferences` lookup closure)  |
| F2        | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `586`  | Define `resolveEntitledAgentTools` wrapper around `resolveAgentTools` that applies `filterOrchestrationMcpServers`, logs a warning per dropped `orchestration-*` server naming thread, server, and reason, and recomputes `agentTools(...)` when any server is dropped.                 | `ProviderSessionManager.ts:575` (`agentAccessSettings`)                         |
| F2        | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `625`  | Route the missing-project `agentAccessSettings` branch through `resolveEntitledAgentTools()`.                                                                                                                                                                                           | `ProviderSessionManager.ts:594-599` (missing-project `resolveAgentTools` call)  |
| F2        | `apps/server/src/orchestration-v2/ProviderSessionManager.ts` | `632`  | Route the existing-project `agentAccessSettings` branch through `resolveEntitledAgentTools()`.                                                                                                                                                                                          | `ProviderSessionManager.ts:604-609` (existing-project `resolveAgentTools` call) |
| F3        | `packages/client-runtime/src/operations/commands.ts`         | `108`  | Add optional `toolOverrides` and `group` fields to `CreateThreadInput` (additive).                                                                                                                                                                                                      | `commands.ts:107` (`CreateThreadInput`)                                         |
| F3        | `packages/client-runtime/src/operations/commands.ts`         | `209`  | Add optional `reuseForLaunch`, `branch`, and `worktreePath` fields to `StartThreadBootstrap.existingThread` (additive).                                                                                                                                                                 | `commands.ts:205` (`StartThreadBootstrap.existingThread`)                       |
| F3        | `packages/client-runtime/src/operations/commands.ts`         | `584`  | Forward optional `toolOverrides` and `group` on `createThread` when provided.                                                                                                                                                                                                           | `commands.ts:576` (`createThread` dispatch payload)                             |
| F3        | `packages/client-runtime/src/operations/commands.ts`         | `894`  | Route `startThreadTurn` through `ORCHESTRATION_V2_WS_METHODS.launchThread` (`reuseExistingThread: true`) when `existingThread.reuseForLaunch === true`; callers omitting it are unchanged.                                                                                              | `commands.ts:883` (`startThreadTurn` launch gate)                               |
| F3        | `packages/client-runtime/src/operations/commands.ts`         | `902`  | Resolve `launchWorktreePath` and `launchBranch` from `existingThread` when reusing an existing thread for launch so root branch and existing-worktree strategies pass through to `ThreadLaunchService`.                                                                                 | `commands.ts:889` (`startThreadTurn` workspaceStrategy derivation)              |
| 5         | `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`    | `2`    | Import `EyeIcon` and `EyeOffIcon` from `lucide-react`.                                                                                                                                                                                                                                  | `SidebarThreadHeader.tsx:2`                                                     |
| 5         | `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`    | `11`   | Import `usePrimarySettings` and `useUpdatePrimarySettings`.                                                                                                                                                                                                                             | `SidebarThreadHeader.tsx:9-11`                                                  |
| 5         | `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`    | `57`   | Read `hideTaggedThreads` via `usePrimarySettings` and acquire `updatePrimarySettings` via `useUpdatePrimarySettings`.                                                                                                                                                                   | `SidebarThreadHeader.tsx:54`                                                    |
| 5, F6     | `apps/web/src/components/sidebar/SidebarThreadHeader.tsx`    | `133`  | Render compact sidebar `<Menu>` with one `<MenuItem>` that flips `hideTaggedThreads` with `gt`-translated labels (`Thread visibility`, `Show hidden threads`, `Hide tagged threads`), without disturbing the `Recent searches` menu or header touch targets.                            | `SidebarThreadHeader.tsx:127` (adjacent to menu `:87-111`)                      |
| 6         | `apps/web/src/components/ChatView.tsx`                       | `250`  | Import `hasOrchestrationOwnerServer`, `Link2Icon`, `ComposerControl`, and `ComposerContextLabel`.                                                                                                                                                                                       | `ChatView.tsx:249`                                                              |
| 6, F4     | `apps/web/src/components/ChatView.tsx`                       | `1017` | Derive `orchestrationOwnerAvailable` (draft thread + configured `orchestration-owner` MCP server), `connectDisabledByMultiModel`, and effective `connectToOrchestration` (unchecked while multi-model without clearing per-draft saved choice).                                         | `ChatView.tsx:1010` (`isServerThread` declaration)                              |
| 6         | `apps/web/src/components/ChatView.tsx`                       | `3536` | Pass `connectToOrchestration` into `useComposerSend(...)`.                                                                                                                                                                                                                              | `ChatView.tsx:3518` (`useComposerSend` call)                                    |
| 6, F4, F6 | `apps/web/src/components/ChatView.tsx`                       | `4530` | Render the `gt`-translated "Connect to Orchestration" `ComposerControl` toggle wrapped in `SharedTooltipTrigger` (disabled with `gt`-translated tooltip when multi-model is active) in the new-thread composer's `<BranchToolbar trailing={...} />` strip.                              | `ChatView.tsx:4496-4511` (`BranchToolbar` `trailing` prop)                      |
| 6         | `apps/web/src/components/chat/useComposerSend.ts`            | `2`    | Import `orchestrationOwnerToolOverrides` from `@t3tools/orchestration-bridge/web`.                                                                                                                                                                                                      | `useComposerSend.ts:1`                                                          |
| 6         | `apps/web/src/components/chat/useComposerSend.ts`            | `326`  | Add optional `connectToOrchestration?: boolean` to `ComposerSendInput`.                                                                                                                                                                                                                 | `useComposerSend.ts:323` (`ComposerSendInput`)                                  |
| 6         | `apps/web/src/components/chat/useComposerSend.ts`            | `412`  | Destructure `connectToOrchestration` in `useComposerSend`.                                                                                                                                                                                                                              | `useComposerSend.ts:407`                                                        |
| 6, F3     | `apps/web/src/components/chat/useComposerSend.ts`            | `421`  | Wire `threadEnvironment.create` orchestration command.                                                                                                                                                                                                                                  | `useComposerSend.ts:415`                                                        |
| 6, F3, F5 | `apps/web/src/components/chat/useComposerSend.ts`            | `1622` | When `isLocalDraftThread && connectToOrchestration`, dispatch one `thread.create` carrying `toolOverrides: orchestrationOwnerToolOverrides()` and optional `group`; if create fails, stop before `startThreadTurn`, show the error, and restore the draft.                              | `useComposerSend.ts:1609-1616`                                                  |
| 6, F3     | `apps/web/src/components/chat/useComposerSend.ts`            | `1669` | Pass computed draft `title` and `{ reuseForLaunch: true, branch, worktreePath }` on `bootstrap.existingThread` so `startThreadTurn` runs `launchThread` (`reuseExistingThread: true`) with the draft's workspace strategy (`root` + branch, `existing_worktree`, or `prepareWorktree`). | `useComposerSend.ts:1631`                                                       |

## Regenerated, not hand-merged

JSON catalogs cannot carry `// orchestration-bridge seam` markers. The 5 new keys (`189870440dbf4cc9`, `e188e6015a3bd079`, `9af184d9a8844495`, `f402d7268a343647`, `4bd42943d1cba8dc`) were extracted via `vp run i18n:generate` and appended together at the end of each catalog while preserving upstream key order byte-for-byte (`+6/-1` lines per file vs `o-b2`) so rebases conflict only at the tail, and verified with `vp run i18n:check`:

- `apps/web/src/i18n/translations/en.json`
- `apps/web/src/i18n/translations/de.json`
- `apps/web/src/i18n/translations/es.json`
- `apps/web/src/i18n/translations/fr.json`
- `apps/web/src/i18n/translations/ja.json`
- `apps/web/src/i18n/translations/ko.json`
- `apps/web/src/i18n/translations/pl.json`
- `apps/web/src/i18n/translations/pt-BR.json`
- `apps/web/src/i18n/translations/ru.json`
- `apps/web/src/i18n/translations/sv.json`
- `apps/web/src/i18n/translations/zh.json`

## Package wiring (unmarked)

- `apps/server/package.json`: adds `"@t3tools/orchestration-bridge": "workspace:*"` in `devDependencies` (matching `@t3tools/shared` and `@t3tools/ssh`).
- `apps/web/package.json`: adds `"@t3tools/orchestration-bridge": "workspace:*"` in `dependencies`.
- `pnpm-lock.yaml`: lockfile update for the new workspace package.

## B3b-NF seam inventory (49 marked sites across 11 files)

Line numbers point to the marker. Base lines are the corresponding upstream locations at `81bb9eddb4`. The B2 inventory above is unchanged.

1. `apps/server/src/server.ts:265` (base :265) — Register the existing policy service.
2. `apps/server/src/server.ts:845` (base :842) — Provide the same memoized policy layer as MCP, and the live thread projection, to provider hydration.
3. `apps/server/src/provider/antigravityAuthSupport.ts:4` (base :4) — Import the bridge's profile check.
4. `apps/server/src/provider/antigravityAuthSupport.ts:574` (base :572) — Check the isolated profile and bypass both user configuration import routes.
5. `apps/server/src/provider/Drivers/AntigravityDriver.ts:1` (base :1) — Register the Neon adapter hooks.
6. `apps/server/src/provider/Drivers/AntigravityDriver.ts:3` (base :1) — Register the projection service.
7. `apps/server/src/provider/Drivers/AntigravityDriver.ts:73` (base :68) — Reuse T3's append-capability predicate.
8. `apps/server/src/provider/Drivers/AntigravityDriver.ts:455` (base :448) — Bind the instance profile and seed policy agents.
9. `apps/server/src/provider/Drivers/AntigravityDriver.ts:652` (base :640) — Use the captured isolation decision during profile preparation.
10. `apps/server/src/provider/Drivers/AntigravityDriver.ts:660` (base :646) — Keep profile refusals in the driver's setup error channel.
11. `apps/server/src/provider/Drivers/AntigravityDriver.ts:763` (base :748) — Classify the server thread and check the workspace before spawn.
12. `apps/server/src/provider/Drivers/AntigravityDriver.ts:776` (base :759) — Bind the role argv and evidence, distinguishing inherited host identity from explicit instance and thread values.
13. `apps/server/src/provider/Drivers/AntigravityDriver.ts:801` (base :781) — Keep the binding through runtime wrappers.
14. `apps/server/src/provider/Drivers/AntigravityDriver.ts:1304` (base :1284) — Redirect both user-skill directory probes and the skills configuration probe to instance-local space.
15. `packages/provider-acp/src/server/AcpSessionRuntime.ts:32` (base :32) — Register the request guard.
16. `packages/provider-acp/src/server/AcpSessionRuntime.ts:1818` (base :1814) — Guard the actual ACP client, including auth retries and implicit session creation.
17. `packages/provider-acp/src/server/adapter.ts:151` (base :151) — Register the runtime hooks.
18. `packages/provider-acp/src/server/adapter.ts:153` (base :151) — Reuse the workspace facts renderer.
19. `packages/provider-acp/src/server/adapter.ts:10006` (base :10000) — Replace a process whose role changed before a fresh session.
20. `packages/provider-acp/src/server/adapter.ts:11214` (base :11203) — Keep user text without the orchestration instructions.
21. `packages/provider-acp/src/server/adapter.ts:11225` (base :11211) — Select only workspace facts for roles.
22. `packages/provider-acp/src/server/adapter.ts:11241` (base :11221) — Omit an empty facts block.
23. `packages/provider-acp/src/server/adapter.ts:11279` (base :11258) — Reclassify on restart, load and resume; never reuse a differently bound process.
24. `packages/provider-acp/src/server/adapter.ts:11615` (base :11591) — Cancel pending runtime requests and terminalize open tools and subagents on a local refusal, not an agent answer.
25. `packages/provider-acp/src/server/adapter.ts:12306` (base :12276) — Do not resend a refused steer without metadata.
26. `packages/provider-acp/src/server/adapter.ts:13367` (base :13335) — Exclude local refusals from rollback retry.
27. `packages/provider-acp/src/server/adapter.ts:13408` (base :13373) — Check direct native forks; reuse a matching turn-start check and reject role runtimes.
28. `packages/provider-acp/src/server/adapter.ts:13412` (base :13376) — Use the target for Antigravity fork activation, not the source's role or deletion state.
29. `apps/server/src/orchestration-v2/runtimeLayer.ts:1` (base :1) — Register the bridge policy service.
30. `apps/server/src/orchestration-v2/runtimeLayer.ts:194` (base :192) — Provide the shared policy snapshot to the provider-independent turn-start guard.
31. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:1` (base :1) — Import the refusal predicate.
32. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:438` (base :435) — Classify fork endpoints by their retained tags and the startup Neon specs, including deleted rows.
33. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:947` (base :944) — Check every consumed fork, including carried history, before opening a provider session.
34. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:1314` (base :1301) — Settle open refusals instead of replaying the effect.
35. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:1473` (base :1453) — Settle load refusals without replay.
36. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:1987` (base :1961) — Carry the checked native endpoint pair through to the adapter.
37. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:2004` (base :1977) — Stop before the portable fork fallback.
38. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:2348` (base :2318) — Stop before abandoning the native session for a fresh one.
39. `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:2884` (base :2852) — Keep wrapped start refusals out of lost-session recovery.
40. `packages/provider-core/src/server/failure.ts:1` (base :1) — Import the typed refusal predicate.
41. `packages/provider-core/src/server/failure.ts:131` (base :129) — Expose only the bridge's local refusal through curated provider errors.
42. `apps/server/src/provider/AntigravityInstallation.ts:2` (base :2) — Register the refusal mapper.
43. `apps/server/src/provider/AntigravityInstallation.ts:1059` (base :1057) — Preserve profile findings on installation verification failure.
44. `apps/server/src/textGeneration/AntigravityTextGeneration.ts:1` (base :1) — Import the helper check.
45. `apps/server/src/textGeneration/AntigravityTextGeneration.ts:142` (base :139) — Capture text-generation isolation at service construction.
46. `apps/server/src/textGeneration/AntigravityTextGeneration.ts:155` (base :150) — Check before the generic helper availability error can hide findings.
47. `apps/server/src/provider/antigravityUsageLimits.ts:1` (base :1) — Register the usage isolation check.
48. `apps/server/src/provider/antigravityUsageLimits.ts:132` (base :129) — Capture policy isolation before the usage probe runs.
49. `apps/server/src/provider/antigravityUsageLimits.ts:157` (base :153) — Report unavailable instead of using the user home when the instance has no token.

## B5 seam inventory

Base: `06782639ed`. Current lines point to the marker.

Codex launch file v1 `sandboxMode`, `writableRoots` and `networkAccess` are validated but **not applied: owner full-access decision 2026-12-17**. Managed Codex threads and turns always request full access and approval policy `never`. No Windows sandbox configuration or setup RPC.

**Claude recursive-search residual (OPO Derived, 2026-12-17).** Recursive Claude Grep or Glob can reach a **scoped or unscoped** protected pattern component below an allowed search base. With `readRoots: null`, writers can search from any unprotected base, not just A4d's worktree, scratch and launch roots. This can reach any `orchestration-client` directory or a `t3-home-*` directory nested below `D:\orch-dev\<x>` outside fixed and extra protected entries. The OPO reports an `orchestration-client` directory in the probe home `D:\fork-build\b5-probe\home`. The hook blocks direct matches and refuses bases at or above fixed entries, the instance, state root, spool and scoped `under` paths, but does not inspect all descendants. DEC-B5 RY2–RY3 accepts this residual: the owner left reads unconfined except for the hook's path checks (`design/content/tools/auditor.md:411`, open point 7 “Read confinement”, 2026-12-15), and Codex roles already run full access (2026-12-17).

### `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts`

- B5.1 — :1 (base :1) Bind live projection and bridge admission.
- B5.2 — :1016 (base :1013) Carry admitted role to turn encoder.
- B5.3 — :1034 (base :1029) Full access and never for role turns regardless of runtime mode, overrides or extra roots.
- B5.4 — :1095 (base :1085) No T3 turn append for roles.
- B5.5 — :1873 (base :1832) Pass the admitted role to the thread encoder, including reloads.
- B5.6 — :1884 (base :1839) Expose role sandbox and approval policy on thread RPCs.
- B5.7 — :1893 (base :1843) Apply role-only MCP, instructions, full access and never; disable mode text and experimental user input on all loads.
- B5.8 — :2437 (base :2353) Capture the same admission service on managed and existing Codex.
- B5.9 — :2475 (base :2384) Check before client open and bind each app thread independently.
- B5.10 — :2641 (base :2544) Disable all discovered skills in the role config.
- B5.11 — :3023 (base :2853) Resolve inbound requests by native thread, not shared process.
- B5.12 — :4464 (base :4272) Never incidentally resume a child for a multi-agent-disabled role.
- B5.13 — :4672 (base :4479) Identify role text without changing restart messages.
- B5.14 — :4677 (base :4483) Leave role packet text unchanged.
- B5.15 — :6960 (base :6746) Discard only this managed async item, retract any published partial and clear final-answer tracking before a turn-fenced reply.
- B5.16 — :7092 (base :6848) Deny the native approval before interactive or automatic handling.
- B5.17 — :7177 (base :6931) Deny the native approval before interactive or automatic handling.
- B5.18 — :7252 (base :7004) Deny the native approval before interactive or automatic handling.
- B5.19 — :7316 (base :7066) Deny the native approval before interactive or automatic handling.
- B5.20 — :7425 (base :7173) Deny the native approval before interactive or automatic handling.
- B5.21 — :7501 (base :7247) Deny the native approval before interactive or automatic handling.
- B5.22 — :7572 (base :7316) Answer each native question ID without UI.
- B5.23 — :8914 (base :8642) Recheck internal and capacity-retry turns.
- B5.24 — :8953 (base :8674) Constrain internal MCP-triggered reload.
- B5.25 — :8963 (base :8682) Apply checked permissions to each native turn.
- B5.26 — :9359 (base :9074) Recheck before even the first incidental request.
- B5.27 — :9367 (base :9079) Disable skills for on-demand loads.
- B5.28 — :9370 (base :9080) Use checked on-demand config.
- B5.29 — :9375 (base :9084) Constrain MCP on-demand load.
- B5.30 — :9386 (base :9093) Finish the incidental admission scope.
- B5.31 — :9491 (base :9195) Expose the guard for live manager paths.
- B5.32 — :9551 (base :9254) Guard ensure before initialization and config discovery.
- B5.33 — :9567 (base :9267) Apply checked start permissions.
- B5.34 — :9619 (base :9313) Check both requested and owning app threads before resume.
- B5.35 — :9634 (base :9318) Constrain explicit loads.
- B5.36 — :9653 (base :9335) Prevent restart defaults from replacing full access or never.
- B5.37 — :9732 (base :9412) Check compaction turn.
- B5.38 — :9765 (base :9443) Check before injecting history.
- B5.39 — :9817 (base :9490) Check turn ownership before goal dispatch and the normal retirement guard.
- B5.40 — :9878 (base :9535) Keep undelivered handoffs on local admission failure.
- B5.41 — :9884 (base :9549) Check live steering.
- B5.42 — :9914 (base :9577) Omit T3 context on role steer.
- B5.43 — :10711 (base :10370) Check snapshot reads.
- B5.44 — :10747 (base :10404) Admit rollback before inspecting native history.
- B5.45 — :10893 (base :10547) Constrain rollback reload.
- B5.46 — :10940 (base :10592) Refuse tagged sources; validate Codex target before any request.
- B5.47 — :10957 (base :10600) Use only the target file for a native fork.
- B5.48 — :10998 (base :10639) Route fork approval traffic by new native ID.
- B5.111 — :1845 (base :1831) Encode the role server and disable other config-layer servers without overlapping override keys.
- B5.112 — :1974 (base :1891) Keep stock stdio environment overrides on the untagged path.
- B5.113 — :2665 (base :2544) Require all layers. Refuse any project layer by folder and the role server in any other layer or effective config.
- B5.114 — :2812 (base :2643) Track native-session MCP overrides, including disabled role-session servers.
- B5.115 — :6464 (base :6255) Forget overrides on native thread close.
- B5.116 — :8853 (base :8586) Carry override names into native resume.
- B5.117 — :8877 (base :8609) Pin overrides only on successful resume.
- B5.118 — :8896 (base :8627) Clear overrides when the native thread is already unloaded.
- B5.119 — :8910 (base :8640) Accept the current role turn's preflight result.
- B5.120 — :8923 (base :8649) Use checked config on roles; re-read on internal retries.
- B5.121 — :8937 (base :8659) Reload to disable new role-session entries or drop stale overrides.
- B5.122 — :9342 (base :9059) Keep MCP app failures in cause as well as payload.
- B5.123 — :9582 (base :9280) Pin config overrides on successful thread start.
- B5.124 — :9808 (base :9484) Dispatch stock /goal outside the normal turn pipeline.
- B5.125 — :9868 (base :9527) Forward the checked role config to the native start.
- B5.126 — :10007 (base :9669) Clear overrides on archive.
- B5.127 — :10650 (base :10311) Keep MCP sign-in failures in cause as well as payload.
- B5.128 — :10888 (base :10543) Discover overrides for rollback reload using the admitted cwd.
- B5.146 — :5883 (base :5680) Keep managed async deltas out of the user stream.
- B5.147 — :6569 (base :6359) Track managed async items before deltas without treating them as final answers.
- B5.148 — :1594 (base :1582) Track published role partials and deduplicate fixed-reply attempts by item within the turn.
- B5.149 — :7040 (base :6775) Share per-item final-answer cleanup with the stock async question path.
- B5.150 — :7066 (base :6809) Share the same cleanup after normal message completion.
- B5.151 — :4956 (base :4757) Track actual managed partial emissions until completion, not just receipt of a delta.

### `apps/server/src/orchestration-v2/Adapters/ProviderTextDeltaCoalescer.ts`

- B5.152 — :27 (base :26) Expose discard for one turn/item pair with a publication check.
- B5.153 — :66 (base :59) Pass the check to the locked drain.
- B5.154 — :77 (base :68) Silently remove unpublished text; retract a published partial once.
- B5.155 — :166 (base :154) Restrict discard to the requested item without completing its neighbours.

### `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`

- B5.49 — :1 (base :1) Bind role launch and projection.
- B5.50 — :2030 (base :2027) Distinguish role boot and MCP registration timeouts in warnings and refusals.
- B5.51 — :2086 (base :2066) Refuse failed registration before sending a prompt.
- B5.52 — :2740 (base :2714) Accept a checked role session.
- B5.53 — :2777 (base :2749) Build closed role options, exact prompt, mandatory hook and sole MCP.
- B5.54 — :6146 (base :6058) Bind a live SDK process to its role thread.
- B5.55 — :6672 (base :6582) Use the instance above userdata/attachments for path protection.
- B5.56 — :6929 (base :6832) Admit before opening Claude.
- B5.57 — :7008 (base :6907) Do not resolve local permission defaults for roles.
- B5.58 — :14972 (base :14864) No local catalog routing for role continuations.
- B5.59 — :15036 (base :14925) Revalidate before selecting or reusing the live process.
- B5.60 — :15058 (base :14945) Exclude T3 defaults from live role identity.
- B5.61 — :15088 (base :14964) Do not transfer live role settings across app threads.
- B5.62 — :15164 (base :15034) Skip launch-argument settings.
- B5.63 — :15176 (base :15043) Skip local route overrides.
- B5.64 — :15231 (base :15095) Never fall back to interactive permission defaults.
- B5.65 — :15259 (base :15122) Do not reread local routing on process replacement.
- B5.66 — :15271 (base :15131) Suppress file appends and forced search.
- B5.67 — :15328 (base :15185) Supply the admitted launch to the query builder.
- B5.68 — :15439 (base :15294) Remember query ownership.
- B5.69 — :15646 (base :15499) Recheck live, new and resumed turns.
- B5.70 — :15744 (base :15590) Skip skill expansion for roles.
- B5.71 — :15761 (base :15605) Do not change the role packet.
- B5.72 — :15818 (base :15658) Skip background skill discovery.
- B5.73 — :15830 (base :15667) Do not load local settings for compaction.
- B5.74 — :16206 (base :16040) Keep undelivered handoffs on local admission failure.
- B5.75 — :16372 (base :16204) Recheck steer.
- B5.76 — :16401 (base :16226) Suppress steer skill expansion.
- B5.77 — :16450 (base :16274) Preserve steer text.
- B5.78 — :16649 (base :16469) Check cached manager paths.
- B5.79 — :16721 (base :16539) Admit before allocating the native session.
- B5.80 — :16755 (base :16571) Check both requested and owning app threads before transcript resume.
- B5.81 — :17251 (base :17058) Check rollback context.
- B5.82 — :17341 (base :17146) Refuse tagged sources; validate Claude target before calling the SDK.
- B5.129 — :15768 (base :15609) Omit MCP app context on managed Claude starts.
- B5.130 — :16472 (base :16293) Omit MCP app context on managed Claude steers.

### `apps/server/src/orchestration-v2/ProviderSessionManager.ts`

- B5.83 — :5 (base :5) Use adapter-bound live admission.
- B5.84 — :578 (base :576) Take the actual provider driver.
- B5.85 — :603 (base :600) Filter foreign registrations before expanding environment values.
- B5.86 — :784 (base :778) Share the adapter lookup with capability collection.
- B5.87 — :790 (base :782) Scope role filtering to Claude and Codex only.
- B5.88 — :797 (base :788) Reuse the selected adapter.
- B5.89 — :2907 (base :2896) Recheck cached loads even when resume is skipped.
- B5.90 — :3573 (base :3548) Check live open on the actual thread.

### `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`

- B5.91 — :3 (base :3) Identify managed targets at the run boundary.
- B5.92 — :958 (base :956) Refuse tagged sources on native and portable forks before opening Claude or Codex.
- B5.93 — :1516 (base :1490) Omit the sender note for roles; omit delivery framing only for managed Claude and Codex.
- B5.131 — :2344 (base :2313) Budget a resumed thread with its delivery framing policy.
- B5.132 — :2361 (base :2328) Apply the same policy when checking a fresh thread.
- B5.133 — :2766 (base :2731) Apply the policy to delivery, including retry history.
- B5.134 — :2827 (base :2784) Mark the current packet with role and kind only after managed Claude inline history.
- B5.156 — :2801 (base :2765) Keep restart notes as a preface to managed Claude inline history; other delivery orders are unchanged.

### `apps/server/src/orchestration-v2/ContextHandoffDelivery.ts`

- B5.135 — :29 (base :29) Keep the inline separator without the generated label.
- B5.136 — :43 (base :35) Receive the destination's framing policy.
- B5.137 — :65 (base :56) Omit both full and abbreviated strategy and coverage headers.
- B5.138 — :90 (base :77) Keep literal history text for these destinations.
- B5.139 — :94 (base :78–90) Retain summary-only content and select history without guidance.
- B5.140 — :161 (base :143) Do not inject an empty native item list.

### `packages/orchestration-bridge/src/servers.ts`

- B5.94 — :3 (base :3) Expose bridge admission on the existing server subpath.
- B5.95 — :108 (base :103) Restrict already entitled servers on managed Claude and Codex threads.

### `apps/server/src/orchestration-v2/ContextHandoffService.ts`

- B5.96 — :1 (base :1) Use retained destination projection.
- B5.97 — :379 (base :376) Resolve destination tags once per handoff.
- B5.98 — :433 (base :408) Check legacy import destination.
- B5.99 — :442 (base :410) Render legacy import for its destination.
- B5.100 — :511 (base :478) Check fork delta destination.
- B5.101 — :520 (base :480) Render fork delta for its destination.
- B5.102 — :595 (base :554) Check portable and recovery history destination.
- B5.103 — :605 (base :557) Render portable and recovery history for its destination.
- B5.104 — :694 (base :645) Share the projection layer with orchestration.

### `packages/provider-core/src/server/handoffBudget.ts`

- B5.105 — :155 (base :155) Accept destination status independently of the source item.
- B5.106 — :161 (base :159) Preserve actual message text and provenance.
- B5.141 — :210 (base :207) Do not manufacture a user item for an absent context.
- B5.142 — :231 (base :225) Begin unframed inline history with its first item.
- B5.143 — :255 (base :245) Accept the delivery framing policy in history selection.
- B5.144 — :289 (base :278) Omit selection and recovery instructions from output and byte reservations.
- B5.145 — :301 (base :287) Count the historical item without assuming a leading context item.

### `apps/server/src/orchestration-v2/ProviderTurnControlService.ts`

- B5.107 — :1 (base :1) Read managed destination status.
- B5.108 — :453 (base :451) Select the steer destination, not the sender.
- B5.109 — :475 (base :467) Omit the sender note only for roles.

### `apps/server/src/orchestration-v2/testkit/ProviderReplayHarness.ts`

- B5.110 — :438 (base :438–440) Supply the replay projection, including its wrapper, and ID allocator to the handoff service.

### Earlier marker moves (base → current)

- `apps/server/src/orchestration-v2/ProviderSessionManager.ts`: 516 → 518, 530 → 532, 586 → 589, 625 → 631, 632 → 638.
- `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`: 438 → 440, 947 → 949, 1314 → 1340, 1473 → 1499, 1987 → 2017, 2004 → 2034, 2348 → 2382, 2884 → 2933.
