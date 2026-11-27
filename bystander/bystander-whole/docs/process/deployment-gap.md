# Deployment Gap: Backend Middleware vs iOS App Capabilities

**Created:** 2026-02-20
**Status:** Active — gap exists between deployed backend and `main` branch

## The Gap

The `main` branch backend has security middleware that the iOS app cannot yet satisfy:

| Middleware | What it does | iOS status |
|-----------|-------------|------------|
| `requireDeviceSignature` | Verifies Ed25519/P-256 signed requests (G2) | Not implemented — iOS app sends no device signatures |
| `requirePinSession` | Requires active PIN session for sensitive ops | Not implemented — no PIN UI or session management |

**Deployed backend** (`api.witness.video`) runs `main` code **minus** these two middleware gates on video and recovery endpoints. Specifically, recovery routes (`/recovery/*`) and the video endpoints work with JWT auth only.

## What Breaks If We Deploy `main` As-Is

- Video list, upload, and playback return **403 Forbidden** (missing device signature)
- Recovery blob auth returns **403** (missing device signature)
- The iOS app becomes non-functional for all core features

## Current Workaround

The deployed backend has recovery routes (`recovery.ts`) with `requireDeviceSignatureOrTempToken` middleware stripped — only `authMiddleware` (JWT) is applied. This was done 2026-02-20 to unblock acceptance testing.

## Resolution Plan

These iOS tasks close the gap (from `docs/planning/ios-new-tasks.md`):

1. **iOS-P6: Device key generation + registration** — Generate SE P-256 key pair (D29), register public key via `PUT /users/signing_key`, sign all API requests
2. **iOS-P7: PIN session management** — PIN entry UI, `POST /pin/verify` to get session token, include in requests requiring PIN auth
3. **iOS-P5: Recovery blob API client** — Wire recovery blob upload/download with device signatures

Once iOS-P6 and iOS-P7 are implemented, the deployed backend can use `main` code without modifications.

## Verification Checklist

Before deploying `main` backend without workarounds:
- [ ] iOS app signs all requests with SE P-256 device key
- [ ] iOS app registers device public key on first launch
- [ ] iOS app manages PIN sessions for sensitive operations
- [ ] End-to-end test: record, upload, list, playback all work with full middleware
- [ ] Recovery flow works with device signature middleware active
