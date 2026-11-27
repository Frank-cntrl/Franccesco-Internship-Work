# Web Viewer Codebase System Audit

**Date:** 2026-02-07
**Source:** Phase 2 system audit - web viewer
**Agent:** Claude Opus 4.6
**Files read:** 29 source, test, config, and legacy files

## New Gaps Found: 13

### HIGH (3)

**NEW-1: Auth tokens stored in localStorage despite comments claiming sessionStorage**
- `src/auth.js:22-64` uses localStorage; tests (`auth.test.js:37-49`) check sessionStorage
- Tests pass but validate the WRONG storage mechanism — zero valid test coverage
- localStorage persists across browser sessions; shared computers retain auth indefinitely

**NEW-4: Library keys survive sign-out, defeating revocation**
- `main.js:230-238`: sign-out explicitly preserves library share keys ("only copy")
- `clearLibraryShares()` exists in crypto.js but is never called
- Server-side revocation is a lie for already-cached content
- Irreconcilable tension: "keys are the only copy" vs "sharers can revoke access"

**NEW-10: Non-expiring, non-rotatable ShareCredential in localStorage**
- 32-byte credential stored forever, never expires, cannot be refreshed
- Functionally a permanent bearer token in plaintext
- XSS or physical access = permanent read access to all shared videos

### MEDIUM (4)

**NEW-2:** XSS via unsanitized error message in `landing.js:300` (renderGenericError uses innerHTML with server error message). CSP partially mitigates.
**NEW-3:** Verbose console.log leaks share tokens, key sizes, credential presence, hash prefixes
**NEW-7:** Entire decrypted video held in memory as single Blob — large videos crash mobile browsers, may page to disk (swap files)
**NEW-8:** No integrity verification of complete decrypted video — provenance headers stripped but not verified or displayed

### LOW (6)

**NEW-5:** html() template helper enables innerHTML injection (no current exploitation path)
**NEW-6:** CSP blocks Google Fonts (misconfiguration or untested CSP)
**NEW-9:** Legacy viewer.js has different crypto than production code
**NEW-11:** Open redirect via `next` parameter in login/register
**NEW-12:** Email in verify-email screen not sanitized
**NEW-13:** Thumbnail data URI rendered without format validation

## Confirmed Prior Audit Findings (7)

| # | Prior Gap | Confirmation |
|---|-----------|-------------|
| C1 | Key material in URL fragments | Share links use `#{secret}` — in browser history, address bar, accessible to extensions |
| C2 | Forensic extraction of decrypted video | Blob URLs in memory, potentially paged to disk, no cleanup on tab close |
| C3 | XSS surface | CSP only in Cloudflare Pages `_headers`, not applied in dev, no fallback |
| C4 | Contact onboarding requires web account | Share claim requires Sign In or Create Account + invite code |
| C5 | Weak password enforcement | Only 8 chars minimum, no complexity. Master key brute-forceable |
| C6 | Cloudflare dependency | ALL security headers from CF Pages `_headers` only — no fallback |
| C7 | No evidence export | Video player has no download/export button |

## Client-Side Key Storage Inventory

| Key Type | Storage | Persistence | Clearable |
|----------|---------|-------------|-----------|
| Access token | localStorage | Survives restart | On sign-out |
| Refresh token | localStorage | Survives restart | On sign-out |
| Pending share secret | sessionStorage | Tab lifetime | On claim |
| Claimed inbox key | localStorage | Forever | Never |
| Library key (32B) | localStorage | Forever | Never called |
| Share credential (32B) | localStorage | Forever | Never called |

**Most sensitive keys (library keys, credentials) have NO expiry, NO encryption at rest, NO user-facing clear mechanism.**

## XSS Surface

Inconsistent: some screens use `escapeHtml()`, others don't. `landing.js:300` is the most exploitable (server error message in innerHTML).

## Dependencies

Minimal and well-chosen: `@noble/curves` and `@noble/hashes` (audited pure-JS crypto). No runtime concerns.
