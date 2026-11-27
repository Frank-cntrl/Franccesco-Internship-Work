# Witness UI Recreation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a pnpm+Turborepo monorepo containing (1) a bare React Native CLI iOS app and (2) a Vite+React web dashboard that together recreate all 31 screens of `witness-prototype.html`, sharing a `@bystander/tokens` design-values package. No backend, no real camera, no real auth — mock data everywhere.

**Architecture:** Approach 1 from the design spec — tokens-only sharing, no shared UI components. Mobile uses RN primitives + React Navigation. Dashboard uses Tailwind + React Router. Both consume `@bystander/tokens`.

**Tech Stack:** pnpm workspaces, Turborepo, TypeScript strict, React Native CLI (bare, iOS), React Navigation, Reanimated, react-native-svg, react-native-linear-gradient, Vite, React 18, React Router v6, Tailwind CSS, lucide-react.

**Verification model:** This project has no logic to unit-test. The TDD rhythm ("failing test → pass → commit") is replaced with **"implement → `tsc --noEmit` → visual verify via dev screen picker → commit"** for every task. Build-level verification runs at the end.

**Prototype as source of truth:** `reference/witness-prototype.html` is committed to the repo. Every screen task cites exact line ranges in that file. The engineer implementing a screen reads those lines and translates markup → RN/React components using `@bystander/tokens` for all visual values.

---

## File Structure (locked in)

```
bystander/
├── apps/
│   ├── mobile/
│   │   ├── ios/                         # native iOS Xcode project
│   │   ├── src/
│   │   │   ├── App.tsx
│   │   │   ├── navigation/
│   │   │   │   ├── RootNavigator.tsx
│   │   │   │   ├── OnboardingStack.tsx
│   │   │   │   ├── MainTabs.tsx
│   │   │   │   ├── RecordStack.tsx
│   │   │   │   └── types.ts
│   │   │   ├── screens/
│   │   │   │   ├── onboarding/          # 12 files, one per f0-s0..f0-s11
│   │   │   │   ├── record/              # 5 files
│   │   │   │   ├── contacts/            # 8 files
│   │   │   │   ├── incidents/
│   │   │   │   └── settings/
│   │   │   ├── components/
│   │   │   │   ├── RecButton.tsx
│   │   │   │   ├── SecuredBadge.tsx
│   │   │   │   ├── TimecodeHUD.tsx
│   │   │   │   ├── UploadBar.tsx
│   │   │   │   ├── ContactRow.tsx
│   │   │   │   ├── IncidentCard.tsx
│   │   │   │   ├── Viewfinder.tsx
│   │   │   │   └── icons/               # ~15 SVG components
│   │   │   ├── theme/useTokens.ts
│   │   │   ├── mocks/fixtures.ts
│   │   │   ├── dev/
│   │   │   │   ├── ScreenPicker.tsx
│   │   │   │   └── useDevPicker.ts
│   │   │   └── assets/fonts/            # Literata, DM Sans, JetBrains Mono .ttf
│   │   ├── index.js
│   │   ├── metro.config.js
│   │   ├── babel.config.js
│   │   ├── react-native.config.js
│   │   ├── tsconfig.json
│   │   └── package.json
│   └── dashboard/
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── routes/                  # index, incidents, incident.$id, members, settings, auth
│       │   ├── components/              # Sidebar, TopBar, IncidentTable, VideoPanel, etc.
│       │   ├── layouts/AppShell.tsx
│       │   ├── mocks/incidents.ts
│       │   ├── styles/index.css
│       │   ├── lib/cn.ts
│       │   └── dev/ScreenPicker.tsx
│       ├── public/
│       │   ├── fonts/                   # .woff2 files
│       │   └── samples/                 # incident.mp4, map.png
│       ├── index.html
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       ├── postcss.config.js
│       ├── tsconfig.json
│       └── package.json
├── packages/
│   └── tokens/
│       ├── src/
│       │   ├── colors.ts
│       │   ├── typography.ts
│       │   ├── spacing.ts
│       │   ├── radii.ts
│       │   └── index.ts
│       ├── tsconfig.json
│       └── package.json
├── reference/
│   ├── witness-prototype.html           # copied from the desktop file
│   └── fonts/                           # canonical font source files
├── docs/superpowers/
│   ├── specs/2026-04-15-witness-ui-design.md
│   └── plans/2026-04-15-witness-ui-implementation.md
├── pnpm-workspace.yaml
├── turbo.json
├── package.json                         # root, private
├── tsconfig.base.json
├── .eslintrc.cjs
├── .prettierrc
├── .gitignore
└── README.md
```

---

## Section A — Repo Foundation

### Task A1: Initialize git repo and commit the existing artifacts

**Files:**
- Create: `.gitignore`
- Create: `reference/witness-prototype.html` (moved from `/Users/franccescopetta/Desktop/bystander/witness-prototype.html`)

- [ ] **Step 1: Initialize git**

```bash
cd /Users/franccescopetta/Desktop/bystander
git init -b main
```

- [ ] **Step 2: Create `.gitignore`**

Write `.gitignore`:

```gitignore
# Node
node_modules/
npm-debug.log*
yarn-debug.log*
pnpm-debug.log*
.pnpm-store/

# Turbo
.turbo/

# Build outputs
dist/
build/
*.tsbuildinfo

# iOS
apps/mobile/ios/Pods/
apps/mobile/ios/build/
apps/mobile/ios/DerivedData/
*.xcworkspace/xcuserdata/
*.xcodeproj/xcuserdata/
*.xcodeproj/project.xcworkspace/xcuserdata/

# RN
.expo/
.metro-cache/
*.jks
*.p8
*.p12
*.key
*.mobileprovision

# Editor
.vscode/
.idea/
.DS_Store

# Env
.env
.env.local
```

- [ ] **Step 3: Move existing reference files into a `reference/` folder**

```bash
mkdir -p reference
mv witness-prototype.html reference/witness-prototype.html
mv bystander-solution-brief.pdf reference/bystander-solution-brief.pdf
```

Leave `problem-definition.md`, `product-brief.md`, `path-to-first-adopter.md` at the repo root — they're canonical project docs.

- [ ] **Step 4: Initial commit**

```bash
git add .
git commit -m "chore: initialize repo with existing project artifacts and design spec"
```

- [ ] **Step 5: Verify**

Run: `git log --oneline`
Expected: one commit titled "chore: initialize repo with existing project artifacts and design spec".
Run: `git status`
Expected: `nothing to commit, working tree clean`.

---

### Task A2: Create root `package.json` and `pnpm-workspace.yaml`

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`

- [ ] **Step 1: Create `pnpm-workspace.yaml`**

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

- [ ] **Step 2: Create root `package.json`**

```json
{
  "name": "bystander",
  "private": true,
  "version": "0.0.0",
  "packageManager": "pnpm@9.12.0",
  "scripts": {
    "typecheck": "turbo run typecheck",
    "lint": "turbo run lint",
    "build": "turbo run build",
    "dev:dashboard": "pnpm --filter @bystander/dashboard dev",
    "dev:mobile:ios": "pnpm --filter @bystander/mobile ios"
  },
  "devDependencies": {
    "turbo": "^2.1.0",
    "typescript": "~5.5.4",
    "prettier": "^3.3.3",
    "eslint": "^8.57.0",
    "@typescript-eslint/eslint-plugin": "^7.18.0",
    "@typescript-eslint/parser": "^7.18.0"
  }
}
```

- [ ] **Step 3: Verify pnpm is available**

Run: `pnpm --version`
Expected: version 9.x. If not installed, instruct user: `npm install -g pnpm@9`.

- [ ] **Step 4: Install root dev dependencies**

Run: `pnpm install`
Expected: no errors; creates `node_modules/` at root and a `pnpm-lock.yaml`.

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml pnpm-lock.yaml
git commit -m "chore: set up pnpm workspace and root tooling"
```

---

### Task A3: Add `turbo.json`, `tsconfig.base.json`, `.prettierrc`, `.eslintrc.cjs`

**Files:**
- Create: `turbo.json`
- Create: `tsconfig.base.json`
- Create: `.prettierrc`
- Create: `.eslintrc.cjs`

- [ ] **Step 1: Write `turbo.json`**

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "typecheck": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "lint": {
      "outputs": []
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", "build/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

- [ ] **Step 2: Write `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "allowSyntheticDefaultImports": true
  }
}
```

- [ ] **Step 3: Write `.prettierrc`**

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "arrowParens": "always"
}
```

- [ ] **Step 4: Write `.eslintrc.cjs`**

```js
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  ignorePatterns: ['dist', 'build', 'node_modules', '*.config.js', '*.config.ts', 'ios', 'android'],
  rules: {
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
  },
};
```

- [ ] **Step 5: Commit**

```bash
git add turbo.json tsconfig.base.json .prettierrc .eslintrc.cjs
git commit -m "chore: add turbo, TS base config, prettier, eslint"
```

---

## Section B — `@bystander/tokens` Package

### Task B1: Scaffold `packages/tokens`

**Files:**
- Create: `packages/tokens/package.json`
- Create: `packages/tokens/tsconfig.json`

- [ ] **Step 1: Create directory and `package.json`**

```bash
mkdir -p packages/tokens/src
```

Write `packages/tokens/package.json`:

```json
{
  "name": "@bystander/tokens",
  "version": "0.0.0",
  "private": true,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -b",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src"
  },
  "devDependencies": {
    "typescript": "~5.5.4"
  }
}
```

- [ ] **Step 2: Write `packages/tokens/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true,
    "composite": true,
    "module": "CommonJS",
    "moduleResolution": "Node"
  },
  "include": ["src/**/*"]
}
```

Note: CommonJS output is required because Metro (mobile) will consume the package directly and handles CJS most reliably across RN versions.

- [ ] **Step 3: Verify structure**

Run: `ls packages/tokens`
Expected: `package.json`, `src`, `tsconfig.json`.

---

### Task B2: Write token source files

**Files:**
- Create: `packages/tokens/src/colors.ts`
- Create: `packages/tokens/src/typography.ts`
- Create: `packages/tokens/src/spacing.ts`
- Create: `packages/tokens/src/radii.ts`
- Create: `packages/tokens/src/index.ts`

- [ ] **Step 1: Write `src/colors.ts`**

```ts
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

export type ColorToken = keyof typeof colors;
```

- [ ] **Step 2: Write `src/typography.ts`**

```ts
export const fonts = {
  display: 'Literata',
  body: 'DM Sans',
  mono: 'JetBrains Mono',
} as const;

export const fontSizes = {
  xs: 11,
  sm: 13,
  base: 14,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  display: 32,
} as const;

export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export type FontToken = keyof typeof fonts;
export type FontSizeToken = keyof typeof fontSizes;
export type FontWeightToken = keyof typeof fontWeights;
```

- [ ] **Step 3: Write `src/spacing.ts`**

```ts
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export type SpacingToken = keyof typeof spacing;
```

- [ ] **Step 4: Write `src/radii.ts`**

```ts
export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
  phone: 44,
} as const;

