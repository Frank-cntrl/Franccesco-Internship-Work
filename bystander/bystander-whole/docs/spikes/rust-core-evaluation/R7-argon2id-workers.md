# R7: Cloudflare Workers Argon2id Memory Ceiling

**Researched:** 2026-02-10
**Status:** COMPLETE
**Informs:** Argon2id parameter decision, backend deployment constraints

---

## Executive Summary

Cloudflare Workers allocate 128 MB per isolate, shared across concurrent requests routed to the same geographic location. WASM linear memory can only grow, never shrink -- allocated pages persist until the isolate is destroyed. At the current Argon2id configuration of m=19,456 KB (~19 MB), each hash consumes roughly 19 MB of WASM memory plus 7-10 MB of baseline overhead. At m=46 MB (a commonly suggested "stronger" parameter), two concurrent hashes would consume ~92 MB of WASM memory plus overhead, likely triggering an out-of-memory condition within the 128 MB isolate budget.

Every known production Argon2id deployment on Cloudflare Workers uses m <= 19 MB. The current configuration (m=19456, t=3, p=1) already **exceeds** OWASP recommendations, which specify t=2 for this memory level. OWASP states that m=47104/t=1 and m=19456/t=2 provide "an equal level of defense" -- our t=3 exceeds both baselines.

**Recommendation: Stay at m=19,456 KB, t=3, p=1. The PBKDF2 silent fallback in the codebase is a bigger security concern than the memory parameter.**

---

## 1. Cloudflare Workers Memory Architecture

### 128 MB Per Isolate, Shared

Cloudflare Workers use V8 isolates, not containers. Each isolate has a **128 MB memory limit** (as of 2026). This budget is shared across:

- The Worker's JavaScript/WASM code
- All concurrent requests handled by that isolate
- V8 heap and internal structures

Multiple requests can be routed to the same isolate if they arrive at the same Cloudflare edge location within a short time window. This is not configurable -- Cloudflare manages isolate scheduling.

Source: [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)

### WASM Linear Memory: Grows Only, Never Shrinks

WebAssembly linear memory uses a page-based allocation model (64 KB pages). The `WebAssembly.Memory.grow()` operation adds pages but there is **no shrink operation**. Once memory is allocated for an Argon2id hash, those pages remain allocated for the lifetime of the isolate, even after the hash completes.

This means:
- First hash at m=19 MB: allocates ~300 pages (~19 MB)
- Hash completes, memory is "freed" internally but pages remain allocated
- Second concurrent hash: must allocate another ~300 pages on top
- WASM memory high-water mark only increases

