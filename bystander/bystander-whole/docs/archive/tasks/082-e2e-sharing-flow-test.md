# Task #82: E2E Sharing Flow Test

**Type:** Infra
**Priority:** P1
**Phase:** 1W (Watcher Loop)

## Problem

No automated test exercises the full sharing flow end-to-end:
1. Android creates share
2. Backend stores share token
3. Web viewer claims share
4. Web viewer decrypts and plays video

Each component is unit tested in isolation, but integration is only verified manually.

**Found by:** Test coverage analysis (2026-02-04)

## Scope

Create automated E2E test that:
1. Uses real (or realistic mock) Android share creation
2. Hits real backend endpoints
3. Exercises web viewer claim and decrypt flow
4. Verifies video plays successfully

## Success Criteria

- [ ] E2E test script exists
- [ ] Test can run against staging environment
- [ ] Test covers: create share → claim → fetch videos → decrypt chunk
- [ ] Test fails if any step breaks
- [ ] Can run in CI (with staging backend)

## Implementation Options

### Option A: Playwright + Real Backend

```javascript
// e2e/sharing-flow.spec.js
test('full sharing flow', async ({ page }) => {
    // 1. Create share via API (simulating Android)
    const shareToken = await createTestShare();

    // 2. Navigate to share link
    await page.goto(`https://witness.video/#/share/${shareToken}`);

    // 3. Register/login
    await page.fill('[name=email]', testEmail);
    await page.fill('[name=password]', testPassword);
    await page.click('button[type=submit]');

    // 4. Verify share claimed
    await expect(page.locator('.shares-list')).toContainText('1 video');

    // 5. Click to play video
    await page.click('.video-item');

    // 6. Verify video plays (check for video element with src)
    await expect(page.locator('video')).toHaveAttribute('src', /.+/);
});
```

### Option B: API-only E2E (No Browser)

```javascript
// e2e/sharing-api.test.js
test('share claim and fetch flow', async () => {
    // 1. Create share (Android simulation)
    const { shareToken, wrappedKey } = await androidCreateShare(testVideoId, testEmail);

    // 2. Register web user
    const { accessToken } = await webRegister(testEmail, testPassword);

    // 3. Claim share
    const { inboxId } = await claimShare(shareToken, accessToken);

    // 4. Fetch videos
    const { videos } = await fetchInboxVideos(inboxId, accessToken);
    expect(videos.length).toBeGreaterThan(0);

    // 5. Fetch and decrypt chunk
    const chunk = await fetchChunk(videos[0].chunks[0].url, accessToken);
    const decrypted = await decryptChunk(chunk, wrappedKey);
    expect(decrypted.byteLength).toBeGreaterThan(0);
});
```

### Recommended: Option B First

API-only E2E is simpler to set up and maintain. Add Playwright later for full browser testing.

## Test Data Requirements

- Test video uploaded to staging
- Test share created with known wrapped key
- Test user account for claiming

## Dependencies

- Blocked by: #80 (Web viewer tests), #81 (Crypto interop)
- Blocks: none (but informs #57 acceptance)
