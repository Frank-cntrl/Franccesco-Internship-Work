# Task #39: Map User Journey → Features → Architecture → Threat Model

**Type:** Research
**Priority:** P1
**Phase:** Foundational (before Phase 1 features)
**Status:** Pending

---

## Description

Create a single consolidated document that maps user journeys to features to architecture to threat model. This becomes the **living map of certainty** - capturing what we know, what we think we know, and where gaps exist.

---

## Why This Matters

- Crypto/recovery questions keep recurring because info is scattered
- Each session re-discovers the same information
- Decisions get made without full picture
- Process investment now reduces wrangling later

---

## Document Structure

```
docs/architecture/SECURITY-MODEL.md

## Quick Reference Index
| If you need to understand... | Go to |
|------------------------------|-------|
| How user recovers account    | §2.3  |
| What encryption protects     | §4.1  |
| ...                          | ...   |

## 1. Executive Summary (1 page)

## 2. User Journeys (2-3 pages)
- Happy path (record → upload → share → view)
- Recovery scenarios
- Watcher scenarios
- Edge cases

## 3. Feature → Architecture Map (2-3 pages)
- Table: feature | implements | where in code

## 4. Architecture Details (2-3 pages)
- Encryption scheme
- Key management
- Data location matrix
- Zero-knowledge boundaries

## 5. Threat Model (2-3 pages)
- Actors, attacks, mitigations

## 6. Gaps & Open Questions
- Prioritized list of unknowns
```

---

## Certainty Marking

Every claim in the doc must be marked:

| Tag | Meaning | Action |
|-----|---------|--------|
| **KNOW** | Implemented and tested | Document as fact |
| **BUILT** | Implemented, not validated | Needs testing to become KNOW |
| **DESIGN** | Decided, not implemented | Needs implementation + testing |
| **GAP** | Unknown or undecided | Add to backlog, prioritize |

Example:
> **KNOW:** Videos are encrypted with AES-256-GCM per chunk.
> **BUILT:** Recovery key unwrapping implemented in KeyManager.kt.
> **DESIGN:** Watchers receive notification via anonymous inbox.
> **GAP:** What happens if user loses recovery key AND forgets password?

---

## Maintenance

Claude maintains this doc as part of workflow:
- After implementing a feature: update relevant section, change THINK → KNOW
- After discovering a gap: add to §6, create task
- After research spike: update certainty level

---

## Success Criteria

- [ ] Single doc exists at `docs/architecture/SECURITY-MODEL.md`
- [ ] Index enables quick navigation
- [ ] All user journeys documented
- [ ] Feature → architecture clearly traced
- [ ] Threat model with mitigations
- [ ] Every claim tagged KNOW/THINK/GAP
- [ ] GAPs feed into task backlog
- [ ] TPM can understand in 15-20 min read

---

## Definition of Done

Draft complete and reviewed. Checkpoint with the team to assess:
- Is this working?
- Is the format useful?
- Pivot if needed

---

## Dependencies

- **Blocked by:** None
- **Blocks:** Informed decisions on recovery, encryption, security features

---

## Existing Docs to Consolidate

- `docs/architecture/ARCHITECTURE.md` - Problem-solution design, threat model
- `docs/security/SECURITY.md` - Encryption, what we can/can't see
- `docs/architecture/key-recovery-research.md` - Recovery options
- `docs/architecture/auth-system.md` - Auth design
- Recent crypto audit findings (from this session)

---

## Checkpoint

After first draft: review together.
- Working? Continue.
- Not working? Pivot.
