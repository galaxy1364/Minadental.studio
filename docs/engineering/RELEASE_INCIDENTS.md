# Release and validation incidents

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

INC-001: prior public master signing bundle and misleading native claims; current branch sanitized new metadata, historical exposure and rotation remain open. INC-002: previous CI failures on 9f1e33f... (AI ctx reference), 5dd0f09... (vault never type) and 93f6a67... (implicit any) recorded in SECURITY_GATE_000.md; later successful 60/60 CI 48178804645 confirms repaired integrated branch. No release incident closure inferred from Node tests alone. INC-003: actual native build/signing not proven; release block remains. Record exact SHA/run, root cause, correction, regression, evidence and explicit close date. No production deploy from this branch.
