# Token Refresh Quick Reference

## For Developers

### Basic Usage

#### 1. In Activities with Authentication

```kotlin
class MyAuthenticatedActivity : AuthenticatedActivity() {
    override fun onCreateAuthenticated(savedInstanceState: Bundle?) {
        // tokenManager is available from AuthenticatedActivity base class

        // Create recording session with token refresh
        val recordingSession = RecordingSession(
            context = this,
            uploadEndpoint = "https://api.example.com",
            tokenManager = tokenManager,      // From base class
            authService = AuthService()        // Create instance
        )
    }
}
```

#### 2. In Background Workers

```kotlin
class MyUploadWorker : CoroutineWorker(...) {
    override suspend fun doWork(): Result {
        // Get token manager (may be null if user not logged in)
        val tokenManager = try {
            TokenManager(applicationContext)
        } catch (e: Exception) {
            null
        }

        // Only create auth service if tokens exist
        val authService = if (tokenManager?.hasTokens() == true) {
            AuthService()
        } else {
            null
        }

        // Create uploader with optional auth
        val uploader = ChunkUploader(
            baseUrl = "https://api.example.com",
            speedTracker = NetworkSpeedTracker(),
            tokenManager = tokenManager,
            authService = authService
        )

        // Uploads will automatically refresh token if needed
        uploader.uploadChunk(file, metadata)
    }
}
```

#### 3. Direct Token Refresh (Advanced)

```kotlin
// Get singleton instance
val tokenRefreshManager = TokenRefreshManager.getInstance()

// Proactive refresh (checks if needed first)
val success = tokenRefreshManager.refreshIfNeeded(
    tokenManager = tokenManager,
    authService = authService
)

// Force refresh (always refreshes)
val success = tokenRefreshManager.refreshIfNeeded(
    tokenManager = tokenManager,
    authService = authService,
    forceRefresh = true
)

// Check if refresh is in progress
if (tokenRefreshManager.isRefreshInProgress()) {
    // Show loading indicator
}
```

### Check Token Expiry

```kotlin
// Check if token is expired
if (tokenManager.isAccessTokenExpired()) {
    // Token expired, need to refresh or login
}

// Check if token will expire soon (within 5 minutes)
if (tokenManager.willExpireSoon(5 * 60 * 1000)) {
    // Token expiring soon, might want to refresh proactively
}

// Get exact time until expiry
val msUntilExpiry = tokenManager.getTokenExpiryMs()
val minutesUntilExpiry = msUntilExpiry / 1000 / 60
Log.d(TAG, "Token expires in $minutesUntilExpiry minutes")
```

### Component Construction Patterns

#### RecordingSession
```kotlin
// With authentication (recommended for production)
val session = RecordingSession(
    context = context,
    uploadEndpoint = endpoint,
    audioEnabled = true,
    authTokenProvider = { tokenManager.getAccessToken() },
    tokenManager = tokenManager,
    authService = authService
)

// Without authentication (testing only)
val session = RecordingSession(
    context = context,
    uploadEndpoint = endpoint
)
```

#### UploadManager
```kotlin
// With authentication
val uploadManager = UploadManager(
    baseUrl = endpoint,
    maxConcurrentUploads = 2,
    queueCapacity = 50,
    tokenManager = tokenManager,
    authService = authService
)

// Without authentication
val uploadManager = UploadManager(
    baseUrl = endpoint
)
```

#### ChunkUploader
```kotlin
// With authentication
val uploader = ChunkUploader(
    baseUrl = endpoint,
    speedTracker = NetworkSpeedTracker(),
    tokenManager = tokenManager,
    authService = authService
)

// Without authentication
val uploader = ChunkUploader(
    baseUrl = endpoint,
    speedTracker = NetworkSpeedTracker()
)
```

## Configuration

### Refresh Window (5 minutes)
Default proactive refresh window is 5 minutes before token expiry.

To change (if needed):
```kotlin
// In TokenRefreshManager.kt
private const val PROACTIVE_REFRESH_WINDOW_MS = 5 * 60 * 1000L
```

### Throttle Interval (10 seconds)
Minimum time between refresh attempts to prevent rapid retries.

To change (if needed):
```kotlin
// In TokenRefreshManager.kt
private val minRefreshIntervalMs = 10_000L
```

## Error Handling

### Handling Refresh Failures

```kotlin
val success = tokenRefreshManager.refreshIfNeeded(tokenManager, authService)

if (!success) {
    // Refresh failed
    // Decision points:

    // Option 1: Retry later (transient network error)
    // Continue with current operation, will retry on 401

    // Option 2: Logout user (refresh token expired)
    tokenManager.clearTokens()
    navigateToLogin()

    // Option 3: Show error message
    showError("Unable to refresh session. Please try again.")
}
```

### Handling Upload 401 Errors

ChunkUploader automatically handles 401 errors:
1. Detects 401 response
2. Calls `tokenRefreshManager.refreshToken()`
3. If refresh succeeds, retries upload once
4. If refresh fails, returns error

You don't need to handle 401s manually when using ChunkUploader.

## Logging

### Debug Logs

```
D/TokenRefreshManager: Token expiring soon, refreshing proactively before upload
D/TokenRefreshManager: Refreshing access token...
I/TokenRefreshManager: Access token refreshed successfully
```

```
D/TokenRefreshManager: Skipping refresh - too soon since last attempt (5432ms)
```

