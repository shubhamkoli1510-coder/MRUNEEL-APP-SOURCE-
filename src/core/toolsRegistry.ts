export type MRUNEELToolRisk = "low" | "medium" | "high";
export type MRUNEELToolCategory = "conversation" | "research" | "coding" | "device" | "memory";

export interface MRUNEELToolDescriptor {
  id: string;
  category: MRUNEELToolCategory;
  description: string;
  risk: MRUNEELToolRisk;
  requiresApproval: boolean;
  enabled: boolean;
}

/**
 * Capability descriptors only. UI/server adapters are wired at runtime in App and server routes.
 * A tool marked enabled still follows its approval and availability checks.
 */
export const toolRegistry: readonly MRUNEELToolDescriptor[] = Object.freeze([
  { id: "conversation", category: "conversation", description: "Answer and explain using the configured AI provider.", risk: "low", requiresApproval: false, enabled: true },
  { id: "research", category: "research", description: "Search the web using Gemini Google Search grounding and return source links.", risk: "low", requiresApproval: false, enabled: true },
  { id: "coding_lab", category: "coding", description: "Fetch allowlisted repository source and generate reviewable Coding Lab proposals; never edits repository directly.", risk: "medium", requiresApproval: true, enabled: true },
  { id: "device_bridge", category: "device", description: "Request supported allowlisted Android operations through the native adapter; medium-risk actions require explicit per-request approval.", risk: "medium", requiresApproval: true, enabled: true },
  { id: "memory_read", category: "memory", description: "Retrieve user-approved stored context.", risk: "low", requiresApproval: false, enabled: false },
  { id: "memory_write", category: "memory", description: "Save or update persistent user context.", risk: "medium", requiresApproval: true, enabled: false },
  { id: "external_action", category: "device", description: "Actions with external effects such as sending, sharing, purchasing, or calling.", risk: "high", requiresApproval: true, enabled: false },
]);

export function listTools(options: { includeDisabled?: boolean } = {}): MRUNEELToolDescriptor[] {
  return toolRegistry.filter((tool) => options.includeDisabled || tool.enabled).map((tool => ({ ...tool })));
}

export function getTool(id: string): MRUNEELToolDescriptor | undefined {
  const tool = toolRegistry.find((entry) => entry.id === id);
  return tool ? { ...tool } : undefined;
}

export function canRouteToTool(id: string): boolean {
  return toolRegistry.some((tool) => tool.id === id && tool.enabled);
}
