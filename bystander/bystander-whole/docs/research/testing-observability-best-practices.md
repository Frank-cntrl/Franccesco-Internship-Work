# Testing and Observability Best Practices for Privacy-Focused Applications

**Research Document for Witness Project**
**Date:** February 2026

---

## Executive Summary

This research document synthesizes best practices from leading privacy-focused applications (Signal, ProtonMail, 1Password, Bitwarden) and industry standards to inform Witness's testing and observability framework. Key takeaways:

### Testing
1. **Security-critical code requires 90-100% test coverage**, with focus on branch coverage and MC/DC (Modified Condition/Decision Coverage), not just statement coverage
2. **Encryption testing requires abstraction layers** that allow mocking cryptographic operations without exposing keys
3. **Open source and third-party audits** are essential for security-critical applications
4. **CI/CD integration with SAST** (Static Application Security Testing) is standard practice
5. **Hardware security (HSM/Secure Enclave) cannot be directly tested on emulators** - requires abstraction patterns

### Observability
1. **Signal collects zero analytics** - relies on in-house support for feedback
2. **Differential privacy** (Apple's approach) allows aggregate insights without individual tracking
3. **Privacy-preserving alternatives exist** to Firebase Analytics (TelemetryDeck, PostHog self-hosted, Plausible)
4. **GDPR requires explicit consent** for telemetry; CCPA requires opt-out capability
5. **Error tracking (Sentry) can be GDPR-compliant** with proper configuration, or self-hosted alternatives exist

### Success Criteria
1. **SLIs should be ratios** (good events / total events) for easy error budget calculation
2. **Focus on system boundaries**, not individual components
3. **HEART framework** (Happiness, Engagement, Adoption, Retention, Task Success) is recommended for UX metrics

### Critical Risks
1. **Insufficient test coverage in encryption code** has led to major vulnerabilities (Heartbleed, ROCA, Apple's goto fail)
2. **Over-collection of telemetry** has resulted in massive GDPR fines (H&M: EUR 35.3M, Amazon: EUR 32M)
3. **Device fragmentation** is the #1 mobile testing challenge
4. **53% of users uninstall apps** that crash or freeze

---

## Part 1: Testing Best Practices

### 1.1 How Security-Critical Apps Approach Testing

#### Signal
- **Open Source Structure**: All source code (mobile clients, desktop, server) published under AGPL-3.0-only license on GitHub
- **Integration Tests**: Dedicated `integration-tests` directory in Signal-Server repository
- **Security Audits**: Formal audit by independent researchers; received perfect score on EFF's secure messaging scorecard
- **Cryptographic Library**: Signal Protocol audited by Cure53 with glowing reviews
- **Community Review**: Continuous peer review on GitHub by security experts
- **Bug Response**: Critical bugs (e.g., Project Zero CVE-2019) fixed same day as reported

Sources: [Signal Wikipedia](https://en.wikipedia.org/wiki/Signal_(software)), [Signal GitHub](https://github.com/signalapp/Signal-Server/tree/main/integration-tests), [CyberScoop Security Audit](https://cyberscoop.com/signal-security-audit-encryption-facebook-messenger-whatsapp/)

#### ProtonMail
- **Open Source**: All Proton applications open source on GitHub
- **Independent Audits**: Securitum (300+ security projects/year, including European banks) audits before release
- **Cryptographic Library Audits**: OpenPGPjs library audited by Cure53
- **Vulnerability Disclosure Program**: Bug bounty with legal safe harbor for researchers
- **Third-Party Findings**: Sonar Research discovered vulnerabilities in 2022 (fixed without exploitation)

Sources: [Proton Security Audit](https://proton.me/blog/security-audit), [Proton OpenPGPjs Audit](https://proton.me/blog/openpgpjs-protonmail-security-audit), [Proton Open Source](https://proton.me/community/open-source)

#### 1Password
- **256-bit AES-GCM Encryption**: End-to-end encryption with PBKDF2-HMAC-SHA256 key derivation
- **Extensive Third-Party Audits**: 25+ security audits published on Trust Center
- **Penetration Testing**: Regular engagements (Independent Security Evaluators, Onica)
- **ISO Certifications**: ISO 27001:2022, 27017:2015, 27018:2019, 27701:2019
- **Bug Bounty**: Industry's largest bug bounty program

Sources: [1Password Security Model](https://support.1password.com/1password-security/), [1Password Security Assessments](https://support.1password.com/security-assessments/)

#### Bitwarden
- **Open Source**: All source code on GitHub under public license
- **Annual Audits**: Cure53 (2018), Mandiant, IOActive (mobile apps), Fracture Labs (penetration testing)
- **SAST in CI/CD**: Static Application Security Testing automated in continuous integration pipelines
- **Compliance**: SOC 2 Type 2, SOC 3, HIPAA, GDPR, CCPA compliant
- **HackerOne Bug Bounty**: Public vulnerability disclosure program

Sources: [Bitwarden Security Audit](https://bitwarden.com/help/is-bitwarden-audited/), [Bitwarden Security Whitepaper](https://bitwarden.com/help/bitwarden-security-white-paper/)

### 1.2 Testing Encryption Without Exposing Keys

#### Best Practices from OWASP and Industry

1. **Test in Isolated Environments**
   - Use dedicated test environments separate from production
   - Never use production keys in testing

2. **Use Mock Data and Test Keys**
   - Generate separate test key pairs
   - Use deterministic keys for reproducible tests
   - Never commit real keys to version control

3. **Abstraction Layers**
   - Create interfaces for cryptographic operations
   - Mock the crypto layer in unit tests
   - Use real crypto only in integration tests

4. **Hardware Security Mocking**
   - Android emulators report no HSM capability (even for devices that have it)
   - iOS simulators report Secure Enclave as available
   - Use abstraction to mock hardware security in tests
   - Consider software simulators like wolfTPM for TPM testing

5. **Secure Key Storage Verification**
   - Test that keys are stored in HSMs or encrypted vaults
   - Verify keys aren't exposed in logs or error messages
   - Test key rotation and recovery procedures

6. **Automated Security Testing**
   - Integrate SAST/DAST tools in CI/CD (OpenSSL, Burp Suite)
   - Use fuzzing for cryptographic code
   - Validate encryption at system boundaries

Sources: [OWASP Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html), [OWASP Key Management](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html)

#### Code Pattern: Crypto Abstraction for Testing

```kotlin
// Interface for crypto operations
interface CryptoProvider {
    fun encrypt(data: ByteArray, key: ByteArray): EncryptedData
    fun decrypt(data: EncryptedData, key: ByteArray): ByteArray
    fun generateKey(): ByteArray
}

// Production implementation using real crypto
class SecureEnclaveProvider : CryptoProvider {
    override fun encrypt(data: ByteArray, key: ByteArray): EncryptedData {
        // Real AES-GCM encryption with Secure Enclave
    }
}

// Test implementation with deterministic behavior
class TestCryptoProvider : CryptoProvider {
    override fun encrypt(data: ByteArray, key: ByteArray): EncryptedData {
        // Predictable output for testing
        return EncryptedData(data.reversedArray(), nonce = ByteArray(12))
    }
}
```

### 1.3 Recommended Test Coverage for Security-Critical Code

| Code Type | Recommended Coverage | Standard Reference |
|-----------|---------------------|-------------------|
| Security-critical | **90-100%** | IEEE, IEC 61508, industry consensus |
| Safety-critical (aviation) | **100%** | DO-178B |
| Mission-critical (medical, automotive) | **90-100%** | IEC 61508:2010 |
| General application code | 70-80% | Industry benchmark |

#### Coverage Metrics to Track

1. **Statement Coverage**: Minimum baseline; 100% doesn't guarantee quality
2. **Branch Coverage**: More important for security code; tests all decision paths
3. **MC/DC (Modified Condition/Decision Coverage)**: Required for highest-criticality systems
4. **Exception Flow Coverage**: Critical for security - many bugs hide in error handling

#### Important Caveats

- "Even 100% code coverage is estimated to only expose about half the faults in a system"
- Focus on **meaningful tests**, not just hitting coverage numbers
- Test edge cases: error handling, exception flows, boundary conditions
- Security code should have higher coverage than application code

Sources: [QT Code Coverage](https://www.qt.io/quality-assurance/blog/is-70-80-90-or-100-code-coverage-good-enough), [Parasoft Safety-Critical](https://www.parasoft.com/blog/how-to-obtain-100-structural-code-coverage-of-safety-critical-systems/)

### 1.4 Integration Testing with E2E Encryption

#### Testing Strategies

1. **Mock External Dependencies, Not Crypto**
   - Mock network calls, not encryption itself
   - Verify encrypted data is actually encrypted (randomness check)
   - Test key exchange flows end-to-end

2. **Verification Approaches**
   - Verify data sent from client is random (not plaintext)
   - Verify data received from server matches what was sent
   - Verify key never leaves client in plaintext

3. **Contract Testing**
   - Verify "conversations" at integration points
   - Ensure server can't decrypt client data (E2E verification)
   - Test that wrong keys fail decryption

4. **When NOT to Mock**
   - Don't mock authentication in E2E tests
   - Don't mock crypto in integration tests
   - Keep smoke tests that use real services

Sources: [IronCore Labs E2E Testing](https://ironcorelabs.com/blog/2024/test-end-to-end-encryption-claims/), [DZone Mocking](https://dzone.com/articles/mocking-importance-in-integration-e2e-testing)

### 1.5 Common Failure Modes in Testing Encrypted Apps

#### Cryptographic Failures (OWASP Top 10)

1. **Hardcoded Keys**: Keys in source code or config files
2. **Weak Key Generation**: Using system time or predictable sources (Linux.Encoder ransomware case)
3. **Implementation Bugs**: Apple's "goto fail" bug, Heartbleed, ROCA vulnerability
4. **Side-Channel Attacks**: Cache timing, power analysis (especially with HSM/TEE)
5. **Missing Certificate Validation**: Accepting invalid signatures

#### Testing Failures

1. **Missing Test Cases**: Integration tests fail to catch bugs present in production
2. **Staging/Production Disparity**: Different workloads expose different bugs
3. **Monitoring Gaps**: Missing alerts for cryptographic failures

Sources: [OWASP Cryptographic Failures](https://owasp.org/Top10/A02_2021-Cryptographic_Failures/), [Heartbleed](https://www.heartbleed.com/)

---

## Part 2: Observability Best Practices

### 2.1 Privacy-Preserving Telemetry Approaches

#### Signal's Approach: Zero Telemetry

Signal explicitly states:
- **No analytics or telemetry collected** about how people use Signal
- Relies on **in-house support team** for user feedback
- Philosophy: "The only winning move for services that care about your privacy is to not collect any sensitive data in the first place"

**What Signal Does Collect** (minimal):
- Phone number (required for service)
- Hashed contact information (optional, for contact discovery)
- Technical tokens (authentication, push notifications)

**Trade-off**: This approach requires a dedicated support team and forgoes data-driven product decisions.

Sources: [Signal Privacy Policy](https://signal.org/legal/), [Signal GDPR](https://support.signal.org/hc/en-us/articles/360007059412-Signal-and-the-General-Data-Protection-Regulation-GDPR)

### 2.2 Apple's Differential Privacy

#### How It Works

1. **On-Device Privatization**: Data is made differentially private before leaving the device
2. **Noise Addition**: Random noise added to make individual identification impossible
3. **Aggregation**: Server only sees aggregated, noisy data
4. **Privacy Parameters**: Per-event privacy parameter (epsilon) based on data sensitivity
5. **Daily Limits**: Limits on privatized records transmitted per day

#### Algorithms Used
- **CMS (Count Mean Sketch)**: For known dictionaries
- **HCMS (Hadamard Count Mean Sketch)**: Improved efficiency
- **SFP (Sequence Fragment Puzzle)**: For unknown dictionaries

#### Applications
- Photos Memories: Location-category pairs
- Emoji usage patterns
- Apple Intelligence (iOS 18.5+): Genmoji, Image Playground training

#### Critical Analysis
- Per-datum privacy loss: 1-2 epsilon
- Daily aggregate privacy loss: Up to 16 epsilon for some applications
- Privacy budget renews daily

Sources: [Apple Differential Privacy Overview](https://www.apple.com/privacy/docs/Differential_Privacy_Overview.pdf), [Apple ML Research](https://machinelearning.apple.com/research/learning-with-privacy-at-scale)

### 2.3 Aggregation Techniques

| Technique | Description | Pros | Cons |
|-----------|-------------|------|------|
| **K-Anonymity** | Each record indistinguishable from k-1 others | Simple concept | Can be defeated with auxiliary data |
| **L-Diversity** | K-anonymity + diversity in sensitive attributes | Better than k-anonymity | Complex to implement |
| **T-Closeness** | Distribution of sensitive attribute close to overall | Strong privacy | May lose utility |
| **Differential Privacy** | Mathematically provable privacy guarantees | Gold standard | Reduces data accuracy |
| **Bucketing** | Group values into ranges | Simple, preserves trends | Loses precision |

#### Recommended Approach for Witness

Given the sensitivity of the use case:
1. **Minimize Collection**: Only collect what's essential for service operation
2. **On-Device Processing**: Process data locally when possible
3. **Aggregate at Source**: If telemetry needed, aggregate before transmission
4. **No User Identifiers**: Never link telemetry to user identity

### 2.4 GDPR/CCPA Implications for Telemetry

#### GDPR Requirements

| Requirement | Implication for Telemetry |
|-------------|--------------------------|
| **Lawful Basis** | Need consent or legitimate interest |
| **Consent** | Must be explicit, granular, withdrawable |
| **Data Minimization** | Collect only what's necessary |
| **Purpose Limitation** | Use only for stated purposes |
| **Right to Erasure** | Must be able to delete user data |
| **Right to Access** | Users can request their data |

**Penalties**: Up to EUR 20M or 4% of global revenue (whichever higher)

#### CCPA Requirements

| Requirement | Implication for Telemetry |
|-------------|--------------------------|
| **Notice** | Disclose what's collected and why |
| **Opt-Out** | "Do Not Sell/Share" must be honored |
| **Right to Delete** | Honor deletion requests |
| **Non-Discrimination** | Can't penalize users who opt out |

**Applies to**: Businesses with > $25M revenue, or handling data of 100K+ consumers

**Penalties**: $7,500/intentional violation, $2,500/unintentional

Sources: [TrustArc Data Minimization](https://trustarc.com/resource/data-minimization-gdpr-ccpa-privacy-laws/), [California CCPA](https://oag.ca.gov/privacy/ccpa)

### 2.5 Privacy-Preserving Analytics Tools

#### Recommended for Witness

| Tool | Type | Privacy Features | Best For |
|------|------|-----------------|----------|
| **TelemetryDeck** | Cloud | No PII, mathematically impossible to identify users | Mobile analytics |
| **PostHog** | Self-hosted | Full data control, EU hosting option | Product analytics |
| **Plausible** | Self-hosted | No cookies, GDPR-compliant by design | Website analytics |
| **Aptabase** | Open source | Privacy-first, built for mobile/desktop | App analytics |
| **Countly** | Self-hosted | 100% data ownership, GDPR/HIPAA/CCPA | Enterprise |

#### Tools to Avoid

| Tool | Concern |
|------|---------|
| **Firebase Analytics** | Google ecosystem, data sharing concerns |
| **Google Analytics** | GDPR violations, cross-site tracking |
| **Facebook Analytics** | Meta data practices |

#### Error Tracking Options

| Tool | Privacy Approach | Recommendation |
|------|-----------------|----------------|
| **Sentry** | GDPR-compliant, EU hosting, Relay for scrubbing | Acceptable with configuration |
| **Bugsink** | Self-hosted, drop-in Sentry replacement | Best for full control |
| **GlitchTip** | Open source, Sentry API compatible | Good alternative |

Sources: [TelemetryDeck](https://telemetrydeck.com/), [PostHog Open Source](https://posthog.com/blog/best-open-source-analytics-tools), [Plausible](https://plausible.io/self-hosted-web-analytics)

---

## Part 3: Success Criteria Patterns

### 3.1 SRE SLI/SLO Format

#### Definitions

- **SLI (Service Level Indicator)**: Quantitative measure of service level
- **SLO (Service Level Objective)**: Target value/range for an SLI
- **SLA (Service Level Agreement)**: Contractual promise with consequences

#### Recommended SLI Format

```
SLI = (Number of good events) / (Total number of events)
```

**Properties**:
- Ranges from 0% to 100%
- 0% = nothing works, 100% = nothing broken
- Error budget = 100% - SLO target

#### Example SLIs for Witness

| Service | SLI | Target SLO |
|---------|-----|------------|
| Video Upload | Successful chunk uploads / Total chunk uploads | 99.9% |
| Key Recovery | Successful key recoveries / Total recovery attempts | 99.99% |
| Video Playback | Successful decryption + plays / Total playback attempts | 99.5% |
| API Latency | Requests < 200ms / Total requests | 95% |

#### Availability Reference

| Availability | Downtime/Year | Term |
|--------------|---------------|------|
| 99% | 3.65 days | "Two nines" |
| 99.9% | 8.76 hours | "Three nines" |
| 99.99% | 52.6 minutes | "Four nines" |
| 99.999% | 5.26 minutes | "Five nines" |

Sources: [Google SRE Book](https://sre.google/sre-book/service-level-objectives/), [Google Cloud SRE Blog](https://cloud.google.com/blog/products/devops-sre/sre-fundamentals-sli-vs-slo-vs-sla)

### 3.2 Product Success Metrics

#### HEART Framework (Google)

| Dimension | Description | Example Metric |
|-----------|-------------|----------------|
| **Happiness** | User satisfaction | NPS, CSAT, app store rating |
| **Engagement** | User involvement | Sessions/week, recording duration |
| **Adoption** | New user uptake | Signups, first recording completion |
| **Retention** | Continued use | D7/D30 retention, churn rate |
| **Task Success** | Task completion | Recording → upload success rate |

#### Pirate Metrics (AARRR)

| Stage | Description | Example |
|-------|-------------|---------|
| **Acquisition** | User discovery | Website visits, app installs |
| **Activation** | First value | First successful recording |
| **Adoption** | Regular use | Weekly active users |
| **Retention** | Continued use | Monthly retention |
| **Revenue** | Monetization | Paid conversion rate |
| **Referral** | Viral growth | Invite acceptance rate |

Sources: [Sequoia Metrics](https://articles.sequoiacap.com/defining-product-success-metrics-and-goals), [Product School Success Metrics](https://productschool.com/blog/analytics/product-success)

### 3.3 Privacy-Preserving UX Metrics

#### What to Track (Without Invasive Collection)

| Metric | Privacy-Safe Method |
|--------|-------------------|
| Feature adoption | Aggregate counts, no user IDs |
| Task success rate | Client-side calculation, summary only |
| Error rates | Aggregate error counts |
| Performance | P50/P95 latency aggregates |
| Crash-free sessions | Percentage, not individual reports |

#### What NOT to Track

- Individual user journeys
- Session recordings (Fullstory, Hotjar)
- Personal device information
- Location data
- Cross-app behavior

#### Platform Constraints

- **Apple ATT**: ~85% of users opt out of tracking
- **Google Play Data Safety**: Must declare all data collection
- **App Store Privacy Labels**: Public disclosure of practices

Sources: [Braze Mobile Metrics](https://www.braze.com/resources/articles/essential-mobile-app-metrics-formulas), [PostHog Mobile Analytics](https://posthog.com/product-engineers/mobile-app-metrics-kpis)

---

## Part 4: Risk Analysis

### 4.1 Common Mobile App Testing Failures

#### Top Bug Categories

| Bug Type | Frequency | User Impact |
|----------|-----------|-------------|
| Performance/Slow UI | Very High | 53% uninstall |
| Crashes | High | 53% uninstall |
| Battery drain | High | User frustration |
| Memory leaks | Medium | Crashes over time |
| Network handling | High | Failed operations |
| Form validation | Medium | User errors |
| UI/Display issues | High | Usability issues |

#### Key Statistics

- **53% of users** uninstall apps that crash, freeze, or have performance issues
- **51% of users** leave after experiencing just one or a few bugs in a single day
- Device fragmentation is the #1 testing challenge

Sources: [LambdaTest Mobile Testing Challenges](https://www.lambdatest.com/blog/mobile-app-testing-challenges/), [Shake Bug Statistics](https://www.shakebugs.com/blog/app-bugs-statistics/)

### 4.2 Observability Gaps Leading to Incidents

#### Common Gaps (from Google SRE)

1. **Missing test cases** in staging that exist in production workloads
2. **Configuration disparity** between staging and production
3. **Insufficient rate limits** on automation
4. **Missing alerts** for gradual degradation
5. **Incomplete monitoring** of dependent services

#### Case Study: Google Rack Decommission Incident

A routine rack decommission led to increased service latency. A bug in maintenance automation, combined with insufficient rate limits, caused thousands of servers carrying production traffic to go offline simultaneously.

**Root Cause**: Monitoring gap + missing rate limits

Sources: [Google SRE Postmortem Culture](https://sre.google/workbook/postmortem-culture/)

### 4.3 Privacy Breaches from Over-Collection

#### Major GDPR Fines

| Company | Fine | Violation |
|---------|------|-----------|
| **Meta** | EUR 1.2B | Cross-border data transfer |
| **Amazon** | EUR 746M | Cookie consent violations |
| **WhatsApp** | EUR 225M | Transparency failures |
| **H&M** | EUR 35.3M | Employee data over-collection |
| **Amazon France** | EUR 32M | Intrusive employee monitoring |
| **Google** | EUR 50M | Consent and transparency |

#### Case Study: H&M Employee Data

H&M collected sensitive employee data through gossip and "whispering campaigns" to create profiles including:
- Medical records, diagnoses, symptoms
- Private details about vacations and family affairs

**Result**: EUR 35.3M fine, compensation plan for employees

#### Key Lessons

1. **Collect only what's necessary** - data minimization reduces risk
2. **Explicit consent required** - opt-in, not opt-out for GDPR
3. **Transparency mandatory** - disclose all collection practices
4. **Access controls essential** - prevent unauthorized internal access

Sources: [GDPR EU Breach Examples](https://www.gdpreu.org/gdpr-breach-examples-real%E2%80%91world-cases-key-lessons-what-you-can-learn/), [Termly GDPR Fines](https://termly.io/resources/articles/biggest-gdpr-fines/)

### 4.4 Security Bugs Proper Testing Would Have Caught

#### Heartbleed (CVE-2014-0160)

- **Bug**: Buffer over-read in OpenSSL
- **Impact**: Allowed reading memory of systems protected by SSL/TLS
- **Exposed**: Secret keys, passwords, actual content
- **Testing Gap**: Insufficient bounds checking tests, no fuzzing

#### Apple "goto fail" (CVE-2014-1266)

- **Bug**: Misplaced goto statement caused iOS/OS X to accept invalid signatures
- **Impact**: TLS key exchange could be bypassed
- **Testing Gap**: No branch coverage test for error path

```c
if ((err = SSLHashSHA1.update(&hashCtx, &signedParams)) != 0)
    goto fail;
    goto fail;  // ALWAYS EXECUTED - no test caught this
```

#### ROCA Vulnerability (Infineon Chips)

- **Bug**: Flawed key generation in TPM chips since 2012
- **Impact**: RSA keys easier to crack, millions of devices affected
- **Testing Gap**: Cryptographic implementation passed standardization without being spotted

#### Key Lesson

"Fuzzing approaches can also be part of library test suites or continuous integration in order to run before any versions are released."

Sources: [Heartbleed](https://www.heartbleed.com/), [OWASP Cryptographic Failures](https://owasp.org/Top10/A02_2021-Cryptographic_Failures/), [ROCA](https://www.internetsociety.org/blog/2017/11/roca-encryption-vulnerability/)

---

## Part 5: Recommended Tools for Witness Stack

### 5.1 Android/Kotlin Unit Testing

#### Recommended Stack

```kotlin
// build.gradle.kts
dependencies {
    // JUnit 5
    testImplementation("org.junit.jupiter:junit-jupiter:5.9.2")

    // MockK for Kotlin mocking
    testImplementation("io.mockk:mockk:1.13.5")

    // Kotest assertions (use with JUnit5)
    testImplementation("io.kotest:kotest-assertions-core:5.8.0")

    // Optional: Kotest runner
    testImplementation("io.kotest:kotest-runner-junit5:5.8.0")

    // Coroutines testing
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.7.3")
}
```

#### Key Practices

1. **Use MockK for Kotlin-native mocking**
   ```kotlin
   @ExtendWith(MockKExtension::class)
   class CryptoServiceTest {
       @MockK
       lateinit var cryptoProvider: CryptoProvider

       @Test
       fun `should encrypt data with provided key`() {
           every { cryptoProvider.encrypt(any(), any()) } returns EncryptedData(...)
           // test
           verify { cryptoProvider.encrypt(testData, testKey) }
       }
   }
   ```

2. **Use Kotest matchers for readability**
   ```kotlin
   result shouldBe expected
   encrypted shouldNotBe plaintext
   errors shouldHaveSize 0
   ```

3. **Coroutines testing with `coEvery`**
   ```kotlin
   coEvery { service.uploadChunk(any()) } returns Success
   ```

Sources: [MockK](https://mockk.io/), [Best Practices for Unit Testing](https://dev.to/rchugunov/best-practices-for-unit-testing-android-apps-with-mockk-kotest-and-others-35j9)

### 5.2 Integration Testing for E2E Encrypted Apps

#### Strategy for Witness

```kotlin
// Integration test pattern for encrypted video upload
class VideoUploadIntegrationTest {

    // Use real crypto provider, mock network
    private val cryptoProvider = RealCryptoProvider()
    private val mockNetwork = mockk<NetworkClient>()

    @Test
    fun `encrypted chunk should not contain plaintext`() {
        val plaintext = "test video frame data".toByteArray()
        val key = cryptoProvider.generateKey()

        val encrypted = cryptoProvider.encrypt(plaintext, key)

        // Verify actual encryption
        encrypted.ciphertext shouldNotContain plaintext
        encrypted.ciphertext.size shouldBeGreaterThan plaintext.size

        // Verify decryption works
        val decrypted = cryptoProvider.decrypt(encrypted, key)
        decrypted shouldBe plaintext
    }

    @Test
    fun `wrong key should fail decryption`() {
        val encrypted = cryptoProvider.encrypt(data, correctKey)

        shouldThrow<DecryptionException> {
            cryptoProvider.decrypt(encrypted, wrongKey)
        }
    }
}
```

### 5.3 E2E Mobile Testing

#### Recommendation: Maestro for Initial Development

**Why Maestro**:
- Cross-platform (Android + iOS)
- YAML-based, no code required
- Built-in flakiness tolerance
- Fast CI integration
- Good for smoke tests and happy paths

```yaml
# flows/recording-flow.yaml
appId: com.witness.app
---
- launchApp
- tapOn: "Start Recording"
- assertVisible: "Recording..."
- scroll
- tapOn: "Stop Recording"
- assertVisible: "Upload Complete"
```

**When to Add Espresso**:
- Complex gestures
- Performance-critical tests
- Deep UI state verification
- Platform-specific features

Sources: [Maestro GitHub](https://github.com/mobile-dev-inc/Maestro), [QA Wolf Mobile E2E Guide](https://www.qawolf.com/blog/the-best-mobile-e2e-testing-frameworks-in-2025-strengths-tradeoffs-and-use-cases)

### 5.4 Cloudflare Workers Testing

#### Recommended: Vitest with Workers Pool

```typescript
// vitest.config.ts
import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.toml' },
      },
    },
  },
});
```

```typescript
// src/index.test.ts
import { env, SELF } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';

describe('Video API', () => {
  it('should reject unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/video/123');
    expect(response.status).toBe(401);
  });

  it('should accept valid auth tokens', async () => {
    const response = await SELF.fetch('https://example.com/video/123', {
      headers: { Authorization: 'Bearer valid-token' }
    });
    expect(response.status).toBe(200);
  });
});
```

**Key Features**:
- Tests run in actual Workers runtime (workerd)
- Access to real bindings (R2, D1, KV)
- Isolated storage per test
- Hot module reloading

Sources: [Cloudflare Vitest Integration](https://developers.cloudflare.com/workers/testing/vitest-integration/), [Cloudflare Testing Blog](https://blog.cloudflare.com/workers-vitest-integration/)

### 5.5 Privacy-Preserving Observability Stack

#### Recommended Stack for Witness

| Need | Tool | Deployment |
|------|------|------------|
| **Mobile Analytics** | TelemetryDeck | Cloud (privacy-first) |
| **Error Tracking** | Bugsink | Self-hosted |
| **Web Analytics** | Plausible CE | Self-hosted |
| **Performance Monitoring** | OpenTelemetry | Self-hosted |
| **Alerting** | Prometheus + Alertmanager | Self-hosted |

#### Configuration for Bugsink (Sentry Alternative)

```python
# settings.py
SENTRY_DSN = "https://key@your-bugsink-server.com/1"
```

```kotlin
// Android initialization
Sentry.init { options ->
    options.dsn = "https://key@your-bugsink-server.com/1"
    options.sendDefaultPii = false
    options.attachStacktrace = true
}
```

#### TelemetryDeck Integration

```swift
// iOS
import TelemetryClient

TelemetryDeck.initialize(config: .init(
    appID: "YOUR_APP_ID"
))

// Send anonymous signal
TelemetryDeck.signal("recordingStarted")
```

```kotlin
// Android
TelemetryDeck.initialize(
    application = this,
    configuration = TelemetryConfiguration("YOUR_APP_ID")
)

// Send anonymous signal
TelemetryDeck.signal("recordingStarted")
```

Sources: [TelemetryDeck](https://telemetrydeck.com/), [Bugsink GDPR](https://www.bugsink.com/gdpr/)

---

## Part 6: Witness-Specific Recommendations

### 6.1 Testing Strategy

#### Coverage Targets

| Layer | Target Coverage | Priority |
|-------|----------------|----------|
| Encryption/Crypto | 100% | P0 |
| Key Management | 100% | P0 |
| Network/Upload | 90% | P0 |
| Video Processing | 85% | P1 |
| UI/Recording | 80% | P1 |
| Settings/Config | 70% | P2 |

#### Test Pyramid

```
            /\
           /  \
          / E2E \  (10% - Maestro)
         /______\
        /        \
       /Integration\ (30% - Real crypto, mock network)
      /______________\
     /                \
    /     Unit Tests   \ (60% - MockK, Kotest)
   /____________________\
```

### 6.2 Observability Strategy

#### What to Collect

| Signal | Method | Privacy |
|--------|--------|---------|
| App crashes | Bugsink (self-hosted) | Anonymized stack traces |
| Feature usage | TelemetryDeck (aggregate) | No user IDs |
| Upload success rate | Server-side aggregate | No user correlation |
| API latency | OpenTelemetry (P50/P95) | No request content |

#### What NOT to Collect

- Video content (never)
- User location
- Device identifiers
- Individual usage patterns
- Recording timestamps with user IDs

### 6.3 SLI/SLO Definitions

```yaml
# witness-slos.yaml
slos:
  - name: video-upload-success
    sli: successful_chunk_uploads / total_chunk_uploads
    target: 99.9%
    window: 7d

  - name: key-recovery-success
    sli: successful_recoveries / total_recovery_attempts
    target: 99.99%
    window: 30d

  - name: video-playback-success
    sli: successful_playbacks / total_playback_attempts
    target: 99.5%
    window: 7d

  - name: api-latency-p95
    sli: requests_under_500ms / total_requests
    target: 95%
    window: 1d
```

---

## References

### Testing
- [Signal GitHub](https://github.com/signalapp/Signal-Server)
- [Proton Security Audits](https://proton.me/blog/security-audit)
- [1Password Security Assessments](https://support.1password.com/security-assessments/)
- [Bitwarden Compliance](https://bitwarden.com/help/is-bitwarden-audited/)
- [OWASP Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- [OWASP Key Management](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html)
- [MockK](https://mockk.io/)
- [Cloudflare Vitest Integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)

### Observability
- [Signal Privacy Policy](https://signal.org/legal/)
- [Apple Differential Privacy](https://www.apple.com/privacy/docs/Differential_Privacy_Overview.pdf)
- [ARX Data Anonymization](https://arx.deidentifier.org/)
- [TelemetryDeck](https://telemetrydeck.com/)
- [PostHog Open Source](https://posthog.com/)
- [Plausible Analytics](https://plausible.io/)

### Success Criteria
- [Google SRE Book](https://sre.google/sre-book/service-level-objectives/)
- [Google SRE Workbook](https://sre.google/workbook/implementing-slos/)
- [HEART Framework - Google](https://research.google/pubs/pub36299/)

### Risk Analysis
- [GDPR EU Breach Examples](https://www.gdpreu.org/)
- [Heartbleed](https://www.heartbleed.com/)
- [OWASP Cryptographic Failures](https://owasp.org/Top10/A02_2021-Cryptographic_Failures/)
- [Mobile Testing Challenges](https://www.lambdatest.com/blog/mobile-app-testing-challenges/)

### Compliance
- [GDPR Official](https://gdpr.eu/)
- [California CCPA](https://oag.ca.gov/privacy/ccpa)
- [Sentry GDPR Best Practices](https://sentry.io/trust/privacy/gdpr-best-practices/)

---

*Document prepared for Witness Project testing and observability framework development.*
