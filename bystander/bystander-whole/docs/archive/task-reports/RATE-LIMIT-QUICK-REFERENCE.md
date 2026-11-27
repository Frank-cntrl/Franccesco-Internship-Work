# Rate Limiting Quick Reference

**Full documentation:** See Section 9 in `technical-spec.md`

## Limits at a Glance

| Endpoint | Limit | Window |
|----------|-------|--------|
| POST `/auth/signup` | 3 requests | 1 hour |
| POST `/auth/login` | 5 failed attempts | 15 minutes |
| POST `/auth/refresh` | No limit | — |
| POST `/auth/logout` | No limit | — |
| POST `/auth/change-password` | No limit | — |

## For Mobile Developers

### Handle 429 Response

```typescript
if (response.status === 429) {
  const retryAfter = parseInt(response.headers['Retry-After']); // seconds
  const resetTime = parseInt(response.headers['X-RateLimit-Reset']) * 1000; // ms

  const waitMs = Math.max(0, resetTime - Date.now());
  setTimeout(() => retry(), waitMs);
}
```

### Show User Feedback

```typescript
const remaining = parseInt(response.headers['X-RateLimit-Remaining']);
if (remaining <= 1) {
  showWarning(`${remaining} attempt remaining before 15-minute lockout`);
}
```

### Exponential Backoff

```typescript
const delays = [1000, 2000, 4000, 8000, 16000]; // ms
let attempt = 0;

async function retryWithBackoff() {
  try {
    return await attemptLogin();
  } catch (error) {
    if (error.status === 429) {
      const retryAfter = parseInt(error.headers['Retry-After']) * 1000;
      const delay = Math.min(delays[attempt++], retryAfter);
      await sleep(delay);
      return retryWithBackoff();
    }
    throw error;
  }
}
```

## For Backend Developers

### Apply to a Route

```typescript
import { rateLimitSignup, rateLimitLogin } from '../middleware/rateLimit';

router.post('/auth/signup', rateLimitSignup(), async (c) => {
  // Your handler code
});

router.post('/auth/login', rateLimitLogin(), async (c) => {
  // Your handler code
  if (loginFailed) {
    recordFailedLogin(c);
  }
});
```

### Debug Rate Limit Status

```typescript
import { getRateLimitStatus, clearRateLimit } from '../middleware/rateLimit';

// Check current status
const status = getRateLimitStatus('signup', '1.2.3.4');
console.log(status); // { count: 2, resetAt: 1704067234000 }

// Clear a limit (testing/manual override)
clearRateLimit('signup', '1.2.3.4');
```

## Response Headers

- `Retry-After` - Seconds to wait before retrying (RFC 7231)
- `X-RateLimit-Limit` - Max requests allowed per window
- `X-RateLimit-Remaining` - Requests remaining in current window
- `X-RateLimit-Reset` - Unix timestamp when window resets

## IP Detection Order

1. `cf-connecting-ip` (Cloudflare Workers)
2. `X-Forwarded-For` (first IP in list)
3. `X-Real-IP` (reverse proxy)
4. Unknown (fallback)

## Implementation Details

- **Storage:** In-memory Map per worker instance
- **Cleanup:** Every 5 minutes (automatic)
- **Multi-worker:** Each instance has independent counters
- **Database:** Not persisted (by design)

## Testing

8 comprehensive test cases in `/witness-validation/backend/src/middleware/__tests__/rateLimit.test.ts`:
- Signup limits (within/exceeded/per-IP)
- Login limits (basic/failed attempts)
- Password reset limits
- Rate limit clearing

## Future: Multi-Worker Scaling

If multi-worker deployment exceeds limits, migrate to D1:

```typescript
// Check limit in D1
const entry = await env.WITNESS_DB
  .prepare(`
    SELECT count, resetAt FROM rate_limits
    WHERE key = ? AND resetAt > ?
  `)
  .bind(`${endpoint}:${ip}`, Date.now())
  .first();
```

See Section 9.7 in technical specification for details.
