# MRUNEEL Phone-First Hybrid Compute Architecture

## Decision

The Samsung Galaxy A15 remains MRUNEEL's primary device and control center. Compute may be delegated to MRUNEEL-owned infrastructure, but the phone owns the user experience, permissions, local state, and execution of device actions.

This is a target architecture, not a claim that a private GPU server or local model is already deployed.

## Three execution tiers

### Tier 1 — On-device core (always preferred for device work)
- Offline intent parsing, alarms, notes, reminders, app launch and permission-aware device actions.
- Local memory and approved personal preferences.
- A small on-device language model when installed and benchmarked.
- No network requirement for deterministic phone functions.

### Tier 2 — MRUNEEL-owned cloud compute (for heavy reasoning)
- A separately deployable inference service running an open-weight model.
- An OpenAI-compatible HTTP interface is acceptable as a transport protocol; it must point to MRUNEEL-controlled infrastructure, not OpenAI.
- The Android app talks to the MRUNEEL Core API. The Core API authenticates the app, applies rate limits, strips unneeded telemetry, and forwards only the user-approved prompt/context to the inference service.
- The inference service is replaceable independently of the Android app.
- GPU-backed inference is a separate service. The existing Render Free web service is an API host, not a GPU inference machine; do not claim it can run a large language model.

### Tier 3 — Optional external consultants
- Gemini/ChatGPT are disabled as implicit fallbacks in the target design.
- A separate user-visible opt-in is required before sending a prompt to an external provider.
- Consultant failure must never disable Tier 1 or Tier 2.

## Request routing

1. Classify the request locally.
2. Execute safe deterministic phone actions locally through the existing policy and native bridge.
3. Use an installed local model for ordinary chat when available.
4. If the request needs more compute and the MRUNEEL-owned inference service is configured, send it through the Core API.
5. If neither model is available, use deterministic offline help and clearly report the limitation.
6. Never silently send personal memory, camera content, location, contacts, or device telemetry to a remote service. Include only the minimum context required and only with the applicable user consent.

## Cloud inference service contract

The inference service should expose a private HTTPS endpoint with:
- POST /v1/chat/completions (streaming optional in the first iteration)
- model identifier and bounded max_tokens
- request timeout and cancellation
- structured health/readiness endpoint
- per-user or per-device authentication at the Core API boundary
- request-size and rate limits
- no prompt logging by default; operational logs must redact content and credentials

The Core API must not expose the inference service secret to the Android app.

## Deployment constraints

- Keep the existing Render Core API as the public gateway if it remains within free-tier limits.
- Deploy the actual open-weight model on a separately selected GPU-capable host or an owned machine with secure networking.
- Do not choose a GPU vendor or incur cost automatically. Compare free/low-cost availability, model license, region, privacy, uptime and cold-start behavior first.
- If no GPU service is configured, MRUNEEL must continue with local/offline features and report that heavy cloud reasoning is unavailable.
- Do not store model weights in the Android APK. On-device model downloads are explicit, checksum-verified, stored in app-private storage, and removable.

## Security and action boundary

A model may propose an action; it cannot execute Android actions directly. All proposals pass through the existing intent parser, tool registry, risk policy, Android permission checks, and explicit confirmation where required. Calls, messages, purchases, sharing, destructive changes, and sensitive settings require user approval. Report success only after the native Android API confirms it.

## Acceptance gates

- Phone remains usable for core functions with airplane mode enabled.
- The MRUNEEL-owned inference service can be enabled/disabled without changing the Android APK.
- No Gemini/OpenAI key is required for local or MRUNEEL-owned inference.
- External consultants are off unless explicitly enabled.
- Network loss, inference timeout, or GPU service outage returns to local/offline behavior.
- Measure actual latency, concurrency, cost, data retention, and model quality before calling the cloud brain production-ready.

## Current implementation status

- Provider-neutral local/remote/offline boundary exists in `src/core/independentBrain.ts`.
- The Android LiteRT-LM dependency compiles in CI, but no local model is installed or invoked yet.
- The app's current chat path still calls the legacy Gemini endpoint.
- This document describes the next target; routing and deployment changes remain to be implemented and tested.
