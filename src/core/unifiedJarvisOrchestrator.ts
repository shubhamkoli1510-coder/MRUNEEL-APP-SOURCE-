import { runAgentTurn, type AgentTurnInput, type AgentTurnResult } from "./agentKernel";
import { executePlanStep, type ExecutePlanResult, type TaskAdapter } from "./taskExecutor";

export interface ExplicitActionApproval {
  /** Unique confirmation ID issued by the trusted UI for this single action. */
  confirmationId: string;
  /** Exact request shown to and approved by the user. */
  request: string;
  /** Exact registered adapter/tool ID shown in the approval prompt. */
  toolId: string;
}

export interface UnifiedJarvisInput extends AgentTurnInput {
  /** Execution is opt-in. Planning never executes an adapter by itself. */
  executeRequested?: boolean;
  adapter?: TaskAdapter;
  approval?: ExplicitActionApproval;
}

export interface UnifiedJarvisResult {
  turn: AgentTurnResult;
  execution: ExecutePlanResult | null;
}

/**
 * Joins the existing intent/risk router, task planner, memory retrieval and
 * single-step executor behind one JARVIS entry point.
 *
 * Safety properties:
 * - default is plan-only; executeRequested must be explicitly true;
 * - disabled/unrouted tools cannot be invoked even if an adapter is supplied;
 * - adapter ID must match the router's selected tool;
 * - medium/high-risk execution requires a request- and tool-bound approval;
 * - confirmation IDs are consumed once per orchestrator instance;
 * - only one execute step is run; later steps require a new verified turn.
 *
 * The host UI must issue confirmation IDs only after an explicit user action.
 * Production multi-instance deployments should additionally persist/replay-protect
 * approvals in a durable atomic store before exposing this entry point over HTTP.
 */
export function createUnifiedJarvisOrchestrator() {
  const consumedApprovals = new Set<string>();

  return {
    async run(input: UnifiedJarvisInput): Promise<UnifiedJarvisResult> {
      const turn = runAgentTurn(input);
      if (!input.executeRequested) return { turn, execution: null };

      const adapter = input.adapter;
      const executableStep = turn.plan.steps.find((step) => ["execute", "proposal", "retrieve"].includes(step.id));
      if (!executableStep) {
        return {
          turn,
          execution: {
            status: "blocked",
            executionStarted: false,
            summary: "No executable step exists in this plan; nothing was executed.",
          },
        };
      }

      if (
        !adapter ||
        !turn.route.selectedToolId ||
        !turn.route.available ||
        turn.route.disposition === "tool_disabled" ||
        turn.route.disposition === "no_route" ||
        adapter.id !== turn.route.selectedToolId
      ) {
        return {
          turn,
          execution: {
            status: "adapter_unavailable",
            executionStarted: false,
            stepId: executableStep.id,
            summary: "A matching enabled adapter is not available; nothing was executed.",
          },
        };
      }

      const needsApproval =
        turn.route.requiresApproval ||
        turn.plan.requiresApproval ||
        adapter.risk !== "low";
      let approved = false;

      if (needsApproval) {
        const grant = input.approval;
        const validGrant = Boolean(
          grant &&
          typeof grant.confirmationId === "string" &&
          grant.confirmationId.length >= 16 &&
          grant.confirmationId.length <= 128 &&
          typeof grant.request === "string" &&
          grant.request === turn.request &&
          typeof grant.toolId === "string" &&
          grant.toolId === adapter.id &&
          !consumedApprovals.has(grant.confirmationId),
        );
        if (!validGrant || !grant) {
          return {
            turn,
            execution: {
              status: "blocked",
              executionStarted: false,
              stepId: executableStep.id,
              summary: "Explicit approval for this exact request and adapter is required; nothing was executed.",
            },
          };
        }
        consumedApprovals.add(grant.confirmationId);
        approved = true;
      }

      const execution = await executePlanStep({
        plan: turn.plan,
        stepId: executableStep.id,
        adapter,
        approved,
      });
      return { turn, execution };
    },
  };
}