export type RadiusToken = keyof typeof radii;
```

- [ ] **Step 5: Write `src/index.ts`**

```ts
export * from './colors';
export * from './typography';
export * from './spacing';
export * from './radii';
```

- [ ] **Step 6: Build the package**

Run: `pnpm --filter @bystander/tokens build`
Expected: creates `packages/tokens/dist/index.js`, `dist/index.d.ts`, etc. No errors.

- [ ] **Step 7: Typecheck**

Run: `pnpm --filter @bystander/tokens typecheck`
Expected: no output (success).

- [ ] **Step 8: Commit**

```bash
git add packages/tokens
git commit -m "feat(tokens): add @bystander/tokens package with colors, typography, spacing, radii"
```

---

## Section C — Fonts & Shared Assets

### Task C1: Download canonical font files into `reference/fonts/`

**Files:**
- Create: `reference/fonts/literata/*.ttf` + `*.woff2`
- Create: `reference/fonts/dm-sans/*.ttf` + `*.woff2`
- Create: `reference/fonts/jetbrains-mono/*.ttf` + `*.woff2`

- [ ] **Step 1: Install font source packages at root**

`@fontsource` v5 ships `.woff2` only; `@expo-google-fonts/*` supplies the canonical `.ttf` files that iOS needs. We install both:

```bash
pnpm add -w -D \
  @fontsource/literata @fontsource/dm-sans @fontsource/jetbrains-mono \
  @expo-google-fonts/literata @expo-google-fonts/dm-sans @expo-google-fonts/jetbrains-mono
```

TTFs land at `node_modules/@expo-google-fonts/<family>/<WeightName>/<FamilyPascal>_<WeightName>.ttf`; WOFF2s at `node_modules/@fontsource/<family>/files/<family>-latin-<weight>-normal.woff2`.

- [ ] **Step 2: Copy fonts into `reference/fonts/`**

Run:
```bash
mkdir -p reference/fonts/literata reference/fonts/dm-sans reference/fonts/jetbrains-mono

cp node_modules/@fontsource/literata/files/literata-latin-400-normal.ttf   reference/fonts/literata/Literata-Regular.ttf
cp node_modules/@fontsource/literata/files/literata-latin-600-normal.ttf   reference/fonts/literata/Literata-SemiBold.ttf
cp node_modules/@fontsource/literata/files/literata-latin-700-normal.ttf   reference/fonts/literata/Literata-Bold.ttf
cp node_modules/@fontsource/literata/files/literata-latin-400-normal.woff2 reference/fonts/literata/Literata-Regular.woff2
cp node_modules/@fontsource/literata/files/literata-latin-600-normal.woff2 reference/fonts/literata/Literata-SemiBold.woff2
cp node_modules/@fontsource/literata/files/literata-latin-700-normal.woff2 reference/fonts/literata/Literata-Bold.woff2

cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.ttf   reference/fonts/dm-sans/DMSans-Regular.ttf
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-500-normal.ttf   reference/fonts/dm-sans/DMSans-Medium.ttf
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-600-normal.ttf   reference/fonts/dm-sans/DMSans-SemiBold.ttf
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-700-normal.ttf   reference/fonts/dm-sans/DMSans-Bold.ttf
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2 reference/fonts/dm-sans/DMSans-Regular.woff2
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2 reference/fonts/dm-sans/DMSans-Medium.woff2
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2 reference/fonts/dm-sans/DMSans-SemiBold.woff2
cp node_modules/@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2 reference/fonts/dm-sans/DMSans-Bold.woff2

cp node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.ttf   reference/fonts/jetbrains-mono/JetBrainsMono-Regular.ttf
cp node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.ttf   reference/fonts/jetbrains-mono/JetBrainsMono-Medium.ttf
cp node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2 reference/fonts/jetbrains-mono/JetBrainsMono-Regular.woff2
cp node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2 reference/fonts/jetbrains-mono/JetBrainsMono-Medium.woff2
```

- [ ] **Step 3: Verify count**

Run: `find reference/fonts -type f | wc -l`
Expected: 18 files (6 Literata + 8 DM Sans + 4 JetBrains Mono).

- [ ] **Step 4: Commit**

```bash
git add reference/fonts package.json pnpm-lock.yaml
git commit -m "chore: vendor Literata, DM Sans, JetBrains Mono font files"
```

---

## Section D — Mobile App Scaffold

### Task D1: Initialize bare RN CLI project

**Files:** entire `apps/mobile/` tree generated by the CLI.

- [ ] **Step 1: Scaffold**

```bash
cd apps
npx @react-native-community/cli@15.0.0 init mobile --version 0.75.4 --skip-install --pm pnpm
cd ..
```

Expected: creates `apps/mobile/` with `ios/`, `android/`, `index.js`, `App.tsx`, `package.json`, `metro.config.js`, `babel.config.js`.

- [ ] **Step 2: Remove Android directory (iOS-only this phase)**

```bash
rm -rf apps/mobile/android
rm -f  apps/mobile/android.iml
```

- [ ] **Step 3: Rename app package to match workspace naming**

Edit `apps/mobile/package.json`:
- Change `"name": "mobile"` to `"name": "@bystander/mobile"`.
- Ensure `"private": true` is set.

- [ ] **Step 4: Add `scripts` entries needed for workspace**

In `apps/mobile/package.json`, ensure `scripts` contains:

```json
{
  "scripts": {
    "ios": "react-native run-ios",
    "start": "react-native start",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src",
    "build": "echo 'Mobile build handled via xcodebuild; see docs.' && exit 0"
  }
}
```

The `build` script is a no-op sentinel so Turborepo doesn't fail; actual iOS builds are invoked manually via Xcode or `xcodebuild` as documented in the spec's Verification section.

- [ ] **Step 5: Install workspace dependencies**

Run from repo root: `pnpm install`
Expected: installs all mobile deps into the workspace; no errors about the rename.

- [ ] **Step 6: Delete the default `App.tsx` at project root; our source lives in `src/`**

```bash
rm apps/mobile/App.tsx
mkdir -p apps/mobile/src
```

- [ ] **Step 7: Update `index.js` to register from `src/App`**

Overwrite `apps/mobile/index.js`:

```js
import { AppRegistry } from 'react-native';
import App from './src/App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
```

- [ ] **Step 8: Commit**

```bash
git add apps/mobile
git commit -m "chore(mobile): scaffold bare RN CLI project (iOS only)"
```

---

### Task D2: Configure Metro for the monorepo

**Files:**
- Modify: `apps/mobile/metro.config.js`

- [ ] **Step 1: Overwrite `apps/mobile/metro.config.js`**

```js
const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const defaultConfig = getDefaultConfig(projectRoot);

const config = {
  watchFolders: [workspaceRoot],
  resolver: {
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
    disableHierarchicalLookup: true,
  },
};

module.exports = mergeConfig(defaultConfig, config);
```

Rationale: `watchFolders` lets Metro see `packages/tokens`; `nodeModulesPaths` with `disableHierarchicalLookup: true` is the standard RN-monorepo resolver setup that prevents duplicate-React issues.

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/metro.config.js
git commit -m "chore(mobile): configure Metro for pnpm monorepo"
```

---

### Task D3: Install mobile runtime dependencies

**Files:**
- Modify: `apps/mobile/package.json`

- [ ] **Step 1: Install navigation + UI deps**

Run from repo root:

```bash
pnpm --filter @bystander/mobile add \
  @react-navigation/native@^6.1.18 \
  @react-navigation/native-stack@^6.11.0 \
  @react-navigation/bottom-tabs@^6.6.1 \
  react-native-safe-area-context@^4.11.0 \
  react-native-screens@^3.34.0 \
  react-native-gesture-handler@^2.19.0 \
  react-native-reanimated@~3.15.0 \
  react-native-svg@^15.6.0 \
  react-native-linear-gradient@^2.8.3 \
  @react-native-async-storage/async-storage@^2.0.0 \
  @bystander/tokens@workspace:*
```

- [ ] **Step 2: Install CocoaPods**

```bash
cd apps/mobile/ios
pod install
cd ../../..
```

Expected: Pods directory created; no errors. If `pod` isn't installed, instruct user: `sudo gem install cocoapods`.

**pnpm monorepo + CocoaPods caveat:** pnpm's strict symlink layout breaks `use_native_modules!` in the Podfile (it can't resolve `@react-native-community/cli` through the symlinked workspace). Fix: add a root `.npmrc` with:

```
public-hoist-pattern[]=*react-native*
public-hoist-pattern[]=@react-native-community/*
public-hoist-pattern[]=@react-native/*
```

then re-run `pnpm install` once before `pod install`. Commit the `.npmrc` alongside this task.

- [ ] **Step 3: Configure Reanimated in `babel.config.js`**

Overwrite `apps/mobile/babel.config.js`:

```js
module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: ['react-native-reanimated/plugin'],
};
```

Reanimated's plugin MUST be last in the plugin list — that's the only valid position.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/package.json apps/mobile/babel.config.js apps/mobile/ios/Podfile.lock pnpm-lock.yaml
git commit -m "chore(mobile): install navigation, reanimated, svg, gradient, async-storage, tokens"
```

---

### Task D4: Wire fonts into iOS

**Files:**
- Create: `apps/mobile/src/assets/fonts/*.ttf` (9 files)
- Create: `apps/mobile/react-native.config.js`

- [ ] **Step 1: Copy `.ttf` files into `apps/mobile/src/assets/fonts/`**

```bash
mkdir -p apps/mobile/src/assets/fonts
cp reference/fonts/literata/*.ttf        apps/mobile/src/assets/fonts/
cp reference/fonts/dm-sans/*.ttf         apps/mobile/src/assets/fonts/
cp reference/fonts/jetbrains-mono/*.ttf  apps/mobile/src/assets/fonts/
```

Expected: 9 `.ttf` files.

- [ ] **Step 2: Create `apps/mobile/react-native.config.js`**

```js
module.exports = {
  project: {
    ios: {},
  },
  assets: ['./src/assets/fonts'],
};
```

- [ ] **Step 3: Link fonts to Xcode project**

Run: `cd apps/mobile && npx react-native-asset && cd ../..`
Expected: `Info.plist` gets `UIAppFonts` entries; fonts appear in Xcode's "Copy Bundle Resources" build phase.

If `react-native-asset` isn't installed, first: `pnpm --filter @bystander/mobile add -D react-native-asset@^2.1.1`.

- [ ] **Step 4: Verify `Info.plist`**

Open `apps/mobile/ios/mobile/Info.plist` (or whatever the app name directory is — check `ls apps/mobile/ios/`) and confirm `UIAppFonts` array lists all 9 `.ttf` filenames.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/assets/fonts apps/mobile/react-native.config.js apps/mobile/ios
git commit -m "chore(mobile): bundle and link Literata, DM Sans, JetBrains Mono fonts"
```

---

### Task D5: Write `apps/mobile/tsconfig.json`

**Files:**
- Modify: `apps/mobile/tsconfig.json`

- [ ] **Step 1: Overwrite `tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "jsx": "react-native",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "types": ["react-native", "jest"],
    "lib": ["ES2022"]
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "ios", "android"]
}
```

- [ ] **Step 2: Verify typecheck passes on an empty src**

```bash
touch apps/mobile/src/index.ts
pnpm --filter @bystander/mobile typecheck
```

Expected: no output (success).

- [ ] **Step 3: Remove the placeholder and commit**

```bash
rm apps/mobile/src/index.ts
git add apps/mobile/tsconfig.json
git commit -m "chore(mobile): configure TypeScript"
```

---

### Task D6: Write `useTokens` hook and verify tokens resolve at runtime

**Files:**
- Create: `apps/mobile/src/theme/useTokens.ts`

- [ ] **Step 1: Write the hook**

```ts
import { colors, fonts, fontSizes, fontWeights, radii, spacing } from '@bystander/tokens';

export function useTokens() {
  return { colors, fonts, fontSizes, fontWeights, radii, spacing };
}
```

This is intentionally minimal — it's a hook only so we can later add dynamic-theme support without churning every consumer.

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/theme
git commit -m "feat(mobile): add useTokens hook"
```

---

## Section E — Mobile Navigation Skeleton

### Task E1: Write route types and stub screens

**Files:**
- Create: `apps/mobile/src/navigation/types.ts`
- Create: `apps/mobile/src/screens/onboarding/*.tsx` (12 stub files)
- Create: `apps/mobile/src/screens/record/*.tsx` (5 stub files)
- Create: `apps/mobile/src/screens/contacts/*.tsx` (8 stub files)
- Create: `apps/mobile/src/screens/incidents/IncidentsListScreen.tsx`
- Create: `apps/mobile/src/screens/incidents/IncidentDetailScreen.tsx`
- Create: `apps/mobile/src/screens/settings/SettingsScreen.tsx`

- [ ] **Step 1: Write `navigation/types.ts`**

```ts
import type { NavigatorScreenParams } from '@react-navigation/native';

export type OnboardingStackParamList = {
  Onboarding_0: undefined;
  Onboarding_1: undefined;
  Onboarding_2: undefined;
  Onboarding_3: undefined;
  Onboarding_4: undefined;
  Onboarding_5: undefined;
  Onboarding_6: undefined;
  Onboarding_7: undefined;
  Onboarding_8: undefined;
  Onboarding_9: undefined;
  Onboarding_10: undefined;
  Onboarding_11: undefined;
};

export type RecordStackParamList = {
  Viewfinder: undefined;
  Recording: undefined;
  Uploading: undefined;
  Secured: undefined;
  Shared: undefined;
};

export type ContactsStackParamList = {
  Contact_0: undefined;
  Contact_1: undefined;
  Contact_2: undefined;
  Contact_3: undefined;
  Contact_4: undefined;
  Contact_5: undefined;
  Contact_6: undefined;
  Contact_7: undefined;
};

export type MainTabsParamList = {
  Record: NavigatorScreenParams<RecordStackParamList>;
  Incidents: undefined;
  Contacts: NavigatorScreenParams<ContactsStackParamList>;
  Settings: undefined;
};

export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabsParamList>;
};
```

- [ ] **Step 2: Write a `Placeholder` component that every stub screen will reuse**

Create `apps/mobile/src/components/Placeholder.tsx`:

```tsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTokens } from '../theme/useTokens';

export function Placeholder({ name }: { name: string }) {
  const { colors, fonts } = useTokens();
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <Text style={{ color: colors.text1, fontFamily: fonts.display, fontSize: 24 }}>{name}</Text>
      <Text style={{ color: colors.text3, fontFamily: fonts.mono, fontSize: 12, marginTop: 8 }}>
        stub — see prototype
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
```

- [ ] **Step 3: Generate 12 onboarding stub screens**

For each `i` in `0..11`, create `apps/mobile/src/screens/onboarding/Onboarding_${i}Screen.tsx`:

```tsx
import React from 'react';
import { Placeholder } from '../../components/Placeholder';
export default function Onboarding_0Screen() { return <Placeholder name="Onboarding 0 (f0-s0)" />; }
```

Replace `Onboarding_0` / `Onboarding 0` / `f0-s0` for each i. Twelve files total.

- [ ] **Step 4: Generate 5 record stub screens**

Names: `ViewfinderScreen`, `RecordingScreen`, `UploadingScreen`, `SecuredScreen`, `SharedScreen`. Each:

```tsx
import React from 'react';
import { Placeholder } from '../../components/Placeholder';
export default function ViewfinderScreen() { return <Placeholder name="Viewfinder (f1-s0)" />; }
```

(Update name and prototype ID for each: f1-s0..f1-s4.)

- [ ] **Step 5: Generate 8 contact stub screens**

`Contact_0Screen` through `Contact_7Screen`, corresponding to f2-s0..f2-s7.

- [ ] **Step 6: Generate incidents + settings stubs**

`IncidentsListScreen.tsx`, `IncidentDetailScreen.tsx`, `SettingsScreen.tsx` — all using `<Placeholder>`.

- [ ] **Step 7: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): add route types and placeholder screens for all prototype screens"
```

---

### Task E2: Write `OnboardingStack`, `RecordStack`, `ContactsStack`

**Files:**
- Create: `apps/mobile/src/navigation/OnboardingStack.tsx`
- Create: `apps/mobile/src/navigation/RecordStack.tsx`
- Create: `apps/mobile/src/navigation/ContactsStack.tsx`

- [ ] **Step 1: Write `OnboardingStack.tsx`**

```tsx
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { OnboardingStackParamList } from './types';

import Onboarding_0Screen  from '../screens/onboarding/Onboarding_0Screen';
import Onboarding_1Screen  from '../screens/onboarding/Onboarding_1Screen';
import Onboarding_2Screen  from '../screens/onboarding/Onboarding_2Screen';
import Onboarding_3Screen  from '../screens/onboarding/Onboarding_3Screen';
import Onboarding_4Screen  from '../screens/onboarding/Onboarding_4Screen';
import Onboarding_5Screen  from '../screens/onboarding/Onboarding_5Screen';
import Onboarding_6Screen  from '../screens/onboarding/Onboarding_6Screen';
import Onboarding_7Screen  from '../screens/onboarding/Onboarding_7Screen';
import Onboarding_8Screen  from '../screens/onboarding/Onboarding_8Screen';
import Onboarding_9Screen  from '../screens/onboarding/Onboarding_9Screen';
import Onboarding_10Screen from '../screens/onboarding/Onboarding_10Screen';
import Onboarding_11Screen from '../screens/onboarding/Onboarding_11Screen';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

export function OnboardingStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Onboarding_0"  component={Onboarding_0Screen}  />
      <Stack.Screen name="Onboarding_1"  component={Onboarding_1Screen}  />
      <Stack.Screen name="Onboarding_2"  component={Onboarding_2Screen}  />
      <Stack.Screen name="Onboarding_3"  component={Onboarding_3Screen}  />
      <Stack.Screen name="Onboarding_4"  component={Onboarding_4Screen}  />
      <Stack.Screen name="Onboarding_5"  component={Onboarding_5Screen}  />
      <Stack.Screen name="Onboarding_6"  component={Onboarding_6Screen}  />
      <Stack.Screen name="Onboarding_7"  component={Onboarding_7Screen}  />
      <Stack.Screen name="Onboarding_8"  component={Onboarding_8Screen}  />
      <Stack.Screen name="Onboarding_9"  component={Onboarding_9Screen}  />
      <Stack.Screen name="Onboarding_10" component={Onboarding_10Screen} />
      <Stack.Screen name="Onboarding_11" component={Onboarding_11Screen} />
    </Stack.Navigator>
  );
}
```

- [ ] **Step 2: Write `RecordStack.tsx`**

```tsx
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RecordStackParamList } from './types';

import ViewfinderScreen from '../screens/record/ViewfinderScreen';
import RecordingScreen  from '../screens/record/RecordingScreen';
import UploadingScreen  from '../screens/record/UploadingScreen';
import SecuredScreen    from '../screens/record/SecuredScreen';
import SharedScreen     from '../screens/record/SharedScreen';

const Stack = createNativeStackNavigator<RecordStackParamList>();

export function RecordStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="Viewfinder" component={ViewfinderScreen} />
      <Stack.Screen name="Recording"  component={RecordingScreen} />
      <Stack.Screen name="Uploading"  component={UploadingScreen} />
      <Stack.Screen name="Secured"    component={SecuredScreen} />
      <Stack.Screen name="Shared"     component={SharedScreen} />
    </Stack.Navigator>
  );
}
```

- [ ] **Step 3: Write `ContactsStack.tsx`** analogously for Contact_0..Contact_7.

```tsx
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ContactsStackParamList } from './types';

import Contact_0Screen from '../screens/contacts/Contact_0Screen';
import Contact_1Screen from '../screens/contacts/Contact_1Screen';
import Contact_2Screen from '../screens/contacts/Contact_2Screen';
import Contact_3Screen from '../screens/contacts/Contact_3Screen';
import Contact_4Screen from '../screens/contacts/Contact_4Screen';
import Contact_5Screen from '../screens/contacts/Contact_5Screen';
import Contact_6Screen from '../screens/contacts/Contact_6Screen';
import Contact_7Screen from '../screens/contacts/Contact_7Screen';

const Stack = createNativeStackNavigator<ContactsStackParamList>();

export function ContactsStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Contact_0" component={Contact_0Screen} />
      <Stack.Screen name="Contact_1" component={Contact_1Screen} />
      <Stack.Screen name="Contact_2" component={Contact_2Screen} />
      <Stack.Screen name="Contact_3" component={Contact_3Screen} />
      <Stack.Screen name="Contact_4" component={Contact_4Screen} />
      <Stack.Screen name="Contact_5" component={Contact_5Screen} />
      <Stack.Screen name="Contact_6" component={Contact_6Screen} />
      <Stack.Screen name="Contact_7" component={Contact_7Screen} />
    </Stack.Navigator>
  );
}
```

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/navigation
git commit -m "feat(mobile): add onboarding, record, and contacts stacks"
```

---

### Task E3: Write `MainTabs` and `RootNavigator`

**Files:**
- Create: `apps/mobile/src/navigation/MainTabs.tsx`
- Create: `apps/mobile/src/navigation/RootNavigator.tsx`

- [ ] **Step 1: Write `MainTabs.tsx`**

```tsx
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { MainTabsParamList } from './types';
import { RecordStack } from './RecordStack';
import { ContactsStack } from './ContactsStack';
import IncidentsListScreen from '../screens/incidents/IncidentsListScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import { useTokens } from '../theme/useTokens';

const Tabs = createBottomTabNavigator<MainTabsParamList>();

export function MainTabs() {
  const { colors } = useTokens();
  return (
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSubtle,
        },
        tabBarActiveTintColor: colors.text1,
        tabBarInactiveTintColor: colors.text3,
      }}
    >
      <Tabs.Screen name="Record" component={RecordStack} />
      <Tabs.Screen name="Incidents" component={IncidentsListScreen} />
      <Tabs.Screen name="Contacts" component={ContactsStack} />
      <Tabs.Screen name="Settings" component={SettingsScreen} />
    </Tabs.Navigator>
  );
}
```

- [ ] **Step 2: Write `RootNavigator.tsx`**

```tsx
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { OnboardingStack } from './OnboardingStack';
import { MainTabs } from './MainTabs';

const ONBOARDING_KEY = 'onboarding.completed';
const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const [ready, setReady] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY).then((v) => {
      setCompleted(v === '1');
      setReady(true);
    });
  }, []);

  if (!ready) return null;

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {completed ? (
        <Stack.Screen name="Main" component={MainTabs} />
      ) : (
        <Stack.Screen name="Onboarding" component={OnboardingStack} />
      )}
    </Stack.Navigator>
  );
}

export async function markOnboardingComplete() {
  await AsyncStorage.setItem(ONBOARDING_KEY, '1');
}

export async function resetOnboarding() {
  await AsyncStorage.removeItem(ONBOARDING_KEY);
}
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/navigation
git commit -m "feat(mobile): add MainTabs and RootNavigator with onboarding gate"
```

---

### Task E4: Write `App.tsx`

**Files:**
- Create: `apps/mobile/src/App.tsx`

- [ ] **Step 1: Write `App.tsx`**

```tsx
import 'react-native-gesture-handler';
import React from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '@bystander/tokens';
import { RootNavigator } from './navigation/RootNavigator';

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.surface,
    border: colors.borderSubtle,
    text: colors.text1,
    primary: colors.rec,
  },
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={colors.bg} translucent />
        <NavigationContainer theme={navTheme}>
          <RootNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 3: Launch on iOS simulator**

Run from repo root:
```bash
pnpm --filter @bystander/mobile ios
```

Expected: Metro bundler starts, iOS simulator launches, first onboarding placeholder ("Onboarding 0 (f0-s0)") appears in dark mode with correct `#0C0A09` background. No red-screen errors.

If Xcode command-line tools are not set up, instruct the user to open Xcode → Settings → Locations → Command Line Tools.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/App.tsx
git commit -m "feat(mobile): wire NavigationContainer with dark theme and tokens"
```

---

## Section F — Mobile Mocks, Dev Picker

### Task F1: Write `mocks/fixtures.ts`

**Files:**
- Create: `apps/mobile/src/mocks/fixtures.ts`

- [ ] **Step 1: Write fixtures**

```ts
export type MockContact = {
  id: string;
  name: string;
  relation: string;
  avatarSeed: string;
};

export type MockIncident = {
  id: string;
  title: string;
  recordedAt: string;
  durationSec: number;
  location: string;
  uploadStatus: 'uploading' | 'secured' | 'shared';
  bytesUploaded: number;
  bytesTotal: number;
};

export const mockContacts: MockContact[] = [
  { id: 'c1', name: 'Maria Hernandez',    relation: 'Sister',      avatarSeed: 'maria' },
  { id: 'c2', name: 'Rev. Daniel Ortiz',  relation: 'Pastor',      avatarSeed: 'daniel' },
  { id: 'c3', name: 'Atty. Sarah Lin',    relation: 'Attorney',    avatarSeed: 'sarah' },
  { id: 'c4', name: 'Jamal Washington',   relation: 'Neighbor',    avatarSeed: 'jamal' },
];

export const mockIncidents: MockIncident[] = [
  {
    id: 'i1',
    title: 'Traffic stop — 14th & Mission',
    recordedAt: '2026-04-12T09:14:00-07:00',
    durationSec: 238,
    location: 'San Francisco, CA',
    uploadStatus: 'shared',
    bytesUploaded: 48_200_000,
    bytesTotal: 48_200_000,
  },
  {
    id: 'i2',
    title: 'Workplace raid — Depot Rd.',
    recordedAt: '2026-04-09T06:41:00-07:00',
    durationSec: 412,
    location: 'Oakland, CA',
    uploadStatus: 'secured',
    bytesUploaded: 82_400_000,
    bytesTotal: 82_400_000,
  },
  {
    id: 'i3',
    title: 'Encounter — Pico Blvd.',
    recordedAt: '2026-04-14T18:02:00-07:00',
    durationSec: 96,
    location: 'Los Angeles, CA',
    uploadStatus: 'uploading',
    bytesUploaded: 12_100_000,
    bytesTotal: 32_500_000,
  },
];

export const mockOrg = {
  name: 'Pacific Legal Aid',
  memberCount: 18,
  activeIncidents: 4,
  coverageArea: 'California',
};
```

- [ ] **Step 2: Typecheck + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/mocks
git commit -m "feat(mobile): add mock fixtures for contacts, incidents, org"
```

---

### Task F2: Write dev screen picker

**Files:**
- Create: `apps/mobile/src/dev/ScreenPicker.tsx`
- Create: `apps/mobile/src/dev/useDevPicker.ts`
- Modify: `apps/mobile/src/App.tsx`

- [ ] **Step 1: Write `useDevPicker.ts`**

```ts
import { useState, useCallback } from 'react';

export function useDevPicker() {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const close = useCallback(() => setOpen(false), []);
  return { open, toggle, close };
}
```

- [ ] **Step 2: Write `ScreenPicker.tsx`**

```tsx
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { useTokens } from '../theme/useTokens';
import { resetOnboarding } from '../navigation/RootNavigator';
import { useDevPicker } from './useDevPicker';

type Entry = { label: string; action: (nav: any) => void };

const ENTRIES: { group: string; items: Entry[] }[] = [
  {
    group: 'Onboarding (f0)',
    items: Array.from({ length: 12 }, (_, i) => ({
      label: `Onboarding ${i} (f0-s${i})`,
      action: async (nav) => {
        await resetOnboarding();
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Onboarding', params: { screen: `Onboarding_${i}` } }],
          }),
        );
      },
    })),
  },
  {
    group: 'Record (f1)',
    items: ['Viewfinder', 'Recording', 'Uploading', 'Secured', 'Shared'].map((name, i) => ({
      label: `${name} (f1-s${i})`,
      action: (nav) => {
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [
              {
                name: 'Main',
                state: {
                  index: 0,
                  routes: [{ name: 'Record', params: { screen: name } }],
                },
              },
            ],
          }),
        );
      },
    })),
  },
  {
    group: 'Contacts (f2)',
    items: Array.from({ length: 8 }, (_, i) => ({
      label: `Contact ${i} (f2-s${i})`,
      action: (nav) => {
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [
              {
                name: 'Main',
                state: {
                  index: 2,
                  routes: [{ name: 'Contacts', params: { screen: `Contact_${i}` } }],
                },
              },
            ],
          }),
        );
      },
    })),
  },
];

export function ScreenPicker() {
  const { open, toggle, close } = useDevPicker();
  const { colors, fonts, spacing } = useTokens();
  const nav = useNavigation<any>();

  if (!__DEV__) return null;

  return (
    <>
      <Pressable
        onPress={toggle}
        style={[styles.fab, { backgroundColor: colors.elevated, borderColor: colors.border }]}
        hitSlop={12}
      >
        <Text style={{ color: colors.text1, fontSize: 18 }}>⚙︎</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <View
            style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text
              style={{
                color: colors.text1,
                fontFamily: fonts.display,
                fontSize: 20,
                padding: spacing[4],
              }}
            >
              Dev — Jump to screen
            </Text>
            <ScrollView>
              {ENTRIES.map((group) => (
                <View key={group.group} style={{ paddingHorizontal: spacing[4] }}>
                  <Text
                    style={{
                      color: colors.text3,
                      fontFamily: fonts.mono,
                      fontSize: 11,
                      marginTop: spacing[4],
                      marginBottom: spacing[2],
                    }}
                  >
                    {group.group}
                  </Text>
                  {group.items.map((item) => (
                    <Pressable
                      key={item.label}
                      onPress={() => {
                        close();
                        item.action(nav);
                      }}
                      style={{
                        paddingVertical: spacing[3],
                        borderBottomColor: colors.borderSubtle,
                        borderBottomWidth: 1,
                      }}
                    >
                      <Text style={{ color: colors.text1, fontFamily: fonts.body, fontSize: 14 }}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ))}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    top: 60,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '75%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
});
```

- [ ] **Step 3: Mount `<ScreenPicker />` inside `App.tsx`**

Modify `apps/mobile/src/App.tsx` — inside `NavigationContainer`, add `<ScreenPicker />` as a sibling of `<RootNavigator />`:

```tsx
<NavigationContainer theme={navTheme}>
  <RootNavigator />
  <ScreenPicker />
</NavigationContainer>
```

Import: `import { ScreenPicker } from './dev/ScreenPicker';`

- [ ] **Step 4: Typecheck + iOS run**

```bash
pnpm --filter @bystander/mobile typecheck
pnpm --filter @bystander/mobile ios
```

Verify: gear button visible top-right, tapping opens sheet, selecting any entry navigates to that screen.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/dev apps/mobile/src/App.tsx
git commit -m "feat(mobile): add dev-only screen picker for fast flow inspection"
```

---

## Section G — Mobile Shared Components

### Task G1: Write icon components

**Files:**
- Create: `apps/mobile/src/components/icons/index.ts`
- Create: `apps/mobile/src/components/icons/*.tsx` (one file per icon)

- [ ] **Step 1: Identify icons needed**

Open `reference/witness-prototype.html` and search for `<svg`. Note each unique icon. Expected icons (names should match):
`RecordDot`, `Lock`, `Shield`, `Check`, `ChevronLeft`, `ChevronRight`, `Camera`, `User`, `Users`, `Settings`, `Bell`, `Upload`, `Cloud`, `Eye`, `Clock`.

- [ ] **Step 2: Create one component per icon**

Template for every icon — paste the corresponding `<svg>` from the prototype and translate to `react-native-svg`. Example for `Lock`:

```tsx
// apps/mobile/src/components/icons/Lock.tsx
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export function Lock({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 10V8a6 6 0 0 1 12 0v2"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
      />
      <Path
        d="M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
```

For each icon, consult the prototype's SVG markup (grep for the icon's associated text or class). Path `d` values must be copied verbatim — do not redraw from memory.

- [ ] **Step 3: Write `icons/index.ts` barrel export**

```ts
export * from './RecordDot';
export * from './Lock';
export * from './Shield';
export * from './Check';
export * from './ChevronLeft';
export * from './ChevronRight';
export * from './Camera';
export * from './User';
export * from './Users';
export * from './Settings';
export * from './Bell';
export * from './Upload';
export * from './Cloud';
export * from './Eye';
export * from './Clock';
```

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter @bystander/mobile typecheck`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/components/icons
git commit -m "feat(mobile): add SVG icon components translated from prototype"
```

---

### Task G2: Write `RecButton` with pulse animation

**Files:**
- Create: `apps/mobile/src/components/RecButton.tsx`

- [ ] **Step 1: Write the component**

```tsx
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { colors } from '@bystander/tokens';

type Props = {
  recording: boolean;
  onPress: () => void;
};

export function RecButton({ recording, onPress }: Props) {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (recording) {
      scale.value = withRepeat(
        withTiming(1.08, { duration: 600, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(scale);
      scale.value = withTiming(1, { duration: 200 });
    }
    return () => cancelAnimation(scale);
  }, [recording, scale]);

  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button">
      <Animated.View style={[styles.outer, pulseStyle]}>
        <View style={[styles.inner, recording ? styles.innerRecording : null]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: colors.text1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.rec,
  },
  innerRecording: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
});
```

- [ ] **Step 2: Typecheck + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/components/RecButton.tsx
git commit -m "feat(mobile): add RecButton with reanimated pulse loop"
```

---

### Task G3: Write `Viewfinder`, `TimecodeHUD`, `UploadBar`, `SecuredBadge`

**Files:**
- Create: `apps/mobile/src/components/Viewfinder.tsx`
- Create: `apps/mobile/src/components/TimecodeHUD.tsx`
- Create: `apps/mobile/src/components/UploadBar.tsx`
- Create: `apps/mobile/src/components/SecuredBadge.tsx`

- [ ] **Step 1: `Viewfinder.tsx`**

```tsx
import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

export function Viewfinder({ style, children }: ViewProps & { children?: React.ReactNode }) {
  return (
    <View style={[StyleSheet.absoluteFill, style]}>
      <LinearGradient
        colors={['#1a1a1e', '#0d0d10', '#111115']}
        locations={[0, 0.4, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}
```

- [ ] **Step 2: `TimecodeHUD.tsx`**

```tsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@bystander/tokens';

function fmt(totalSec: number) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  return [h, m, s].map((n) => n.toString().padStart(2, '0')).join(':');
}

export function TimecodeHUD({ seconds, bytes }: { seconds: number; bytes: number }) {
  const mb = (bytes / 1_000_000).toFixed(1);
  return (
    <View style={styles.row}>
      <View style={[styles.dot]} />
      <Text style={styles.time}>{fmt(seconds)}</Text>
      <Text style={styles.bytes}>{mb} MB secured</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.rec },
  time: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14 },
  bytes: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, marginLeft: 8 },
});
```

- [ ] **Step 3: `UploadBar.tsx`**

```tsx
import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { colors, fonts } from '@bystander/tokens';

export function UploadBar({ progress, label }: { progress: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.root}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: { height: 4, backgroundColor: colors.secured },
  label: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    marginTop: 6,
  },
});
```

- [ ] **Step 4: `SecuredBadge.tsx`**

```tsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@bystander/tokens';
import { Check } from './icons/Check';

export function SecuredBadge({ label = 'Secured' }: { label?: string }) {
  return (
    <View style={styles.root}>
      <View style={styles.dot}>
        <Check size={14} color={colors.secured} />
      </View>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.securedDim,
    alignSelf: 'flex-start',
    gap: 6,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(16,185,129,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: colors.secured, fontFamily: fonts.body, fontSize: 12, fontWeight: '600' },
});
```

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/components
git commit -m "feat(mobile): add Viewfinder, TimecodeHUD, UploadBar, SecuredBadge"
```

---

## Section H — Mobile Recording Flow (f1-s0 … f1-s4)

Each of these tasks implements one record screen by reading the specified prototype lines and translating the markup to RN.

### Task H1: Viewfinder screen (f1-s0)

**Files:**
- Modify: `apps/mobile/src/screens/record/ViewfinderScreen.tsx`

**Prototype reference:** `reference/witness-prototype.html` lines **2012–2023** (`<div class="screen" id="f1-s0">`). Inspect it: idle viewfinder with top chrome (status + "Ready" pill), center crosshair/focus ring, big `RecButton` at bottom.

- [ ] **Step 1: Rewrite the screen**

```tsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { RecButton } from '../../components/RecButton';
import type { RecordStackParamList } from '../../navigation/types';

export default function ViewfinderScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  return (
    <View style={styles.root}>
      <Viewfinder />
      <SafeAreaView style={styles.topBar} edges={['top']}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Ready</Text>
        </View>
      </SafeAreaView>
      <SafeAreaView style={styles.bottom} edges={['bottom']}>
        <RecButton recording={false} onPress={() => nav.navigate('Recording')} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBar: { alignItems: 'center', paddingTop: 8 },
  pill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
  },
  pillText: { color: colors.text1, fontFamily: fonts.body, fontSize: 12, fontWeight: '600' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 24, alignItems: 'center' },
});
```

- [ ] **Step 2: Verify in simulator**

Launch app, open dev picker, choose "Viewfinder (f1-s0)". Should show gradient, "Ready" pill, record button. Tap button → navigates to Recording.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/record/ViewfinderScreen.tsx
git commit -m "feat(mobile): implement Viewfinder screen (f1-s0)"
```

---

### Task H2: Recording screen (f1-s1)

**Files:**
- Modify: `apps/mobile/src/screens/record/RecordingScreen.tsx`

**Prototype reference:** lines **2025–2041**. Red phone border, timecode HUD, live "uploading" byte counter, big stop button.

- [ ] **Step 1: Rewrite the screen**

```tsx
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { RecButton } from '../../components/RecButton';
import { TimecodeHUD } from '../../components/TimecodeHUD';
import type { RecordStackParamList } from '../../navigation/types';

export default function RecordingScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  const [secs, setSecs] = useState(0);
  const [bytes, setBytes] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setSecs((s) => s + 1);
      setBytes((b) => b + 820_000 + Math.floor(Math.random() * 200_000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={styles.root}>
      <Viewfinder />
      <View pointerEvents="none" style={styles.redBorder} />
      <SafeAreaView style={styles.topBar} edges={['top']}>
        <TimecodeHUD seconds={secs} bytes={bytes} />
      </SafeAreaView>
      <SafeAreaView style={styles.bottom} edges={['bottom']}>
        <Text style={styles.caption}>Encrypted. Uploading live.</Text>
        <RecButton recording onPress={() => nav.navigate('Uploading')} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  redBorder: {
    ...StyleSheet.absoluteFillObject,
    borderColor: colors.rec,
    borderWidth: 3,
  },
  topBar: { alignItems: 'center', paddingTop: 8 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 24,
    alignItems: 'center',
    gap: 12,
  },
  caption: { color: colors.text2, fontFamily: fonts.body, fontSize: 12 },
});
```

- [ ] **Step 2: Verify**

Pick "Recording (f1-s1)" in dev picker. Red 3px border on screen edges, timer ticking, bytes incrementing, stop button square-centered.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/record/RecordingScreen.tsx
git commit -m "feat(mobile): implement Recording screen (f1-s1)"
```

---

### Task H3: Uploading, Secured, Shared screens (f1-s2, f1-s3, f1-s4)

**Files:**
- Modify: `apps/mobile/src/screens/record/UploadingScreen.tsx`
- Modify: `apps/mobile/src/screens/record/SecuredScreen.tsx`
- Modify: `apps/mobile/src/screens/record/SharedScreen.tsx`

**Prototype references:** lines **2043–2058** (Uploading), **2060–2074** (Secured), **2076–2112** (Shared).

- [ ] **Step 1: Rewrite `UploadingScreen.tsx`**

```tsx
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { UploadBar } from '../../components/UploadBar';
import type { RecordStackParamList } from '../../navigation/types';

export default function UploadingScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  const [progress, setProgress] = useState(0.1);

  useEffect(() => {
    const id = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(1, p + 0.06);
        if (next >= 1) {
          clearInterval(id);
          setTimeout(() => nav.navigate('Secured'), 400);
        }
        return next;
      });
    }, 400);
    return () => clearInterval(id);
  }, [nav]);

  return (
    <SafeAreaView style={styles.root}>
      <Text style={styles.title}>Securing your recording</Text>
      <Text style={styles.sub}>Encrypting and uploading to cold storage.</Text>
      <UploadBar progress={progress} label={`${Math.round(progress * 100)}%`} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[6], justifyContent: 'center' },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22, marginBottom: 8 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 14, marginBottom: 24 },
});
```

- [ ] **Step 2: Rewrite `SecuredScreen.tsx`**

```tsx
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { SecuredBadge } from '../../components/SecuredBadge';
import type { RecordStackParamList } from '../../navigation/types';

export default function SecuredScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.center}>
        <SecuredBadge label="Secured" />
        <Text style={styles.title}>Your recording is safe.</Text>
        <Text style={styles.sub}>
          It can't be erased by taking your phone. It's time-stamped, location-stamped, and
          cryptographically sealed.
        </Text>
      </View>
      <Pressable
        onPress={() => nav.navigate('Shared')}
        style={[styles.btn, { backgroundColor: colors.text1 }]}
      >
        <Text style={[styles.btnText, { color: colors.bg }]}>Share with contacts</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing[6],
    justifyContent: 'space-between',
  },
  center: { marginTop: 80, gap: 16 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  btn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
```

- [ ] **Step 3: Rewrite `SharedScreen.tsx`**

```tsx
import React from 'react';
import { FlatList, StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { mockContacts } from '../../mocks/fixtures';
import { Check } from '../../components/icons/Check';

export default function SharedScreen() {
  const nav = useNavigation<any>();
  return (
    <SafeAreaView style={styles.root}>
      <Text style={styles.title}>Notifying your contacts</Text>
      <Text style={styles.sub}>They'll receive a link to watch live and a copy after.</Text>
      <FlatList
        data={mockContacts}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ gap: 8, marginTop: 20 }}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name}>{item.name}</Text>
            <View style={styles.check}>
              <Check size={16} color={colors.secured} />
            </View>
          </View>
        )}
      />
      <Pressable onPress={() => nav.navigate('Incidents')} style={styles.done}>
        <Text style={styles.doneText}>Done</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[6] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 14, marginTop: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  done: {
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.elevated,
  },
  doneText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
```

- [ ] **Step 4: Verify all three in dev picker**

Launch, jump to each. Uploading should progress and auto-advance to Secured. Secured → tap "Share with contacts" → Shared. Visual parity against prototype lines referenced.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/screens/record
git commit -m "feat(mobile): implement Uploading, Secured, Shared screens (f1-s2..f1-s4)"
```

---

## Section I — Mobile Onboarding Flow (f0-s0 … f0-s11)

Each screen follows the same pattern: open the prototype at the given lines, translate `<div class>`, `<h1>`, `<p>`, `<button>` into RN primitives using tokens. Maintain visual hierarchy — display font for titles, body for copy, semibold buttons.

A reusable `OnboardingScaffold` component cuts most of the repetition.

### Task I1: Write `OnboardingScaffold` component

**Files:**
- Create: `apps/mobile/src/screens/onboarding/OnboardingScaffold.tsx`

- [ ] **Step 1: Write the scaffold**

```tsx
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';

type Props = {
  eyebrow?: string;
  title: string;
  body?: string | React.ReactNode;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  children?: React.ReactNode;
};

export function OnboardingScaffold({
  eyebrow,
  title,
  body,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  children,
}: Props) {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {typeof body === 'string' ? <Text style={styles.copy}>{body}</Text> : body}
        {children}
      </View>
      <View style={styles.actions}>
        {secondaryLabel ? (
          <Pressable onPress={onSecondary} style={[styles.btn, styles.btnSecondary]}>
            <Text style={[styles.btnText, { color: colors.text1 }]}>{secondaryLabel}</Text>
          </Pressable>
        ) : null}
        {primaryLabel ? (
          <Pressable
            onPress={onPrimary}
            style={[styles.btn, { backgroundColor: colors.text1 }]}
          >
            <Text style={[styles.btnText, { color: colors.bg }]}>{primaryLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[6],
    justifyContent: 'space-between',
  },
  body: { paddingTop: spacing[10], gap: spacing[3] },
  eyebrow: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 30, lineHeight: 36 },
  copy: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  actions: { gap: spacing[2] },
  btn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnSecondary: { backgroundColor: colors.elevated },
  btnText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
```

- [ ] **Step 2: Typecheck + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/screens/onboarding/OnboardingScaffold.tsx
git commit -m "feat(mobile): add OnboardingScaffold shared layout"
```

---

### Task I2: Implement Onboarding screens 0–3 (f0-s0 … f0-s3)

**Files:**
- Modify: `apps/mobile/src/screens/onboarding/Onboarding_0Screen.tsx`
- Modify: `apps/mobile/src/screens/onboarding/Onboarding_1Screen.tsx`
- Modify: `apps/mobile/src/screens/onboarding/Onboarding_2Screen.tsx`
- Modify: `apps/mobile/src/screens/onboarding/Onboarding_3Screen.tsx`

**Prototype references:**
- f0-s0: lines **1633–1647** (welcome)
- f0-s1: lines **1649–1657** (mission statement)
- f0-s2: lines **1659–1682** (threat model intro)
- f0-s3: lines **1684–1723** (contacts setup entry)

- [ ] **Step 1: Implement each screen**

For **each** screen: read the prototype block at the referenced lines, pull out the eyebrow text (if any), the `<h1>`/`<h2>` title, the `<p>` body, and the button labels. Compose with `<OnboardingScaffold>`. Example for `Onboarding_0Screen`:

```tsx
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_0Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      eyebrow="Welcome"
      title={/* exact title text from prototype line range */ 'Capture the truth.'}
      body={/* exact body copy from prototype line range */ 'When an encounter turns bad, you need help, and the help needs documentation.'}
      primaryLabel="Get started"
      onPrimary={() => nav.navigate('Onboarding_1')}
    />
  );
}
```

For each subsequent screen, replace body copy with what's in the prototype. If a screen has a custom mid-section (e.g., a list of bullets, a permission request UI), pass it as `children`.

- [ ] **Step 2: Verify each via dev picker**

Jump to f0-s0..f0-s3. Each must show its title/copy correctly, and the primary button must advance to the next screen.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/onboarding/Onboarding_{0,1,2,3}Screen.tsx
git commit -m "feat(mobile): implement onboarding screens f0-s0..f0-s3"
```

