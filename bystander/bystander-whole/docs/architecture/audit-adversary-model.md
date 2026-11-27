# Adversary Model Completeness Audit

**Date:** 2026-02-07
**Source:** Phase 1b of architecture completeness audit
**Agent:** Claude Opus 4.6

<!-- Full output from Phase 1b agent preserved for reference -->

## Steps Taken

43 files read across witness-project and witness-library repos. 15 web searches covering Signal/SecureDrop threat models, Cellebrite/GrayKey forensics, legal compulsion (CLOUD Act, IPA), DV survivor digital safety, journalist source protection, Pegasus spyware, IMSI catchers, geofence warrants, EncroChat/AN0M, ICE surveillance, protest technology.

## Existing Documented Adversaries (6)

| # | Adversary | Source | Status |
|---|-----------|--------|--------|
| A1 | Law Enforcement with Subpoena/Court Order | ARCHITECTURE.md, SECURITY-MODEL.md | PARTIALLY MODELED - missing CLOUD Act, IPA |
| A2 | Curious/Compromised Server Operator | SECURITY-MODEL.md, PRIVACY-REDLINES.md | MODELED - zero-knowledge boundary defined |
| A3 | Network Attacker (MITM) | SECURITY-MODEL.md (archived) | PARTIALLY MODELED - cert pinning is a gap |
| A4 | Abusive Intimate Partner | TRUSTED-CONTACTS-SPEC.md (archived), KEY-RECOVERY-DECISIONS.md | PARTIALLY MODELED - not systematic |
| A5 | Storage Abuse Actor | ARCHITECTURE.md (archived), anti-abuse-mechanisms.md | DESIGN-LEVEL ONLY |
| A6 | Device Thief (Opportunistic) | SECURITY-MODEL.md (archived), RISK-ASSESSMENT.md (archived) | PARTIALLY MODELED |

## Gap Adversaries from Internal Docs (8)

| # | Adversary | Evidence | Gap |
|---|-----------|----------|-----|
| G1 | Nation-State Intelligence Agency | KEY-RECOVERY-DECISIONS.md claims "nation-state resistant" | Never formally modeled with specific capabilities |
| G2 | Rogue Law Enforcement Officer (Non-Legal) | Entire project premise | Core adversary never formally modeled |
| G3 | Organized Counter-Protest / Doxxing Group | TRUSTED-CONTACTS-SPEC.md mentions activists | App download marks user as "the person who records" |
| G4 | Insider Threat (Malicious Employee) | PRIVACY-REDLINES.md, pii-protection.md | PII encryption keys controlled by someone |
| G5 | App Store / Platform Provider | privacy-summary.md acknowledges visibility | No alternative distribution strategy |
| G6 | Cloudflare as Infrastructure Provider | pii-protection.md documents trust model | Single biggest infrastructure dependency |
| G7 | Social Engineering Targeting Contacts | TRUSTED-CONTACTS-SPEC.md, KEY-RECOVERY-DECISIONS.md | Recovery depends entirely on social trust |
| G8 | Forensic Expert in Legal Proceedings | C2PA-PROPOSAL.md, decisions-2026-02-06.md | Goal: discredit evidence, not access data |

## Gap Adversaries from External Research (8)

| # | Adversary | Capabilities | Gap |
|---|-----------|-------------|-----|
| E1 | Cellebrite/GrayKey Operator | Full filesystem extraction in AFU state, Keystore extraction evolving | SECURITY-MODEL.md never models commercial forensic tools |
| E2 | Zero-Click Spyware (Pegasus/NSO) | Full device compromise, no user interaction | Device integrity assumed; threat never mentioned |
| E3 | IMSI Catcher Operator | Identify all devices at a location | Not mentioned; app can't prevent but should document |
| E4 | Geofence Warrant Requester | All device IDs in area + time window | Not mentioned; correlation risk with upload timestamps |
| E5 | Compelled Decryption Authority | UK: 2-5yr imprisonment for refusal; Australia: compel capability build | Legal compulsion of USER (not server) never modeled |
| E6 | Abuser with Shared Device/Account (DV) | Full coercive control: family sharing, stalkerware, coerced unlock | Only partial model; full spectrum of coercive control missing |
| E7 | Counter-Intelligence / Leak Investigation | Infrastructure compromise (EncroChat), honeypot (AN0M) | Never discussed |
| E8 | Automated Bulk Surveillance System | Cross-reference DMV, utility, app store, cell tower at scale | Individual targeting modeled, bulk correlation not |

## Gap Adversaries — Generic External Attackers (4)

