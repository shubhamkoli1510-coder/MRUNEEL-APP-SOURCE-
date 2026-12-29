# JARVIS Unified Core Architecture

## Product objective

Build one Android-first personal AI agent named **JARVIS**. The fictional Iron Man implementation is not available to copy; this project implements the same broad interaction pattern with real, testable software capabilities.

JARVIS is the product identity and orchestration layer. Gemini, OpenAI, and any future local model are interchangeable reasoning providers—not separate assistant identities.

## Runtime flow

Every user request should move through one observable pipeline:

1. **Observe** — receive text, voice transcript, user-triggered camera input, or permitted device telemetry.
2. **Understand** — normalize language and classify intent.
3. **Recall** — retrieve only relevant memory allowed by the memory policy.
4. **Reason** — use the selected provider or deterministic local logic; treat model output as untrusted input.
5. **Plan** — produce a bounded, typed plan with explicit tool identifiers and validated arguments.
6. **Authorize** — check risk, permissions, user identity, and per-action approval.
7. **Execute** — call only a registered adapter; never let a model call arbitrary functions, URLs, shell commands, or Android APIs.
8. **Verify** — report success only from a confirmed adapter result; stop dependent steps after failure.
9. **Remember** — persist only useful, policy-eligible information with the required consent.

## Core modules and ownership

| Module | Responsibility | Current foundation |
|---|---|---|
| Core Orchestrator | Owns the request lifecycle and hands off between modules | `agentKernel.ts`, `brainRouter.ts`, `taskPlanner.ts` |
| Reasoning / Provider Router | Chooses Gemini, OpenAI, or a local provider without changing JARVIS identity | Provider selection branch and server chat route |
| Memory Engine | Consent-aware local/cloud memory retrieval and writes | `memoryStore.ts`, `memoryPolicy.ts`, `memoryCommands.ts` |
| Tool Registry | Declares capability, risk, availability, and approval policy | `toolsRegistry.ts` |
| Action Executor | Runs registered tools in bounded sequence and stops on failure | `autonomousAgent.ts`, `taskExecutor.ts` |
| Android Bridge | Exposes narrow native capabilities through allowlisted adapters | `androidDeviceAdapterNative.ts`, native plugins |
| Voice | Wake word, command capture, speech output, lifecycle control | Native wake-word service and speech service |
| Vision | User-triggered camera analysis and OCR-oriented workflows | Camera scanner and vision API |
| Learning / Self-improvement | Diagnoses and proposes changes; validates in an isolated sandbox only after approval | Self-improvement engine branch |
| Security | Authentication, authorization, approval challenges, audit, secret boundaries | Existing policy and approval modules |

## Non-negotiable safety boundaries

- A plan is not an action. The UI and API must distinguish proposed, awaiting approval, executing, completed, failed, and unavailable.
- Model-generated tool names and arguments are untrusted. Validate them against a fixed registry and each tool's input contract.
- Never execute a tool that is not registered and enabled.
- Medium/high-risk actions require explicit, scoped, single-use approval. Approval for one action does not authorize later actions.
- Messaging, calling, purchases, payments, publishing, sharing, deletion, permission changes, code application, production merges, and deployments require explicit final approval.
- No arbitrary shell, filesystem, browser, or Android-intent execution from model output.
- Stop a multi-step chain after a failed or ambiguous step. Verify each result before proceeding.
- Memory reads and writes follow sensitivity classification and consent. Never store credentials or secrets.
- Camera and microphone use must be visible and permission-controlled. Do not retain captured media by default.
- Self-improvement may propose and validate isolated changes; it must not self-approve, self-apply, merge, deploy, or release.

## Current engineering assessment

The repository already contains substantial partial foundations for routing, planning, memory policy, Android adapters, voice, camera, and guarded self-improvement. These modules are not yet one fully unified, end-to-end agent runtime.