---

### Task I3: Implement Onboarding screens 4–7 (f0-s4 … f0-s7)

**Prototype references:**
- f0-s4: lines **1725–1736**
- f0-s5: lines **1738–1762**
- f0-s6: lines **1764–1784**
- f0-s7: lines **1786–1835**

- [ ] **Step 1: Implement each screen** using the same pattern as I2. Read the referenced lines, translate to `<OnboardingScaffold>` with `children` for any custom mid-section.

- [ ] **Step 2: Verify each in dev picker + commit.**

```bash
git add apps/mobile/src/screens/onboarding/Onboarding_{4,5,6,7}Screen.tsx
git commit -m "feat(mobile): implement onboarding screens f0-s4..f0-s7"
```

---

### Task I4: Implement Onboarding screens 8–11 (f0-s8 … f0-s11)

**Prototype references:**
- f0-s8: lines **1837–1888**
- f0-s9: lines **1890–1926**
- f0-s10: lines **1928–1974**
- f0-s11: lines **1976–2007** — the final "you're ready" screen. Its primary button must call `markOnboardingComplete()` and then `navigation.reset` to `Main`.

- [ ] **Step 1: Implement screens 8, 9, 10** using the `<OnboardingScaffold>` pattern.

- [ ] **Step 2: Implement screen 11 with completion logic**

