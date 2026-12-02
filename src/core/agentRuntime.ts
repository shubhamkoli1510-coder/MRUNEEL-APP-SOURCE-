import { runAgentTurn, type AgentTurnInput } from "./agentKernel";
import { executePlanStep, type TaskAdapter, type ExecutePlanResult } from "./taskExecutor";

export type AgentRuntimeStatus =
  | "clarify"
  | "approval_required"
  | "adapter_unavailable"
  | "provider_handoff"
  | "coding_review_handoff"
  | "completed"
  | "failed";

export interface AgentRuntimeInput extends AgentTurnInput {
  adapter?: TaskAdapter;
  approved?: boolean;
}

export interface AgentRuntimeResult {
  status: AgentRuntimeStatus;
  turn: ReturnType<typeof runAgentTurn>;
  execution: ExecutePlanResult | null;
  summary: string;
}

/**
 * Single safe coordination point for intent -> plan -> capability check -> one approved action.
 * It never treats a plan as execution, never runs a disabled registry tool, and never
 * auto-applies generated code. Provider and coding workflows receive explicit handoffs.
 */
export async function runAgentRuntime(input: AgentRuntimeInput): Promise<AgentRuntimeResult> {
  const turn = runAgentTurn(input);

  if (turn.mode === "clarify") {
    return { status: "clarify", turn, execution: null, summary: turn.userMessage };
  }
  // Coding requests only open the proposal/review UI; this is not approval to apply a patch.
  if (turn.route.selectedToolId === "coding_lab") {
    return { status: "coding_review_handoff", turn, execution: null,
      summary: "Coding request is routed to the reviewable coding workflow. No repository files were changed." };
  }

  if (turn.mode === "approval_required" && !input.approved) {
    return { status: "approval_required", turn, execution: null,
      summary: "Explicit approval is required. No adapter was called." };
  }
  if (turn.route.selectedToolId === "conversation" || turn.route.selectedToolId === "research") {
    if (!turn.route.available) {
      return { status: "adapter_unavailable", turn, execution: null,
        summary: "The selected provider capability is unavailable; nothing was executed." };
    }
    return { status: "provider_handoff", turn, execution: null,
      summary: "Request is ready for the configured AI or research provider. This coordinator did not claim a provider response." };
  }

  if (!turn.route.selectedToolId || !turn.route.available) {
    return { status: "adapter_unavailable", turn, execution: null,
      summary: "The required tool is not enabled in the capability registry. No adapter was called." };
  }
  if (!input.adapter || input.adapter.id !== turn.route.selectedToolId) {
    return { status: "adapter_unavailable", turn, execution: null,
      summary: "A matching enabled adapter is not connected. No action was executed." };
  }

  const execution = await executePlanStep({ plan: turn.plan, adapter: input.adapter, approved: input.approved });
  if (execution.status === "completed") {
    return { status: "completed", turn, execution, summary: execution.summary };
  }
  if (execution.status === "failed") {
    return { status: "failed", turn, execution, summary: execution.summary };
  }
  return { status: "adapter_unavailable", turn, execution, summary: execution.summary };
}