In particular:
- `runAgentTurn` currently provides a safe routing/planning handoff and explicitly does not execute tools.
- `JarvisAgent` can plan and execute registered tools with per-tool approval, but it is a separate abstraction that must be integrated carefully with the app's deterministic intent and approval flow.
- `taskExecutor` intentionally executes only one adapter step; general multi-step execution needs a durable execution state, cancellation, dependency handling, and result verification.
- Registry metadata and runtime adapter registration/availability must have one source of truth.
- Provider output must never be treated as proof that a device or external action occurred.
- Supabase configuration and schema security must be completed and verified before enabling cloud memory in production.

## Delivery sequence

### Phase 1 — Unified orchestration contract
- Define a single typed request/result lifecycle shared by UI and backend.
- Connect intent routing, memory context, provider planning, tool registry, approval, execution, and verification through that contract.
- Add strict per-tool argument validation and bounded plan validation.
- Add tests for unknown tools, malformed arguments, replayed approvals, disabled tools, failed steps, cancellation, and false success claims.

### Phase 2 — Reliable everyday Android agent
- Verify alarms, reminders, notes, flashlight, volume, app launch, battery/network telemetry, and camera flows on the target Samsung device.
- Make native permission state and actual adapter results authoritative.
- Fix Marathi/Hindi/English speech capture and recovery using device-level tests.

### Phase 3 — Persistent contextual memory
- Keep local memory usable without network.
- Enable cloud sync only after authentication, RLS, table grants, default privileges, and privacy tests are reviewed.
- Support user-visible inspect, edit, export, and delete controls.

### Phase 4 — Multimodal perception and planning
- Add user-triggered OCR, object/scene understanding, and camera context.
- Add bounded multi-step planning with progress, cancellation, and recovery.

### Phase 5 — Guarded learning and release
- Keep self-improvement proposal-only until authenticated, single-use approval and sandbox isolation are proven end-to-end.
- Require clean core tests, TypeScript checks, Android release build, signing verification, and device installation validation before calling a release ready.

## Definition of done

A capability is **implemented** only when its adapter is connected, permissions are correct, automated tests pass, real-device behavior is verified where applicable, and the result is truthfully surfaced to the user. A UI label, registry entry, model response, or successful compile alone is not proof of a working capability.


## Self-improvement engine — guarded autonomy

JARVIS has a dedicated self-improvement engine in `src/core/selfImprovementEngine.ts` and a composition boundary in `src/core/selfImprovementRuntime.ts`.

### Improvement cycle

1. Collect bounded, evidence-backed findings from trusted diagnostics; reject malformed findings and protected source paths.
2. Read an immutable source snapshot pinned to a 40-character commit SHA. Never send secrets, credentials, environment files, signing material, or protected paths to a proposer.
3. Ask the configured specialist model for a reviewable patch proposal. JARVIS owns the workflow and final decision; model output is untrusted data.
4. Validate the unified diff structurally against the exact source snapshot. Retry a bounded number of revisions; reject malformed or out-of-scope diffs.
5. Bind sandbox validation to a SHA-256 plan hash. The sandbox validator must independently reconstruct the exact plan, deny network egress during tests, confirm cleanup, and return the same plan hash.
6. A passing sandbox result moves the proposal to `awaiting_approval`; it does not apply code, commit, merge, deploy, or release.
7. Any later code application must be a separate, explicit, auditable approval and must remain reviewable and reversible. Production/security/permission/signing changes always require human approval.

### Current implementation boundary

- The engine and runtime composition point are added and covered by focused tests.
- The runtime fails closed until trusted diagnostics, immutable source reader, proposer, and sandbox validator adapters are configured.
- The engine itself never writes repository files or changes the running app. It prepares proposals and validates only after exact sandbox-plan approval.
- This PR does not claim the app has a fully autonomous self-modifying loop yet. Server/UI adapter wiring, durable run state, sandbox billing consent, and end-to-end real Render validation remain follow-up work.
- Self-improvement cannot change or disable its own approval policy, security controls, credentials, or release gates.
