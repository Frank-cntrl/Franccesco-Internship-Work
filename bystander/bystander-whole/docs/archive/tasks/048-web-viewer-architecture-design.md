# Task #48: Web Viewer Architecture Design

**Type:** Research
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Claude (TPM)

---

## Description

Design the technical architecture for authenticated web viewer access. Current prototype uses key-in-fragment; target is authenticated access with proper key exchange.

---

## Design Decisions Required

### 1. Key Exchange Mechanism
- How does recipient get the decryption key?
- Current: Key in URL fragment (`#inbox={id}&k={key}`)
- Target: Key wrapped for recipient's account
- Questions:
  - When does key wrapping happen?
  - What key is used to wrap? (recipient's public key?)
  - How does recipient unwrap?

### 2. Share Token Consumption
- How is a share "claimed" by a recipient?
- Can multiple people claim the same share link?
- What prevents interception and claim by wrong person?
- Token lifecycle: created → claimed → active → revoked

### 3. Backend Schema Changes
- What tables/fields need to change?
- `encrypted_sharer_name` field?
- Share claim tracking?
- Recipient account linking?

### 4. Session Management
- JWT structure for web sessions
- Token expiry and refresh
- Secure storage in browser

### 5. Encryption Flow
- End-to-end flow diagram: share creation → claim → viewing
- Where does encryption/decryption happen?
- What keys are involved at each step?

---

## Deliverables

- [x] Architecture decision document → `docs/architecture/048-web-viewer-auth-design.md`
- [x] Key exchange flow diagram → End-to-end flow in design doc
- [x] Backend schema changes documented → share_tokens table, migration SQL
- [x] API contract for new/modified endpoints → POST /shares, POST /shares/{token}/claim, etc.
- [ ] **Cross-platform test vectors** - To be computed during implementation (placeholders in doc)
- [x] Encryption format spec → AES-256-GCM with inbox_key, format documented

---

## Success Criteria

- [x] All design decisions documented
- [x] Flow diagrams clear and complete
- [x] No open technical questions remaining
- [x] Design reviewed and approved

---

## Definition of Done

Architecture document complete, reviewed by the team, ready to hand off to implementation.

---

## Dependencies

- **Blocked by:** #47 (Research Spike)
- **Blocks:** #50-54 (Backend implementation tasks)
