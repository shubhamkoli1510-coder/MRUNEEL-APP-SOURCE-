export type ImprovementArea = "reasoning" | "memory" | "voice" | "offline" | "tools" | "coding" | "reliability" | "latency" | "privacy" | "ux";
export type ImprovementEvidenceKind = "user_feedback" | "test_failure" | "metric" | "observed_gap";

export interface ImprovementEvidence {
  kind: ImprovementEvidenceKind;
  area: ImprovementArea;
  summary: string;
  frequency?: number;
  impact?: number;
  confidence?: number;
  observedAt?: string;
}

export interface ImprovementCandidate {
  id: string;
  area: ImprovementArea;
  title: string;
  task: string;
  rationale: string;
  evidenceIds: string[];
  impact: number;
  confidence: number;
  effort: number;
  risk: number;
  score: number;
  acceptanceCriteria: string[];
  autonomousEligible: boolean;
}

export interface SelfImprovementPlan {
  generatedAt: string;
  evidenceCount: number;
  candidates: ImprovementCandidate[];
  blockedCount: number;
  notes: string[];
}

const MAX_EVIDENCE = 100;
const MAX_CANDIDATES = 3;
const MAX_TEXT = 500;
const areas: ImprovementArea[] = ["reasoning", "memory", "voice", "offline", "tools", "coding", "reliability", "latency", "privacy", "ux"];
const unsafe = /\b(deploy|release|publish|production|prod|merge|push|secret|credential|password|token|api key|\.env|keystore|certificate|delete|erase|wipe|permission|privilege|send|message|call|payment|purchase|transfer|share externally)\b|प्रोडक्शन|डिप्लॉय|रिलीज|पासवर्ड|टोकन|डिलीट|पेमेंट|परवानगी/i;
const clamp = (value: number | undefined, fallback: number) => Number.isFinite(value) ? Math.min(5, Math.max(1, value as number)) : fallback;
const clean = (value: string) => value.trim().replace(/\s+/g, " ").slice(0, MAX_TEXT);
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

function summarizeEvidence(area: ImprovementArea, evidence: ImprovementEvidence[]): string {
  const summaries = [...new Set(evidence.map(e => clean(e.summary)).filter(Boolean))].slice(0, 3);
  return summaries.join("; ");
}

/** Deterministic planner only: evidence is user/system supplied; this module does not invent telemetry or execute code. */
export function buildSelfImprovementPlan(evidence: ImprovementEvidence[], generatedAt = new Date(0).toISOString()): SelfImprovementPlan {
  const bounded = evidence.slice(0, MAX_EVIDENCE).filter(item =>
    areas.includes(item.area) && clean(item.summary).length > 0 && ["user_feedback", "test_failure", "metric", "observed_gap"].includes(item.kind));
  const notes: string[] = [];
  if (evidence.length > MAX_EVIDENCE) notes.push(`Evidence capped at ${MAX_EVIDENCE} records.`);
  if (!bounded.length) return { generatedAt, evidenceCount: 0, candidates: [], blockedCount: 0, notes: ["No valid evidence: do not claim a deficiency or recommend speculative changes."] };

  const grouped = new Map<ImprovementArea, ImprovementEvidence[]>();
  for (const item of bounded) grouped.set(item.area, [...(grouped.get(item.area) ?? []), item]);
  const scored = [...grouped.entries()].map(([area, items]) => {
    const frequency = Math.min(5, Math.max(1, items.reduce((sum, item) => sum + clamp(item.frequency, 1), 0)));
    const impact = Math.max(...items.map(item => clamp(item.impact, 3)));
    const confidence = Math.max(...items.map(item => clamp(item.confidence, 2)));
    const effort = 2;
    const risk = area === "privacy" ? 5 : area === "tools" ? 3 : 1;
    const score = Math.round((impact * 0.35 + frequency * 0.25 + confidence * 0.25 + (6 - effort) * 0.1 + (6 - risk) * 0.05) * 100) / 100;
    const detail = summarizeEvidence(area, items);
    const title = `Improve ${area}: evidence-backed gap`;
    const task = `Investigate and address the ${area} gap supported by: ${detail}. Add focused tests and document limitations; do not change external actions, permissions, secrets, deployment or production behavior.`;
    const autonomousEligible = !unsafe.test(task) && risk <= 2 && items.every(item => item.kind !== "metric" || item.confidence !== undefined);
    return { id: `${area}-${slug(detail)}`, area, title, task, rationale: detail, evidenceIds: items.map((item, index) => `${area}-evidence-${index + 1}`), impact, confidence, effort, risk, score, acceptanceCriteria: ["Add or update targeted tests.", "Run available checks and report exact results.", "Preserve existing behavior outside the scoped fix.", "Keep the change reviewable and reversible."], autonomousEligible };
  }).sort((a, b) => b.score - a.score || a.area.localeCompare(b.area));
  const candidates = scored.slice(0, MAX_CANDIDATES);
  const blockedCount = scored.filter(item => !item.autonomousEligible).length;
  notes.push("Rankings use supplied evidence only; no device telemetry, user data, or test results are fabricated.");
  notes.push("Autonomous eligibility is advisory and does not authorize execution, repository writes, merge, release, or deployment.");
  return { generatedAt, evidenceCount: bounded.length, candidates, blockedCount, notes };
}
