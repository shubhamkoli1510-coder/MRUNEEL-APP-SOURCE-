import { routeRequest, type BrainRoute } from "./brainRouter";
import { createTaskPlan, type TaskPlan } from "./taskPlanner";
import type { MemoryStore, StoredMemoryRecord } from "./memoryStore";

export type AgentInputSource = "text" | "voice" | "vision";

export interface AgentTurnInput {
  text: string;
  memoryStore?: MemoryStore;
  memoryQuery?: string;
  /** Origin and bounded perception summary passed through the same core turn. */
  source?: AgentInputSource;
  perceptionSummary?: string;
}
export interface AgentTurnResult {
  request: string;
  source: AgentInputSource;
  perceptionSummary: string | null;
  route: BrainRoute;
  plan: TaskPlan;
  relevantMemory: StoredMemoryRecord[];
  mode: "answer" | "research" | "plan" | "approval_required" | "adapter_unavailable" | "clarify";
  userMessage: string;
  executionStarted: false;
}

/**
 * Agent kernel joins intent/risk routing, planning and consent-gated memory retrieval.
 * This foundation deliberately does not invoke device, network, coding or external tools.
 * It returns a truthful handoff for the UI/provider layer.
 */
export function runAgentTurn(input: AgentTurnInput): AgentTurnResult {
  const request = input.text.trim();
  const route = routeRequest(request);
  const plan = createTaskPlan(request);
  const stopWords = new Set(["what", "who", "when", "where", "why", "how", "the", "and", "for", "from", "with", "this", "that", "you", "your", "my", "are", "is", "do", "does", "माझं", "माझी", "माझ्या", "काय", "कसा", "कशी", "कसे", "आहे", "आणि", "मला", "तुला"]);
  const memoryTerms = (input.memoryQuery ?? "").toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const relevantMemory = input.memoryStore && memoryTerms.length
    ? [...new Map(memoryTerms.filter((term) => !stopWords.has(term))
        .flatMap((term) => input.memoryStore!.search(term))
        .filter((item) => item.sensitivity === "ordinary")
        .map((item) => [item.id, item])).values()].slice(0, 5)
    : [];

  let mode: AgentTurnResult["mode"];
  let userMessage: string;
  if (!request || route.disposition === "no_route") {
    mode = "clarify";
    userMessage = "मला नेमकं काय करायचं आहे ते थोडं स्पष्ट सांग.";
  } else if (route.requiresApproval || plan.requiresApproval) {
    mode = "approval_required";
    userMessage = "हे काम करण्यापूर्वी तुझी स्पष्ट परवानगी आवश्यक आहे. आत्ता कोणतीही action execute केलेली नाही.";
  } else if (route.decision.intent === "research" && route.disposition === "route") {
    mode = "research";
    userMessage = "Web research handoff is available. Search results must be fetched and sources shown before claiming current information.";
  } else if (route.decision.intent === "conversation" && route.disposition === "route") {
    mode = "answer";
    userMessage = "सामान्य संवादासाठी तयार. AI उत्तर provider कडे पाठवण्याचा handoff उपलब्ध आहे.";
  } else if (route.disposition === "tool_disabled" || route.disposition === "route") {
    mode = "adapter_unavailable";
    userMessage = "हे काम ओळखलं आहे, पण त्यासाठी प्रत्यक्ष जोडलेला आणि enabled adapter उपलब्ध नाही. कोणतीही action execute केलेली नाही.";
  } else {
    mode = "plan";
    userMessage = "काम समजलं. खाली सुरक्षित execution plan तयार केला आहे; तो अजून execute केलेला नाही.";
  }
  const source = input.source ?? "text";
  const perceptionSummary = typeof input.perceptionSummary === "string"
    ? input.perceptionSummary.trim().slice(0, 4000) || null
    : null;
  return { request, source, perceptionSummary, route, plan, relevantMemory, mode, userMessage, executionStarted: false };
}
