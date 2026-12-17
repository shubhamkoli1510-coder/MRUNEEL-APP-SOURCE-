export type CapabilityStatus = "implemented" | "partial" | "planned" | "blocked";

export interface MRUNEELCapability {
  id: string;
  name: string;
  jarvisDomain: string;
  status: CapabilityStatus;
  summary: string;
  nextMilestone: string;
  safetyBoundary: string;
}

/** Capability inventory is descriptive only; status must not be interpreted as live runtime proof. */
export const jarvisParityCapabilities: readonly MRUNEELCapability[] = Object.freeze([
  { id: "brain", name: "AI Brain / Provider Router", jarvisDomain: "Reasoning", status: "partial", summary: "Gemini chat, grounded research route, and intent/risk router are connected; provider fallback remains unverified.", nextMilestone: "Unify provider selection, timeouts, fallback and memory context through the agent kernel.", safetyBoundary: "Provider availability and model output are not proof that an external action occurred." },
  { id: "voice", name: "Voice Interface", jarvisDomain: "Speech", status: "partial", summary: "Android foreground wake-word service and native command capture exist; wake-word service prefers on-device speech recognition when Android reports it available, otherwise the system provider may require network.", nextMilestone: "Verify Marathi offline language-pack availability, relaunch lifecycle, screen-off limits, and speech error recovery on the target Galaxy A15.", safetyBoundary: "Microphone use must be visible, permissioned, and user-controlled." },
  { id: "memory", name: "Contextual Memory", jarvisDomain: "Memory", status: "partial", summary: "Explicit local remember, list, search and targeted forget commands; cloud sharing is opt-in (OFF) and obvious sensitive entries are filtered.", nextMilestone: "Add edit UI, stronger sensitivity screening, and source-aware memory context controls.", safetyBoundary: "No secrets; sensitive memory requires item-specific approval; no silent cloud sync." },
  { id: "tools", name: "Tools / Skills", jarvisDomain: "Actions", status: "partial", summary: "Registry metadata plus connected research, coding proposal, and limited device handlers; registry-to-executor is not fully unified.", nextMilestone: "Centralize runtime availability, schema validation, approval and result verification for each adapter.", safetyBoundary: "Registry entries alone do not execute; disabled tools remain unavailable." },
  { id: "decision", name: "Decision Engine", jarvisDomain: "Planning", status: "partial", summary: "Intent/risk classifier foundation.", nextMilestone: "Use decision output consistently before every action.", safetyBoundary: "High-risk or external actions require explicit confirmation." },
  { id: "device", name: "Android Device Bridge", jarvisDomain: "Device Control", status: "partial", summary: "Native bridge exposes torch, volume, battery/network status, allowlisted system screens, fixed app launcher, Android Clock alarm handoff with user confirmation, and opt-in scheduled reminder notifications with persisted reboot recovery. Native battery/network telemetry refreshes when the app resumes.", nextMilestone: "Verify notification delivery, permission revocation, reboot restore and Samsung battery-management behavior on the target phone; then add recurring reminders only after delivery reliability is measured.", safetyBoundary: "Use Android intents/permissions; no hidden controls, arbitrary packages, or silent permission changes." },
  { id: "vision", name: "Computer Vision", jarvisDomain: "Perception", status: "partial", summary: "Camera scanner and server vision endpoint exist.", nextMilestone: "Add OCR-focused and image-context workflows with user-triggered capture.", safetyBoundary: "Capture only on user request; image data must not be retained by default." },
  { id: "research", name: "Live Research", jarvisDomain: "Knowledge", status: "partial", summary: "Server-side Google Search grounding endpoint is connected to the research-intent chat flow; source links are returned when available.", nextMilestone: "Add freshness metadata, source quality checks, and verify deployment/provider behavior.", safetyBoundary: "Label freshness and cite retrieved sources; do not invent browsing." },
  { id: "coding", name: "Coding Agent / Lab", jarvisDomain: "Engineering", status: "partial", summary: "Coding Lab proposal/review workflow and GitHub-based development exist.", nextMilestone: "Isolated patch creation, test execution, review and explicit release approval.", safetyBoundary: "No direct production deploy, merge, or release without approval." },
  { id: "cloud", name: "24/7 Cloud Core", jarvisDomain: "Infrastructure", status: "partial", summary: "Render API service exists but is on the Free plan, one instance, and an older source branch; continuous 24/7 availability and current-branch endpoints are not verified.", nextMilestone: "Authorize an always-on plan if required, deploy the reviewed server branch, and add uptime/health monitoring, provider fallback verification and persistent state.", safetyBoundary: "Do not imply uptime or monitoring unless verified." },
  { id: "automation", name: "Multi-step Automation", jarvisDomain: "Autonomy", status: "partial", summary: "Deterministic plan scaffolds and a single-step executor are connected for limited device/app-launch flows; general multi-step execution is not available.", nextMilestone: "Add validated adapter contracts, sequential step state, cancellation and rollback-safe handling.", safetyBoundary: "Plan first; approval before medium/high-risk actions; stop on failure." },
  { id: "security", name: "Security / Approval", jarvisDomain: "Safety", status: "partial", summary: "Risk gates and PIN lock UI exist; simulated biometric success was removed, and custom PIN is required before enabling lock.", nextMilestone: "Native biometric challenge, stronger secure PIN storage, and centralized action audit.", safetyBoundary: "Never bypass permissions, authentication, or confirmation gates." },
  { id: "proactive", name: "Proactive Assistance", jarvisDomain: "Anticipation", status: "planned", summary: "No background suggestions or proactive reminders are enabled.", nextMilestone: "Add opt-in scheduled assistance using user-approved reminders only.", safetyBoundary: "No covert monitoring, unsolicited external actions, or inferred sensitive data." },
]);

export function getCapability(id: string): MRUNEELCapability | undefined {
  const item = jarvisParityCapabilities.find((capability) => capability.id === id);
  return item ? { ...item } : undefined;
}

export function listCapabilities(status?: CapabilityStatus): MRUNEELCapability[] {
  return jarvisParityCapabilities.filter((item) => !status || item.status === status).map((item) => ({ ...item }));
}

export function capabilitySummary(): { total: number; implemented: number; partial: number; planned: number; blocked: number } {
  return jarvisParityCapabilities.reduce((summary, item) => {
    summary.total += 1;
    summary[item.status] += 1;
    return summary;
  }, { total: 0, implemented: 0, partial: 0, planned: 0, blocked: 0 });
}
