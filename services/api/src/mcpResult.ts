/**
 * What every MCP tool answers with, and how it refuses careless arguments: kept apart from the tools themselves so the
 * village's tools (mcpVillage.ts) and the rest (mcpTools.ts) share them without importing each other.
 */

export class ToolArgsError extends Error {}

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export const text = (t: string, data?: Record<string, unknown>, isError = false): ToolResult => ({
  content: [{ type: "text", text: t }],
  ...(data ? { structuredContent: data } : {}),
  ...(isError ? { isError: true } : {}),
});
export const only = (args: Record<string, unknown>, allowed: readonly string[]) => {
  const extra = Object.keys(args).filter((k) => !allowed.includes(k));
  if (extra.length) throw new ToolArgsError(`unknown argument ${extra[0]}; this tool takes ${allowed.join(", ")}`);
};