These are background-level threats facing any internet-facing service. Lower sophistication than targeted adversaries above, but higher probability.

| # | Adversary | Capabilities | Impact |
|---|-----------|-------------|--------|
| X1 | Opportunistic Hacker / Script Kiddie | Automated scanning for API misconfigurations, known CVEs, exposed endpoints, default credentials. Tools: Shodan, Nuclei, Burp Suite. | Data breach if API has unpatched vulnerabilities. Credential stuffing against user accounts. Injection attacks against unvalidated inputs. |
| X2 | Hacktivist (Anti-Mission) | Targeted attacks motivated by opposition to the project's mission (e.g., pro-police group, authoritarian sympathizers). DDoS, defacement, data exfiltration to discredit, dox users. | Service availability disruption during critical moments (protests). User database exfiltration to identify and target users. Reputational damage to undermine trust. |
| X3 | Cybercriminal / Data Broker | Targeting user data (emails, metadata, usage patterns) for sale. Ransomware targeting infrastructure. Credential theft for account takeover. | User PII sold or leaked. Encrypted blobs held for ransom (availability attack even without decryption). Account takeover to access shared videos. |
| X4 | Irresponsible Security Researcher | Finds vulnerabilities but discloses publicly without coordination. Publishes working exploits. Scans production infrastructure aggressively. | Zero-day exploitation window before patch. Public disclosure damages user trust. Aggressive scanning causes service degradation. |

### Architectural implications
- X1-X4 are primarily addressed by standard security hardening (rate limiting, input validation, WAF, dependency updates, pen testing) rather than by D1-D14 decisions
- However, D12 (server brute-force surface) is directly relevant to X1 and X3
- X2 (hacktivist) raises the question of DDoS resilience — if the service goes down during a protest, users can't upload. This is an availability architecture decision not currently in D1-D14
- X3 (data broker) reinforces the importance of D5 (password role) and minimizing what the server stores in readable form

## Gap Capabilities (10)

| # | Capability | Impact | Relevant Decisions |
|---|-----------|--------|-------------------|
| C1 | StrongBox/Keystore extraction via forensic tool | Library key + all video keys compromised | D5, D6, D12 |
| C2 | Zero-click remote device compromise | All 14 decisions moot | Document as limitation |
| C3 | TLS interception at infrastructure provider | API calls, auth tokens, metadata visible | D12, D8 |
| C4 | Compelled app modification (backdoor update) | Silent compromise of all users | D2, D13, D14 |
| C5 | Upload timestamp correlation with external events | Even bucketed timestamps narrow the field | D4, D1 |
| C6 | Family Sharing / MDM discovery | App installation revealed to third parties | Operational security |
| C7 | Side-channel on recording activity (traffic analysis) | When user records detectable even without content | D4, D13 |
| C8 | Recovery key interception during social recovery | Library key exposed in transit | D8, D10 |
| C9 | Forced biometric unlock | Biometric compellable, passcode not (US) | D5, D7 |
| C10 | DNS/BGP hijacking for server impersonation | Cert pinning listed as GAP | D12, D14 |

## Compound/Chained Threat Scenarios (8)

### S1: Protest Arrest + Forensic Extraction + Timestamp Correlation
Officer arrests protester -> phone seized in AFU -> Cellebrite extraction -> library key obtained -> all videos decrypted -> timestamps correlated with dispatch records -> other protesters identified in footage. **No defense if forensic extraction succeeds.**

### S2: DV Abuser Discovery + Coerced Deletion + Contact Retaliation
Abuser discovers app via Family Link -> forces unlock -> discovers recordings + contacts -> deletes from device -> intimidates contacts. **App UI may reveal contact identifiers locally.**

### S3: ICE + Phone Seizure + Database Cross-Reference
ICE detains immigrant -> phone extracted -> app store confirms Witness -> server subpoenaed -> email obtained (server-side key) -> cross-referenced with immigration databases. **Server-side PII encryption keys compellable.**

### S4: Infrastructure Compromise + Bulk De-anonymization
Nation-state compromises Cloudflare -> all API traffic visible -> auth tokens intercepted -> user activity mapped -> social graph reconstructed from share operations. **E2E protects content but not metadata.**

### S5: Legal Proceeding + Evidence Discrediting
User submits recording as evidence -> defense expert challenges: no Trust List, self-signed cert, no RFC 3161 timestamp, software signing key -> evidence excluded or discounted. **No established legal precedent for admissibility.**

