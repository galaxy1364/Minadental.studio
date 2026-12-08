# Security specification

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Retain existing [security_spec.md](../../security_spec.md) and [SECURITY_GATE_000.md](../../SECURITY_GATE_000.md). Current controls: Firebase email verification and revocation, current staff UID/email checks, server-side financial treatment projection, protected locked price updates, scoped vault with AES-256-GCM/PBKDF2-HMAC-SHA256 600k and HMAC private indexes, encrypted outbox with revision acknowledgements, 15-minute experimental authorization lease and 60-second checks, password token generation enforcement. Explicit 12-character vault phrase; 16-character independent archive phrase. No claim of whole-device encryption; old plaintext, browser/XSS, Firestore, attachments metadata and other storage remain audit targets.

Required: server permissions on every read/write and restore, no credential/hash leakage, current-session revocation on logout/password update/disabled user, rate limits, secure production secrets, cross-tab lifecycle, bounded offline policies and draft protection. Recovery must not infer ownership. Owner identity in existing code is hardcoded; verify real clinic ownership before any change, never silently reassign. Prior exposed public signing metadata/history must be contained/rotated outside source-only fix.
