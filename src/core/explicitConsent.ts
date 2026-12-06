export type CloudDataCategory = "user_message" | "conversation_history" | "profile" | "personal_memory" | "device_telemetry" | "source_code" | "camera_image";

export interface CloudConsentRequest {
  provider: string;
  purpose: string;
  endpoint: string;
  categories: CloudDataCategory[];
  preview: string;
}

export type ConsentDecision = (request: CloudConsentRequest) => boolean;

/**
 * Per-request consent only. No remembered/blanket grants; denial means the caller
 * must not send the request. This is a UI consent gate, not a substitute for
 * transport security, server authentication, or Android permission enforcement.
 */
export function requestExplicitCloudConsent(
  request: CloudConsentRequest,
  decide: ConsentDecision,
): boolean {
  if (!request.provider.trim() || !request.purpose.trim() || !request.endpoint.trim()) return false;
  if (!request.categories.length) return false;
  return decide({ ...request, categories: [...new Set(request.categories)] });
}

export function formatCloudConsentPrompt(request: CloudConsentRequest): string {
  const labels: Record<CloudDataCategory, string> = {
    user_message: "तुझा सध्याचा प्रश्न",
    conversation_history: "अलीकडील संभाषण",
    profile: "भाषा/प्रोफाइल सेटिंग्ज",
    personal_memory: "तू Cloud memory मंजूर केली असल्यास निवडलेली वैयक्तिक memory",
    device_telemetry: "उपलब्ध battery/network माहिती",
    source_code: "निवडलेल्या source files",
    camera_image: "Camera मधील फोटो/चित्र",
  };
  const items = [...new Set(request.categories)].map((category) => `• ${labels[category]}`).join("\n");
  return [
    "MRUNEEL — Cloud पाठवण्यापूर्वी परवानगी",
    `Provider: ${request.provider}`,
    `Purpose: ${request.purpose}`,
    `Endpoint: ${request.endpoint}`,
    "पाठवली जाऊ शकणारी माहिती:",
    items,
    `Preview:\n${request.preview.slice(0, 3500)}${request.preview.length > 3500 ? "\n[Preview truncated]" : ""}`,
    "",
    "फक्त या एका request साठी परवानगी द्यायची का? नकार दिल्यास काहीही पाठवले जाणार नाही.",
  ].join("\n");
}
