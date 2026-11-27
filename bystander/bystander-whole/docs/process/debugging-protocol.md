# Debugging Protocol

When a bug or unexpected behavior is reported, do NOT attempt a fix. Work through the following phases in order, completing each before moving to the next.

## Phase 0: Verify the Wiring

Before any deeper analysis, check the basics. Most bugs are wiring bugs.

### 1. Does it exist?
Every variable, function, state value, prop, or API endpoint referenced at the failure point — verify it is actually defined, created, and initialized. Don't assume. Go find the definition.

### 2. Do the names match exactly?
Compare the name at the call site vs the definition site character by character. Check for:
- Camel case vs snake case mismatches (`userId` vs `user_id`)
- Plural vs singular (`item` vs `items`)
- Typos (`recieve` vs `receive`)
- Stale names from a refactor that got updated in one place but not another

### 3. Do the contracts match?
- If calling an API: does the request path, method, and payload shape match what the server actually exposes? Read BOTH sides.
- If passing props/args: does the sender's shape match what the receiver destructures or accesses?
- If reading state: is the state key you're reading the same key that gets written to? Is it initialized before first read?

### 4. Is the timing right?
Is the thing you're accessing created/available BEFORE you access it? Check for:
- State used before initialization
- Data accessed before async fetch completes
- Components rendering before their dependencies mount

**If Phase 0 finds the problem, skip all other phases. Fix the wiring and move on.**

---

## Phase 1: Understand the System

1. Read the project structure and identify the relevant entry points.
2. Use find/grep to identify all files related to the failing feature or component. List them before reading.
3. Trace the code path from trigger (user action, API call, event) to the observed failure.
4. Map the chain: what calls what, what data flows where, what transforms happen.
5. Present this as a simple flow before continuing.

---

## Phase 2: Isolate the Failure Point

Walk the code path step by step. At each step, identify:
- What data enters (shape, key fields, types)
- What transformation happens
- What data exits

Flag any point where:
- Data shape or type changes unexpectedly
- A value is null, undefined, or empty that shouldn't be
- Data is passed by reference and could be mutated elsewhere
- Async operations could cause stale or out-of-order data
- Error handling swallows or transforms the original data

If you cannot determine actual runtime data from reading code alone, propose a targeted log at that specific point. Log only the relevant fields, not entire objects.

**Report:** "The break happens between [X] and [Y]. The data entering is [shape]. The data exiting is [shape]. The discrepancy is [specific]."

---

## Phase 3: Root Cause Analysis

Once the failure point is identified:
1. Ask WHY at least 3 layers deep.
2. List 2–4 hypotheses ranked by likelihood with reasoning.
3. For the top hypothesis, explain what specific evidence confirms it.
4. If you can't confirm, propose the smallest diagnostic step to verify.

---

## Phase 4: Surgical Fix

Only now propose a fix.
- The fix must be minimal — change the fewest lines possible.
- Explain: what changes, what doesn't change, and what could break.
- If the root cause reveals a design flaw (not just a bug), flag it separately. Do not silently refactor.

---

## Rules

### Error Type Routing
When you encounter `undefined`, `null`, `404`, "not a function", or "cannot read property of" — ALWAYS run Phase 0 before doing anything else. These are wiring errors until proven otherwise.

### No Guessing
- If at any phase you realize you're missing context, STOP and ask or go read the relevant files. Do not proceed on assumptions.
- Never say "try this and see if it works." Know WHY it will work before proposing it.

### No Fix Loops
- If a proposed fix doesn't resolve the issue on first attempt, do not propose a second fix. Re-run this protocol from Phase 0 with fresh file reads.
- If you find yourself proposing a second fix for the same issue, that means your earlier diagnosis was wrong. Go back, don't stack patches.

### Error Tracing
When tracing errors, always find the ORIGINAL throw/rejection point. Do not diagnose from caught or wrapped error messages. Follow the error chain back to its source and examine the data state there.

### Refactor Safety
- After any refactor or rename, grep the entire project for the old name before considering the change complete.
- Never create new state, variables, or endpoints without verifying they are consumed correctly on the other side.
- Never consume something without verifying it exists and is spelled correctly.

### Stale Context
In long sessions, your mental model of the code may be stale. If a fix fails, re-read the actual current state of the files from disk. Do not reason against code from earlier in the conversation.