### S6: Compromised Contact + Library Key + Retroactive Decryption
Adversary identifies contact -> obtains library key -> decrypts ALL past and future recordings (no forward secrecy) -> no revocation mechanism. **Single highest-impact scenario. One contact = total compromise.**

### S7: Government Compelled Backdoor + Silent Update
Secret capability notice -> compelled to push key-exfiltrating update -> auto-update compromises all users -> gag order prevents disclosure. **No reproducible builds currently.**

### S8: IMSI Sweep + Geofence Warrant + Upload Correlation
IMSI catcher at protest -> geofence warrant to Google -> app store cross-reference -> all Witness users at protest identified -> server subpoenaed -> upload timestamps confirm recording. **Multi-source correlation not modeled anywhere.**

## Architectural Coverage Map

### Threats with NO D1-D14 Coverage (Critical Gaps)

| Threat | Why D1-D14 Can't Address | Action |
|--------|--------------------------|--------|
| A3: Network Attacker | Needs cert pinning implementation | Security hardening task |
| A5: Storage Abuser | Needs device attestation (#106) | Already tracked |
| G3: Doxxing Group | Operational security beyond architecture | User safety guide |
| G5: App Store/Platform | Distribution dependency | Document alt distribution |
| E2: Pegasus/Zero-Click | OS-level compromise | Document as limitation |
| E3: IMSI Catcher | Network-layer surveillance | Document as limitation |
| E4: Geofence Warrant | External data source | Document as limitation |

### Decision Priority by Adversary Impact

**Tier 1 (Most adversaries affected):**
- D5: Password Role (8 STRONG impacts)
- D8: Contact Sharing Model (5 STRONG impacts)

**Tier 2 (Key compromise scope):**
- D11: Revocation Model (4 STRONG)
- D10: Social Recovery (4 STRONG)
- D3: Signing Key Survives (4 STRONG)

**Tier 3 (Evidence credibility):**
- D1: Evidence Standard (3 STRONG)
- D2: Signing Approach (2 STRONG)
- D4: Timestamp Trust (2 STRONG)
- D13: What Gets Signed (3 STRONG)
- D14: Who Verifies (3 STRONG)

**Tier 4 (Dependent):**
- D6, D7, D12, D9

## Proposed New Decisions (from audit findings)

**D15: Logging and Observability Policy**
Cross-cutting decision affecting all adversary scenarios involving forensic extraction, subpoenas, and evidence credibility. Must answer:
- What is NEVER loggable? (key material, GPS, PII, tokens, contact identifiers)
- What is loggable in debug vs. release builds?
- What does Cloudflare log at the edge that we can't control?
- Log retention policy per layer (app, backend, infrastructure)
- Who can access logs? Under what authority?
- How do logs interact with subpoenas? (Cloudflare edge logs are compellable)
- What logging supports evidence credibility vs. what undermines user privacy?

Current findings: GPS logged to Android logcat (CRITICAL), DEBUG_KEY_FLOW=true in release, console.log leaks metadata in web viewer, IS_PRODUCTION=false enables debug logging on backend, Cloudflare edge retains ~7 days.

**D16: Transport Security Policy**
Certificate pinning, traffic analysis resistance. Currently zero cert pinning across all clients. Affects adversaries A3, E3.

**D17: Client-Side Key Lifecycle**
How keys are stored, zeroed, persisted, and cleared on each platform. Currently inconsistent: Android persists master key to disk (contradicts docs), web viewer stores library keys in localStorage forever, key zeroing is inconsistent.

**D18: Data Lifecycle and Retention**
Account deletion, token cleanup, abandoned upload cleanup, data retention periods. Currently no cleanup mechanisms exist. Three legal blockers depend on this.

**D19: Documentation Truth**
After all decisions are made, which documents are authoritative and which are superseded? Currently no single document accurately describes the system. SECURITY.md, ARCHITECTURE.md, VIDEO-THESIS.md all describe systems that don't exist.

## External Sources Referenced

Signal Security Architecture, SecureDrop Threat Model, Cellebrite UFED Premium docs, GrapheneOS forensic analysis, Privacy International phone extraction, PMC technology-facilitated abuse research, NNEDV Safety Net Project, CLOUD Act DOJ resources, UK IPA orders (Apple 2025), ICE surveillance tech (TechCrunch 2026), EFF Rayhunter, ProtonMail IP logging case, Harvard JOLT compelled decryption, FBI ANOM, EncroChat/Sky ECC 2025 updates, Amnesty Pegasus research, Google NSO analysis, Guardian Project, Tails/Tor Alliance, ProPublica body camera investigation, France encryption access push.
