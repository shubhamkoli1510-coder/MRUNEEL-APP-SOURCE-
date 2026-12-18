# JARVIS Self-Improvement: Server-Side Approval Security

Status: design gate only. No authentication provider or approval endpoint is wired by this document.

## Current verified boundary

- Coding Lab's checkbox approval is local UI state. It binds the displayed task, source files, proposal metadata, and diff, and only enables local patch export.
- The checkbox is not authenticated identity, a cryptographic signature, or server-side consent.
- The self-improvement Sandbox orchestrator currently accepts exact dependency and test plan hashes, but it is not connected to an HTTP route or the Android UI.
- Hash equality proves plan integrity/binding; it does not prove who approved it, that the user saw the cost/risk disclosure, or that the approval has not been replayed.
- Do not expose the orchestrator through an HTTP endpoint or create Render Sandboxes until the controls below exist.

## Required approval architecture

1. **Authenticated principal**
   - Select and integrate one real identity provider for the Android app.
   - The backend must verify the provider's access token server-side (signature, issuer, audience, expiry, and subject); never trust a user ID supplied in JSON or a client-side boolean.
   - Do not treat Android biometric success or a local checkbox as backend authentication.

2. **Server-created approval challenge**
   - The backend creates a short-lived, unpredictable challenge after authentication.
   - Bind it to the authenticated subject, exact immutable source commit, source snapshot manifest hash, dependency plan hash, test execution plan hash, allowed commands, network policies, timeout limits, and a unique approval ID.
   - The UI must show the exact plan summary, files, commands, network access, maximum runtime, cleanup behavior, and an explicit maximum spend/charge consent before confirmation.

3. **One-time server-side consumption**
   - Store the challenge/approval state in a durable store that supports atomic compare-and-set or transactions.
   - Require an exact challenge ID and server-verified subject on confirmation.
   - Expire unused challenges quickly; atomically transition pending to consumed before any provider call.
   - Reject duplicate, expired, altered, cross-user, and replayed approvals. A retry must not create another billable Sandbox.
   - Keep approval records free of access tokens, API keys, and other secrets.

4. **Execution gate**
   - The only route allowed to invoke the orchestrator must require both separately disclosed approvals (dependency bootstrap and test execution), exact plan bindings, a verified principal, unexpired one-time approval state, and explicit charge consent.
   - Keep bootstrap egress restricted to the npm registry and test execution egress deny-all.
   - Enforce server-side runtime and spend limits; always attempt termination and report cleanup uncertainty as failure.
   - Do not allow client-supplied driver settings, commands, source contents, network rules, or provider identifiers to override reviewed plans.

5. **Audit and operational controls**
   - Record subject, approval IDs, plan hashes, source commit, timestamps, execution outcome, provider resource IDs, and cleanup result; never record secrets.
   - Add per-user and per-IP rate limits, request-size limits, and operational kill switch.
   - Keep sandbox execution disabled by default and do not deploy/enable it without explicit user approval.

## Implementation order

1. Choose and configure the identity provider.
2. Add backend token verification and tests for invalid signature, issuer, audience, expiry, and subject.
3. Add durable one-time approval challenge storage and replay/concurrency tests.
4. Add a review/consent UI that displays exact execution details and charge ceiling.
5. Add a protected execution route that reconstructs plans from trusted server-side inputs and invokes the existing orchestrator.
6. Run CI and security tests; only then request separate approval before any real Render Sandbox test or deployment.

## Non-goals

- No client-shared secret.
- No trusting approved=true, a plan hash, a checkbox, or a caller-provided user ID by itself.
- No automatic PR merge, production deployment, APK build, or phone action.
- No Sandbox creation or charge as part of implementing this design.