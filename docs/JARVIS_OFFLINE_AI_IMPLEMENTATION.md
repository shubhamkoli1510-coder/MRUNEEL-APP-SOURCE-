# JARVIS Offline AI implementation plan

## Goal
Make JARVIS useful with the phone fully offline. Keep the existing Android application ID
`com.mruneel.assistant.bluejarvis` so future builds can upgrade the installed app.

## Verified baseline (2026-12-02)
- JARVIS branding and Jarvis wake-word aliases exist; legacy MRUNEEL wake aliases remain.
- `src/utils/offlineEngine.ts` provides deterministic offline intents and a limited local
  knowledge/conversation fallback.
- The current offline fallback is **not** a generative language model.
- No bundled GGUF model, llama.cpp native library, model installer, or on-device inference
  bridge was found in the inspected Android project files.
- The Android project uses Capacitor 8, Java 21, Kotlin 2.2.20 and compile SDK 36.
- Device target discussed: Samsung Galaxy A15, 8 GB RAM, with up to 20 GB storage allocated.
  Exact SoC / free RAM must be confirmed on-device before choosing a model.

## Target architecture
1. **Local inference runtime:** llama.cpp Android JNI integration with a Capacitor plugin.
   Keep inference on-device; do not route offline prompts to Render, Gemini or OpenAI.
2. **Model storage:** app-private or user-selected local model directory. Store model weights
   separately from the APK so the APK remains reasonably small. Verify file size and SHA-256
   before loading; never silently download a model.
3. **Model profile:** benchmark a 3B–4B instruction model in GGUF Q4 quantization first.
   Candidate families include Qwen and Gemma; final choice requires checking current model
   licence, Marathi/Hindi quality, exact quantized file size, tokenizer compatibility, and
   performance on this phone.
4. **Memory budget:** reserve RAM for Android, WebView, audio and app UI. Do not assume all
   8 GB is available to the model. Start with conservative context length and CPU inference;
   enable acceleration only after device-specific validation.
5. **Offline router:** local deterministic commands first (alarms, math, notes, device intents),
   then local LLM for general questions, then an honest unavailable message. Cloud is optional
   only when a network is available and the user has explicitly enabled it.
6. **Voice:** local speech recognition and local text-to-speech must be evaluated separately;
   model inference alone does not make voice recognition offline.
7. **Device actions:** use explicit native allowlists and Android permissions. Ask for user
   confirmation before consequential actions. Never claim an action succeeded until Android
   confirms it.
8. **Safety and privacy:** model runs without network access in offline mode; keep local memory
   user-controlled; never expose keys or private notes to prompts by default.

## Delivery gates
- Gate A: JNI/runtime compiles in Android CI and has unit/instrumentation coverage.
- Gate B: a legally obtained model file is present and passes checksum/metadata validation.
- Gate C: on-device smoke test loads the model and generates a response with airplane mode on.
- Gate D: benchmark cold start, tokens/second, peak RAM, thermal behaviour and battery drain.
- Gate E: verify Marathi, Hindi and English prompts and fallback behaviour.
- Gate F: produce signed APK only after CI passes; install and test on the target phone before
  calling it complete.

## Current status
The offline deterministic fallback and truthfulness tests are committed. The true local LLM
runtime, model weights, local speech stack, and target-phone validation remain pending. Do not
describe JARVIS as a full offline LLM until Gates A–E pass.