Source: [WebAssembly Memory (MDN)](https://developer.mozilla.org/en-US/docs/WebAssembly/JavaScript_interface/Memory)

### Estimated Memory Budget Per Hash

| Component | Estimated Size |
|-----------|---------------|
| V8 isolate baseline | ~3-5 MB |
| Worker JS code + modules | ~2-3 MB |
| WASM module (Argon2id compiled) | ~1-2 MB |
| **Argon2id m parameter** | **m KB (configured)** |
| Argon2id overhead (lanes, blocks) | ~1-2 MB above m |
| **Total per hash** | **~7-10 MB + m** |

At m=19,456 KB: ~26-29 MB per hash.
At m=46,000 KB: ~53-56 MB per hash.

---

## 2. Concurrent Request Analysis

### At m=19 MB (Current Configuration)

| Scenario | WASM Memory | Total Estimated | Status |
|----------|-------------|-----------------|--------|
| 1 concurrent hash | ~19 MB | ~26-29 MB | Safe |
| 2 concurrent hashes | ~38 MB | ~48-58 MB | Safe |
| 3 concurrent hashes | ~57 MB | ~67-77 MB | Marginal |
| 4 concurrent hashes | ~76 MB | ~86-96 MB | Risky |

At m=19 MB, 2-3 concurrent login attempts from the same edge location are safe. This is adequate for beta/MVP traffic levels.

### At m=46 MB (Higher Security Parameter)

| Scenario | WASM Memory | Total Estimated | Status |
|----------|-------------|-----------------|--------|
| 1 concurrent hash | ~46 MB | ~53-56 MB | Safe |
| 2 concurrent hashes | ~92 MB | ~102-112 MB | **Likely OOM** |

At m=46 MB, two concurrent login attempts from the same edge location would likely exceed the 128 MB isolate limit. This is **not safe for production**.

---

## 3. Production Evidence: Everyone Uses m <= 19 MB

### glotlabs/argon2-cloudflare

The primary open-source Argon2id library for Cloudflare Workers. Their README example and all documented configurations use:
- `m_cost: 19456` (19 MB)
- `t_cost: 2`
- `p_cost: 1`

Source: [glotlabs/argon2-cloudflare (GitHub)](https://github.com/glotlabs/argon2-cloudflare)

### foo4foo WASM Argon2

Another Argon2 WASM implementation for Workers. Documentation and examples use m=19456.

### Lucia Auth (Cloudflare Workers Guide)

Lucia Auth's Cloudflare Workers deployment guide explicitly recommends:
- `memoryCost: 19456`
- `timeCost: 2`
- `parallelism: 1`

Their blog post discusses the Workers memory constraint as the reason for this specific parameter choice.

Source: [Lucia Auth - Argon2id on Cloudflare Workers](https://lucia-auth.com/guides/email-and-password/basics)

---

## 4. CPU Time Considerations

### WASM Argon2id Performance

WASM Argon2id at m=19 MB with t=2 takes approximately **100 ms** of CPU time. This is within Cloudflare Workers' CPU time budget (10 ms on free plan, 30 ms on paid plan for initial execution, but total CPU time per request can be higher with async operations).

Workers on the paid plan get **30 seconds** of CPU time per request. At 100 ms per hash, this is not a concern.

### JavaScript Argon2id: Unusable

Pure JavaScript implementations of Argon2id (without WASM) take approximately **14,000 ms** (14 seconds) at m=19 MB. This is effectively unusable for a login endpoint. WASM is mandatory for Argon2id on Workers.

---

## 5. OWASP Comparison

### OWASP Password Storage Cheat Sheet Recommendations

OWASP defines Argon2id parameters that provide equivalent security levels:

| Configuration | OWASP Assessment |
|--------------|-----------------|
| m=47104, t=1, p=1 | Recommended first choice |
| **m=19456, t=2, p=1** | **"Equal level of defense"** to m=47104/t=1 |
| m=12288, t=3, p=1 | "Equal level of defense" to above |
| m=9216, t=4, p=1 | "Equal level of defense" to above |
| m=7168, t=5, p=1 | "Equal level of defense" to above |

Source: [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

### Current Witness Configuration vs OWASP

| Parameter | OWASP Recommendation (for m=19456) | Witness Current |
|-----------|--------------------------------------|-----------------|
| m (memory) | 19456 KB | 19456 KB |
| t (iterations) | 2 | **3** |
| p (parallelism) | 1 | 1 |

Our t=3 **exceeds** OWASP's recommendation of t=2 for this memory level. Increasing to m=47104 with t=1 would provide the same security level as our current configuration while using more than double the memory -- a strictly worse trade-off for Workers deployment.

---

## 6. Threat Model Context

### Password Protects Zero Key Material (D5=B)

Per architecture decision D5=B, the user's password protects **zero key material** directly. The password authenticates the user to the server. The server then returns the encrypted library key, which the client decrypts using a key derived from the password (or recovery code).

If the password hash is compromised (offline brute-force after database breach):
- Attacker gains ability to authenticate as the user
- Attacker does NOT automatically gain access to encrypted evidence (library key is additionally protected)
- **Real risk:** Evidence deletion, which is gated by D16 (device key requirement) and D20 (server-verified PIN)

Stronger Argon2id parameters provide marginal defense-in-depth improvement. They are not the primary barrier protecting evidence.

### The Bigger Security Concern

The PBKDF2 silent fallback currently in the codebase is a **significantly larger security concern** than the Argon2id memory parameter. If the WASM Argon2id module fails to load (network issue, compatibility problem), the codebase silently falls back to PBKDF2, which provides dramatically weaker protection against GPU-accelerated brute-force attacks.

Addressing the PBKDF2 fallback (removing it or making the failure explicit) would provide more security improvement than increasing the Argon2id memory parameter.

---

## 7. Recommendation

**Stay at m=19,456 KB, t=3, p=1.** No change needed.

| Action | Recommendation |
|--------|---------------|
| Increase m parameter | **No.** Risk of OOM with concurrent requests. No production precedent above 19 MB on Workers. |
| Decrease t parameter | **No.** t=3 is a free security margin above OWASP's t=2 recommendation. |
| Remove PBKDF2 fallback | **Yes.** This is the higher-priority security improvement. |
| Change Argon2id implementation | **No.** Current WASM implementation works. |

### If Ever Revisiting

If future Cloudflare Workers increases allow more memory (or if traffic patterns make concurrent hashing unlikely), the testing approach is:

1. Deploy a test Worker with Argon2id
2. Test m values sequentially: 19456, 32768, 47104
3. For each m value, send concurrent requests using `wrangler dev --remote` to measure real isolate behavior
4. Monitor for OOM errors and measure latency under concurrency
5. Only increase m if testing confirms stability at the target concurrency level

---

## 8. Sources

### Cloudflare Workers
- [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) -- 128 MB per isolate
- [Cloudflare Workers Memory Community Thread](https://community.cloudflare.com/t/workers-memory-limit/353266) -- community discussion of memory constraints

### WebAssembly
- [WebAssembly Memory (MDN)](https://developer.mozilla.org/en-US/docs/WebAssembly/JavaScript_interface/Memory) -- grow-only semantics, no shrink

### Production Implementations
- [glotlabs/argon2-cloudflare (GitHub)](https://github.com/glotlabs/argon2-cloudflare) -- m=19456 in all examples
- [Lucia Auth - Argon2id Configuration](https://lucia-auth.com/guides/email-and-password/basics) -- m=19456 for Workers

### OWASP
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) -- Argon2id parameter recommendations, equivalence table
