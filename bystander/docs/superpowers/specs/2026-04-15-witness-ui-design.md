# Witness UI Recreation — Design Spec

**Date:** 2026-04-15
**Status:** Approved for planning
**Source of truth for visuals:** `witness-prototype.html` (3,040 lines, 4 flows)

---

## Goal

Recreate the Witness prototype UI as two real applications:

1. A **React Native mobile app** (bare RN CLI, iOS-first) covering flows 0–2 of the prototype (onboarding, recording, contact experience).
2. A **React web dashboard** (Vite + React) covering flow 3 (organization dashboard).

No backend in this phase. All data is mocked. Cryptographic capture, real upload, real camera, and Secure Enclave integration are explicitly out of scope and addressed in a future phase.

---

## Non-Goals

- Real camera capture, encoding, or streaming.
- Real upload, encryption, or cryptographic key generation.
- Real authentication, session management, or user accounts.
- Real push notifications to contacts.
- Real map tiles, geocoding, or location services.
- Android build (iOS only for this phase; adding Android is a future config task).
- Shared UI component library between mobile and web.
- Pixel-locked parity with the prototype's 320×693 phone frame. The prototype is a **design reference**, not a runtime target. Fidelity means same colors/typography/spacing, not same fixed pixel dimensions.

---

## Architectural Approach

**Approach 1: Tokens-only sharing.** Mobile and web are separate apps with separate dependency trees and separate UI code. They look alike because they consume a shared `@bystander/tokens` package (colors, typography, spacing, radii). No `react-native-web`, no shared component library. Two apps, one vocabulary.

Rationale: the mobile flows (phone screens, immersive recording viewfinder) and dashboard (sidebar + tables + video panels) are different enough that sharing UI code is net-negative leverage. A button written twice is cheaper than the build-config required to render RN primitives on the web via Vite.

---

## Repo Layout

```
bystander/
├── apps/
│   ├── mobile/                 # bare RN CLI, iOS, TypeScript
│   └── dashboard/              # Vite + React + TypeScript
├── packages/
│   └── tokens/                 # @bystander/tokens — shared design values
├── reference/
│   ├── witness-prototype.html  # read-only copy of the source prototype
│   └── fonts/                  # canonical font files
├── docs/superpowers/specs/     # this spec lives here
├── pnpm-workspace.yaml
├── turbo.json
├── package.json                # root, private, devDependencies only
├── tsconfig.base.json
├── .eslintrc.cjs
├── .prettierrc
└── .gitignore
```

**Tooling:**

| Concern | Choice |
|---|---|
| Package manager | pnpm workspaces |
| Task runner | Turborepo (typecheck, lint, build) |
| Language | TypeScript strict mode everywhere |
| Mobile framework | React Native CLI (bare), not Expo |
| Mobile bundler | Metro (default) |
| Web framework | Vite + React 18 |
| Web router | React Router v6 (data router) |
| Web styling | Tailwind CSS (theme extended from `@bystander/tokens`) |
| Mobile styling | `StyleSheet.create` consuming tokens directly |
| Linter | ESLint + Prettier, shared root config |
| State | None. Local component state + mock fixtures. |

**Metro monorepo caveat:** `apps/mobile/metro.config.js` must set `watchFolders` to the repo root and include the workspace `node_modules` in `nodeModulesPaths` so Metro can resolve `@bystander/tokens`. The config will be explicit about this to avoid the standard RN-in-monorepo resolution traps.

---

## `@bystander/tokens` Package

Direct translation of the prototype's `:root` CSS variables into typed TypeScript constants. Single source of truth for colors, typography, spacing, and radii.

