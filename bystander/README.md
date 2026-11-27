# bystander

Witness — capture the truth, so justice has a fair chance.

This monorepo contains the mobile app and organization dashboard UI.

## Structure

- `apps/mobile` — React Native (bare, iOS) app
- `apps/dashboard` — Vite + React web dashboard
- `packages/tokens` — shared design values (`@bystander/tokens`)
- `reference/` — source prototype HTML and vendored fonts
- `docs/superpowers/` — design specs, implementation plans, verification checklists

## Prerequisites

- Node 20+
- pnpm 9 (`corepack enable` or `npm i -g pnpm@9`)
- For iOS: Xcode 15+, CocoaPods (`sudo gem install cocoapods`)

## Quick start

```bash
pnpm install

# Typecheck everything
pnpm typecheck

# Dashboard in browser
pnpm dev:dashboard              # http://localhost:5173

# Mobile on iOS Simulator
cd apps/mobile/ios && pod install && cd ../../..
pnpm dev:mobile:ios
```

Press `⚙︎` in either app (dev builds only) to jump to any prototype screen.

## Scope

UI-only recreation of `reference/witness-prototype.html`. No backend, no real camera, no real auth — see `docs/superpowers/specs/2026-04-15-witness-ui-design.md` for the full scope decision.