```tsx
import React from 'react';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { OnboardingScaffold } from './OnboardingScaffold';
import { markOnboardingComplete } from '../../navigation/RootNavigator';

export default function Onboarding_11Screen() {
  const nav = useNavigation<any>();
  async function finish() {
    await markOnboardingComplete();
    nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Main' }] }));
  }
  return (
    <OnboardingScaffold
      eyebrow="You're ready"
      title={/* exact title from lines 1976-2007 */ "Witness is armed."}
      body={/* exact body */ 'One tap and your video is already safe, in the hands of people who can help.'}
      primaryLabel="Open the viewfinder"
      onPrimary={finish}
    />
  );
}
```

- [ ] **Step 3: Verify onboarding end-to-end**

Clear `onboarding.completed` via dev picker (any of the `Onboarding_*` picker entries calls `resetOnboarding` before navigating). Then tap through f0-s0 → f0-s11 linearly using each screen's primary button. Final tap must land on `Record` tab.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/screens/onboarding/Onboarding_{8,9,10,11}Screen.tsx
git commit -m "feat(mobile): implement onboarding screens f0-s8..f0-s11 with completion"
```

---

## Section J — Mobile Contacts Flow (f2-s0 … f2-s7)

These are the **contact-side** experience: a bystander's contact receiving an alert, viewing the live stream, acknowledging, downloading, etc.

Each screen is implemented by reading the referenced prototype lines. They don't share a single scaffold as cleanly as onboarding — some are list views, some are media viewers, some are forms — so per-screen implementation is required.

### Task J1: Contacts screens 0–3 (f2-s0 … f2-s3)

**Prototype references:**
- f2-s0: lines **2117–2132** — "Someone you know needs help" push arrival / lock-screen-style
- f2-s1: lines **2134–2145** — decision prompt: watch live vs acknowledge later
- f2-s2: lines **2147–2161** — live stream viewer
- f2-s3: lines **2163–2174** — acknowledged state

For each screen: read the block, identify the visual elements (avatar, title, subtitle, CTAs, media placeholder), compose using tokens + existing components (`SecuredBadge`, `Viewfinder`) where fitting.

- [ ] **Step 1: Implement Contact_0Screen through Contact_3Screen.** Use mock data from `mockContacts` and `mockIncidents`. For the live stream viewer (f2-s2) use `<Viewfinder>` as the backdrop with overlaid timecode.

- [ ] **Step 2: Wire navigation.** Each screen's primary action navigates to the next (`nav.navigate('Contact_1')` etc.) to preserve linear traversal.

- [ ] **Step 3: Verify each in dev picker.**

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/screens/contacts/Contact_{0,1,2,3}Screen.tsx
git commit -m "feat(mobile): implement contact-experience screens f2-s0..f2-s3"
```

