import { buildSelfImprovementPlan, type ImprovementEvidence, type ImprovementCandidate } from "./selfImprovementEngine";
import { initialCodingLoopState, transitionCodingLoop, isSafeAutonomousCodingTask, type CodingLoopState } from "./autonomousCodingLoop";

export interface SelfImprovementHandoff {
  selected: ImprovementCandidate | null;
  loopState: CodingLoopState;
  reason: string;
}

/** Turns one evidence-backed planner item into a bounded coding-loop task. It never executes tools or writes files. */
export function prepareAutonomousImprovement(evidence: ImprovementEvidence[], generatedAt?: string): SelfImprovementHandoff {
  const plan = buildSelfImprovementPlan(evidence, generatedAt);
  const candidate = plan.candidates.find(item => item.autonomousEligible && isSafeAutonomousCodingTask(item.task));
  if (!candidate) {
    return {
      selected: null,
      loopState: initialCodingLoopState,
      reason: plan.candidates.length
        ? "No candidate passed both planner eligibility and coding-loop safety checks."
        : "No evidence-backed candidate available; no task started.",
    };
  }
  const loopState = transitionCodingLoop(initialCodingLoopState, {
    type: "start",
    task: candidate.task,
    autonomousMode: true,
  });
  if (loopState.stage !== "planning") {
    return { selected: null, loopState, reason: "Coding loop rejected the candidate; fail closed." };
  }
  return {
    selected: candidate,
    loopState,
    reason: "One bounded evidence-backed task is queued for the coding loop. No code has been generated, executed, written, or tested.",
  };
}
