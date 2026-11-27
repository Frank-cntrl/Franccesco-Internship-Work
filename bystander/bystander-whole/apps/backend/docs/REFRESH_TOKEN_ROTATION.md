# Refresh Token Rotation

## Overview

Refresh token rotation is a security mechanism that prevents stolen refresh tokens from being used indefinitely to extend a user's session. Each time a refresh token is used, it is invalidated and a new one is issued.

## How It Works

### Normal Flow

1. User logs in → receives `access_token` and `refresh_token` (with `token_family` UUID)
2. Access token expires after 15 minutes
3. Client uses `refresh_token` to get new `access_token` via `/auth/refresh`
4. Server:
   - Validates the refresh token
   - Generates new `access_token` AND new `refresh_token`
   - Marks old refresh token as `replaced_by: new_token_id`
   - Returns both new tokens
5. Client stores new `refresh_token` and uses it for next refresh

### Token Theft Detection

If an old (already-replaced) token is used, it indicates:
- An attacker has stolen an old token and is trying to use it, OR
- A user has multiple sessions (shouldn't happen with proper client implementation)

**When reuse is detected:**
1. Server identifies that `replaced_by` is not NULL
2. Server revokes the entire `token_family` (all tokens in the chain)
3. Server returns error with code `TOKEN_REUSE_DETECTED`
4. Both legitimate user and attacker are forced to re-authenticate

This is an acceptable tradeoff: short-term inconvenience for the legitimate user vs. preventing long-term access by an attacker.

## Database Schema

```sql
CREATE TABLE refresh_tokens (
    id TEXT PRIMARY KEY,              -- Token value
    user_id TEXT NOT NULL,
    token_family TEXT NOT NULL,       -- Groups tokens from same login session
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    revoked_at INTEGER,               -- Set on manual logout
    replaced_by TEXT,                 -- Set on token rotation
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (replaced_by) REFERENCES refresh_tokens(id)
);
```

### Token States

| State | `revoked_at` | `replaced_by` | Meaning |
|-------|-------------|---------------|---------|
| Active | NULL | NULL | Currently valid token |
| Rotated | NULL | `<token_id>` | Was replaced by a newer token |
| Revoked | `<timestamp>` | NULL | Manually logged out |
| Expired | NULL | NULL | `expires_at` in the past |

## API Changes

### POST /auth/login

**Before:**
```json
{
  "access_token": "...",
  "refresh_token": "...",
  "expires_in": 900
}
```

**After (unchanged response, but different DB state):**
```json
{
  "access_token": "...",
  "refresh_token": "...",
  "expires_in": 900
}
```

**Database:** Refresh token now includes `token_family` UUID.

### POST /auth/refresh

**Request:**
```json
{
  "refresh_token": "old-token-here"
}
```

**Success Response (NEW - includes new refresh token):**
```json
{
  "access_token": "new-access-token",
  "refresh_token": "new-refresh-token",
  "expires_in": 900
}
```

**Token Reuse Error (NEW):**
```json
{
  "error": "Token reuse detected. All sessions have been invalidated. Please log in again.",
  "code": "TOKEN_REUSE_DETECTED"
}
```
Status: `401 Unauthorized`

**Other Errors:**
- Invalid token: `401 Unauthorized` - `"Invalid refresh token"`
- Revoked token: `401 Unauthorized` - `"Refresh token has been revoked"`
- Expired token: `401 Unauthorized` - `"Refresh token has expired"`

## Client Implementation

### Before (Broken - do NOT use)

```typescript
// OLD IMPLEMENTATION - INSECURE
async function refreshAccessToken() {
  const refreshToken = getStoredRefreshToken();

  const response = await fetch('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken })
  });

  const { access_token } = await response.json();

  // BUG: Keeps using same refresh token forever
  setAccessToken(access_token);
}
```

### After (Correct)

```typescript
// NEW IMPLEMENTATION - SECURE
async function refreshAccessToken() {
  const oldRefreshToken = getStoredRefreshToken();

  const response = await fetch('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: oldRefreshToken })
  });

  if (response.status === 401) {
    const error = await response.json();

    if (error.code === 'TOKEN_REUSE_DETECTED') {
      // Token theft detected - force re-login
      clearAllTokens();
      redirectToLogin();
      return;
    }

    // Other auth error
    clearAllTokens();
    redirectToLogin();
    return;
  }

  const { access_token, refresh_token } = await response.json();

  // CRITICAL: Store BOTH new tokens
  setAccessToken(access_token);
  setRefreshToken(refresh_token);  // Update the refresh token!
}
```

### React Native Example

```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

async function refreshTokens() {
  try {
    const oldRefreshToken = await AsyncStorage.getItem('refresh_token');

    if (!oldRefreshToken) {
      throw new Error('No refresh token');
    }

    const response = await fetch('https://api.witness.app/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: oldRefreshToken })
    });

    if (!response.ok) {
      const error = await response.json();

      if (error.code === 'TOKEN_REUSE_DETECTED') {
        // Security incident - clear everything
        await AsyncStorage.multiRemove(['access_token', 'refresh_token']);
        // Show alert to user about security concern
        Alert.alert(
          'Session Expired',
          'For your security, please log in again.',
          [{ text: 'OK', onPress: () => navigateToLogin() }]
        );
        return null;
      }

      throw new Error(error.error || 'Refresh failed');
    }

    const { access_token, refresh_token } = await response.json();

    // Store both new tokens
    await AsyncStorage.multiSet([
      ['access_token', access_token],
      ['refresh_token', refresh_token]
    ]);

    return access_token;
  } catch (error) {
    // Clear tokens and require re-login
    await AsyncStorage.multiRemove(['access_token', 'refresh_token']);
    throw error;
  }
}
```

## Security Benefits

1. **Limits blast radius of token theft**: Stolen token only works until legitimate user refreshes
2. **Detects token theft**: Reuse of old token triggers family revocation
3. **Prevents indefinite session extension**: Each refresh creates new tokens with new expiry
4. **Maintains audit trail**: `replaced_by` creates chain of token usage
5. **Zero downtime for legitimate users**: Normal usage is unaffected

## Attack Scenarios

### Scenario 1: Attacker steals token, victim hasn't refreshed yet

1. Attacker has token A (valid)
2. Attacker uses token A → gets token B
3. Victim tries to use token A → **REUSE DETECTED**
4. All tokens in family revoked
5. Both attacker and victim must re-authenticate

**Outcome:** Attacker gets ~15 minutes of access (until victim's next refresh), then is locked out.

### Scenario 2: Victim refreshes first, then attacker tries

1. Attacker has token A (valid)
2. Victim uses token A → gets token B
3. Attacker tries to use token A → **REUSE DETECTED**
4. All tokens in family revoked
5. Both must re-authenticate

**Outcome:** Attacker gets zero access. Victim experiences brief logout.

### Scenario 3: Attacker steals token and never uses it

1. Attacker has token A (valid)
2. Victim keeps refreshing: A → B → C → D
3. Token A expires after 7 days
4. Attacker tries to use expired token A → Rejected

**Outcome:** Attacker gets zero access. No impact to victim.

## Migration

Existing refresh tokens in the database will continue to work but won't benefit from family tracking until the user logs in again.

Run migration:
```bash
wrangler d1 execute witness-db --file=migrations/001_add_token_rotation.sql
```

Or for local development:
```bash
wrangler d1 execute witness-db --local --file=migrations/001_add_token_rotation.sql
```

## Testing

See `src/routes/__tests__/auth-refresh.test.ts` for unit tests covering:
- Token rotation behavior
- Token reuse detection
- Token family tracking
- Database state transitions
- Error cases

## References

- [OWASP: Refresh Token Rotation](https://owasp.org/www-community/vulnerabilities/Refresh_Token_Rotation)
- [RFC 6749: OAuth 2.0 - Refresh Tokens](https://datatracker.ietf.org/doc/html/rfc6749#section-1.5)
- [Auth0: Refresh Token Rotation](https://auth0.com/docs/secure/tokens/refresh-tokens/refresh-token-rotation)
