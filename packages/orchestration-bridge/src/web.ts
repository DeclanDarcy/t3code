import type { ServerSettings, ThreadToolOverrides } from "@t3tools/contracts";

import { ORCHESTRATION_OWNER_MCP_SERVER } from "./constants.ts";

export const THREAD_VISIBILITY_MENU_LABEL = "Thread visibility";
export const CONNECT_TO_ORCHESTRATION_LABEL = "Connect to Orchestration";

export function hiddenThreadsToggleLabel(hideTaggedThreads: boolean): string {
  return hideTaggedThreads ? "Show hidden threads" : "Hide tagged threads";
}

export function hasOrchestrationOwnerServer(
  mcpServers: ServerSettings["mcpServers"] | undefined,
): boolean {
  return mcpServers !== undefined && Object.hasOwn(mcpServers, ORCHESTRATION_OWNER_MCP_SERVER);
}

export function orchestrationOwnerToolOverrides(): ThreadToolOverrides {
  return { mcpServers: { [ORCHESTRATION_OWNER_MCP_SERVER]: true } };
}