```ts
// packages/tokens/src/colors.ts
export const colors = {
  bg: '#0C0A09',
  surface: '#1C1917',
  elevated: '#292524',
  border: '#44403C',
  borderSubtle: '#292524',
  text1: '#FAFAF9',
  text2: '#A8A29E',
  text3: '#78716C',
  rec: '#EF4444',
  recDark: '#DC2626',
  recGlow: 'rgba(239, 68, 68, 0.35)',
  secured: '#10B981',
  securedDim: 'rgba(16, 185, 129, 0.15)',
  warning: '#F59E0B',
  warningDim: 'rgba(245, 158, 11, 0.15)',
} as const;

// packages/tokens/src/typography.ts
export const fonts = {
  display: 'Literata',
  body: 'DM Sans',
  mono: 'JetBrains Mono',
} as const;
export const fontSizes = {
  xs: 11, sm: 13, base: 14, md: 15, lg: 17, xl: 20, xxl: 24, display: 32,
} as const;

// packages/tokens/src/spacing.ts
export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;

// packages/tokens/src/radii.ts
export const radii = { sm: 6, md: 8, lg: 12, xl: 16, pill: 999, phone: 44 } as const;

// packages/tokens/src/index.ts
export * from './colors';
export * from './typography';
export * from './spacing';
export * from './radii';
```

**Package metadata:**
- `name`: `@bystander/tokens`
- `main`/`types`: `dist/index.js` / `dist/index.d.ts` (built via `tsc -b`)
- No runtime dependencies.
- Consumed by both apps via pnpm workspace link (`"@bystander/tokens": "workspace:*"`).

**Dashboard integration:** `tailwind.config.ts` extends its theme from these exports so `bg-surface`, `text-text-2`, `text-rec`, etc. are all valid utilities backed by the token values.

---

## Mobile App (`apps/mobile`)

### Dependencies

Runtime:
- `react`, `react-native`
- `@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`
- `react-native-safe-area-context`
- `react-native-screens`
- `react-native-gesture-handler`
- `react-native-reanimated`
- `react-native-svg`
- `react-native-linear-gradient`
- `@react-native-async-storage/async-storage`
- `@bystander/tokens` (workspace)

Dev:
- `typescript`
- `@react-native/babel-preset`, `@react-native/metro-config`, `@react-native/eslint-config`
- `@types/react`, `@types/react-native`

No UI library, no NativeWind, no icon package. All UI built from primitives.

### Source Layout

```
apps/mobile/src/
├── App.tsx                     # NavigationContainer + SafeAreaProvider + dev picker mount
├── navigation/
│   ├── RootNavigator.tsx       # decides onboarding vs. main based on AsyncStorage flag
│   ├── OnboardingStack.tsx     # 12-screen linear stack
│   ├── MainTabs.tsx            # Record | Incidents | Contacts | Settings
│   ├── RecordStack.tsx         # modal stack for the recording flow
│   └── types.ts                # typed route params
├── screens/
│   ├── onboarding/             # f0-s0 … f0-s11 (12 files)
│   ├── record/                 # f1-s0 … f1-s4 (5 files)
│   ├── contacts/               # f2-s0 … f2-s7 (8 files, contact-side experience)
│   ├── incidents/              # list + detail (derived, not 1:1 with prototype)
│   └── settings/
├── components/
│   ├── RecButton.tsx           # big red record button w/ Reanimated pulse loop
│   ├── SecuredBadge.tsx        # green checkmark badge
│   ├── TimecodeHUD.tsx         # mono-font timecode + uploaded-bytes counter
│   ├── UploadBar.tsx           # progress indicator
│   ├── ContactRow.tsx
│   ├── IncidentCard.tsx
│   ├── Viewfinder.tsx          # gradient backdrop + frame chrome (no real camera)
│   └── icons/                  # local SVG components (~15 icons)
├── theme/
│   └── useTokens.ts            # thin hook over @bystander/tokens
├── mocks/
│   └── fixtures.ts             # incidents, contacts, upload progress states
├── dev/
│   ├── ScreenPicker.tsx        # dev-only screen jumper overlay
│   └── useDevPicker.ts
└── assets/
    └── fonts/                  # Literata, DM Sans, JetBrains Mono .ttf
```

### Navigation

- Root = native-stack with two routes: `Onboarding` and `Main`.
- On launch, check `AsyncStorage` key `onboarding.completed`. If false → `Onboarding`; if true → `Main`.
- `Onboarding` is a linear native-stack of 12 screens. Last screen writes the flag and `reset`s to `Main`.
- `Main` = bottom-tabs: **Record** (default), **Incidents**, **Contacts**, **Settings**.
- Active recording is a full-screen modal (`RecordStack`) presented over the tab bar to match the prototype's immersive feel.
- The recording-screen "red phone border" from the prototype becomes a red `borderWidth: 3` on the outermost container of the recording modal.

