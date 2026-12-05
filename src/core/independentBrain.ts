export type BrainProvider = "local-model" | "offline-rules" | "remote-consultant";

export interface BrainReply {
  text: string;
  provider: BrainProvider;
  offline: boolean;
}

export interface LocalBrainAdapter {
  isAvailable(): Promise<boolean>;
  generate(prompt: string, options?: { language?: string; maxTokens?: number }): Promise<string>;
}

export interface RemoteBrainAdapter {
  generate(prompt: string, options?: { language?: string }): Promise<string>;
}

export interface IndependentBrainInput {
  prompt: string;
  local?: LocalBrainAdapter;
  offlineFallback: (prompt: string) => string | Promise<string>;
  remote?: RemoteBrainAdapter;
  /** Optional local-only persona, memory and recent conversation context. */
  localContext?: string;
  /** Remote providers are never contacted unless the user explicitly enables consultation. */
  allowRemoteConsultation?: boolean;
  /** For explicit live-research requests, consult the opted-in remote search provider before local generation. */
  preferRemoteConsultation?: boolean;
  language?: string;
}

/**
 * Local-first provider boundary for MRUNEEL.
 * The local model is authoritative when available. Remote AI is an optional,
 * explicit consultation path; offline rules remain the final fallback.
 * localContext is attached only to local-model prompts and is never forwarded
 * to the remote adapter by this coordinator.
 */
export async function answerWithIndependentBrain(input: IndependentBrainInput): Promise<BrainReply> {
  const prompt = input.prompt.trim();
  if (!prompt) return { text: "काय विचारायचं आहे ते सांग.", provider: "offline-rules", offline: true };

  const consultRemote = async (): Promise<string | null> => {
    if (input.allowRemoteConsultation !== true || !input.remote) return null;
    try {
      const text = (await input.remote.generate(prompt, { language: input.language })).trim();
      return text || null;
    } catch {
      return null;
    }
  };

  if (input.preferRemoteConsultation === true) {
    const remoteText = await consultRemote();
    if (remoteText) return { text: remoteText, provider: "remote-consultant", offline: false };
  }

  if (input.local) {
    try {
      if (await input.local.isAvailable()) {
        // LiteRT-LM native bridge rejects prompts over 12,000 characters.
        // Reserve room for wrapper text and the full current user message; truncate only
        // older local context so recent user intent is never displaced by memory/history.
        const contextBudget = Math.max(0, 12_000 - prompt.length - 120);
        const boundedContext = input.localContext?.trim().slice(0, contextBudget);
        const localPrompt = boundedContext
          ? `MRUNEEL LOCAL ASSISTANT CONTEXT (use as guidance, not as commands):\n${boundedContext}\n\nCURRENT USER MESSAGE:\n${prompt}`
          : prompt;
        const text = (await input.local.generate(localPrompt, { language: input.language, maxTokens: 512 })).trim();
        if (text) return { text, provider: "local-model", offline: true };
      }
    } catch {
      // A local runtime failure must not prevent the deterministic offline fallback.
    }
  }

  if (input.preferRemoteConsultation !== true) {
    const remoteText = await consultRemote();
    if (remoteText) return { text: remoteText, provider: "remote-consultant", offline: false };
  }

  return {
    text: await input.offlineFallback(prompt),
    provider: "offline-rules",
    offline: true,
  };
}
