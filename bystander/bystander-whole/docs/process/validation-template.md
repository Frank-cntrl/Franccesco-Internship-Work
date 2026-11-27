# Staff Engineer Validation Template

**Purpose:** Reusable methodology for validating that code matches design intent.

**Last validated:** 2026-02-04 (Record → View workflow)

---

## When to Use This Template

Use this validation approach when you need to verify:
- A workflow is fully implemented end-to-end
- Design docs match actual implementation
- Components are wired together (not dead code)
- API contracts match between client and server
- Security guarantees are actually enforced

---

## Validation Methodology

### Phase 1: Define Scope

Break the workflow into cohesive segments with natural boundaries. Each segment should:
- Have clear start and end points
- Be traceable through code
- Have testable claims

**Example (Record → View):**
| Segment | Scope | Boundaries |
|---------|-------|------------|
| Outbound Flow | Record → Encrypt → Upload → Cloud | Button press to R2 storage |
| Key Management | Key generation → Storage → Derivation → Retrieval | Security foundation |
| Inbound Flow | Library → Fetch → Decrypt → Play → Persist | Cloud to user watching |

### Phase 2: Extract Design Claims

For each segment, read the design docs and extract EVERY claim:
- Functional requirements (what should happen)
- Technical approach (how it should work)
- Security guarantees (what must be protected)
- Resilience requirements (what failures are handled)

Document the source: `docs/specs/architecture-overview.md` (canonical architecture reference)

### Phase 3: Code Walkthrough

Trace the actual implementation step-by-step:
1. Find the entry point (e.g., button handler)
2. Follow the call chain through each component
3. Document file:line for every significant step
4. Note any deviations from design

### Phase 4: Build the Matrix

Create a Design → Implementation → Function matrix:

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| [Claim from docs] | ✓/⚠️/✗ | ✓/⚠️/✗ | ✓/⚠️/?/✗ | file:line |

**Column definitions:**

| Symbol | Designed | Implemented | Functional |
|--------|----------|-------------|------------|
| ✓ | Explicitly in docs (cite) | Code exists (cite) | Verified working |
| ⚠️ | Implied but not explicit | Partial/stub | Dead code (not called) |
| ✗ | Not in docs | No code found | Broken/error |
| ? | — | — | Needs manual test |

### Phase 5: API Contract Verification

For every client↔server interaction:

| Step | Client Code | Endpoint | Server Handler | Match? | Notes |
|------|-------------|----------|----------------|--------|-------|
| ... | file:line | METHOD /path | file:line | ✓/✗ | ... |

**Verify:**
- URL path exact match (including /api/v1 prefixes)
- HTTP method match
- Request body field names (camelCase vs snake_case)
- Auth header format
- Response body parsing matches actual response
- Error response handling

**DO NOT trust documentation.** Read actual client AND server code.

### Phase 6: Security Verification

For security-critical flows, verify implementation matches claims:

**Key Storage:**
- Hardware-backed (StrongBox/Keystore)?
- Non-extractable?
- Proper key sizes?

**Encryption-at-Rest:**
- Data encrypted before storage (local and cloud)?
- No plaintext temp files?
- No plaintext in logs?

**Memory-Only Decryption:**
- Decrypted data goes directly to consumer?
- No file writes of plaintext?
- Buffers cleared after use?

### Phase 7: Edge Cases

Check Witness-specific edge cases:
- [ ] Works with 0 trusted contacts configured
- [ ] Works with no network from start
- [ ] Works with expired/expiring auth tokens
- [ ] Works when storage is nearly full
- [ ] Works under stress (rapid taps, shaky input)
- [ ] Works when backgrounded/foregrounded mid-operation
- [ ] Works when device locked mid-operation
- [ ] Crash recovery works

### Phase 8: Missing Verification Steps

Ask: "What verification SHOULD exist but doesn't?"

