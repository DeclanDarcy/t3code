import type { OrchestrationV2Actor } from "@t3tools/contracts";

// orchestration-bridge seam
export * as RoleLaunch from "./roleLaunch.ts";

import {
  ORCHESTRATION_MCP_SERVER_PREFIX,
  ORCHESTRATION_OWNER_MCP_SERVER,
  ORCHESTRATION_ROLE_TAG_PREFIX,
  ORCHESTRATION_TAG,
  RESERVED_ORCHESTRATION_ROLES,
} from "./constants.ts";

export interface ThreadServerEntitlementSubject {
  readonly createdBy?: OrchestrationV2Actor | undefined;
  readonly tags?: ReadonlyArray<string> | undefined;
}

export type OrchestrationServerDropReason =
  | "owner_server_requires_user_thread"
  | "owner_server_disallowed_on_managed_thread"
  | "invalid_orchestration_server_name"
  | "reserved_role_server"
  | "role_server_requires_managed_thread"
  | "missing_role_tag"
  | "multiple_role_tags"
  | "role_mismatch";

export type OrchestrationServerEntitlement =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: OrchestrationServerDropReason };

export function evaluateOrchestrationServerEntitlement(
  serverName: string,
  thread: ThreadServerEntitlementSubject,
): OrchestrationServerEntitlement {
  if (!serverName.startsWith(ORCHESTRATION_MCP_SERVER_PREFIX)) {
    return { allowed: true };
  }

  const tags = thread.tags ?? [];
  const isManaged = tags.includes(ORCHESTRATION_TAG);

  // Rule 1: orchestration-owner is only for user-created, unmanaged threads; no role rule can grant it.
  if (serverName === ORCHESTRATION_OWNER_MCP_SERVER) {
    if (thread.createdBy !== "user") {
      return { allowed: false, reason: "owner_server_requires_user_thread" };
    }
    if (isManaged) {
      return { allowed: false, reason: "owner_server_disallowed_on_managed_thread" };
    }
    return { allowed: true };
  }

  // Rule 2: orchestration-<role> requires the orchestration tag and one matching role tag.
  const serverRole = serverName.slice(ORCHESTRATION_MCP_SERVER_PREFIX.length);
  if (serverRole.length === 0) {
    return { allowed: false, reason: "invalid_orchestration_server_name" };
  }
  if (RESERVED_ORCHESTRATION_ROLES.has(serverRole)) {
    return { allowed: false, reason: "reserved_role_server" };
  }
  if (!isManaged) {
    return { allowed: false, reason: "role_server_requires_managed_thread" };
  }
  const roleTags = tags.filter((tag) => tag.startsWith(ORCHESTRATION_ROLE_TAG_PREFIX));
  if (roleTags.length === 0) {
    return { allowed: false, reason: "missing_role_tag" };
  }
  if (roleTags.length > 1) {
    return { allowed: false, reason: "multiple_role_tags" };
  }
  const threadRole = roleTags[0]!.slice(ORCHESTRATION_ROLE_TAG_PREFIX.length);
  if (threadRole.length === 0) {
    return { allowed: false, reason: "missing_role_tag" };
  }
  if (threadRole !== serverRole) {
    return { allowed: false, reason: "role_mismatch" };
  }
  return { allowed: true };
}

export interface DroppedOrchestrationServer<T extends { readonly name: string }> {
  readonly server: T;
  readonly reason: OrchestrationServerDropReason;
}

export function filterOrchestrationMcpServers<T extends { readonly name: string }>(
  servers: ReadonlyArray<T>,
  thread: ThreadServerEntitlementSubject,
): {
  readonly servers: ReadonlyArray<T>;
  readonly dropped: ReadonlyArray<DroppedOrchestrationServer<T>>;
} {
  const kept: Array<T> = [];
  const dropped: Array<DroppedOrchestrationServer<T>> = [];
  for (const server of servers) {
    const decision = evaluateOrchestrationServerEntitlement(server.name, thread);
    if (decision.allowed) {
      kept.push(server);
    } else {
      dropped.push({ server, reason: decision.reason });
    }
  }
  return { servers: kept, dropped };
}

// orchestration-bridge seam
export function roleServers<T extends { readonly name: string }>(
  entitled: readonly T[],
  thread: ThreadServerEntitlementSubject,
  driver: string | undefined,
) {
  if ((driver !== "codex" && driver !== "claudeAgent") || !thread.tags?.includes(ORCHESTRATION_TAG))
    return undefined;
  return entitled.filter((server) => server.name.startsWith(ORCHESTRATION_MCP_SERVER_PREFIX));
}