```
W/ChunkUploader: Upload failed with 401, refreshing token and retrying
D/TokenRefreshManager: Refreshing access token...
D/ChunkUploader: Token refreshed, retrying upload
```

### Error Logs

```
E/TokenRefreshManager: No refresh token available
E/TokenRefreshManager: Token refresh failed: Network error
E/ChunkUploader: Token refresh failed, cannot retry upload
```

### What to Look For

**Good signs:**
- "Token refreshed successfully" appears ~once per hour
- No 401 errors in upload logs
- "Refreshing proactively before upload" (preventing 401s)

**Warning signs:**
- Multiple "Token refresh failed" in short time
- High frequency of refresh attempts (throttling should prevent this)
- 401 errors still occurring after refresh

**Critical issues:**
- "No refresh token available" (user logged out or corrupted storage)
- Continuous refresh failures (backend issue or network problem)

## Testing

### Manual Test: Proactive Refresh

1. Start app, login
2. Check token expiry: `adb logcat | grep "Token expires"`
3. Wait until ~4 minutes before expiry
4. Start a recording
5. Watch logs for "Token expiring soon, refreshing proactively"
6. Verify recording continues without interruption

### Manual Test: 401 Recovery

1. Start app, login
2. Manually expire token (modify timestamp in EncryptedSharedPreferences)
3. Start recording or upload
4. Watch logs for "Upload failed with 401, refreshing token and retrying"
5. Verify upload succeeds after refresh

### Manual Test: Concurrent Uploads

1. Start recording with multiple concurrent uploads
2. Force token expiry
3. Watch logs: only ONE "Refreshing access token" message
4. Verify all uploads succeed

### Unit Test Template

```kotlin
@Test
fun testTokenRefreshDuringUpload() = runTest {
    // Setup
    val tokenManager = mock<TokenManager>()
    val authService = mock<AuthService>()

    // Token will expire soon
    whenever(tokenManager.willExpireSoon(any())).thenReturn(true)
    whenever(tokenManager.getRefreshToken()).thenReturn("refresh_token")
    whenever(authService.refresh(any())).thenReturn(
        Result.success(TokenResponse("new_token", 3600))
    )

    // Create uploader
    val uploader = ChunkUploader(
        baseUrl = "https://test.com",
        speedTracker = NetworkSpeedTracker(),
        tokenManager = tokenManager,
        authService = authService
    )

    // Upload (should trigger proactive refresh)
    val result = uploader.uploadChunk(file, metadata)

    // Verify
    verify(authService).refresh("refresh_token")
    verify(tokenManager).updateAccessToken("new_token", 3600)
    assertTrue(result.success)
}
```

## Troubleshooting

### Issue: Uploads failing with 401

**Check:**
1. Is token refresh enabled? (tokenManager and authService passed?)
2. Is refresh token still valid? (check expiry)
3. Is network available? (refresh needs network)
4. Check logs for "Token refresh failed" messages

**Solution:**
```kotlin
// Verify components are passed
val session = RecordingSession(
    context = context,
    uploadEndpoint = endpoint,
    tokenManager = tokenManager,  // Must not be null
    authService = authService      // Must not be null
)
```

### Issue: Too many refresh attempts

**Check:**
1. Is throttling working? (should be 10-second minimum)
2. Are multiple components refreshing independently?
3. Is refresh failing and retrying continuously?

**Solution:**
- TokenRefreshManager singleton prevents multiple simultaneous refreshes
- Check network connectivity
- Check backend /auth/refresh endpoint

### Issue: Token refresh not happening proactively

**Check:**
1. Is proactive window too small? (default 5 minutes)
2. Is token TTL very short? (< 5 minutes)
3. Are auth components passed to uploader?

**Solution:**
- Increase refresh window if needed
- Verify tokenManager and authService are not null
- Check logs for "Token expiring soon" messages

## Best Practices

### DO

✅ Always pass tokenManager and authService when user is authenticated
✅ Use AuthenticatedActivity as base class for authenticated screens
✅ Let ChunkUploader handle 401 errors automatically
✅ Check `willExpireSoon()` if you need to show UI warnings
✅ Use singleton TokenRefreshManager (don't create instances)

### DON'T

❌ Create multiple TokenRefreshManager instances (use singleton)
❌ Manually refresh tokens outside TokenRefreshManager
❌ Retry 401 errors manually (ChunkUploader does this)
❌ Log token values (security risk)
❌ Force refresh on every upload (use proactive refresh window)

## Migration from Old Code

### Before (Manual Token Check)
```kotlin
// OLD - Don't do this
if (tokenManager.isAccessTokenExpired()) {
    val refreshToken = tokenManager.getRefreshToken()
    if (refreshToken != null) {
        val result = authService.refresh(refreshToken)
        if (result.isSuccess) {
            tokenManager.updateAccessToken(...)
        }
    }
}
// Then upload...
```

### After (Automatic Token Refresh)
```kotlin
// NEW - Simplified
val uploader = ChunkUploader(
    baseUrl = endpoint,
    speedTracker = speedTracker,
    tokenManager = tokenManager,
    authService = authService
)

// Just upload - refresh happens automatically
uploader.uploadChunk(file, metadata)
```

## Support

For questions or issues:
1. Check logs first (filter by "TokenRefreshManager")
2. Verify auth components are passed correctly
3. Review this quick reference
4. See full implementation doc: TASK-33-TOKEN-REFRESH-IMPLEMENTATION.md
