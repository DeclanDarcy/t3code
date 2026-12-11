import type { ServerSettings, ThreadToolOverrides } from "@t3tools/contracts";

import { ORCHESTRATION_OWNER_MCP_SERVER } from "./constants.ts";

export function hasOrchestrationOwnerServer(
  mcpServers: ServerSettings["mcpServers"] | undefined,
): boolean {
  return mcpServers !== undefined && Object.hasOwn(mcpServers, ORCHESTRATION_OWNER_MCP_SERVER);
}

export function orchestrationOwnerToolOverrides(): ThreadToolOverrides {
  return { mcpServers: { [ORCHESTRATION_OWNER_MCP_SERVER]: true } };
}