---

### Task J2: Contacts screens 4–7 (f2-s4 … f2-s7)

**Prototype references:**
- f2-s4: lines **2176–2193** — post-incident summary
- f2-s5: lines **2195–2233** — evidence viewer with provenance info
- f2-s6: lines **2235–2268** — forward/share actions
- f2-s7: lines **2270–2306** — archive / done state

- [ ] **Step 1: Implement each screen** from the referenced lines.

- [ ] **Step 2: Verify each in dev picker + commit**

```bash
git add apps/mobile/src/screens/contacts/Contact_{4,5,6,7}Screen.tsx
git commit -m "feat(mobile): implement contact-experience screens f2-s4..f2-s7"
```

---

## Section K — Mobile Incidents & Settings (derived screens)

### Task K1: Incidents list + detail

**Files:**
- Modify: `apps/mobile/src/screens/incidents/IncidentsListScreen.tsx`
- Modify: `apps/mobile/src/screens/incidents/IncidentDetailScreen.tsx`
- Create: `apps/mobile/src/components/IncidentCard.tsx`

These screens are derived — not in the prototype directly, but required so the Record-flow "Done" button has somewhere to land and the Incidents tab isn't a placeholder. Match the prototype's visual language (dark surface cards, mono timecodes, SecuredBadge).

