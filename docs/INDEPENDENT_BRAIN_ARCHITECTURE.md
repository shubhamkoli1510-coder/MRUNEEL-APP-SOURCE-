# MRUNEEL Independent Brain — Architecture and Delivery Plan

## Product decision

MRUNEEL must remain useful without depending on ChatGPT, Gemini, or another hosted AI provider. Hosted providers are optional external consultants, not the product's primary brain.

This document defines the implementation contract. It does not claim that a local generative model is already installed or running.

## Current repository audit

The app already contains:
- `decisionEngine.ts`: intent and risk classification.
- `brainRouter.ts`: routes requests to capability descriptors.
- `agentKernel.ts` and `agentRuntime.ts`: planning, consent checks, and limited adapter handoffs.
- `toolsRegistry.ts`: capability metadata.
- `memoryStore.ts` and local memory utilities: local memory foundations.
- `offlineEngine.ts`: deterministic local commands, math, and selected knowledge.
- `server.ts`: Gemini primary with OpenAI fallback for online chat.

Important gap: the online chat path in `src/App.tsx` still calls the Render Gemini endpoint directly. The existing local engine is rule-based/deterministic; it is not a local generative language model. The current server-side Gemini/OpenAI path is not an independent local brain.

## Target architecture

1. **Local inference first** — an on-device open-weight language model runs inside the Android app. It must answer ordinary conversation and reasoning requests with the network disabled.
2. **Local cognition layer** — the existing Decision Engine, Agent Kernel, planner, memory retrieval, knowledge index, and tool registry surround the model. The model proposes tool calls; deterministic policy code validates them.
3. **Persistent user-controlled memory** — local memory is the default. Cloud sync is optional, explicit, and never required for the assistant to function.
4. **Optional remote consultation** — Gemini/OpenAI may be used only when enabled by the user or when a clearly disclosed request needs remote capability. Failure of a remote provider must not disable local chat or local device commands.
5. **Bounded learning** — new knowledge is added through approved documents, retrieval indexing, and explicit memory. Model-weight training/fine-tuning is a separate, resource-intensive release process; chat history does not silently retrain the model.
6. **Safe tools** — no model-generated tool call executes directly. Validate schema, permissions, risk, user confirmation, and actual native success result.

## Android runtime choice

Evaluate **Google LiteRT-LM Kotlin API** as the first Android-native inference adapter. Its official Android API supports local model files, streaming responses, tool calling, and CPU/GPU/NPU backends. Keep the inference adapter behind a Kotlin/Capacitor plugin so the React UI does not depend on the runtime.

Keep **llama.cpp Android** as a fallback evaluation path for GGUF model compatibility. Do not embed a large model in the initial APK. Download a selected, license-checked model to app-private storage after explicit user choice, verify its checksum, show required storage/RAM, and allow deletion/replacement.

Official references:
- https://developers.google.com/edge/litert-lm/android
- https://developers.google.com/edge/litert-lm/overview
- https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md

## Device-fit and release gates

The target device is a Galaxy A15 with 8 GB RAM. Do not assume a model will fit or perform well based only on parameter count. Benchmark candidate small models on the actual phone:
- cold-start and warm-start load time;
- peak memory and Android process stability;
- tokens/second and first-token latency;
- Marathi, Hindi, and English quality;
- long-context degradation;
- battery and thermal behavior;
- CPU-only behavior if GPU/NPU backend is unavailable.

Start with a small 0.5B–1.5B class candidate and compare a larger candidate only if device measurements support it. Final model selection must follow benchmarks and its license, not marketing claims.

## Delivery phases

### Phase 1 — provider boundary and truthfulness
- Define a provider-neutral chat contract: `local`, `remote`, and `offline-rules`.
- Make provider availability explicit and observable.
- Ensure app chat no longer assumes Gemini is the only intelligence path.
- Keep remote fallback opt-in and never block local deterministic actions on network.
- Add tests for offline-first behavior, provider failure, timeout, and no false success claims.

### Phase 2 — Android local inference adapter
- Add a native Kotlin plugin around LiteRT-LM.
- Add model download/import, checksum verification, app-private storage, progress, cancellation, and delete controls.
- Stream tokens to the UI without blocking the main thread.
- Add memory-aware model loading and unload behavior.

### Phase 3 — local knowledge and memory
- Index approved local help/documentation into a retrieval store.
- Retrieve relevant user-approved memories locally.
- Add source/provenance and delete controls.
- Do not treat arbitrary model output as verified knowledge.

### Phase 4 — agent and device tools
- Connect model tool proposals to the existing registry and runtime.
- Validate all tool arguments and enforce the existing approval policy.
- Execute only through native adapters and report success only after native confirmation.

### Phase 5 — phone validation and release
- Run offline airplane-mode tests on the target Galaxy A15.
- Benchmark RAM, latency, thermals, and battery.
- Run regression tests for voice, permissions, local memory, and device actions.
- Ship one signed APK only after all required gates pass.

## Non-goals and honest limits

- Do not copy ChatGPT or Gemini model weights or claim to transfer their brains.
- Do not claim that retrieval or memory is the same as training a model.
- Do not silently upload chats or personal data for training.
- Do not grant unrestricted Android control, root access, or unattended high-risk actions.
- Do not label the local brain complete until an on-device model has been loaded and tested offline on the actual target phone.

## Acceptance criteria

MRUNEEL is considered independent for its core assistant experience only when:
1. Local generative chat works with airplane mode enabled.
2. No ChatGPT/Gemini/Render credential is needed for that local chat.
3. Local memory and approved knowledge retrieval work offline.
4. A remote provider can be disabled without breaking local chat or deterministic device commands.
5. The selected model passes the target-phone performance and stability gates.
6. Every device/tool action still passes native permission and approval checks.
