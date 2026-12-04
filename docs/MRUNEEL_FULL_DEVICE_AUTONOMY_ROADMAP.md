# MRUNEEL Full Device Autonomy Roadmap

This roadmap tracks the six capabilities requested for MRUNEEL. It is a delivery plan, not a claim that the capabilities are already implemented.

## Safety and Android platform boundary

- Use Android-supported APIs, runtime permissions, user-enabled Accessibility, foreground-service disclosures, and user confirmation.
- No root exploit, hidden surveillance, silent microphone capture, permission bypass, or unrestricted background control.
- Calls, messages, purchases, account changes, file deletion, permission grants, and releases require explicit confirmation before committing them.
- Report success only after Android or the target app confirms the action.
- An ordinary app cannot obtain unrestricted privileged OS control. Protected OS operations remain user-controlled.

## Capability status and delivery gates

### 1. Android system controls — PARTIAL
Existing: native bridge can report Accessibility status, open Android Accessibility/Developer Options settings, and request a small allowlist of Back, Home, Recents, Notifications, and Quick Settings actions. User must enable Accessibility manually.
Remaining: complete a documented allowlist, expose live status, add permission diagnostics, and test on Samsung Galaxy A15 / Android 15.
Acceptance: every action has a permission check, confirmed native result, test, and honest unsupported-operation response.

### 2. Launch apps and work inside apps — PARTIAL / NOT END-TO-END
Existing: offline intent parser recognizes a small allowlist of app names and settings launchers; an Accessibility voice-action module and conservative parser tests exist.
Remaining: wire OPEN_APP / OPEN_SCREEN intents to a native Android launcher (the main chat handler currently does not execute these intent types); ensure TypeScript/native plugin registration matches; add narrow, visible UI automation. Never auto-tap send, delete, payment, install, consent, or permission buttons.
Acceptance: launch selected apps, perform only approved observable actions, ask before consequential actions, and verify on-device.

### 3. Calls and messages — NOT IMPLEMENTED
Target: add a call composer using Android ACTION_DIAL and an SMS composer using ACTION_SENDTO with smsto:. Show recipient and exact message before opening the user's chosen app. Do not silently place calls or send SMS.
Acceptance: user confirms recipient/content, Android opens the proper composer, and MRUNEEL never claims a message/call was sent unless the system/target app confirms it.

### 4. Full offline AI — NOT IMPLEMENTED (deterministic offline core exists)
Existing: local commands, math, and limited local knowledge/conversation. No bundled local generative model/runtime is present.
Target: integrate an on-device inference runtime; select/download a model only with consent; validate licence, checksum, format and storage; benchmark chipset, free RAM, thermal limits and Marathi/Hindi/English quality. Keep local inference independent of cloud connectivity.
Acceptance: airplane-mode test on target phone answers general questions locally; publish model, licence, benchmark and limitations. No model can guarantee answers to all questions.

### 5. Self-code, build, update and install — PARTIAL (proposal/export only)
Existing: Coding Lab reads selected source, generates bounded proposals, validates diff structure, performs limited revisions and exports patches. It does not run the full repo test suite, commit, merge, deploy, sign or install its own update.
Target: isolated resource-limited sandbox; run lint, unit tests, build, dependency/security checks and APK verification; require explicit approval for applying source, push/merge, signing/release and installation; preserve rollback and verify signature/package/version continuity.
Acceptance: sandbox report + human-approved patch + CI pass + signed artifact + user-approved install + post-install health check. Never silently replace the running app.

### 6. Screen-off wake word / 24x7 — PARTIAL / UNVERIFIED
Existing: native microphone foreground service and wake-word matching code exist, but current app flow does not start it and 24/7 operation is not validated. Web Speech is not a dependable screen-off solution.
Remaining: explicit opt-in start/stop, persistent foreground notification, Android 14/15 microphone foreground-service restrictions, runtime permissions, Samsung battery/background limits, reboot behavior, and local wake-word evaluation. Expose microphone-active status and stop immediately when disabled.
Acceptance: repeat screen-off, locked-screen, Doze, reboot and long-duration tests on target phone; report measured uptime/battery drain, never promise guaranteed 24/7 availability.

## Release sequence
1. Wire and test app launch + system navigation bridge; correct plugin registration.
2. Add call/SMS composers with explicit confirmation.
3. Add opt-in native wake-word lifecycle and device tests.
4. Implement local LLM runtime/model installer and offline benchmarks.
5. Extend Coding Lab into sandbox test/patch workflow, then gated release/install.
6. Run the full device acceptance suite and only then mark capabilities complete.

## Current truthfulness rule
A roadmap entry is not a working feature. Mark a capability complete only after its acceptance gate passes on a real target device or in the specified CI environment.