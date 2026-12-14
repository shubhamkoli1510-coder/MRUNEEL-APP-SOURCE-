# MRUNEEL OS / JARVIS Capability Roadmap

## Goal
Build MRUNEEL into a reliable, permission-aware Android AI system—not merely a chat UI. Work on all four tracks can proceed in parallel where dependencies allow, but a milestone is only complete after code, CI, device testing, and a truthful status update.

## Track 1 — MRUNEEL AI Core
**Current state: partial**
- Local Gemma 3 1B INT4 import/runtime path exists; the Local Brain panel now offers a real inference smoke test after initialization, but airplane-mode inference on the target phone still requires device verification.
- Local-only ordinary memory context is integrated; sensitive records are excluded from local model context.
- Gemini/OpenAI cloud routing exists; provider fallback and current server deployment need live verification.
- Decision engine and task planning exist, but general multi-step execution is not yet available.

**Next work**
1. Verify model import, checksum, runtime initialization, and a real airplane-mode inference on the Galaxy A15.
2. Unify provider timeouts, fallback, offline response labels, and memory policy.
3. Extend deterministic planning into sequential steps with cancellation, failure handling, and explicit approval gates.

## Track 2 — Android System Integration
**Current state: partial**
- Capacitor native plugins expose battery/network status, volume, torch, vibration, allowlisted app launches, system settings, and Android Clock alarm handoff with daily-repeat setup requiring user confirmation.
- Native reminder notifications use Android AlarmManager with inexact Doze-aware delivery, app-private persistence, reboot/time-change restoration, cancellation, and Android 13+ notification permission checks. Exact-minute delivery is not guaranteed.
- Native Android SpeechRecognizer command capture and wake-word foreground service exist in source.
- Native battery/network telemetry now refreshes on app start/resume.
- Wake-word service prefers Android on-device speech recognition when available; otherwise the system provider may need network. It starts from a visible app session; continuous screen-off listening and restart-after-process-death are NOT guaranteed.
- Android Settings handoff exists; default-assistant eligibility and role selection are not yet verified on-device.

**Next work**
1. Test every existing native action on the target Galaxy A15 and verify failure paths.
2. Verify notification delivery, permission revocation, reboot restore, and Samsung battery-management behavior on the target phone; exact-alarm permission is not currently required because scheduling is intentionally inexact.
3. Add default-assistant eligibility/status checks only after implementing the Android VoiceInteractionService contract; never claim the role is active before Android confirms it.
4. Keep sensitive actions (calls, messages, purchases, sharing, special settings) behind item-specific confirmation.

## Track 3 — MRUNEEL System Interface
**Current state: partial**
- Existing MRUNEEL dark blue/gold interface, settings, permissions hub, camera scanner, memory panel, APK export UI, and a live dashboard indicator for local model runtime status exist.
- A standalone launcher/home-screen replacement is not yet implemented.

**Next work**
1. Build a dedicated launcher mode with app shortcuts, assistant status, search, and opt-in widgets.
2. Extend the dashboard with verified voice-service state and recent approved-action history.
3. Support Android Home role only through the official user-selected Home app flow; preserve normal launcher fallback.
4. Keep all UI controls connected to real native APIs; no simulated success states.

## Track 4 — MRUNEEL OS Platform (AOSP)
**Current state: research/planning only**
- A true independent OS requires an AOSP device tree, kernel/vendor support, boot images, verified hardware drivers, signing, OTA strategy, and a recoverable flashing process.
- A Samsung Galaxy A15 is not automatically an AOSP development target. Bootloader/region/carrier restrictions and device-specific source support must be verified first.
- No bootloader unlock, firmware flash, partition change, or data wipe will be attempted as part of app development.

**Next work**
1. Research exact SM-A156E device codename, bootloader state, OEM unlock availability, kernel/device tree and vendor blobs.
2. Build and boot-test in an emulator or supported development target before considering physical hardware.
3. Create a recoverable AOSP product build only after compatibility, backup, and recovery paths are proven.
4. Keep MRUNEEL available as a normal Android app until an independent OS is genuinely boot-tested.

## Execution and release policy
- Work on Tracks 1–3 in parallel when changes do not conflict; Track 4 remains research until hardware feasibility is established.
- Use one existing app/package and one consolidated signed Release APK per verified milestone. Do not create debug or duplicate apps.
- Never uninstall the existing app, clear app data, unlock the bootloader, flash firmware, or wipe partitions without explicit approval.
- Never report a feature as working based on source code alone. Distinguish source implementation, CI success, APK artifact, installation, and on-device verification.
- No silent microphone use, permission bypass, hidden monitoring, arbitrary app launch, or unapproved external action.
- Keep work on the active feature branch and do not merge/release without review.


## Current release candidate
- App ID remains `com.mruneel.assistant.bluejarvis`; release version advanced to `3.8.1` / versionCode `3` so it can update an existing versionCode `2` installation without changing package identity.
- The signed release artifact is accepted only after the current branch build and signature/alignment verification complete. Installation and phone-level behavior still require target-device testing.