### Fidelity Decisions (Hybrid Approach)

- Use real `SafeAreaView` and native `StatusBar` — do **not** reproduce the prototype's fake notch or fake status bar.
- Use real device dimensions. Layouts scale; tokens stay constant.
- Recording viewfinder gradient (`170deg, #1a1a1e 0%, #0d0d10 40%, #111115 100%`) reproduced with `react-native-linear-gradient`. No camera feed; this is a mock surface.
- Rec button pulse: Reanimated shared-value scale loop (1.00 → 1.08 → 1.00 over 1.2s).
- Secured-state transition: Reanimated fade + translate, no spring physics.

### Prototype-to-Screen Mapping

| Prototype ID | RN Screen file | Notes |
|---|---|---|
| f0-s0 … f0-s11 | `screens/onboarding/*.tsx` | 12 screens, linear |
| f1-s0 | `screens/record/ViewfinderScreen.tsx` | idle viewfinder |
| f1-s1 | `screens/record/RecordingScreen.tsx` | active recording, red border |
| f1-s2 | `screens/record/UploadingScreen.tsx` | upload progress |
| f1-s3 | `screens/record/SecuredScreen.tsx` | green checkmark state |
| f1-s4 | `screens/record/SharedScreen.tsx` | contacts notified state |
| f2-s0 … f2-s7 | `screens/contacts/*.tsx` | 8 screens (contact-side experience) |

Non-prototype screens (Incidents list/detail, Settings) derived from prototype design language and are minimal in this phase.

### Dev Screen Picker

- Floating "⚙︎" button top-right, `__DEV__` only.
- Tap → bottom sheet listing every screen grouped by flow.
- Selecting a screen calls `navigation.reset(...)` with mock route params.
- Entirely stripped from release builds via `__DEV__` guard.

---

## Dashboard (`apps/dashboard`)

### Dependencies

Runtime:
- `react`, `react-dom`
- `react-router-dom` (v6 data router)
- `lucide-react`
- `@bystander/tokens` (workspace)

Dev:
- `vite`, `@vitejs/plugin-react`
- `typescript`
- `tailwindcss`, `postcss`, `autoprefixer`
- ESLint + Prettier (root config)

### Source Layout

```
apps/dashboard/src/
├── main.tsx                    # Vite entry, mounts <App />
├── App.tsx                     # Router + AppShell
├── routes/
│   ├── index.tsx               # dashboard home (f3-s0)
│   ├── incidents.tsx           # list + filters (f3-s1)
│   ├── incident.$id.tsx        # detail with video + provenance panel (f3-s2)
│   ├── members.tsx             # org members (f3-s3)
│   ├── settings.tsx            # org settings (f3-s4)
│   └── auth.tsx                # stubbed sign-in (f3-s5)
├── components/
│   ├── Sidebar.tsx
│   ├── TopBar.tsx              # org switcher + user menu
│   ├── IncidentTable.tsx
│   ├── IncidentRow.tsx
│   ├── VideoPanel.tsx          # <video> + C2PA/provenance sidebar
│   ├── StatCard.tsx
│   ├── MapPreview.tsx          # static image, not live
│   └── icons/                  # custom SVGs where lucide lacks equivalents
├── layouts/
│   └── AppShell.tsx            # sidebar + main column
├── mocks/
│   └── incidents.ts
├── styles/
│   └── index.css               # Tailwind directives + @font-face declarations
└── lib/
    └── cn.ts                   # classnames helper
```

### Routing

- `/` → dashboard home
- `/incidents` → list
- `/incidents/:id` → detail
- `/members` → members
- `/settings` → settings
- `/auth` → stubbed sign-in, renders outside AppShell

All client-side. No SSR, no data fetching; mock fixtures imported synchronously.

### Tailwind Integration

```ts
// apps/dashboard/tailwind.config.ts
import { colors, spacing, radii } from '@bystander/tokens';
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...colors },
      spacing,
      borderRadius: radii,
      fontFamily: {
        display: ['Literata', 'Georgia', 'serif'],
        sans:    ['DM Sans', 'system-ui', 'sans-serif'],
        mono:    ['JetBrains Mono', 'monospace'],
      },
    },
  },
};
```

