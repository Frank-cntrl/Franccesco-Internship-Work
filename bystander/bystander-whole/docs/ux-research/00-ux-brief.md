# Witness UX Brief

> **STATUS: HISTORICAL REFERENCE — NOT CANONICAL**
>
> This brief was the starting point for UX exploration. Its experience principles and user goals remain valuable reference. Product decisions have since been locked in `docs/specs/decisions-log.md` and requirements in `docs/prd/2026-02-09-prototype-prd.md`. Those documents are the source of truth.

## Product Summary

Witness is a mobile app that uploads encrypted video evidence to the cloud in real-time during recording. Unlike regular camera apps that upload after recording, Witness streams encrypted chunks as you record — so evidence survives even if your phone is seized mid-recording.

## Target Users

### Primary: People who may need to document encounters with authorities
- Activists and protesters
- Journalists in hostile environments
- Immigrants documenting ICE encounters
- Anyone recording police

### Secondary: Trusted contacts who receive shared evidence
- Lawyers
- Family members
- Journalists
- Advocacy organizations

## User Goals

| User | Goal | Fear |
|------|------|------|
| Recorder | Capture evidence that survives | Phone seized, evidence lost, doesn't work when needed |
| Recorder | Know my evidence is safe | Uncertainty about whether it uploaded |
| Recorder | Share with people I trust | Wrong people see it, lose control |
| Recorder | Recover if I lose my phone | Lose everything, have to start over |
| Contact | View evidence shared with me | Can't figure out how, too complicated |

## Design Constraints

### Technical
- Real-time upload requires network — but must handle offline gracefully
- Encryption is invisible to user but must be communicated for trust
- Local backup exists alongside cloud — both matter

### Contextual
- May be used in high-stress situations (hands shaking, can't look at screen)
- May be used proactively (planned documentation)
- May be used in poor lighting, bright sunlight, one-handed

### Trust
- Users are trusting us with sensitive evidence
- We must earn that trust through transparency and reliability
- Users must understand what we can and cannot see

## User Journey Map

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           WITNESS USER JOURNEY                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  DISCOVER        INSTALL         ONBOARD         READY                     │
│     │               │               │               │                       │
│     ▼               ▼               ▼               ▼                       │
│  "Will this      "Do I          "Am I           "I'm                       │
│   protect me?"   trust this?"   prepared?"      prepared"                  │
│                                                    │                       │
│ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─│─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ │
│                                                    │                       │
│                         CORE LOOP                  │                       │
│                            │                       │                       │
│              ┌─────────────┴─────────────┐         │                       │
│              │                           │         │                       │
│              ▼                           ▼         │                       │
│          RECORD ◄──────────────────► REVIEW       │                       │
│             │                           │          │                       │
│             ▼                           ▼          │                       │
│         "Is it                      "Do I         │                       │
│          safe?"                     have it?"     │                       │
│             │                           │          │                       │
│             └───────────┬───────────────┘          │                       │
│                         │                          │                       │
│                         ▼                          │                       │
│                      SHARE                         │                       │
│                         │                          │                       │
│                         ▼                          │                       │
│                    "Can my                         │                       │
│                     lawyer                         │                       │
│                     see it?"                       │                       │
│                                                    │                       │
│ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─│
│                                                                             │
│  CRISIS MOMENTS                                                            │
│                                                                            │
│  LOST PHONE ────► RECOVERY ────► "I'm back"                               │
│      │                                                                      │
│      ▼                                                                      │
│  "Did I lose                                                               │
│   everything?"                                                             │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Key Moments That Matter

### 1. First Launch (Trust Gate)
- User is deciding whether to trust the app
- Must communicate: what this does, why it's safe, that it works
- Permissions requests must feel justified, not grabby

### 2. Recording (Core Value)
- User may be stressed, scared, one-handed
- Must communicate: it's recording, it's saving locally, it's uploading
- Must be glanceable — no reading required

### 3. Post-Recording (Confirmation)
- User needs certainty: "My evidence is safe"
- Must communicate: what was captured, where it is, what to do next

### 4. Sharing (Extending Trust)
- User is deciding who to trust with evidence
- Must communicate: who can see it, what they can do, how to revoke

### 5. Recovery (Crisis)
- User may have lost phone, be in legal trouble
- Must be simple, reliable, work when stressed
- Must communicate: your evidence is still there, here's how to get it back

## Experience Principles (Draft)

### 1. Certainty Over Cleverness
The user needs to know what's happening. No ambiguity. No jargon. Clear, honest feedback about system state.

### 2. Ready When You Need It
The app should feel like a tool that's always ready. Instant launch to record. No loading screens. No friction when it matters.

### 3. Your Evidence, Your Control
You decide who sees your videos. You decide when to share. You decide when to delete. We don't make those choices for you.

### 4. Trust Is Earned
We explain what we can see (nothing but encrypted blobs). We explain what happens to your data. We don't ask for permissions we don't need.

### 5. Works When It Matters
If the network is bad, we save locally. If you lose your phone, recovery works. The app is resilient because your situation might not be.

## Open Questions

1. **Visual identity** — What does this app look like? Serious/professional? Activist/bold? Calm/reassuring?

2. **Personality** — Does the app have a voice? Warm? Neutral? Urgent?

3. **Onboarding depth** — How much do we explain upfront vs. discover through use?

4. **Recording primacy** — Is the record button the ONLY thing on home screen? Or is there a library/dashboard?

5. **Offline messaging** — How do we communicate local backup without making cloud seem optional?

## Next Steps

1. Define experience principles (finalize the 5 above or revise)
2. Design key flows in order: Onboarding → Recording → Sharing → Recovery
3. Create wireframes for each flow
4. Test with target users
5. Iterate

---

*This brief should be updated as we learn more from user research and testing.*
