# Test Strategy

**Version:** 1.0
**Last updated:** 2026-02-02
**Philosophy:** Automate everything. Manual testing is a failure to automate.

---

## Testing Hierarchy

```
┌─────────────────────────────────────────────────────────────┐
│                    TESTING PYRAMID                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                         ▲                                   │
│                        /·\    User Testing                  │
│                       / · \   (LAST RESORT ONLY)            │
│                      /  ·  \  ← Comprehension, trust        │
│                     ────────                                │
│                    /   ·    \                               │
│                   /    ·     \  E2E Automated               │
│                  /     ·      \ ← Full user flows           │
│                 ──────────────                              │
│                /       ·       \                            │
│               /        ·        \  Integration              │
│              /         ·         \ ← Component interaction  │
│             ────────────────────                            │
│            /           ·           \                        │
│           /            ·            \  Unit Tests           │
│          /             ·             \ ← Logic in isolation │
│         ──────────────────────────────                      │
│        /               ·               \                    │
│       /                ·                \  Static Analysis  │
│      /                 ·                 \ ← Before runtime │
│     ──────────────────────────────────────                  │
│                                                             │
│   MORE TESTS ←─────────────────────────────→ FEWER TESTS   │
│   FASTER     ←─────────────────────────────→ SLOWER        │
│   CHEAPER    ←─────────────────────────────→ EXPENSIVE     │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## Layer 0: Static Analysis (Pre-Runtime)

### What It Catches

- Type errors
- Null safety issues
- Security vulnerabilities (SQL injection patterns, etc.)
- Code style violations
- Deprecated API usage
- Privacy violations (logging PII patterns)

### Tools

| Platform | Tool | Purpose |
|----------|------|---------|
| Android/Kotlin | Kotlin compiler | Type safety |
| Android/Kotlin | Android Lint | Platform issues |
| Android/Kotlin | Detekt | Code smells |
| Android/Kotlin | Custom lint rules | Privacy violations |
| Backend/TS | TypeScript compiler | Type safety |
| Backend/TS | ESLint | Code quality |
| Both | Semgrep | Security patterns |

### Custom Rules to Implement

```kotlin
// DETECT: Logging user ID
// Pattern: Log.*(.*userId.*)
// Action: Block PR

// DETECT: Logging email
// Pattern: Log.*(.*email.*)
// Action: Block PR

// DETECT: Storing IP address
// Pattern: request\.ip|remoteAddress
// Action: Block PR
```

### CI Integration

```yaml
# Run on every PR
static_analysis:
  - kotlin_compile
  - android_lint (treat warnings as errors for security rules)
  - detekt
  - privacy_lint (custom)
  - typescript_compile
  - eslint
```

---

## Layer 1: Unit Tests

### Coverage Targets

| Module | Target | Rationale |
|--------|--------|-----------|
| `ChunkEncryptor` | 100% | Security critical |
| `KeyManager` | 100% | Security critical |
| `auth.service` | 100% | Security critical |
| `upload logic` | 90% | Core functionality |
| `recording logic` | 90% | Core functionality |
| UI components | 60% | Less critical |
| Utilities | 80% | Reasonable coverage |

### Android/Kotlin Stack

```kotlin
// build.gradle.kts
dependencies {
    testImplementation("org.junit.jupiter:junit-jupiter:5.10.0")
    testImplementation("io.mockk:mockk:1.13.8")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.7.3")
    testImplementation("app.cash.turbine:turbine:1.0.0") // Flow testing
}
```

### Example: Encryption Unit Test

```kotlin
class ChunkEncryptorTest {
    private lateinit var encryptor: ChunkEncryptor

    @BeforeEach
    fun setup() {
        encryptor = ChunkEncryptor()
    }

    @Test
    fun `encrypt then decrypt returns original data`() {
        val original = "test data".toByteArray()
        val key = encryptor.generateKey()

        val encrypted = encryptor.encrypt(original, key)
        val decrypted = encryptor.decrypt(encrypted, key)

        assertArrayEquals(original, decrypted)
    }

    @Test
    fun `encrypted data differs from original`() {
        val original = "test data".toByteArray()
        val key = encryptor.generateKey()

        val encrypted = encryptor.encrypt(original, key)

        assertFalse(original.contentEquals(encrypted))
    }

    @Test
    fun `different keys produce different ciphertext`() {
        val original = "test data".toByteArray()
        val key1 = encryptor.generateKey()
        val key2 = encryptor.generateKey()

        val encrypted1 = encryptor.encrypt(original, key1)
        val encrypted2 = encryptor.encrypt(original, key2)

        assertFalse(encrypted1.contentEquals(encrypted2))
    }

