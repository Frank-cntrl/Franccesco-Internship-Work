# Task #78: Marketing Site with Survey Collection

**Type:** Feature
**Priority:** P2
**Phase:** Post-Alpha (after baseline working)
**Status:** DEFERRED

---

## Description

Deploy a marketing/landing page for Witness with integrated survey collection for user research and feedback.

---

## Blocked By

- Baseline functionality working end-to-end (Record → Upload → View)
- Task #77 complete (domain migration)
- Task #57 complete (the team acceptance test)

---

## Requirements

### Hosting
- **Platform:** Cloudflare Pages (separate project)
- **Domain:** `www.witness.video` or dedicated subdomain
- **Current state:** `witness.video` serves web viewer - marketing site needs separate subdomain

### Survey Collection
- Embedded survey mechanism for user research
- Options to research:
  - Typeform / Google Forms embed
  - Cloudflare Workers + D1 custom solution
  - Tally.so (privacy-focused)
  - Simple mailto: for MVP
- Must align with privacy-first values (minimal data collection)

### Content
- Clear value proposition: "Your phone. Your evidence. Your protection."
- Explain what Witness does (real-time encrypted upload, trusted contacts, etc.)
- App download links (Google Play, eventually App Store)
- Link to web viewer for recipients (`witness.video`)
- Privacy-first messaging (we can't see your videos)
- Legal/ToS/Privacy links
- Survey CTA (e.g., "Help us build Witness - share your feedback")

### Technical
- Static site on Cloudflare Pages
- Fast loading (minimal JS)
- Mobile-responsive
- SEO basics (meta tags, OpenGraph for sharing)
- Analytics (privacy-respecting: Cloudflare Analytics, Plausible, or similar)

### Design
- Use Witness design system (docs/design/witness-design-system.md)
- Primary red (#DC2626), dark backgrounds
- Professional but accessible tone

---

## Implementation Options

### Domain Options
1. `www.witness.video` - Traditional marketing subdomain
2. `about.witness.video` - Clear separation
3. `get.witness.video` - Action-oriented

### Survey Options

| Option | Pros | Cons |
|--------|------|------|
| Typeform | Great UX, easy setup | External service, data lives elsewhere |
| Google Forms | Free, familiar | Google branding, data in Google |
| Tally.so | Privacy-focused, free tier | Less known |
| Custom (Workers + D1) | Full control, on-brand | Build time, maintenance |
| Simple form to email | Zero dependencies | Less structured data |

**Recommendation:** Start with Tally.so or simple email form for MVP, evaluate custom solution later if needed.

---

## Success Criteria

- [ ] Marketing site accessible at chosen subdomain
- [ ] Clear explanation of product
- [ ] App download link works
- [ ] Survey/feedback mechanism functional
- [ ] Mobile responsive
- [ ] Loads fast (<2s)
- [ ] Matches brand design
- [ ] Legal links present
- [ ] Analytics collecting (privacy-respecting)

---

## Dependencies

- **Blocked by:** Baseline functionality, Task #57, Task #77
- **Blocks:** None (nice-to-have for launch)

---

## Notes

This is a post-Alpha priority. Focus on getting core Record → View loop working first. Marketing site enhances launch but doesn't block functionality.

Survey collection supports user research to guide product development.
