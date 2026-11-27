# File Index

## Canonical (Source of Truth)
- **PRD**: `docs/prd/2026-02-09-prototype-prd.md`
- **Decisions log**: `docs/specs/decisions-log.md` (D1-D23 + cross-cutting)
- **Architecture spec**: `docs/specs/architecture-overview.md` (developer-facing implementation reference)
- **Current state**: `docs/process/CURRENT-STATE.md`
- **Agent instructions**: `CLAUDE.md`
- **CTO session prompt**: `.claude/cto-system-prompt.md`

## Process (Operational)
- Agent checklist: `docs/process/agent-checklist.md`
- Debugging protocol: `docs/process/debugging-protocol.md`
- Operating lessons: `docs/process/operating-lessons.md`
- Agent model selection: `docs/process/agent-model-guide.md`
- Code validation: `docs/process/validation-template.md`
- LLM limitations: `docs/process/LLM-LIMITATIONS.md`
- HTML document guidelines: `docs/process/html-document-guidelines.md`
- Agent personas: `docs/process/persona-android.md`, `persona-backend.md`, `persona-security.md`

## Research & Spikes
- Open questions (Q1-Q7): `docs/research/2026-02-10-open-questions-research.md`
- Rust core evaluation (R1-R9 + spike): `docs/spikes/rust-core-evaluation/`
- KMP feasibility: `docs/spikes/2026-02-09-kmp-feasibility/spike.md`
- Cert pinning: `docs/spikes/2026-02-09-cert-pinning-research/findings.md`
- Rust + Argon2 toolchain: `docs/spikes/2026-02-10-rust-and-argon2/spike.md`
- Vault bootstrap research: `docs/research/2026-02-10-vault-bootstrap-research.md`
- C2PA spike: `docs/specs/c2pa-spike-report.md`
- Sealed sender spike: `docs/specs/sealed-sender-spike-report.md`
- Battery reference: `docs/specs/battery-research-reference.md`

## Active Specs (Component-Level)
- Key recovery decisions: `docs/specs/KEY-RECOVERY-DECISIONS.md`
- fMP4 writer: `docs/specs/FMP4-WRITER-SPEC.md`
- Email verification: `docs/specs/EMAIL-VERIFICATION-SPEC.md`
- Timestamp privacy: `docs/specs/TIMESTAMP-PRIVACY-SPEC.md`
- C2PA proposal: `docs/specs/C2PA-PROPOSAL.md`

## Design & UX
- **M1 screen reference**: `docs/design/m1-screen-reference.html` (canonical UI mockups — implementation agents build from this)
- Style guide: `docs/design/STYLE-GUIDE.md`
- Design system: `docs/design/witness-design-system.md`
- UX brief: `docs/ux-research/00-ux-brief.md`
- Full UX design: `docs/ux-research/01-full-ux-design.md`
- Sharing model revision: `docs/ux-research/02-sharing-model-revision.md`

## Planning & Tracking
- **M1 tech plan**: `docs/planning/m1-tech-plan.md` (reviewed, pending formal approval)
- **Tech plan review**: `docs/planning/m1-tech-plan-review.html` (all 9 review items decided)
- Backlog: `docs/planning/BACKLOG.md` (deferred features, security items, tech debt)
- M2 validation plan: `docs/prd/m2-validation-draft.md` (draft, pending review)

## Infrastructure / Legal / Business
- Endpoints: `docs/infrastructure/ENDPOINTS.md`
- Privacy policy: `docs/legal/privacy-policy.md`
- Terms of service: `docs/legal/terms-of-service.md`
- Cost model: `docs/business/cost-model.md`

## Audits
- PRD vs implementation (2026-02-10): `docs/audits/2026-02-10-prd-implementation-audit.md`
- Pre-CTO audits (historical): `docs/architecture/audit-*.md`

## CTO Session Artifacts
- Decision briefs: `docs/specs/decision-briefs.html`
- Cluster documents: `docs/specs/clusters/`
- Reviews: `docs/specs/reviews/`

## Archive
All superseded documents are in `docs/archive/`. Old task specs are in `docs/archive/tasks/`. Old task reports are in `docs/archive/task-reports/`. They are in git history and available for reference but are NOT authoritative. When they conflict with canonical docs, canonical wins.