- [ ] **Step 1: Write `IncidentCard`**

```tsx
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { SecuredBadge } from './SecuredBadge';
import type { MockIncident } from '../mocks/fixtures';

export function IncidentCard({ incident, onPress }: { incident: MockIncident; onPress: () => void }) {
  const mins = Math.floor(incident.durationSec / 60);
  const secs = incident.durationSec % 60;
  return (
    <Pressable onPress={onPress} style={styles.card}>
      <Text style={styles.title} numberOfLines={1}>{incident.title}</Text>
      <Text style={styles.meta}>
        {new Date(incident.recordedAt).toLocaleString()} · {mins}m {secs}s · {incident.location}
      </Text>
      <View style={{ marginTop: spacing[2] }}>
        <SecuredBadge label={incident.uploadStatus === 'uploading' ? 'Uploading…' : 'Secured'} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing[4],
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing[1],
  },
  title: { color: colors.text1, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
});
```

- [ ] **Step 2: Write `IncidentsListScreen`**

```tsx
import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';
import { mockIncidents } from '../../mocks/fixtures';
import { IncidentCard } from '../../components/IncidentCard';

export default function IncidentsListScreen() {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Incidents</Text>
      <FlatList
        data={mockIncidents}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing[4], gap: spacing[3] }}
        renderItem={({ item }) => <IncidentCard incident={item} onPress={() => {}} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text1, fontFamily: fonts.display, fontSize: 26, padding: spacing[4] },
});
```

- [ ] **Step 3: Write `IncidentDetailScreen`**

