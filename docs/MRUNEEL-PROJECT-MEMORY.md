# MRUNEEL Project Memory & Decision Log

Updated: 2026-11-29 (IST)

This is the durable project record for important user goals, decisions, implementation checkpoints, and verification status. It is a concise log—not a verbatim transcript of every chat message.

## User's overarching goal
Build MRUNEEL into a friendly, voice-first JARVIS-style Android assistant that can help the user in natural Marathi/Kolhapuri Marathi, Hindi, and English, and evolve through controlled self-development. The user is a beginner and prefers short, direct explanations and fast progress, with exact verification and honest reporting.

## Explicit self-development request (2026-11-29)
The user clarified: MRUNEEL should code for itself, change/improve its own code, and develop itself. Desired capabilities:
- inspect its source and identify defects/improvements;
- propose and implement improvements/features in its coding workspace;
- run tests, inspect failures, iterate/fix;
- improve assistant logic, memory, decision-making and coding workflows;
- maintain a change record, backup and rollback plan;
- validate in isolated/staged environment before any live version change.

## Autonomy and safety decisions
- Low-risk coding, tests, fixes, and sandbox work can proceed without asking repeatedly.
- Approval remains required for merging, deployment, release/APK publishing, production/live replacement, sensitive permission/security changes, secrets, destructive operations, or external actions.
- Never bypass or weaken safety, approval, permission, sandbox, or secret-handling protections.
- No claim of live self-modification until it is implemented, tested, and verified. A proposal or branch is not the installed APK.
- Backups, tests, staging, and rollback are mandatory for self-improvement proposals.

## Current GitHub checkpoint
Repository: `shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-`

### PR #56 — autonomous coding permission groundwork
Branch: `feature/mruneel-autonomous-coding-permission-phase1`
Safe autonomous coding loop is bounded (max revisions and validation attempts) and excludes deployment/release/production, secrets, destructive operations, permission changes, and external actions. CodingLab still creates proposals and has no shell execution, actual repository mutation, commit/push/merge/deploy or live self-update capability.

### PR #57 — staged self-development policy
Branch: `feature/mruneel-self-development-policy-phase1`
Base: PR #56 branch
Status: OPEN, DRAFT, not merged.
Head commit: `677c2d6c025c08b4155f009c5135f8322d911bc9`
CI Run #368: SUCCESS (Core Verification).
PR: https://github.com/shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-/pull/57
Run: https://github.com/shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-/actions/runs/46184916932

Files/features added in PR #57:
- `src/core/selfDevelopmentPolicy.ts`: allow staged self-development in a narrow allowlist; require human approval outside it; deny safety/permission/security/production/deploy/secrets-related tasks or restricted paths; require backup/tests/staging/rollback; never auto-apply to live runtime.
- `src/core/selfDevelopmentPolicy.test.ts`: tests for policy boundaries.
- `package.json`: test script integrated into `npm test`.
- Core Verification workflow branch trigger added.

CI run #368 verified successfully. PR #57 remains a draft and is not merged; no new APK or live self-updating assistant has been produced.

## Next engineering steps
1. Continue building a safe sandbox execution path (actual isolated code-writing/testing) and ensure deadline/cleanup/termination controls are verified.
2. Wire the staged self-development policy into the autonomous coding executor, not just proposal logic.
3. Create a sandbox-only workspace with file allowlist, backup snapshots, bounded patch sizes, test/build commands allowlisted, resource/time limits, audit logs, and rollback.
4. Verify sandbox implementation using CI tests; keep live apply, merge, release and deployment approval-gated.
5. Only claim capability when evidence shows it working end-to-end.

## Conversation continuity
When the user says “save everything”, record the important goals, explicit decisions, work checkpoints, verification outcomes, and next steps here, updating this document on future project PR branches. ChatGPT cannot promise to archive every message word-for-word; this file preserves the project-relevant record.

## New checkpoint — 2026-11-29 continuation

- CI run #369 for PR #57 / self-development policy passed (core tests, type-check, web build).
- PR #58 branch: `feature/mruneel-self-development-sandbox-plan-phase1`, stacked on PR #57.
- PR #58: https://github.com/shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-/pull/58
- Added `src/core/selfDevelopmentSandboxPlan.ts` to connect the staged policy with the content-bound sandbox plan builder. Allowlisted tasks get only `npm run test` and `npm run lint`, deny-all network, 300-second plan timeout; exact plan hash required for approval. It does not execute or live-apply.
- Added tests for plan creation, exact-hash approval, changed-source invalidation, and restricted task denial.
- Integrated `test:self-development-sandbox-plan` into `npm test`; added workflow triggers.
- PR #58 Core Verification run #370 (run ID 46185271729) was in progress at this checkpoint. No pass claim yet.
- PR #58 is open and not merged. This branch is not in an APK.
- Next: after CI, advance to a controlled isolated sandbox execution capability, with bounded commands, explicit exact-plan approval, no network, cleanup/deadline guarantees, audit record, and no live self-apply.


