# Witness - Cost & Margin Model

## Infrastructure Costs (Cloudflare)

### R2 Storage
- Storage: $0.015/GB/month
- Egress: **Free**
- Ingress: **Free**

### Workers
- First 10M requests/month: Free
- After: $0.30/M requests

### D1 Database
- Writes: $0.75/M writes
- Reads: $0.001/M reads (negligible)

---

## Video Bitrates

| Resolution | Codec | Bitrate | Size/min |
|------------|-------|---------|----------|
| 1080p 30fps | HEVC | ~10 Mbps | 60 MB |
| 1080p 60fps | HEVC | ~15 Mbps | 90 MB |
| 4K 30fps | HEVC | ~23 Mbps | 170 MB |
| 4K 60fps | HEVC | ~53 Mbps | 400 MB |

**Default phone setting:** 1080p 30fps (both iPhone and Android)

---

## Per-Tier Cost Analysis (Max Usage)

### Free Tier
| Component | Calculation | Cost |
|-----------|-------------|------|
| Storage | 2 GB × $0.015 | $0.03 |
| Upload (2GB/day × 30) | 60 GB → 12K chunks | |
| Workers | 12K × $0.0000003 | $0.004 |
| DB writes | 12K × $0.00000075 | $0.009 |
| **Total** | | **$0.04/user/mo** |

### Standard Tier ($3/mo)
| Component | Calculation | Cost |
|-----------|-------------|------|
| Storage | 20 GB × $0.015 | $0.30 |
| Upload (20GB/day × 30) | 600 GB → 120K chunks | |
| Workers | 120K × $0.0000003 | $0.04 |
| DB writes | 120K × $0.00000075 | $0.09 |
| **Total** | | **$0.43/user/mo** |
| **Margin** | $3.00 - $0.43 | **$2.57 (86%)** |

### Pro Tier ($9/mo)
| Component | Calculation | Cost |
|-----------|-------------|------|
| Storage | 100 GB × $0.015 | $1.50 |
| Upload (100GB/day × 30) | 3 TB → 600K chunks | |
| Workers | 600K × $0.0000003 | $0.18 |
| DB writes | 600K × $0.00000075 | $0.45 |
| **Total** | | **$2.13/user/mo** |
| **Margin** | $9.00 - $2.13 | **$6.87 (76%)** |

---

## Margin Summary

| Tier | Price | Max Cost | Margin | Margin % |
|------|-------|----------|--------|----------|
| Free | $0 | $0.04 | -$0.04 | — |
| Standard | $3 | $0.43 | +$2.57 | 86% |
| Pro | $9 | $2.13 | +$6.87 | 76% |

**SaaS benchmark:** 70-85% gross margin is considered healthy.

---

## Scenario Modeling

### Conservative: 1% Conversion, 95/5 Split

| Users | Free | Paid | Std | Pro | Revenue | Cost | Net |
|-------|------|------|-----|-----|---------|------|-----|
| 10K | 9,900 | 100 | 95 | 5 | $330 | $300 | +$30 |
| 25K | 24,750 | 250 | 238 | 12 | $822 | $750 | +$72 |
| 50K | 49,500 | 500 | 475 | 25 | $1,650 | $1,500 | +$150 |
| 100K | 99,000 | 1,000 | 950 | 50 | $3,300 | $3,000 | +$300 |

### Moderate: 3% Conversion, 80/20 Split

| Users | Free | Paid | Std | Pro | Revenue | Cost | Net |
|-------|------|------|-----|-----|---------|------|-----|
| 10K | 9,700 | 300 | 240 | 60 | $1,260 | $300 | +$960 |
| 50K | 48,500 | 1,500 | 1,200 | 300 | $6,300 | $1,500 | +$4,800 |
| 100K | 97,000 | 3,000 | 2,400 | 600 | $12,600 | $3,000 | +$9,600 |

### Optimistic: 5% Conversion, 70/30 Split

