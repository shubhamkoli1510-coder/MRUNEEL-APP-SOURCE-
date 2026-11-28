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