    @Test
    fun `decrypt with wrong key throws`() {
        val original = "test data".toByteArray()
        val correctKey = encryptor.generateKey()
        val wrongKey = encryptor.generateKey()

        val encrypted = encryptor.encrypt(original, correctKey)

        assertThrows<DecryptionException> {
            encryptor.decrypt(encrypted, wrongKey)
        }
    }

    @Test
    fun `key has sufficient entropy`() {
        val keys = (1..1000).map { encryptor.generateKey() }
        val uniqueKeys = keys.toSet()

        assertEquals(1000, uniqueKeys.size) // All unique
        keys.forEach { key ->
            assertEquals(32, key.size) // 256 bits
        }
    }
}
```

### Backend/TypeScript Stack

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'miniflare', // Cloudflare Workers environment
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        'src/services/auth.ts': { lines: 100 },
        'src/services/crypto.ts': { lines: 100 },
      }
    }
  }
})
```

### Example: Auth Service Unit Test

```typescript
import { describe, it, expect, vi } from 'vitest'
import { AuthService } from './auth'

describe('AuthService', () => {
  describe('hashPassword', () => {
    it('produces different hashes for same password with different salts', async () => {
      const auth = new AuthService()
      const password = 'testpassword'

      const hash1 = await auth.hashPassword(password)
      const hash2 = await auth.hashPassword(password)

      expect(hash1).not.toBe(hash2) // Different salts
    })

    it('verifyPassword returns true for correct password', async () => {
      const auth = new AuthService()
      const password = 'testpassword'
      const hash = await auth.hashPassword(password)

      const result = await auth.verifyPassword(password, hash)

      expect(result).toBe(true)
    })

    it('verifyPassword returns false for incorrect password', async () => {
      const auth = new AuthService()
      const hash = await auth.hashPassword('correctpassword')

      const result = await auth.verifyPassword('wrongpassword', hash)

      expect(result).toBe(false)
    })
  })
})
```

---

## Layer 2: Integration Tests

### What Integration Tests Cover

- Camera → Encoder → Encryptor → Storage pipeline
- Auth flow: Signup → Token → Refresh → Protected route
- Upload flow: Chunk → API → R2 → Retrieval
- Offline → Online transition: Queue → Drain → Verify

### Android Integration Tests

```kotlin
@RunWith(AndroidJUnit4::class)
class RecordingIntegrationTest {

    @get:Rule
    val grantPermissionRule: GrantPermissionRule = GrantPermissionRule.grant(
        Manifest.permission.CAMERA,
        Manifest.permission.RECORD_AUDIO
    )

    @Test
    fun recordingProducesEncryptedChunks() = runTest {
        val session = RecordingSession(context, testEndpoint)
        session.initialize(mockSurfaceView)

        session.startRecording()
        delay(5000) // Record for 5 seconds
        session.stopRecording()

        val chunks = session.getLocalChunks()
        assertTrue(chunks.isNotEmpty())

        // Verify chunks are encrypted (don't start with video magic bytes)
        chunks.forEach { chunk ->
            assertFalse(chunk.data.startsWith(VIDEO_MAGIC_BYTES))
        }

        // Verify chunks can be decrypted with session key
        val key = session.getEncryptionKey()
        chunks.forEach { chunk ->
            val decrypted = decrypt(chunk.data, key)
            assertTrue(decrypted.startsWith(VIDEO_MAGIC_BYTES))
        }
    }

    @Test
    fun offlineRecordingQueuesForUpload() = runTest {
        // Simulate offline
        networkController.setOffline()

        val session = RecordingSession(context, testEndpoint)
        session.initialize(mockSurfaceView)

        session.startRecording()
        delay(3000)
        session.stopRecording()

        // Verify chunks are queued
        val queueSize = session.getPendingUploadCount()
        assertTrue(queueSize > 0)

        // Go online
        networkController.setOnline()

        // Wait for queue to drain
        eventually(timeout = 30.seconds) {
            assertEquals(0, session.getPendingUploadCount())
        }

        // Verify all chunks uploaded
        val uploadedChunks = testServer.getUploadedChunks(session.videoId)
        assertEquals(queueSize, uploadedChunks.size)
    }
}
```

### Backend Integration Tests

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { unstable_dev } from 'wrangler'
import type { UnstableDevWorker } from 'wrangler'

