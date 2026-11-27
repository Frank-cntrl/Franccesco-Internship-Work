# Witness Learning Plan

**Created:** 2026-02-02
**Purpose:** Validate critical assumptions with minimum work before committing to full build

---

## Current State Assessment

### What Has Been Validated (Strong Evidence)

| Claim | Status | Evidence |
|-------|--------|----------|
| Phone seizure is policy | VALIDATED | ICE Detention Standards 2025 |
| 92.1% of phones never returned | VALIDATED | American Immigration Council study (209/227) |
| Family notification is broken | VALIDATED | 24-72hr delays, 52% transferred |
| Bystander video contradicts officials | VALIDATED | Documented cases (Good, Pretti shootings) |

### What Has NOT Been Validated (Critical Gaps)

| Question | Evidence | Risk |
|----------|----------|------|
| Is footage survival or family alerting the priority? | 1 interview suggested alerting | **CRITICAL** - could be building wrong product |
| Would target users trust a new app? | None | HIGH - adoption blocker |
| Would target users pay? | None | HIGH - business model unvalidated |
| Does real-time upload work on LTE? | Prototype exists, untested | MEDIUM - core technical assumption |

---

## The Meta-Problem

**Documentation Overload, Execution Underload**

- 25+ markdown files of specs, architecture, decisions
- 1 user interview
- The ratio is backwards

The one interview surfaced that "alerting family" might be the priority - and that single data point changed the entire product strategy. Imagine what five more interviews would reveal.

---

## Learning Stages

### Stage 0: Talk to Actual Target Users [BLOCKING]

**Question:** Is footage survival or family alerting the priority for people at actual risk of detention?

**Minimum Work:**
- 5-8 interviews with at-risk immigrants, activists, or people who have experienced detention
- Recruit through: immigration legal aid clinics, advocacy orgs (ACLU, NLG chapters)
- Open-ended questions, not leading

**Pass Criteria:**
- 60%+ say alerting family → Focus on Alert, deprioritize Video
- 60%+ say footage survival → Video thesis validated
- Split or different concerns → Pivot research

**Fail Criteria:**
- Cannot recruit 5 interviews in 2 weeks → Market access problem

**Effort:** 5-10 days

**Why This Blocks Everything:** Hundreds of hours spent on Video architecture that may address a secondary concern. One day of interviews could save months.

---

### Stage 1: Technical Validation [PARALLEL WITH STAGE 0]

**Question:** Can we reliably upload 1-second encrypted video chunks during active recording on real mobile networks?

**Minimum Work:**
- Complete Android prototype testing (exists in `witness-validation/`)
- Test on: WiFi, Strong LTE, Weak LTE, Moving vehicle
- Record metrics: chunk ready → upload complete (P50/P95/P99)
- 5-minute sustained recordings

**Pass Criteria:**
- P95 upload latency under 2 seconds on reasonable LTE
- System does not fall hopelessly behind during 5-minute recording
- Graceful degradation on poor signal

**Fail Criteria:**
- P95 over 5 seconds on normal LTE → Re-evaluate architecture
- System crashes or loses chunks → Architecture issue

**Effort:** 3-5 days

---

### Stage 2: Trust and Willingness to Pay [AFTER STAGE 0]

**Question:** Would target users trust a new app, and would any segment pay?

**Minimum Work:**
- Add trust questions to Stage 0 interviews
- Add pricing to landing page ($3/$9)
- Survey existing signups
- 2-3 conversations with immigration lawyers about institutional adoption

**Pass Criteria:**
- 50%+ express willingness to use under some condition
- 10%+ select paid tier OR 20%+ say they would pay

**Fail Criteria:**
- 50%+ fundamental distrust → Need org partnership before launch
- Under 5% payment signal → Sponsored seats model required

**Effort:** 3-5 days

---

### Stage 3: First User Ship (Alert App)

**Question:** Can a real user actually use this under stress?

**Minimum Work:**
- Complete Alert app MVP
- Deploy to TestFlight
- Real user setup session
- One test alert

**Pass Criteria:**
- Send alert in under 10 seconds under simulated stress
- Family receives and understands message
- User knows how to confirm "I'm Okay"

**Fail Criteria:**
- UX too complex → Redesign
- Technical failures → Fix and iterate

**Effort:** 7-10 days

---

### Stage 4: Video MVP Decision Gate

**Decision Matrix:**

| Stage 0 Result | Stage 1 Result | Stage 2 Result | Decision |
|----------------|----------------|----------------|----------|
| Alerting priority | Tech works | Any | Focus on Alert; Video is future |
| Footage priority | Tech works | Trust OK, payment signal | **Build Video MVP** |
| Footage priority | Tech works | Trust barrier | Build Video with org partnership |
| Footage priority | Tech fails | Any | Revisit architecture; do not build |
| Split/unclear | Any | Any | More research before committing |

---

## Timeline

| Stage | Duration | Dependencies |
|-------|----------|--------------|
| 0: User Interviews | 5-10 days | Start immediately |
| 1: Tech Validation | 3-5 days | Parallel to Stage 0 |
| 2: Trust/Payment | 3-5 days | After Stage 0 |
| 3: Alert Ship | 7-10 days | In progress |
| 4: Video Decision | 1 day | After 0-2 complete |

**Total to Video decision gate: 2-3 weeks**

---

## What NOT to Build Yet

1. **Full Video app** - Until Stage 0 and Stage 1 pass
2. **Doc Storage** - Add to Alert later if needed
3. **Anonymous recorder architecture** - Not needed for validation
4. **Web viewer** - Native-only is fine for MVP
5. **Payment integration** - Validate demand first
6. **Push notifications** - Manual refresh is fine for MVP

---

## The Learning Plan is Simple

1. Talk to users
2. Test the tech
3. Ship something small
4. Decide based on evidence

Everything else is premature optimization.

---

## Key Files

| File | Purpose |
|------|---------|
| `../ux-research/unknowns.md` | U001 is the critical question |
| `../ux-research/validation-tracker.md` | Interview design already specced |
| `witness-validation/` | Technical validation prototype |
| `../archive/ALERT-APP-SPEC.md` | Alert MVP spec (archived — product concept pivoted) |
| `PRODUCT-TRACKS.md` | Track status as stages complete |