Simple scrollable detail view with `<Viewfinder>` as a fake video placeholder, title, metadata table, and a "Download" button. Refer to `reference/witness-prototype.html` lines **2429–2517** (the dashboard's incident detail, `f3-s2`) for field names + layout cues, then compact to phone-appropriate proportions.

- [ ] **Step 4: Verify + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/screens/incidents apps/mobile/src/components/IncidentCard.tsx
git commit -m "feat(mobile): incidents list and detail screens"
```

---

### Task K2: Settings screen

**Files:**
- Modify: `apps/mobile/src/screens/settings/SettingsScreen.tsx`

- [ ] **Step 1: Implement** — a plain scrollable list of section headers + rows (Privacy, Contacts, Account, About). Each row shows label + chevron-right from `../components/icons/ChevronRight`. Tap does nothing in this phase. One destructive row at the bottom: "Reset onboarding" calls `resetOnboarding()` for QA.

```tsx
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';
import { ChevronRight } from '../../components/icons/ChevronRight';
import { resetOnboarding } from '../../navigation/RootNavigator';

const sections: { header: string; rows: string[] }[] = [
  { header: 'Account', rows: ['Profile', 'Sign out'] },
  { header: 'Privacy', rows: ['Trusted contacts', 'On-device encryption', 'Data export'] },
  { header: 'About', rows: ['Version', 'Threat model', 'Licenses'] },
];

export default function SettingsScreen() {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Settings</Text>
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[5] }}>
        {sections.map((s) => (
          <View key={s.header}>
            <Text style={styles.header}>{s.header}</Text>
            <View style={styles.card}>
              {s.rows.map((r, i) => (
                <View
                  key={r}
                  style={[styles.row, i < s.rows.length - 1 && styles.rowBorder]}
                >
                  <Text style={styles.rowText}>{r}</Text>
                  <ChevronRight size={16} color={colors.text3} />
                </View>
              ))}
            </View>
          </View>
        ))}
        <Pressable onPress={resetOnboarding} style={styles.destructive}>
          <Text style={styles.destructiveText}>Reset onboarding (dev)</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text1, fontFamily: fonts.display, fontSize: 26, padding: spacing[4] },
  header: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  row: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  destructive: { padding: 14, alignItems: 'center' },
  destructiveText: { color: colors.rec, fontFamily: fonts.body, fontSize: 13 },
});
```

- [ ] **Step 2: Verify + commit**

```bash
pnpm --filter @bystander/mobile typecheck
git add apps/mobile/src/screens/settings
git commit -m "feat(mobile): settings screen with reset-onboarding helper"
```

---

## Section L — Dashboard Scaffold

### Task L1: Scaffold Vite + React + TS

**Files:** `apps/dashboard/*`

- [ ] **Step 1: Scaffold**

```bash
cd apps
pnpm create vite@^5 dashboard --template react-ts
cd dashboard
rm -rf src/assets src/App.css src/index.css src/App.tsx src/main.tsx public/vite.svg
cd ../..
```

- [ ] **Step 2: Rename package**

Edit `apps/dashboard/package.json`:
- `"name": "@bystander/dashboard"`
- `"private": true`

Ensure `scripts` contains:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src"
  }
}
```

- [ ] **Step 3: Install deps**

Run from repo root:

```bash
pnpm --filter @bystander/dashboard add \
  react-router-dom@^6.26.0 \
  lucide-react@^0.436.0 \
  clsx@^2.1.1 \
  @bystander/tokens@workspace:*

pnpm --filter @bystander/dashboard add -D \
  tailwindcss@^3.4.10 \
  postcss@^8.4.41 \
  autoprefixer@^10.4.20
```

- [ ] **Step 4: Overwrite `apps/dashboard/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["vite/client"],
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "noEmit": true
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

`noEmit: true` prevents `tsc -b` (used by the build script) from emitting stray `.js` files into `src/`.

Patch `tsconfig.node.json` (generated by Vite) so it works as a referenced project: add `"composite": true`, and replace `"noEmit": true` with `"noEmit": false, "emitDeclarationOnly": true`. Without these, TS errors TS6306/TS6310 block the build.

- [ ] **Step 5: Commit**

```bash
git add apps/dashboard package.json pnpm-lock.yaml
git commit -m "chore(dashboard): scaffold Vite + React + TS app"
```

---

### Task L2: Tailwind + tokens integration

**Files:**
- Create: `apps/dashboard/tailwind.config.ts`
- Create: `apps/dashboard/postcss.config.js`
- Create: `apps/dashboard/src/styles/index.css`

- [ ] **Step 1: `tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss';
import { colors, radii, spacing } from '@bystander/tokens';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...colors },
      spacing: { ...spacing },
      borderRadius: { ...radii },
      fontFamily: {
        display: ['Literata', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config;
```

- [ ] **Step 2: `postcss.config.js`**

```js
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 3: `src/styles/index.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@font-face {
  font-family: 'Literata';
  src: url('/fonts/Literata-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Literata';
  src: url('/fonts/Literata-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Literata';
  src: url('/fonts/Literata-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'DM Sans';
  src: url('/fonts/DMSans-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'DM Sans';
  src: url('/fonts/DMSans-Medium.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'DM Sans';
  src: url('/fonts/DMSans-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'DM Sans';
  src: url('/fonts/DMSans-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('/fonts/JetBrainsMono-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('/fonts/JetBrainsMono-Medium.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}

html, body, #root {
  height: 100%;
  background: theme('colors.bg');
  color: theme('colors.text1');
  font-family: theme('fontFamily.sans');
  -webkit-font-smoothing: antialiased;
}
```

- [ ] **Step 4: Copy font files into `public/fonts`**

```bash
mkdir -p apps/dashboard/public/fonts
cp reference/fonts/literata/*.woff2        apps/dashboard/public/fonts/
cp reference/fonts/dm-sans/*.woff2         apps/dashboard/public/fonts/
cp reference/fonts/jetbrains-mono/*.woff2  apps/dashboard/public/fonts/
```

Verify count: `ls apps/dashboard/public/fonts | wc -l` → 13.

- [ ] **Step 5: Commit**

```bash
git add apps/dashboard
git commit -m "chore(dashboard): tailwind + tokens integration, font loading"
```

---

### Task L3: Write `main.tsx`, `App.tsx`, `index.html` shell

**Files:**
- Create: `apps/dashboard/src/main.tsx`
- Create: `apps/dashboard/src/App.tsx`
- Modify: `apps/dashboard/index.html`
- Create: `apps/dashboard/src/lib/cn.ts`

- [ ] **Step 1: `src/lib/cn.ts`**

```ts
import clsx, { type ClassValue } from 'clsx';
export function cn(...parts: ClassValue[]): string {
  return clsx(...parts);
}
```

- [ ] **Step 2: `src/main.tsx`**

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
```

- [ ] **Step 3: `src/App.tsx` — placeholder Router, routes added next task**

```tsx
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<div className="p-8 font-display text-2xl">Dashboard — coming in next task</div>} />
    </Routes>
  );
}
```

- [ ] **Step 4: `index.html`**

Replace the scaffolded `<body>`:

```html
<!doctype html>
<html lang="en" class="bg-bg">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Witness — Organization Dashboard</title>
  </head>
  <body class="bg-bg text-text1">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Delete `apps/dashboard/public/favicon.svg` if generated previously; Vite ships without a default.

- [ ] **Step 5: Run dev server + verify**

```bash
pnpm --filter @bystander/dashboard dev
```

Open `http://localhost:5173`. Expected: black background (`#0C0A09`), white serif "Dashboard — coming in next task" heading. Fonts load (check network tab).

- [ ] **Step 6: Commit**

```bash
git add apps/dashboard/src apps/dashboard/index.html
git commit -m "feat(dashboard): bootstrap React + Router shell"
```

---

## Section M — Dashboard AppShell, Mocks, Routes

### Task M1: Mock fixtures

**Files:**
- Create: `apps/dashboard/src/mocks/incidents.ts`

- [ ] **Step 1: Write fixtures (parallel to mobile, richer for table views)**

```ts
export type DashboardIncident = {
  id: string;
  title: string;
  recordedAt: string;
  durationSec: number;
  location: string;
  uploader: string;
  status: 'uploading' | 'secured' | 'shared' | 'flagged';
  bytes: number;
  provenance: { c2pa: boolean; device: string; signatureHash: string };
};

export type DashboardMember = {
  id: string;
  name: string;
  role: 'admin' | 'reviewer' | 'observer';
  lastActive: string;
};

export const dashboardIncidents: DashboardIncident[] = [
  {
    id: 'i1',
    title: 'Traffic stop — 14th & Mission',
    recordedAt: '2026-04-12T09:14:00-07:00',
    durationSec: 238,
    location: 'San Francisco, CA',
    uploader: 'Maria H.',
    status: 'shared',
    bytes: 48_200_000,
    provenance: { c2pa: true, device: 'iPhone 15 Pro', signatureHash: '0x7af…92c' },
  },
  {
    id: 'i2',
    title: 'Workplace raid — Depot Rd.',
    recordedAt: '2026-04-09T06:41:00-07:00',
    durationSec: 412,
    location: 'Oakland, CA',
    uploader: 'Daniel O.',
    status: 'secured',
    bytes: 82_400_000,
    provenance: { c2pa: true, device: 'iPhone 13', signatureHash: '0x1b2…fe4' },
  },
  {
    id: 'i3',
    title: 'Encounter — Pico Blvd.',
    recordedAt: '2026-04-14T18:02:00-07:00',
    durationSec: 96,
    location: 'Los Angeles, CA',
    uploader: 'Jamal W.',
    status: 'uploading',
    bytes: 12_100_000,
    provenance: { c2pa: false, device: 'iPhone SE', signatureHash: '—' },
  },
  {
    id: 'i4',
    title: 'Courthouse protest',
    recordedAt: '2026-04-02T14:55:00-07:00',
    durationSec: 621,
    location: 'Sacramento, CA',
    uploader: 'Sarah L.',
    status: 'flagged',
    bytes: 144_000_000,
    provenance: { c2pa: true, device: 'iPhone 15', signatureHash: '0x9c0…ab1' },
  },
];

export const dashboardMembers: DashboardMember[] = [
  { id: 'm1', name: 'Alex Rivera',    role: 'admin',    lastActive: '2026-04-14T20:11:00Z' },
  { id: 'm2', name: 'Priya Singh',    role: 'reviewer', lastActive: '2026-04-14T17:03:00Z' },
  { id: 'm3', name: 'Jordan Marks',   role: 'reviewer', lastActive: '2026-04-13T09:42:00Z' },
  { id: 'm4', name: 'Yusuf Khalid',   role: 'observer', lastActive: '2026-04-10T15:30:00Z' },
];
```

- [ ] **Step 2: Commit**

```bash
git add apps/dashboard/src/mocks
git commit -m "feat(dashboard): mock incidents and members"
```

---

### Task M2: Sidebar + TopBar + AppShell

**Files:**
- Create: `apps/dashboard/src/components/Sidebar.tsx`
- Create: `apps/dashboard/src/components/TopBar.tsx`
- Create: `apps/dashboard/src/layouts/AppShell.tsx`

- [ ] **Step 1: `Sidebar.tsx`**

```tsx
import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, FileVideo, Users, Settings } from 'lucide-react';
import { cn } from '../lib/cn';

const items = [
  { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/incidents', label: 'Incidents', Icon: FileVideo },
  { to: '/members',   label: 'Members',   Icon: Users },
  { to: '/settings',  label: 'Settings',  Icon: Settings },
];

export function Sidebar() {
  return (
    <aside className="w-60 shrink-0 border-r border-borderSubtle bg-surface flex flex-col">
      <div className="px-5 py-5 border-b border-borderSubtle">
        <div className="font-display text-lg text-text1">Witness</div>
        <div className="font-mono text-xs text-text3">Pacific Legal Aid</div>
      </div>
      <nav className="p-2 flex-1">
        {items.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2 rounded-md text-sm',
                isActive ? 'bg-elevated text-text1' : 'text-text2 hover:bg-elevated hover:text-text1',
              )
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
```

- [ ] **Step 2: `TopBar.tsx`**

```tsx
import React from 'react';
import { User } from 'lucide-react';

export function TopBar() {
  return (
    <header className="h-14 border-b border-borderSubtle bg-bg flex items-center justify-between px-6">
      <div className="font-mono text-xs text-text3">April 15 · California · 4 active incidents</div>
      <div className="flex items-center gap-3 text-sm text-text2">
        <User size={16} />
        <span>Alex Rivera</span>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: `AppShell.tsx`**

```tsx
import React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import { TopBar } from '../components/TopBar';

export function AppShell() {
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar />
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add apps/dashboard/src
git commit -m "feat(dashboard): sidebar, top bar, and app shell"
```

---

### Task M3: Wire routes

**Files:**
- Modify: `apps/dashboard/src/App.tsx`
- Create: `apps/dashboard/src/routes/DashboardHome.tsx`
- Create: `apps/dashboard/src/routes/IncidentsList.tsx`
- Create: `apps/dashboard/src/routes/IncidentDetail.tsx`
- Create: `apps/dashboard/src/routes/Members.tsx`
- Create: `apps/dashboard/src/routes/SettingsRoute.tsx`
- Create: `apps/dashboard/src/routes/Auth.tsx`

- [ ] **Step 1: Write each route as a minimal stub**

Each route starts as a simple `<h1 className="font-display text-2xl">Name</h1>` — implementation fills in next tasks.

Example stub:

```tsx
// apps/dashboard/src/routes/DashboardHome.tsx
import React from 'react';
export default function DashboardHome() {
  return <h1 className="font-display text-2xl">Dashboard (f3-s0)</h1>;
}
```

Repeat with appropriate labels/IDs for all 6 routes.

- [ ] **Step 2: Overwrite `App.tsx`**

```tsx
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './layouts/AppShell';
import DashboardHome from './routes/DashboardHome';
import IncidentsList from './routes/IncidentsList';
import IncidentDetail from './routes/IncidentDetail';
import Members from './routes/Members';
import SettingsRoute from './routes/SettingsRoute';
import Auth from './routes/Auth';
import { ScreenPicker } from './dev/ScreenPicker';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardHome />} />
          <Route path="/incidents" element={<IncidentsList />} />
          <Route path="/incidents/:id" element={<IncidentDetail />} />
          <Route path="/members" element={<Members />} />
          <Route path="/settings" element={<SettingsRoute />} />
        </Route>
      </Routes>
      <ScreenPicker />
    </>
  );
}
```

- [ ] **Step 3: Verify**

```bash
pnpm --filter @bystander/dashboard dev
```

Visit `/dashboard`, `/incidents`, `/members`, `/settings`, `/auth`. Sidebar navigation works; active link highlighted.

(Dev picker added in Task M8.)

- [ ] **Step 4: Commit**

```bash
git add apps/dashboard/src
git commit -m "feat(dashboard): wire all routes through AppShell"
```

---

### Task M4: Implement Dashboard Home (f3-s0)

**Files:**
- Modify: `apps/dashboard/src/routes/DashboardHome.tsx`
- Create: `apps/dashboard/src/components/StatCard.tsx`

**Prototype reference:** `reference/witness-prototype.html` lines **2311–2324**.

- [ ] **Step 1: `StatCard`**

```tsx
import React from 'react';
import type { LucideIcon } from 'lucide-react';

export function StatCard({
  label,
  value,
  Icon,
}: {
  label: string;
  value: string;
  Icon: LucideIcon;
}) {
  return (
    <div className="rounded-lg border border-borderSubtle bg-surface p-5">
      <div className="flex items-center justify-between mb-3 text-text3">
        <span className="text-xs font-mono uppercase tracking-wider">{label}</span>
        <Icon size={16} />
      </div>
      <div className="font-display text-3xl text-text1">{value}</div>
    </div>
  );
}
```

- [ ] **Step 2: `DashboardHome.tsx`**

```tsx
import React from 'react';
import { FileVideo, Users, Shield, AlertTriangle } from 'lucide-react';
import { StatCard } from '../components/StatCard';
import { dashboardIncidents } from '../mocks/incidents';

export default function DashboardHome() {
  const total = dashboardIncidents.length;
  const secured = dashboardIncidents.filter((i) => i.status === 'secured' || i.status === 'shared').length;
  const flagged = dashboardIncidents.filter((i) => i.status === 'flagged').length;

  return (
    <div className="max-w-5xl">
      <h1 className="font-display text-3xl mb-1">Overview</h1>
      <p className="text-text3 text-sm mb-6">
        {/* Use the headline copy from prototype lines 2311-2324 */}
        Real-time documentation from the field, aggregated across your coverage area.
      </p>
      <div className="grid grid-cols-4 gap-4">
        <StatCard label="Incidents" value={String(total)} Icon={FileVideo} />
        <StatCard label="Secured" value={String(secured)} Icon={Shield} />
        <StatCard label="Flagged" value={String(flagged)} Icon={AlertTriangle} />
        <StatCard label="Members" value="18" Icon={Users} />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify visually at `/dashboard`. Commit.**

```bash
git add apps/dashboard/src
git commit -m "feat(dashboard): implement dashboard home with stat cards (f3-s0)"
```

---

### Task M5: Implement Incidents list (f3-s1)

**Files:**
- Modify: `apps/dashboard/src/routes/IncidentsList.tsx`
- Create: `apps/dashboard/src/components/IncidentTable.tsx`

**Prototype reference:** lines **2352–2427**.

- [ ] **Step 1: `IncidentTable.tsx`**

```tsx
import React from 'react';
import { Link } from 'react-router-dom';
import type { DashboardIncident } from '../mocks/incidents';
import { cn } from '../lib/cn';

const statusColor: Record<DashboardIncident['status'], string> = {
  uploading: 'text-warning',
  secured:   'text-secured',
  shared:    'text-secured',
  flagged:   'text-rec',
};

function mmss(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export function IncidentTable({ rows }: { rows: DashboardIncident[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-borderSubtle bg-surface">
      <table className="w-full text-sm">
        <thead className="text-text3 text-xs font-mono uppercase tracking-wider">
          <tr className="text-left border-b border-borderSubtle">
            <th className="py-3 px-4 font-normal">Incident</th>
            <th className="py-3 px-4 font-normal">Recorded</th>
            <th className="py-3 px-4 font-normal">Duration</th>
            <th className="py-3 px-4 font-normal">Location</th>
            <th className="py-3 px-4 font-normal">Uploader</th>
            <th className="py-3 px-4 font-normal">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-borderSubtle last:border-0 hover:bg-elevated/50">
              <td className="py-3 px-4">
                <Link to={`/incidents/${r.id}`} className="text-text1 hover:underline">{r.title}</Link>
              </td>
              <td className="py-3 px-4 text-text2 font-mono text-xs">
                {new Date(r.recordedAt).toLocaleString()}
              </td>
              <td className="py-3 px-4 text-text2 font-mono text-xs">{mmss(r.durationSec)}</td>
              <td className="py-3 px-4 text-text2">{r.location}</td>
              <td className="py-3 px-4 text-text2">{r.uploader}</td>
              <td className={cn('py-3 px-4 font-mono text-xs uppercase', statusColor[r.status])}>
                {r.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: `IncidentsList.tsx`**

```tsx
import React, { useMemo, useState } from 'react';
import { IncidentTable } from '../components/IncidentTable';
import { dashboardIncidents } from '../mocks/incidents';