describe('Auth Integration', () => {
  let worker: UnstableDevWorker

  beforeAll(async () => {
    worker = await unstable_dev('src/index.ts', {
      experimental: { disableExperimentalWarning: true }
    })
  })

  afterAll(async () => {
    await worker.stop()
  })

  it('full auth flow: signup → login → protected route', async () => {
    const email = `test-${Date.now()}@example.com`
    const password = 'testpassword123'

    // Signup
    const signupRes = await worker.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
    expect(signupRes.status).toBe(201)
    const signupData = await signupRes.json()
    expect(signupData.access_token).toBeDefined()

    // Login
    const loginRes = await worker.fetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
    expect(loginRes.status).toBe(200)
    const loginData = await loginRes.json()

    // Protected route
    const protectedRes = await worker.fetch('/videos', {
      headers: { 'Authorization': `Bearer ${loginData.access_token}` }
    })
    expect(protectedRes.status).toBe(200)

    // Protected route without token
    const unauthorizedRes = await worker.fetch('/videos')
    expect(unauthorizedRes.status).toBe(401)
  })
})
```

---

## Layer 3: E2E Automated Tests

### Tools

| Tool | Use Case | Pros | Cons |
|------|----------|------|------|
| **Maestro** | UI flows | Simple YAML, fast | Less mature |
| **Espresso** | Android UI | Google standard | Verbose |
| **UI Automator** | Cross-app | System-level | Flaky |
| **Appium** | Cross-platform | One test, both platforms | Slow, complex |

**Recommendation:** Maestro for speed and simplicity.

### Maestro E2E Test Example

```yaml
# recording_flow_test.yaml
appId: com.witness.validation

---
- launchApp
- assertVisible: "witness"
- assertVisible: "Ready"

# Tap record button
- tapOn: "Record"
- assertVisible: "Recording"

# Wait and verify upload progress
- waitForAnimationToEnd
- assertVisible:
    text: "Secured through"
    timeout: 10000

# Stop recording
- longPressOn: "Stop"
- assertVisible: "Saved"

# Verify in library
- tapOn: "Library"
- assertVisible: "Today"
```

### CI E2E Pipeline

```yaml
# .github/workflows/e2e.yml
name: E2E Tests

on:
  push:
    branches: [main]
  pull_request:

jobs:
  e2e:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Android Emulator
        uses: reactivecircus/android-emulator-runner@v2
        with:
          api-level: 33
          script: |
            maestro test .maestro/

      - name: Upload test results
        uses: actions/upload-artifact@v4
        with:
          name: maestro-results
          path: ~/.maestro/tests/
```

---

## Layer 4: Synthetic Monitoring (Production)

### What to Monitor

```yaml
synthetic_tests:
  api_health:
    endpoint: "GET /health"
    frequency: "every 1 minute"
    locations: ["us-east", "eu-west", "ap-south"]
    assertion: "status == 200 && responseTime < 500ms"
    alert: "PagerDuty if fails 2 consecutive times"

  auth_flow:
    steps:
      - "POST /auth/signup with test credentials"
      - "Assert 201 or 409 (already exists)"
      - "POST /auth/login"
      - "Assert 200 and token present"
    frequency: "every 5 minutes"
    alert: "PagerDuty if fails"

  upload_roundtrip:
    steps:
      - "POST /upload with test chunk"
      - "GET /chunk/{id}"
      - "Assert content matches"
      - "DELETE test data"
    frequency: "every 10 minutes"
    alert: "PagerDuty if fails"
```

### Tools

- **Checkly**: Great for API monitoring, runs from multiple locations
- **Better Uptime**: Simple uptime monitoring
- **Grafana Synthetic Monitoring**: If self-hosting

---

## Layer 5: Property-Based Testing (Advanced)

For security-critical code, go beyond example-based tests.

```kotlin
// Using kotest property testing
class EncryptionPropertyTest : FunSpec({
    test("encryption is reversible for any input") {
        checkAll(Arb.byteArray(Arb.int(1..10000), Arb.byte())) { input ->
            val key = generateKey()
            val encrypted = encrypt(input, key)
            val decrypted = decrypt(encrypted, key)
            decrypted shouldBe input
        }
    }

    test("different inputs produce different ciphertexts") {
        checkAll(
            Arb.byteArray(Arb.int(100..1000), Arb.byte()),
            Arb.byteArray(Arb.int(100..1000), Arb.byte())
        ) { input1, input2 ->
            assume(input1 != input2)
            val key = generateKey()
            val encrypted1 = encrypt(input1, key)
            val encrypted2 = encrypt(input2, key)
            encrypted1 shouldNotBe encrypted2
        }
    }
})
```

---

## Layer 6: Chaos Testing (Future)

Intentionally break things to verify resilience.

```yaml
chaos_tests:
  network_partition:
    action: "Drop all network traffic for 30 seconds mid-recording"
    expected: "Recording continues locally, uploads resume after"
    frequency: "Weekly in staging"

  storage_full:
    action: "Fill device storage to 99%"
    expected: "Clear warning, graceful degradation, no crash"
    frequency: "Weekly in staging"

  api_errors:
    action: "Return 500 for 50% of upload requests"
    expected: "Retry logic kicks in, eventual success"
    frequency: "Weekly in staging"

  slow_network:
    action: "Throttle to 2G speeds"
    expected: "Upload continues (slower), no timeout crashes"
    frequency: "Weekly in staging"
