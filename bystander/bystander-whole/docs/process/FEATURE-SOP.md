# Feature Development SOP

**Standard Operating Procedure for all non-trivial features.**

This is mandatory. No exceptions.

---

## Process

### 1. Spec Document

Write a full specification covering:

- **User flows**: Setup, primary use, edge cases, error states
- **Security model**: Data storage, encryption, access control, threat mitigation
- **UX copy**: All strings, error messages, confirmation dialogs
- **Technical design**: Architecture, API changes, data model changes
- **Open questions**: Explicitly list unknowns that need decisions

### 2. Persona Review

Review the spec against ALL personas as if this were a Google product release:

| Persona | Context | Key Concerns |
|---------|---------|--------------|
| Activist at protest | High stress, police presence, poor connectivity | Speed, reliability, evidence preservation |
| Journalist in hostile environment | Targeted surveillance, device seizure risk | Encryption, plausible deniability, secure sharing |
| Immigrant documenting ICE | Fear of deportation, language barriers, family separation | Simplicity, trusted contacts, legal admissibility |
| Domestic abuse survivor | Abuser may have device access, evidence for court | PIN protection, hidden mode, secure export |
| Casual user | Just wants peace of mind, low technical literacy | Simple UX, clear value prop, no scary warnings |

For each persona, answer:
1. Does this feature help or hurt them?
2. What could go wrong in their specific context?
3. Are there edge cases unique to their situation?

### 3. Decision Lock

All key questions must be answered and decisions locked BEFORE implementation:

- Use the Decisions Log (`docs/specs/decisions-log.md`) format
- Include rationale and alternatives considered
- Tag with feature name for traceability

### 4. Implementation

Only after spec approval:

- Create task(s) in task tracker
- Implement against the locked spec
- Build APK after each meaningful change
- Manual test against persona scenarios

### 5. Verification

- Test each persona scenario explicitly
- Document any spec deviations (and why)
- Update spec if implementation revealed issues

---

## What Triggers This Process

This SOP applies to:

- New user-facing features
- Security-related changes (auth, encryption, access control)
- Changes to core flows (recording, playback, sharing)
- Anything touching PII or sensitive data

This SOP does NOT apply to:

- Bug fixes (unless they change behavior)
- Performance optimizations (unless they change UX)
- Refactoring (unless it changes architecture)
- Documentation updates

---

## Anti-Patterns

**DO NOT:**

- Start coding before spec is written
- Skip persona review ("it's obvious")
- Leave questions unanswered ("we'll figure it out")
- Implement partial features ("we'll add the rest later")
- Ship without testing persona scenarios

**The cost of undoing work > the cost of planning.**

---

## Template

See `docs/templates/FEATURE-SPEC-TEMPLATE.md` for the standard spec format.