| Gap Identified | Proposed Verification | Finding |
|----------------|----------------------|---------|
| [What's missing] | [How to check] | [Result] |

For HIGH/CRITICAL priority gaps, attempt verification now.

### Phase 9: Runtime API Verification

Code-level validation is necessary but not sufficient. Verify APIs are actually deployed and working.

**Pre-requisites:**
- Deployed backend URL known
- Test credentials available (or ability to create)

**Verification steps:**

| Check | Method | Expected |
|-------|--------|----------|
| Backend health | `curl {API_URL}/health` | 200 OK with status |
| Auth flow | Signup/login via API | Token returned |
| Protected endpoint | Request with token | 200 OK |
| Database connected | Endpoint that queries D1 | Data returned |
| Storage connected | Upload/download test chunk | Success |
| Web viewer live | `curl {WEB_URL}/` | HTML returned |
| CORS working | Request from web origin | No CORS error |

**Create health check script:**

```bash
#!/bin/bash
# witness-health-check.sh
API_URL="${1:-https://api.witness.video}"

echo "Checking $API_URL..."

# Health endpoint
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API_URL/health")
if [ "$STATUS" = "200" ]; then
    echo "✓ Health endpoint OK"
else
    echo "✗ Health endpoint failed (HTTP $STATUS)"
    exit 1
fi

# Add more checks as needed
```

**If verification fails:**
- Document which check failed
- Check deployment status in Cloudflare dashboard
- Verify secrets are set (`wrangler secret list`)
- Check D1/R2 bindings in wrangler.toml

### Phase 10: Synthesize Findings

Combine segment reports into unified view:
1. Merge matrices
2. Identify cross-segment gaps
3. Prioritize findings (Critical > High > Medium > Low)
4. Verify runtime connectivity
5. Propose recommendations

---

## Agent Prompt Template

When spawning a validation agent, use this structure:

```
# Staff Engineer Validation: [SEGMENT NAME]

You are a Staff Engineer validating the Witness app's [SEGMENT] flow.

## Your Deliverable

Write your findings to `docs/research/validation-[segment-name].md`

## Scope

```
[Start point] → [Step] → [Step] → ... → [End point]
```

## Design Documents to Review

Read these first to understand the TARGET design:
- `docs/[relevant-doc].md` - [specific section]
- ...

Extract:
- [Specific claims to verify]

## Code Walkthrough

Trace the ACTUAL implementation:

1. **[Step Name]**
   - Where is [component]?
   - What does [function] do?
   - ...

[Continue for each step]

## API Contract Verification

[If applicable - include table template]

## Design → Implementation → Function Matrix

[Include table template with segment-specific claims]

## Security Verification

[If applicable - include specific checks]

## Edge Cases

[Include relevant edge cases]

## Missing Verification Steps

[Include table template]

## Failure Mode Prevention

Before concluding anything "works":
1. Verify code EXISTS (not just in docs)
2. Verify code is CALLED (not dead code)
3. Verify code is not STUBBED

## Output Format

Structure your report with:
1. Executive Summary
2. Design → Implementation → Function Matrix
3. [Segment-specific sections]
4. Detailed Findings (with file:line citations)
5. Recommendations (prioritized)

DO NOT write code. This is research only. Cite file:line for every claim.
```

---

## Parallel Agent Strategy

For complex workflows, break into focused agents:

1. **Identify natural boundaries** - Where does one concern end and another begin?
2. **Ensure cohesion** - Each agent should validate one complete sub-flow
3. **Note cross-cutting concerns** - What bridges multiple agents? (e.g., keys used by encrypt and decrypt)
4. **Plan synthesis** - How will segment reports be combined?

**Anti-pattern:** Splitting tightly-coupled components (e.g., "recording" and "upload" are one flow, not two)

---

## Synthesis Checklist

After all segment agents complete:

- [ ] Merge all matrices into unified view
- [ ] Cross-reference: Does Agent A's output match Agent B's input?
- [ ] Identify gaps that fall between segments
- [ ] Verify API contracts from both sides match
- [ ] Prioritize all findings
- [ ] Create actionable recommendations
- [ ] Write executive summary

---

## Validation History

| Workflow | Date | Agents | Report Location |
|----------|------|--------|-----------------|
| Record → View | 2026-02-04 | Outbound, Key Mgmt, Inbound | docs/research/validation-*.md |
