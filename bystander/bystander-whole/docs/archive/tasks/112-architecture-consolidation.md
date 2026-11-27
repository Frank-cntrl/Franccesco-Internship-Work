# Task #112: Architecture & Documentation Consolidation

**Type:** Process
**Priority:** P0
**Phase:** Foundational
**Status:** In Progress
**Created:** 2026-02-07

---

## Problem

We have 100+ docs accumulated organically. Key architectural docs have conflicts:
- Key hierarchy models differ across docs
- Recovery mechanism described differently in 3+ places
- Some docs superseded but not archived
- No single source of truth for current architecture

## Goal

Walk through each architectural topic, make definitive decisions, and consolidate into a coherent doc set with clear authority hierarchy.

## Approach

Use `docs/consolidation/ARCHITECTURE-CONSOLIDATION.md` as a working doc to:
1. List each topic needing resolution
2. Document the decision for each
3. Track which docs need updates
4. Archive superseded docs

## Topics to Resolve

| # | Topic | Conflict | Status |
|---|-------|----------|--------|
| 1 | Key Hierarchy | Password-derived vs 256-bit random library key | Pending |
| 2 | Recovery Mechanism | Recovery key vs Block Store vs social | Pending |
| 3 | Sharing Models | Trusted Contacts vs Library Sharing | Pending |
| 4 | Web Viewer Purpose | User login vs contacts-only | Pending |
| 5 | Key Escrow | Mentioned in old docs, rejected in new | Pending |
| 6 | Master Key Terminology | 3 different meanings in code/docs | Pending |

## Deliverables

1. `ARCHITECTURE-CONSOLIDATION.md` - decisions for each topic
2. Updated authoritative docs (ARCHITECTURE.md, SECURITY-MODEL.md)
3. Superseded docs moved to archive
4. WORK-TRACKER.md updated with consolidated tasks

## Success Criteria

- [ ] All 6 topics have documented decisions
- [ ] No conflicting statements across authoritative docs
- [ ] Superseded docs archived with pointers to replacements
- [ ] Single source of truth for each architectural topic
- [ ] Task list reflects current priorities

## Dependencies

- **Blocked by:** None
- **Blocks:** All implementation work (need clear architecture first)

---

## Working Doc

See: `docs/consolidation/ARCHITECTURE-CONSOLIDATION.md`