## Checkpoint — Self-development execution gate (2026-11-29)
- PR #59: `feature/mruneel-self-development-execution-gate-phase1`, draft/open; stacked on PR #58 sandbox-plan branch. No merge or APK.
- Added `src/core/selfDevelopmentExecutionGate.ts`: sandbox lifecycle execution requires policy allow, content-bound exact plan hash approval, separate human approval, explicit execution gate and injected driver. Default plan-only; live apply permanently false.
- Tests cover plan-only default, approvals, successful sandbox cleanup, source/hash invalidation, and restricted tasks.
- Run #376 failed due test expecting stale hash mismatch to be blocked but gate classified it plan-only. Fixed in commit `9d4447da5d6992279f1773a8eeadcbfddf93a48d`: no approval supplied = plan-only; supplied mismatching approval = blocked before sandbox creation.
- CI rerun pending; verify before claiming pass. Next steps after verification: real isolated sandbox driver integration (not wired yet), failure-repair loop with capped retries, auditable proposal output. No deployment/live apply.

- Added pure `selfDevelopmentRepairLoop.ts` policy and tests. It caps validation attempts at 3 and repair attempts at 2 by default; only continues repair proposal when policy allows and budgets remain; otherwise stops/escalates. Validation success prepares human review, never live apply. Test script added to `npm test`; verification pending.


## Checkpoint — Self-development audit records (2026-11-29)
- PR #60 branch `feature/mruneel-self-development-audit-phase1` stacked on PR #59.
- Added minimal structured audit records with schema version, event/status, timestamp, optional plan SHA-256, sandbox ID, command index, exit code, and bounded reason.
- Audit input intentionally excludes command text, source code, stdout/stderr, credentials, and arbitrary payloads. Validation rejects unsafe IDs, malformed hashes, timestamps, and reason text.
- Tests added; CI pending. No execution wiring, deployment, or live changes.


## Checkpoint — bounded audit ledger (2026-11-29)
- PR #61 branch `feature/mruneel-audit-ledger-phase1`, stacked on PR #60.
- Added an in-memory audit ledger with bounded retention (default 200; hard cap 1000), defensive snapshots, and injected clock for deterministic testing.
- No disk/cloud persistence, UI wiring, or external reporting. CI pending.


## Checkpoint — Audit export format (2026-11-29)
- PR #62 branch `feature/mruneel-audit-export-phase1` stacked on #61.
- Added versioned JSON serialization of validated audit records; validates allowed fields to reject accidental output/source/secret fields.
- Export is in-memory only; no file writing, upload, or persistence. CI pending.


## Checkpoint — exact sandbox test-command allowlist (2026-11-29)
- PR #63 branch `feature/mruneel-sandbox-test-command-allowlist-phase1`, stacked on #62.
- Replaced permissive test-script regex with an explicit set of known test scripts. This blocks arbitrary `npm run test:<name>` scripts from passing policy validation.
- Added tests for unknown script names and command suffix injection. CI pending.


## Checkpoint — gate audit integration (2026-11-29)
- PR #64 branch `feature/mruneel-audit-gate-integration-phase1`, stacked on #63.
- Self-development gate now returns bounded audit records for plan creation, approval checks, gate blocking, execution start, sandbox ID, validation outcome, cleanup and review-ready status.
- Records deliberately exclude source files, command text, stdout/stderr, and secrets. Audit is returned in-memory; no persistent logging or external transmission.
- CI verification passed (Core tests, type check, web build): runs #396 and #397. Workflow-trigger follow-up run #398 also passed on the allowlist branch.


## Verification checkpoint — 2026-11-29 02:05 IST
- PR #64 audit-gate integration is verified by Core Verification runs #396 and #397: all steps passed (core tests, type check, web build).
- Workflow follow-up #398 also passed on PR #63 branch after trigger changes.
- These PRs remain open/draft and unmerged; no deployment or APK was produced.
- Render Sandbox SDK skill references reviewed: SDK 1.5.0 supports disposable microVMs with explicit `deny-all` egress, lifecycle cleanup, and bounded readiness; requires workspace credentials in the caller. No credentials or sandbox instance were provisioned. Actual Render sandbox driver remains unintegrated; current executor uses an injected/test driver only.
- Next: implement a separately isolated SDK adapter behind the existing approval/execution gate, with no credential exposure to guest, strict deadlines, bounded output, allowlisted inputs, and guaranteed cleanup/recovery IDs. Verify SDK compatibility and add mock tests before any live sandbox resource is created.


## Checkpoint — audit consistency validator (2026-11-29)
- PR #65 branch `feature/mruneel-audit-consistency-validator-phase1`, stacked on PR #64.
- Added a read-only audit snapshot validator: bounded-record count, schema/unknown fields, monotonic timestamps, consistent plan hash, event ordering, gate-blocked execution detection, and review-ready prerequisites (successful validation + confirmed cleanup).
- Added unit tests and wired into `npm test` plus Core Verification workflow triggers.
- Validator does not execute code, approve plans, persist logs, or change the existing execution gate. CI pending.
