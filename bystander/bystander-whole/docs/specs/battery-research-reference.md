# Battery Drain Reference — Recording + Upload

**Purpose:** Reference data for the tech planner when setting M2 performance targets. All numbers are estimates from published sources, not benchmarks on Witness hardware. Actual profiling during M1 is required before setting M2 thresholds.

---

## Component Power Draw (Approximate)

| Component | Estimated Draw | Notes |
|-----------|---------------|-------|
| Camera + video encode | 1.5-3W | Hardware encoder. Higher at 1080p/4K, lower at 480p. Main single drain. |
| Screen (display active) | 0.5-1.5W | Depends on brightness. OLED lower on dark UI. |
| GPS (continuous fix) | 0.5-1W | **Not applicable for Witness** — single fix at session start only. |
| GPS (single fix) | ~0.1W amortized | One-time cost at session start. Negligible over recording duration. |
| AES-256-GCM encryption | ~0.1-0.2W | Hardware-accelerated on modern SoCs. Negligible. |
| Ed25519 signing | <0.05W | Sub-millisecond per chunk. Negligible. |
| LTE upload (good signal) | 1-2W | Active radio. Varies with signal strength. |
| LTE upload (poor signal) | 2-4W | Radio increases power to maintain connection. Can double drain vs. good signal. |
| WiFi upload | 0.3-0.7W | Significantly less than cellular. |

## Total Estimated Drain Rates

| Scenario | Estimated Drain | Battery Life (4000mAh) |
|----------|----------------|----------------------|
| Recording + WiFi upload | 3-5W (35-45%/hr) | ~2-3 hours from full |
| Recording + LTE (good signal) | 4-6W (40-55%/hr) | ~1.5-2.5 hours from full |
| Recording + LTE (poor signal) | 5-8W (50-70%/hr) | ~1-2 hours from full |
| Comparison: YouTube streaming | ~2-3W (20-30%/hr) | ~3-5 hours from full |
| Comparison: standard camera recording | 2.5-4W (25-40%/hr) | ~2.5-4 hours from full |

**Key insight:** Cellular upload is a significant and often-overlooked battery cost. LTE radio in poor signal conditions can match or exceed the camera's power draw, potentially doubling drain compared to WiFi-only recording.

## Why 2.5hr on 50% Battery Is Not Achievable

The user's ideal target (2.5 hours recording on 50% battery = 20%/hr drain) requires total system power of ~1.5W. Camera encoding alone draws 1.5-3W. Even with zero network activity, the camera + screen exceeds the power budget. This is a physics constraint, not a software optimization target.

## M1 Action Items

1. **Profile actual drain** on target hardware (API 31+ Android device) under realistic conditions:
   - Recording + WiFi upload
   - Recording + LTE upload (urban, good signal)
   - Recording + LTE upload (degraded signal simulation)
2. **Measure component breakdown** using Android Battery Historian or equivalent.
3. **Document baselines** to set M2 thresholds from real data.
4. **Battery level indicator** during recording is an M2 requirement — user must see drain rate.

## Optimization Levers (for tech planner)

- **Chunk upload scheduling:** Batch uploads when signal is strong, pause when weak (reduces radio power cycling).
- **Screen brightness:** Suggest lowering during recording (user preference, not forced).
- **Resolution/bitrate:** Lower quality = less encode power + smaller chunks = less upload power. Adaptive quality ladder is MVP scope.
- **Upload-only after recording:** If user stops recording, upload queue drains on WiFi or strong signal. Reduces simultaneous load.

---

**Sources:** Power estimates derived from published Android hardware profiling data, Qualcomm SoC specifications, and carrier network research. These are representative ranges, not device-specific measurements. M1 profiling will produce actual numbers for Witness on target hardware.
