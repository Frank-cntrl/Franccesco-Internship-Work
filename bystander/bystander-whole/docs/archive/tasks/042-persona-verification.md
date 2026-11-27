# Task #42: Verify Persona Usage and State Tracking Workflow

**Type:** Infra (Process)
**Priority:** P2
**Phase:** N/A (Meta-task)
**Status:** Pending

---

## Description

Meta-task to verify the agent spawn workflow is working correctly. Ensures personas are being used when spawning agents and that CURRENT-STATE.md is being maintained properly.

---

## Verification Checklist

### 1. Persona Usage
- [ ] When spawning agents, persona files are read (docs/process/persona-*.md)
- [ ] Agent prompts include persona constraints
- [ ] Agents follow "Does NOT Do" boundaries

### 2. State Tracking
- [ ] CURRENT-STATE.md is updated after agent spawn
- [ ] CURRENT-STATE.md is updated after agent completion/failure
- [ ] CURRENT-STATE.md is read at session start / post-compaction
- [ ] No duplicate agents spawned for same task

---

## Success Criteria

- [ ] Next 3 agent spawns demonstrably use persona templates
- [ ] CURRENT-STATE.md accurately reflects ground truth after each agent action
- [ ] No state lost across context compaction (test this)

---

## Definition of Done

This is a process verification task. Done when:
1. We've spawned 3+ agents using the proper workflow
2. No state tracking failures observed
3. Process is working as designed

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None (this validates our process)

---

## Notes

- This is a meta-task about our LLM workflow, not product features
- Created after context compaction exposed state tracking gaps
- Related: docs/process/LLM-LIMITATIONS.md, docs/process/CURRENT-STATE.md