```

---

## Layer 7: User Testing (LAST RESORT)

### When User Testing is Unavoidable

| Criterion | Why Automation Can't Cover | User Test Design |
|-----------|---------------------------|------------------|
| "Users understand secured status" | Comprehension requires human | 5-user comprehension test |
| "Users trust encryption explanation" | Trust is subjective | Post-onboarding survey |
| "UI is usable under stress" | Stress is hard to simulate | Timed tasks with stress induction |

### Automated Proxies to Reduce User Testing

| Instead of... | Try... |
|---------------|--------|
| "Do users understand X?" | A/B test copy, measure completion rates |
| "Is this confusing?" | Track error rates, retry rates, abandonment |
| "Do users trust this?" | Measure time spent on trust screens (longer = reading = engaging) |
| "Is this usable?" | Measure task completion time, error recovery success |

### When You Must User Test

```yaml
user_test_protocol:
  sample_size: 5-8 users (finds 80% of usability issues)
  recruitment: "Target persona match"
  method: "Unmoderated remote via UserTesting.com or similar"

  recording_comprehension_test:
    task: "Show recording screen, ask what 'Secured through 2:28' means"
    success: ">90% correct (4+ of 5 users)"
    if_fail: "Iterate on copy/design, retest"

  trust_survey:
    when: "After completing onboarding"
    questions:
      - "How confident are you that your videos are encrypted? (1-5)"
      - "How confident are you that Witness cannot see your videos? (1-5)"
    success: "Average >4.0"
```

---

## Implementation Phases

### Alpha (Week 1-2)

| Priority | Task | Effort |
|----------|------|--------|
| 1 | Setup CI with lint + compile | 1 day |
| 2 | Unit tests for ChunkEncryptor | 1 day |
| 3 | Unit tests for KeyManager | 1 day |
| 4 | Unit tests for auth.service | 1 day |
| 5 | API health synthetic monitor | 0.5 day |
| 6 | Sentry integration (sanitized) | 1 day |

**Exit criteria:** Security-critical code has 100% unit test coverage.

### Beta (Week 3-6)

| Priority | Task | Effort |
|----------|------|--------|
| 1 | Integration tests for recording flow | 3 days |
| 2 | Integration tests for auth flow | 2 days |
| 3 | Maestro E2E for happy path | 2 days |
| 4 | Backend integration tests | 2 days |
| 5 | Synthetic monitoring for auth + upload | 1 day |

**Exit criteria:** Full happy path covered by automated tests.

### MVP (Week 7-10)

| Priority | Task | Effort |
|----------|------|--------|
| 1 | E2E tests for error paths | 3 days |
| 2 | Offline scenario E2E | 2 days |
| 3 | Property-based tests for crypto | 2 days |
| 4 | Load testing backend | 2 days |
| 5 | Chaos testing in staging | 2 days |

**Exit criteria:** Confidence to ship to real users.

---

## Test Naming Convention

```
test_<what>_<condition>_<expected>

Examples:
- test_encrypt_validInput_returnsEncryptedData
- test_encrypt_emptyInput_throwsException
- test_upload_networkTimeout_retriesThreeTimes
- test_login_wrongPassword_returns401
```

---

## CI Pipeline

```yaml
# Full pipeline
stages:
  - static_analysis    # 1 min - blocks on failure
  - unit_tests         # 2 min - blocks on failure
  - build              # 3 min - blocks on failure
  - integration_tests  # 5 min - blocks on failure
  - e2e_tests          # 10 min - blocks on failure
  - deploy_staging     # 2 min
  - synthetic_tests    # 5 min - blocks promotion to prod
  - deploy_prod        # 2 min (manual trigger)
```

---

## Flaky Test Policy

1. **First flake:** Investigate and fix within 24 hours
2. **Second flake:** Quarantine test, create ticket
3. **Quarantined >1 week:** Delete test (it's not providing value)

Flaky tests erode trust in the test suite. Better to have fewer reliable tests than many flaky ones.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-02 | Initial version |
