# Task #97: Comprehensive Design-to-Implementation Audit

## Overview
**Type:** Process / Security
**Priority:** P0 (Gate for alpha)
**Feature Area:** All

## Problem

Staff engineer validation on 2026-02-04 found a critical design-to-implementation mismatch (StrongBox not implemented despite SECURITY.md claims). This was documented in `docs/research/validation-key-management.md` but not immediately fixed.

**Process gap:** Validation found the issue, task was created (#66), but no gate required fixing it before proceeding.

## Objective

1. Audit ALL security claims in design docs against actual implementation
2. Create definitive matrix of what's designed vs implemented vs working
3. Flag all mismatches as P0 blockers
4. No alpha release until all P0 mismatches resolved

## Scope

Audit these documents against code:
- `docs/security/SECURITY.md` - primary security claims
- `docs/architecture/ARCHITECTURE.md` - architecture claims
- `docs/specs/technical-spec.md` - technical requirements
- `docs/MVP-REQUIREMENTS.md` - MVP requirements

## Audit Matrix Template

| Claim | Source Doc | Line | Implemented? | Location | Working? | Evidence |
|-------|------------|------|--------------|----------|----------|----------|
| StrongBox key storage | SECURITY.md | 31 | NO | - | N/A | No setIsStrongBoxBacked |
| Non-extractable keys | SECURITY.md | 32 | Partial | - | - | Keystore yes, master key no |
| ... | ... | ... | ... | ... | ... | ... |

## Known Mismatches (from existing validation)

| Claim | Status | Task |
|-------|--------|------|
| StrongBox key storage | NOT IMPLEMENTED | #66 → Being fixed now |
| Master key persistence | MEMORY ONLY (design says Keystore) | #91 → Being fixed now |
| Non-extractable keys | PARTIAL | Part of #66 |

## Definition of Done

- [ ] All security claims in SECURITY.md verified against code
- [ ] All architecture claims in ARCHITECTURE.md verified
- [ ] All MVP requirements in MVP-REQUIREMENTS.md verified
- [ ] Matrix published to `docs/audit/design-implementation-matrix.md`
- [ ] All P0 mismatches have tasks created
- [ ] All P0 mismatches fixed before alpha

## Process Improvement

After this audit, add to CLAUDE.md:
- Validation findings marked "Critical" or "Must Fix" are P0 blockers
- P0 findings must be fixed in same session or explicitly scheduled
- No moving to next feature until P0s resolved
