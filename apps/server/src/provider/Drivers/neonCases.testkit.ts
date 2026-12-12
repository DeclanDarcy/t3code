export const profileChecks = [
  "AGENTS.md",
  "GEMINI.md",
  "config/hooks.json",
  "config/plugins",
  "config/plugins.json",
  "config/skills",
  "config/skills.json",
  "antigravity-cli/skills",
];
export const mcpConfig = "config/mcp_config.json";
export const profileCases: Array<[string, string, string]> = [
  ...profileChecks.map((name): [string, string, string] => [name, "foreign", ""]),
  [mcpConfig, '{"mcpServers":{"x":{"disabled":true}}}', " (not empty)"],
  [mcpConfig, '{"mcpServers":{"x":{}}}', " (not empty)"],
  [mcpConfig, '{"mcpServers":{},"other":true}', " (not empty)"],
  [mcpConfig, "{", " (unparseable)"],
];
