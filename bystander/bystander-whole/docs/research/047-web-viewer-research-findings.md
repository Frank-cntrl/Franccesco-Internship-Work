# Task #47: Web Viewer Research Findings

**Completed:** 2026-02-03
**Status:** Done

---

## Summary

| Question | Finding | Blocker? |
|----------|---------|----------|
| 1. Deployment | Not deployed, no Cloudflare Pages config | No - Task #56 planned |
| 2. Backend `/inboxes/:id/videos` | Exists and works, **missing sharer identity field** | **YES - Task #54 must add encrypted_sharer_name** |
| 3. Existing code | 80% reusable, crypto solid, UI needs auth/folder refactor | No - good foundation |
| 4. Android codec | H.264/AAC in MP4 - universally compatible | No - excellent choice |
| 5. Email service | Not configured, recommend Resend | No - straightforward to add |

---

## 1. Current Deployment State

**Status: NOT DEPLOYED**

- Web viewer code exists in `witness-validation/web-viewer/`:
  - `index.html` - Complete UI shell with dark theme, video player, decryption UI
  - `viewer.js` - Full client-side decryption using Web Crypto API
  - `test.html` - Browser compatibility test suite
- No Cloudflare Pages deployment configured
- No URL exists yet (architecture doc specifies `view.witness.app` intent)
- Development API points to `http://localhost:8787`

---

## 2. Backend Capabilities

**Endpoint: GET `/inboxes/:inbox_id/videos` - EXISTS AND WORKS**

Response format:
```json
{
  "videos": [
    {
      "video_id": "uuid",
      "created_at": 1234567890,
      "duration": null,
      "wrapped_key": "base64url_encoded_key"
    }
  ]
}
```

**CRITICAL GAP:** Response does NOT include `encrypted_sharer_name`. Task #54 must add this.

Supporting endpoints exist:
- `GET /inboxes/:inbox_id/status`
- `GET /inboxes/:inbox_id/videos/:video_id/chunks`
- `GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index`
- `POST /videos/:videoId/share-inboxes`

---

## 3. Existing Code Assessment

**Verdict: 80% REUSABLE**

### Production-Ready (Reuse):
- Base64URL encoding/decoding
- AES-256-GCM key unwrapping
- AES-256-GCM chunk decryption with AAD
- HKDF key derivation
- Video player + blob URL handling
- Dark UI theme styling
- Error handling patterns

### Needs Building (New):
- Authentication/login UI
- Folder view (videos grouped by sharer)
- Session management (JWT handling)
- Email verification flow

### Current vs Target Design:

**Current:** Key-in-fragment (`#inbox={id}&k={key}`)
- Anyone with link can access
- No per-user access control

**Target:** Authenticated access
- Click link → login if needed
- Claim share → get encrypted key
- Key in memory only for session

---

## 4. Android Video Codec

**Format: H.264 in MP4 Container**

Configuration (from `VideoEncoder.kt`):
- MIME: `video/avc` (H.264)
- Resolution: 1080p default
- Frame rate: 30 fps
- Bitrate: 10 Mbps
- Keyframe interval: 2 seconds
- Profile: Baseline, Level 4

Audio (from `AudioEncoder.kt`):
- Codec: AAC Low Complexity
- Standard mobile audio encoding

**Browser Compatibility: EXCELLENT**
- H.264 + AAC in MP4 is universal standard
- Works on all target browsers (Mobile Safari, Chrome, Edge)
- No codec concerns

---

## 5. Email Service Options

**Status: NOT CONFIGURED**

Current backend has placeholder comments for email, no service integrated.

### Recommendation: Resend

| Option | Verdict |
|--------|---------|
| **Resend** | **RECOMMENDED** - Serverless-native, free 3k/day, simple API |
| Cloudflare Email Workers | Good for production, more complex setup |
| SendGrid | Over-engineered for MVP, ~$20/month |

Resend integration is ~5 lines of code:
```typescript
await fetch('https://api.resend.com/emails', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${RESEND_API_KEY}` },
  body: JSON.stringify({
    from: 'noreply@witness.app',
    to: email,
    subject: 'Verify Your Email',
    html: `<a href="...">Verify</a>`
  })
});
```

---

## Blockers & Risks

### Critical Blockers

1. **Missing Sharer Identity in Backend** (HIGH)
   - Epic #43 requires displaying sharer's name
   - Backend doesn't return `encrypted_sharer_name`
   - **Fix:** Task #54 must add this field

2. **Authentication Design Unclear** (HIGH)
   - How does share token → account mapping work?
   - **Needed from:** Task #48 (Architecture) and Task #54 (Share Claiming)

### Medium Risks

3. **Email Verification** - Not configured, needs Task #44
4. **Key Exchange Design** - Must be validated with test vectors from #48

### Low Risks

5. **Browser Compatibility** - No issues, H.264/MP4 universal

---

## Recommendations

### For Task #48 (Architecture Design)
- Define share claiming flow
- Document key exchange for authenticated access
- Provide test vectors for encryption interop

### For Task #54 (Backend Share Claiming)
- **CRITICAL:** Add `encrypted_sharer_name` to `/inboxes/:id/videos` response
- Design claim endpoint

### For Task #55 (Web Viewer Frontend)
- Reuse crypto code from `viewer.js`
- Build new auth UI and folder view
- Integration checkpoint: test crypto interop before full build

---

## Encryption Interoperability Checklist

For Task #55 integration checkpoint:

- [ ] Decrypt sample `encrypted_sharer_name` field
- [ ] Decrypt sample video chunk
- [ ] Full flow: load list → decrypt name → decrypt video → play

---

## Conclusion

**Ready to proceed to Task #48 (Architecture Design).**

The web viewer is 80% implementable with existing code. Three gaps remain:
1. Backend must return encrypted sharer identity (Task #54)
2. Web auth must be implemented (Task #53, #54)
3. UI needs auth screens + folder organization (Task #55)

Cryptography is solid. Video codec is perfect. Deployment path is clear.