| Users | Free | Paid | Std | Pro | Revenue | Cost | Net |
|-------|------|------|-----|-----|---------|------|-----|
| 10K | 9,500 | 500 | 350 | 150 | $2,400 | $300 | +$2,100 |
| 50K | 47,500 | 2,500 | 1,750 | 750 | $12,000 | $1,500 | +$10,500 |
| 100K | 95,000 | 5,000 | 3,500 | 1,500 | $24,000 | $3,000 | +$21,000 |

---

## Viral Event Stress Test

### 10,000 Users Record 30 Minutes Simultaneously

| Metric | 1080p 30fps | 4K 30fps |
|--------|-------------|----------|
| Per-user data | 1.8 GB | 5.1 GB |
| Total upload | 18 TB | 51 TB |
| Upload rate | 10 GB/sec | 28 GB/sec |
| Storage cost | $270 | $765 |

**Bottleneck:** Cell network congestion, not our infrastructure. Cloudflare scales automatically.

### 100,000 Free Users (Worst Case)

| Assumption | Value |
|------------|-------|
| All users at 2 GB cap | 200 TB storage |
| All users max daily upload | 6 PB/month |
| Storage cost | $3,000/month |
| Compute/DB cost | ~$1,260/month |
| **Total** | **~$4,260/month** |

**Mitigation:** Free tier capped at 10K users. Max exposure = ~$425/month.

---

## Break-Even Analysis

### At Different Free User Levels

| Free Users | Cost | Revenue Needed | Conversion Needed |
|------------|------|----------------|-------------------|
| 5,000 | $150 | $150 | 0.5% (25 users) |
| 10,000 | $300 | $300 | 0.9% (91 users) |
| 25,000 | $750 | $750 | 0.9% (227 users) |
| 50,000 | $1,500 | $1,500 | 0.9% (455 users) |

*Assumes 95/5 split, $3.30 blended ARPU*

### Sensitivity to Conversion Rate

| Conversion | 10K Users Revenue | 10K Users Net |
|------------|-------------------|---------------|
| 0.5% | $165 | -$135 |
| 1.0% | $330 | +$30 |
| 2.0% | $660 | +$360 |
| 3.0% | $990 | +$690 |
| 5.0% | $1,650 | +$1,350 |

---

## Sponsored Seats Economics

| Sponsorship | Seats Funded | Annual Cost | Our Revenue | Our Margin |
|-------------|--------------|-------------|-------------|------------|
| $1,000 | 28 | — | $1,008/yr | $858 (85%) |
| $5,000 | 139 | — | $5,004/yr | $4,287 (86%) |
| $10,000 | 278 | — | $10,008/yr | $8,574 (86%) |
| $50,000 | 1,389 | — | $50,004/yr | $42,870 (86%) |

**Value prop to sponsors:** $36/year protects one person. Tangible, measurable impact.

---

## Pricing Comparison

| Service | Price | Storage | Notes |
|---------|-------|---------|-------|
| iCloud 50GB | $0.99/mo | 50 GB | No E2E, no real-time |
| iCloud 200GB | $2.99/mo | 200 GB | No E2E, no real-time |
| 1Password | $3/mo | — | Security product comp |
| VPN (avg) | $5-10/mo | — | Privacy product comp |
| Axon body cam | $50+/mo | — | Enterprise evidence mgmt |
| **Witness Standard** | **$3/mo** | **20 GB** | E2E, real-time, trusted contacts |
| **Witness Pro** | **$9/mo** | **100 GB** | E2E, real-time, trusted contacts |

---

## Key Assumptions

| Assumption | Value | Source |
|------------|-------|--------|
| Chunk size | 5 seconds (~5 MB at 1080p) | Design decision |
| Default resolution | 1080p 30fps | Phone defaults |
| Free user storage | 2 GB cap | Design decision |
| Free user retention | 7 days | Design decision |
| Conversion rate (conservative) | 1% | Industry low-end |
| Tier split (conservative) | 95/5 | Assumption |
| SaaS gross margin target | 70-85% | Industry benchmark |