### Dev Screen Picker (web)

- Floating "⚙︎" toggle, `import.meta.env.DEV` only.
- Panel listing the 6 dashboard routes for one-click navigation.
- ~40 LOC, same pattern as the mobile picker.

---

## Assets

### Fonts

- **Source of truth:** `reference/fonts/` contains the canonical `.ttf` / `.woff2` files for Literata, DM Sans, JetBrains Mono (from Google Fonts, committed directly).
- **Mobile:** `.ttf` files copied into `apps/mobile/src/assets/fonts/`, linked into the iOS Xcode project via `react-native.config.js` (`assets: ['./src/assets/fonts']`) + `npx react-native-asset`. `Info.plist` gets `UIAppFonts` entries automatically. PostScript names used by iOS are verified against the token names on first run.
- **Dashboard:** `.woff2` files copied into `apps/dashboard/public/fonts/`, declared via `@font-face` in `src/styles/index.css`. No Google Fonts CDN — self-hosted for offline capability and to avoid CDN privacy concerns given the product's threat model.

### Icons

- **Mobile:** ~15 SVG icons hand-translated from the prototype's inline `<svg>` blocks into `src/components/icons/*.tsx` using `react-native-svg`. No icon library.
- **Dashboard:** `lucide-react` for common glyphs (Lock, Check, ChevronRight, Circle, Video, Users, Settings). Custom ones (secured shield, record button glyph) live in `src/components/icons/`.

### Sample Media

- **Mobile viewfinder:** gradient-only, zero binary assets.
- **Dashboard video placeholder:** one royalty-free `.mp4` (~2MB) at `apps/dashboard/public/samples/incident.mp4` + poster JPG. Visual filler only.
- **Dashboard map:** static PNG at `apps/dashboard/public/samples/map.png`.

Total committed binary weight: ~3MB. Committed directly to git; no LFS.

---

## Verification

### In scope

1. **TypeScript strict** across all workspaces. `pnpm typecheck` runs `tsc --noEmit` in each workspace via Turborepo.
2. **ESLint** at root: `@react-native`, `react-hooks`, and TS rules. `pnpm lint`.
3. **Build verification:**
   - Dashboard: `pnpm --filter dashboard build` produces `dist/` successfully.
   - Mobile: `xcodebuild` from `apps/mobile/ios` produces a Debug `.app` for the iOS Simulator. Release/App Store builds are out of scope for this phase.
4. **Manual screen walkthrough.** Reviewer opens each app, enables the dev screen picker, and walks every prototype screen comparing against `reference/witness-prototype.html`. The prototype-to-screen mapping table above is the checklist.
5. **Dev screen picker** is the primary review surface in both apps.

### Out of scope

- Unit tests (no logic worth testing in a UI-only recreation).
- Component snapshot tests.
- Detox / Maestro E2E.
- Storybook.

Any of these may be revisited in a later phase once real logic lands.

### Commands

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm --filter dashboard dev
pnpm --filter mobile ios
pnpm build
```

---

## Deferred To Future Phases

These are the capabilities the product brief lists as core, which this phase intentionally does not build:

| Capability | Deferred mechanism |
|---|---|
| Real camera capture | `react-native-vision-camera` integration |
| Real upload + encryption | Backend + crypto stack |
| C2PA provenance signing | Signing service + on-device key attestation |
| Secure Enclave key storage | Native module (iOS Keychain + SecureEnclave API) — a primary reason for bare RN over Expo managed |
| Push notifications to contacts | Backend + APNs |
| Authentication | Backend + session management |
| Real map + geocoding | Mapbox or similar |
| Android build | `npx react-native config` + Android project setup |

---

## Open Questions

None blocking. The following may surface during implementation and will be resolved inline or via a follow-up spec:

- Exact PostScript font names iOS exposes for Literata may require adjustment if they differ from the family name.
- Whether to commit fonts as `.ttf` only (iOS) + `.woff2` only (web), or both formats in `reference/fonts/` for portability. Defaulting to both.
- Turborepo `remoteCache` configuration — deferred; local cache is fine for now.
