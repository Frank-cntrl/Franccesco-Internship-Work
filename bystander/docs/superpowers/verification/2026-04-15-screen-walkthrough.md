# Witness UI — Screen Walkthrough Verification

Open each app, enable the dev screen picker, jump to each screen and compare side-by-side with `reference/witness-prototype.html`. Mark each row.

## Mobile (open app, hit ⚙︎)

### Onboarding
- [ ] f0-s0  matches prototype
- [ ] f0-s1  matches prototype
- [ ] f0-s2  matches prototype
- [ ] f0-s3  matches prototype
- [ ] f0-s4  matches prototype
- [ ] f0-s5  matches prototype
- [ ] f0-s6  matches prototype
- [ ] f0-s7  matches prototype
- [ ] f0-s8  matches prototype
- [ ] f0-s9  matches prototype
- [ ] f0-s10 matches prototype
- [ ] f0-s11 matches prototype (and advancing primary-CTA lands on Main)

### Record
- [ ] f1-s0  Viewfinder idle — gradient + Ready pill + rec button
- [ ] f1-s1  Recording — red 3px border, pulsing button, incrementing timer/bytes
- [ ] f1-s2  Uploading — progress bar advances and auto-advances to Secured
- [ ] f1-s3  Secured — SecuredBadge + CTA
- [ ] f1-s4  Shared — contact list with check marks

### Contacts
- [ ] f2-s0 .. f2-s7 match prototype

## Dashboard (open `/`, hit ⚙︎)
- [ ] f3-s0 Dashboard — stat cards render with mock values
- [ ] f3-s1 Incidents list — 4 rows, search filter works
- [ ] f3-s2 Incident detail — video player + provenance aside
- [ ] f3-s3 Members — 4 members listed
- [ ] f3-s4 Settings — 3 groups
- [ ] f3-s5 Auth — sign-in card, Continue → /dashboard

## Build health
- [ ] `pnpm typecheck` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm --filter @bystander/dashboard build` passes
- [ ] `pnpm --filter @bystander/mobile ios` launches cleanly on Simulator