export default function IncidentsList() {
  const [q, setQ] = useState('');
  const rows = useMemo(
    () =>
      dashboardIncidents.filter((r) =>
        [r.title, r.location, r.uploader].some((f) => f.toLowerCase().includes(q.toLowerCase())),
      ),
    [q],
  );
  return (
    <div>
      <div className="flex items-end justify-between mb-4">
        <div>
          <h1 className="font-display text-3xl">Incidents</h1>
          <p className="text-text3 text-sm">All documentation routed to your organization.</p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
          className="bg-surface border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
      </div>
      <IncidentTable rows={rows} />
    </div>
  );
}
```

- [ ] **Step 3: Verify + commit**

```bash
pnpm --filter @bystander/dashboard typecheck
git add apps/dashboard/src
git commit -m "feat(dashboard): implement incidents list with filter (f3-s1)"
```

---

### Task M6: Implement Incident detail (f3-s2) with `VideoPanel`

**Files:**
- Modify: `apps/dashboard/src/routes/IncidentDetail.tsx`
- Create: `apps/dashboard/src/components/VideoPanel.tsx`
- Create: `apps/dashboard/public/samples/incident.mp4`
- Create: `apps/dashboard/public/samples/map.png`

**Prototype reference:** lines **2429–2517**.

- [ ] **Step 1: Add sample media**

Download one short royalty-free `.mp4` (~2MB) and one placeholder map PNG. Free sources: [Pexels Videos](https://www.pexels.com/videos/) for a generic city street clip; a blank city-map PNG from OpenStreetMap static tile (attribute in commit message if used).

```bash
mkdir -p apps/dashboard/public/samples
# Place incident.mp4 and map.png here (manual download).
```

Verify: `ls apps/dashboard/public/samples` shows both files.

- [ ] **Step 2: `VideoPanel.tsx`**

```tsx
import React from 'react';
import type { DashboardIncident } from '../mocks/incidents';

export function VideoPanel({ incident }: { incident: DashboardIncident }) {
  return (
    <div className="grid grid-cols-[1fr_320px] gap-5">
      <div className="rounded-lg overflow-hidden border border-borderSubtle bg-bg">
        <video
          src="/samples/incident.mp4"
          controls
          className="w-full aspect-video bg-black"
          poster="/samples/map.png"
        />
      </div>
      <aside className="rounded-lg border border-borderSubtle bg-surface p-5 space-y-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Provenance</div>
          <div className="text-sm text-text1">
            {incident.provenance.c2pa ? 'C2PA signed' : 'Unverified'} · {incident.provenance.device}
          </div>
          <div className="font-mono text-xs text-text3 mt-1 truncate">
            {incident.provenance.signatureHash}
          </div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Recorded</div>
          <div className="text-sm text-text1">{new Date(incident.recordedAt).toLocaleString()}</div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Location</div>
          <div className="text-sm text-text1">{incident.location}</div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Uploader</div>
          <div className="text-sm text-text1">{incident.uploader}</div>
        </div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 3: `IncidentDetail.tsx`**

```tsx
import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { dashboardIncidents } from '../mocks/incidents';
import { VideoPanel } from '../components/VideoPanel';

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const incident = dashboardIncidents.find((i) => i.id === id);
  if (!incident) return <div className="text-text2">Incident not found.</div>;
  return (
    <div className="max-w-5xl">
      <Link to="/incidents" className="inline-flex items-center gap-1 text-text3 hover:text-text1 text-sm mb-4">
        <ChevronLeft size={14} /> All incidents
      </Link>
      <h1 className="font-display text-3xl mb-4">{incident.title}</h1>
      <VideoPanel incident={incident} />
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add apps/dashboard/public/samples apps/dashboard/src
git commit -m "feat(dashboard): implement incident detail with video panel (f3-s2)"
```

---

### Task M7: Implement Members + Settings + Auth (f3-s3, f3-s4, f3-s5)

**Files:**
- Modify: `apps/dashboard/src/routes/Members.tsx`
- Modify: `apps/dashboard/src/routes/SettingsRoute.tsx`
- Modify: `apps/dashboard/src/routes/Auth.tsx`

**Prototype references:**
- Members (f3-s3): lines **2519–2589**
- Settings (f3-s4): lines **2591–2940**
- Auth (f3-s5): lines **2326–2350**

- [ ] **Step 1: `Members.tsx`**

```tsx
import React from 'react';
import { dashboardMembers } from '../mocks/incidents';

const roleLabel: Record<(typeof dashboardMembers)[number]['role'], string> = {
  admin: 'Admin',
  reviewer: 'Reviewer',
  observer: 'Observer',
};

export default function Members() {
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-3xl mb-1">Members</h1>
      <p className="text-text3 text-sm mb-6">
        Who has access to this organization's documentation.
      </p>
      <div className="rounded-lg overflow-hidden border border-borderSubtle bg-surface">
        {dashboardMembers.map((m, i) => (
          <div
            key={m.id}
            className={`p-4 flex items-center justify-between ${
              i < dashboardMembers.length - 1 ? 'border-b border-borderSubtle' : ''
            }`}
          >
            <div>
              <div className="text-text1 text-sm">{m.name}</div>
              <div className="text-text3 text-xs font-mono">Last active {new Date(m.lastActive).toLocaleString()}</div>
            </div>
            <div className="text-text2 text-xs font-mono uppercase">{roleLabel[m.role]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: `SettingsRoute.tsx`**

```tsx
import React from 'react';

const groups: { header: string; rows: { label: string; value: string }[] }[] = [
  {
    header: 'Organization',
    rows: [
      { label: 'Name', value: 'Pacific Legal Aid' },
      { label: 'Coverage', value: 'California' },
      { label: 'Time zone', value: 'America/Los_Angeles' },
    ],
  },
  {
    header: 'Intake',
    rows: [
      { label: 'Routing', value: 'Direct to reviewer queue' },
      { label: 'Provenance requirement', value: 'C2PA only' },
    ],
  },
  {
    header: 'Security',
    rows: [
      { label: 'SSO', value: 'Okta' },
      { label: 'Session timeout', value: '30 minutes' },
    ],
  },
];

export default function SettingsRoute() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-3xl">Settings</h1>
      {groups.map((g) => (
        <div key={g.header}>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-2">
            {g.header}
          </div>
          <div className="rounded-lg overflow-hidden border border-borderSubtle bg-surface">
            {g.rows.map((r, i) => (
              <div
                key={r.label}
                className={`px-4 py-3 flex items-center justify-between ${
                  i < g.rows.length - 1 ? 'border-b border-borderSubtle' : ''
                }`}
              >
                <span className="text-text2 text-sm">{r.label}</span>
                <span className="text-text1 text-sm font-mono">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: `Auth.tsx`**

```tsx
import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function Auth() {
  const nav = useNavigate();
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-xl border border-borderSubtle bg-surface p-8 space-y-5">
        <div>
          <div className="font-display text-2xl">Witness</div>
          <div className="text-text3 text-sm">Organization sign-in</div>
        </div>
        <input
          type="email"
          placeholder="Email"
          className="w-full bg-bg border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
        <input
          type="password"
          placeholder="Password"
          className="w-full bg-bg border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
        <button
          onClick={() => nav('/dashboard')}
          className="w-full bg-text1 text-bg rounded-md py-2 text-sm font-semibold"
        >
          Continue
        </button>
        <div className="text-text3 text-xs text-center">SSO not wired in this phase.</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify all three routes render. Commit.**

```bash
pnpm --filter @bystander/dashboard typecheck
git add apps/dashboard/src
git commit -m "feat(dashboard): implement members, settings, auth (f3-s3..f3-s5)"
```

---

### Task M8: Dashboard dev screen picker

**Files:**
- Create: `apps/dashboard/src/dev/ScreenPicker.tsx`

- [ ] **Step 1: Write the picker**

```tsx
import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Settings as Gear } from 'lucide-react';

const entries: { label: string; to: string }[] = [
  { label: 'Dashboard (f3-s0)', to: '/dashboard' },
  { label: 'Incidents list (f3-s1)', to: '/incidents' },
  { label: 'Incident detail (f3-s2)', to: '/incidents/i1' },
  { label: 'Members (f3-s3)', to: '/members' },
  { label: 'Settings (f3-s4)', to: '/settings' },
  { label: 'Auth (f3-s5)', to: '/auth' },
];

export function ScreenPicker() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  if (!import.meta.env.DEV) return null;
  return (
    <div className="fixed top-3 right-3 z-50 text-sm">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-9 h-9 rounded-full border border-border bg-elevated text-text1 flex items-center justify-center"
        aria-label="Dev screen picker"
      >
        <Gear size={16} />
      </button>
      {open && (
        <div className="mt-2 w-64 rounded-lg border border-border bg-surface shadow-lg overflow-hidden">
          <div className="px-3 py-2 text-xs font-mono uppercase tracking-wider text-text3 border-b border-borderSubtle">
            Dev — Jump to screen
          </div>
          {entries.map((e) => (
            <Link
              key={e.to}
              to={e.to}
              onClick={() => setOpen(false)}
              className={`block px-3 py-2 text-text1 hover:bg-elevated ${
                loc.pathname === e.to ? 'bg-elevated' : ''
              }`}
            >
              {e.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify in browser**

`pnpm --filter @bystander/dashboard dev` → gear button top-right → all 6 routes listed → each navigates correctly.

- [ ] **Step 3: Commit**

```bash
git add apps/dashboard/src/dev
git commit -m "feat(dashboard): dev-only screen picker"
```

---

## Section N — Final Verification

### Task N1: Full typecheck + lint + builds

- [ ] **Step 1: Root typecheck**

Run: `pnpm typecheck`
Expected: passes for `@bystander/tokens`, `@bystander/mobile`, `@bystander/dashboard`.

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: no errors (warnings about `_unused` variables OK).

- [ ] **Step 3: Dashboard production build**

Run: `pnpm --filter @bystander/dashboard build`
Expected: emits `apps/dashboard/dist/` with `index.html`, hashed JS/CSS chunks, fonts copied from `public/`. No errors.

- [ ] **Step 4: Mobile simulator build**

Run: `pnpm --filter @bystander/mobile ios`
Expected: compiles, simulator boots, app shows onboarding flow (first launch) or main tabs (subsequent launches). No red-screen errors.

If Xcode complains about signing, open `apps/mobile/ios/mobile.xcworkspace`, select the target, set Signing Team → "None" (Simulator-only).

- [ ] **Step 5: Commit if any fix was needed**

Otherwise, nothing to commit for this task.

---

### Task N2: Prototype-to-screen walkthrough checklist

**Files:**
- Create: `docs/superpowers/verification/2026-04-15-screen-walkthrough.md`

- [ ] **Step 1: Write the checklist**

```markdown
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
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/verification
git commit -m "docs: add screen-by-screen verification checklist"
```

---

### Task N3: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

```markdown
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
- pnpm 9 (`npm i -g pnpm@9`)
- For iOS: Xcode 15+, CocoaPods (`sudo gem install cocoapods`)

## Quick start

```bash
pnpm install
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
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add repo README"
```

---

## Self-Review Notes

- **Spec coverage:** all four capability columns of the prototype (f0..f3) covered by Sections E–J; tokens covered by B; verification covered by N.
- **Type consistency:** `RecordStackParamList`, `OnboardingStackParamList`, `ContactsStackParamList`, `MainTabsParamList`, `RootStackParamList` defined once in `navigation/types.ts` and referenced consistently. `markOnboardingComplete` / `resetOnboarding` defined in `RootNavigator.tsx` and consumed by Onboarding_11Screen + SettingsScreen + ScreenPicker.
- **No placeholders in implementation steps.** Where a screen's exact text can only come from the prototype, the instruction is "read lines X–Y of `reference/witness-prototype.html` and copy the exact copy" — this is a reference to an authoritative source already in the repo, not a TBD.
- **Token name consistency:** `text1`/`text2`/`text3` used everywhere (mobile + Tailwind); `borderSubtle`/`borderSubtle` not renamed mid-plan.

---

**Plan complete.** Saved to `docs/superpowers/plans/2026-04-15-witness-ui-implementation.md`.
