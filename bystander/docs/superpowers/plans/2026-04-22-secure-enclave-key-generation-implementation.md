# Secure Enclave Key Generation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an iOS-only RN native module that generates, retrieves, and deletes a P-256 keypair inside the iPhone's Secure Enclave, plus a dev-only UI to verify lifecycle on a physical device.

**Architecture:** Plain Obj-C RN module using Apple's `Security.framework` directly — `SecKeyCreateRandomKey` / `SecItemCopyMatching` / `SecItemDelete`. The key lives in the Keychain with `kSecAttrTokenIDSecureEnclave` + `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` + `kSecAccessControlPrivateKeyUsage`. JS calls the module via `NativeModules.SecureEnclave`. A single dev screen (reachable via the existing ScreenPicker) exercises the three methods.

**Tech Stack:** Objective-C, iOS Security.framework, React Native 0.75.4 legacy bridge, TypeScript, React Navigation native-stack.

**Reference Spec:** `docs/superpowers/specs/2026-04-17-secure-enclave-key-generation-design.md`

---

## File Structure

**Create:**
- `apps/mobile/ios/mobile/SecureEnclave.h` — Obj-C interface declaring the RN module
- `apps/mobile/ios/mobile/SecureEnclave.m` — implementation (3 exported methods + helpers)
- `apps/mobile/src/crypto/secureEnclave.ts` — typed JS wrapper over `NativeModules.SecureEnclave`
- `apps/mobile/src/screens/dev/SecureEnclaveTestScreen.tsx` — dev harness UI
- `apps/mobile/ios/scripts/add_secure_enclave_to_xcode.rb` — one-shot ruby script that adds the two .m/.h files + Security.framework to the xcodeproj (uses the `xcodeproj` gem shipped with CocoaPods)

**Modify:**
- `apps/mobile/src/navigation/types.ts` — add `SecureEnclaveTest` to `RootStackParamList`
- `apps/mobile/src/navigation/RootNavigator.tsx` — register `SecureEnclaveTest` as a root-level screen
- `apps/mobile/src/dev/ScreenPicker.tsx` — add a "Dev tools" group with a single entry

**No changes** to `apps/dashboard`, `packages/tokens`, `Podfile`, or the char_traits shim logic.

---

### Task 1: Create the native module Obj-C header

**Files:**
- Create: `apps/mobile/ios/mobile/SecureEnclave.h`

- [ ] **Step 1: Write the header**

```objc
#import <React/RCTBridgeModule.h>

@interface SecureEnclave : NSObject <RCTBridgeModule>
@end
```

That's the entire header. `RCTBridgeModule` is the legacy-bridge protocol; RN discovers the module automatically once `RCT_EXPORT_MODULE()` is present in the `.m`, so no AppDelegate wiring is required.

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/ios/mobile/SecureEnclave.h
git commit -m "feat(mobile/ios): SecureEnclave native module header"
```

---

### Task 2: Implement the native module

**Files:**
- Create: `apps/mobile/ios/mobile/SecureEnclave.m`

- [ ] **Step 1: Write the implementation**

```objc
#import "SecureEnclave.h"
#import <Security/Security.h>

static NSString *const kApplicationTag = @"video.bystander.witness.deviceKey";
static NSString *const kKeyId = @"video.bystander.witness.deviceKey";
static NSString *const kBackend = @"secure-enclave";

@implementation SecureEnclave

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup { return NO; }

#pragma mark - Helpers

static NSData *kApplicationTagData(void) {
  return [kApplicationTag dataUsingEncoding:NSUTF8StringEncoding];
}

static NSDictionary *baseQuery(void) {
  return @{
    (id)kSecClass:              (id)kSecClassKey,
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrApplicationTag: kApplicationTagData(),
  };
}

static NSString *hexFromData(NSData *data) {
  NSMutableString *hex = [NSMutableString stringWithCapacity:data.length * 2];
  const unsigned char *bytes = data.bytes;
  for (NSUInteger i = 0; i < data.length; i++) {
    [hex appendFormat:@"%02x", bytes[i]];
  }
  return hex;
}

// Returns a dictionary { backend, keyId, publicKey } for the given SecKeyRef
// (the *private* key — we fetch its public-key half here).
// Sets *outError when extraction fails.
static NSDictionary *publicKeyDictFromPrivateKey(SecKeyRef privateKey, NSError **outError) {
  SecKeyRef pub = SecKeyCopyPublicKey(privateKey);
  if (!pub) {
    if (outError) {
      *outError = [NSError errorWithDomain:@"SecureEnclave" code:-1
                                  userInfo:@{NSLocalizedDescriptionKey: @"SecKeyCopyPublicKey returned NULL"}];
    }
    return nil;
  }
  CFErrorRef cfErr = NULL;
  CFDataRef rep = SecKeyCopyExternalRepresentation(pub, &cfErr);
  CFRelease(pub);
  if (!rep) {
    if (outError && cfErr) {
      *outError = (__bridge_transfer NSError *)cfErr;
    } else if (outError) {
      *outError = [NSError errorWithDomain:@"SecureEnclave" code:-2
                                  userInfo:@{NSLocalizedDescriptionKey: @"SecKeyCopyExternalRepresentation returned NULL"}];
    }
    return nil;
  }
  NSString *hex = hexFromData((__bridge NSData *)rep);
  CFRelease(rep);
  return @{ @"backend": kBackend, @"keyId": kKeyId, @"publicKey": hex };
}

// Looks up the existing private key (if any). Caller must CFRelease the returned ref.
static SecKeyRef copyExistingPrivateKey(OSStatus *outStatus) {
  NSMutableDictionary *q = [baseQuery() mutableCopy];
  q[(id)kSecReturnRef] = @YES;
  SecKeyRef ref = NULL;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)q, (CFTypeRef *)&ref);
  if (outStatus) *outStatus = status;
  return (status == errSecSuccess) ? ref : NULL;
}

#pragma mark - Exports

RCT_EXPORT_METHOD(generateKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus lookupStatus = errSecSuccess;
  SecKeyRef existing = copyExistingPrivateKey(&lookupStatus);
  if (existing) {
    NSError *err = nil;
    NSDictionary *dict = publicKeyDictFromPrivateKey(existing, &err);
    CFRelease(existing);
    if (dict) { resolve(dict); return; }
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"Failed to extract existing public key: %@", err.localizedDescription],
           err);
    return;
  }
  if (lookupStatus != errSecItemNotFound) {
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"SecItemCopyMatching failed (OSStatus=%d)", (int)lookupStatus],
           nil);
    return;
  }

  CFErrorRef acErr = NULL;
  SecAccessControlRef access = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      kSecAccessControlPrivateKeyUsage,
      &acErr);
  if (!access) {
    NSError *err = (__bridge_transfer NSError *)acErr;
    reject(@"SE_GENERATION_FAILED",
           [NSString stringWithFormat:@"SecAccessControlCreateWithFlags failed: %@", err.localizedDescription],
           err);
    return;
  }

  NSDictionary *attrs = @{
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrKeySizeInBits:  @256,
    (id)kSecAttrTokenID:        (id)kSecAttrTokenIDSecureEnclave,
    (id)kSecPrivateKeyAttrs: @{
      (id)kSecAttrIsPermanent:    @YES,
      (id)kSecAttrApplicationTag: kApplicationTagData(),
      (id)kSecAttrAccessControl:  (__bridge id)access,
    },
  };

  CFErrorRef genErr = NULL;
  SecKeyRef privateKey = SecKeyCreateRandomKey((__bridge CFDictionaryRef)attrs, &genErr);
  CFRelease(access);
  if (!privateKey) {
    NSError *err = (__bridge_transfer NSError *)genErr;
    // Simulator surfaces this as errSecUnimplemented / -34018 depending on iOS version.
    // Either way, the effect is the same: no SE → hard error.
    NSString *msg = err.localizedDescription ?: @"SecKeyCreateRandomKey returned NULL";
    reject(@"SE_UNAVAILABLE",
           [NSString stringWithFormat:@"Secure Enclave key generation failed: %@", msg],
           err);
    return;
  }

  NSError *pubErr = nil;
  NSDictionary *dict = publicKeyDictFromPrivateKey(privateKey, &pubErr);
  CFRelease(privateKey);
  if (!dict) {
    reject(@"SE_GENERATION_FAILED",
           [NSString stringWithFormat:@"Public-key extraction failed: %@", pubErr.localizedDescription],
           pubErr);
    return;
  }
  resolve(dict);
}

RCT_EXPORT_METHOD(getKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status = errSecSuccess;
  SecKeyRef existing = copyExistingPrivateKey(&status);
  if (!existing) {
    if (status == errSecItemNotFound) { resolve((id)kCFNull); return; }
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"SecItemCopyMatching failed (OSStatus=%d)", (int)status],
           nil);
    return;
  }
  NSError *err = nil;
  NSDictionary *dict = publicKeyDictFromPrivateKey(existing, &err);
  CFRelease(existing);
  if (!dict) {
    reject(@"SE_KEYCHAIN_ERROR",
           [NSString stringWithFormat:@"Public-key extraction failed: %@", err.localizedDescription],
           err);
    return;
  }
  resolve(dict);
}

RCT_EXPORT_METHOD(deleteKey:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status = SecItemDelete((__bridge CFDictionaryRef)baseQuery());
  if (status == errSecSuccess || status == errSecItemNotFound) {
    resolve((id)kCFNull);
    return;
  }
  reject(@"SE_DELETE_FAILED",
         [NSString stringWithFormat:@"SecItemDelete failed (OSStatus=%d)", (int)status],
         nil);
}

@end
```

Notes on the implementation:
- Returning `(id)kCFNull` from a promise resolver becomes JS `null` through the RN bridge.
- `getKey` treats `errSecItemNotFound` as a success with `null`; only other OSStatus values are errors.
- `generateKey` is idempotent: it looks up an existing key first and returns its public half if present.
- All CoreFoundation refs are explicitly released — no ARC for CF types.

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/ios/mobile/SecureEnclave.m
git commit -m "feat(mobile/ios): SecureEnclave native module implementation"
```

---

### Task 3: Register the files with the Xcode project and link Security.framework

The two new `.h`/`.m` files must be added to the `mobile` target's Sources build phase, and `Security.framework` must be linked explicitly. Manipulating `project.pbxproj` by hand is error-prone — use the `xcodeproj` ruby gem (ships with CocoaPods, always available locally).

**Files:**
- Create: `apps/mobile/ios/scripts/add_secure_enclave_to_xcode.rb`

- [ ] **Step 1: Write the script**

```ruby
#!/usr/bin/env ruby
# One-shot: add SecureEnclave.{h,m} to the mobile target and link Security.framework.
# Idempotent — re-running is safe.

require 'xcodeproj'

PROJECT_PATH = File.expand_path('../../mobile.xcodeproj', __dir__)
project = Xcodeproj::Project.open(PROJECT_PATH)
target  = project.targets.find { |t| t.name == 'mobile' } or abort 'mobile target not found'
group   = project.main_group['mobile'] or abort "'mobile' group not found in project"

%w[SecureEnclave.h SecureEnclave.m].each do |fname|
  path = "mobile/#{fname}"
  existing = group.files.find { |f| f.path == fname || f.path == path }
  file_ref = existing || group.new_reference(path)
  file_ref.name ||= fname
  if fname.end_with?('.m')
    already = target.source_build_phase.files.any? { |bf| bf.file_ref == file_ref }
    target.source_build_phase.add_file_reference(file_ref) unless already
  end
  puts "ok: #{fname}"
end

frameworks_group = project.frameworks_group
sec = frameworks_group.files.find { |f| f.path&.end_with?('Security.framework') }
unless sec
  sec = frameworks_group.new_reference('System/Library/Frameworks/Security.framework')
  sec.source_tree = 'SDKROOT'
  sec.name = 'Security.framework'
end
already_linked = target.frameworks_build_phase.files.any? { |bf| bf.file_ref == sec }
target.frameworks_build_phase.add_file_reference(sec) unless already_linked
puts 'ok: Security.framework linked'

project.save
puts 'project.pbxproj saved.'
```

- [ ] **Step 2: Run the script**

```bash
cd /Users/franccescopetta/Desktop/bystander
ruby apps/mobile/ios/scripts/add_secure_enclave_to_xcode.rb
```

Expected output:
```
ok: SecureEnclave.h
ok: SecureEnclave.m
ok: Security.framework linked
project.pbxproj saved.
```

- [ ] **Step 3: Sanity-check the pbxproj was modified as expected**

```bash
grep -c 'SecureEnclave\.m' apps/mobile/ios/mobile.xcodeproj/project.pbxproj
grep -c 'SecureEnclave\.h' apps/mobile/ios/mobile.xcodeproj/project.pbxproj
grep -c 'Security\.framework' apps/mobile/ios/mobile.xcodeproj/project.pbxproj
```

Expected: `SecureEnclave.m` ≥ 2, `SecureEnclave.h` ≥ 2, `Security.framework` ≥ 2 (each file gets both a `PBXFileReference` and a `PBXBuildFile` entry).

- [ ] **Step 4: Run pod install to confirm it does not clobber the new refs**

```bash
cd apps/mobile/ios && pod install
```

Expected: completes without error. Then re-run the grep from Step 3 — counts should match.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/ios/scripts/add_secure_enclave_to_xcode.rb apps/mobile/ios/mobile.xcodeproj/project.pbxproj apps/mobile/ios/Podfile.lock
git commit -m "chore(mobile/ios): link SecureEnclave sources + Security.framework"
```

---

### Task 4: Create the TypeScript wrapper

**Files:**
- Create: `apps/mobile/src/crypto/secureEnclave.ts`

- [ ] **Step 1: Write the wrapper**

```ts
import { NativeModules } from 'react-native';

const { SecureEnclave } = NativeModules as {
  SecureEnclave: {
    generateKey(): Promise<DeviceKey>;
    getKey(): Promise<DeviceKey | null>;
    deleteKey(): Promise<void>;
  };
};

export type KeyBackend = 'secure-enclave';

export type DeviceKey = {
  backend: KeyBackend;
  keyId: string;
  publicKey: string;
};

export async function generateKey(): Promise<DeviceKey> {
  return SecureEnclave.generateKey();
}

export async function getKey(): Promise<DeviceKey | null> {
  return SecureEnclave.getKey();
}

export async function deleteKey(): Promise<void> {
  return SecureEnclave.deleteKey();
}
```

- [ ] **Step 2: Typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander
pnpm --filter @bystander/mobile typecheck
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/crypto/secureEnclave.ts
git commit -m "feat(mobile): TS wrapper for SecureEnclave native module"
```

---

### Task 5: Register the SecureEnclaveTest route

**Files:**
- Modify: `apps/mobile/src/navigation/types.ts`

- [ ] **Step 1: Add the route to `RootStackParamList`**

Change the `RootStackParamList` type at the bottom of `apps/mobile/src/navigation/types.ts` from:

```ts
export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabsParamList>;
};
```

to:

```ts
export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabsParamList>;
  SecureEnclaveTest: undefined;
};
```

- [ ] **Step 2: Typecheck**

```bash
pnpm --filter @bystander/mobile typecheck
```

Expected: passes.

---

### Task 6: Build the SecureEnclaveTestScreen

**Files:**
- Create: `apps/mobile/src/screens/dev/SecureEnclaveTestScreen.tsx`

- [ ] **Step 1: Write the screen**

```tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import {
  deleteKey,
  generateKey,
  getKey,
  type DeviceKey,
} from '../../crypto/secureEnclave';

type ErrShape = { code?: string; message?: string };

export default function SecureEnclaveTestScreen() {
  const nav = useNavigation();
  const [key, setKey] = useState<DeviceKey | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<null | 'generate' | 'refresh' | 'delete'>(null);
  const [err, setErr] = useState<ErrShape | null>(null);

  const refresh = useCallback(async () => {
    setBusy('refresh');
    setErr(null);
    try {
      const k = await getKey();
      setKey(k);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onGenerate = async () => {
    setBusy('generate');
    setErr(null);
    try {
      const k = await generateKey();
      setKey(k);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
    }
  };

  const onDelete = async () => {
    setBusy('delete');
    setErr(null);
    try {
      await deleteKey();
      setKey(null);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Secure Enclave</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h2}>State</Text>
        {!loaded ? (
          <Text style={styles.dim}>Loading…</Text>
        ) : key ? (
          <View style={styles.card}>
            <Row label="backend">
              <View
                style={[
                  styles.pill,
                  { backgroundColor: 'rgba(52,199,89,0.12)', borderColor: '#34C759' },
                ]}
              >
                <Text style={[styles.pillText, { color: '#34C759' }]}>{key.backend}</Text>
              </View>
            </Row>
            <Row label="keyId">
              <Text style={styles.mono}>{key.keyId}</Text>
            </Row>
            <Row label="publicKey">
              <Text style={styles.monoWrap} selectable>
                {key.publicKey}
              </Text>
            </Row>
          </View>
        ) : (
          <Text style={styles.dim}>No key yet.</Text>
        )}

        <Text style={styles.h2}>Actions</Text>
        <View style={styles.actions}>
          <Btn label={busy === 'generate' ? '…' : 'Generate key'} onPress={onGenerate} disabled={!!busy} />
          <Btn label={busy === 'refresh' ? '…' : 'Refresh'} onPress={refresh} disabled={!!busy} />
          <Btn label={busy === 'delete' ? '…' : 'Delete key'} onPress={onDelete} disabled={!!busy} destructive />
        </View>

        <Text style={styles.h2}>Error</Text>
        {err ? (
          <View style={styles.errBox}>
            <Text style={styles.errCode}>{err.code ?? '(no code)'}</Text>
            <Text style={styles.errMsg}>{err.message ?? '(no message)'}</Text>
          </View>
        ) : (
          <Text style={styles.dim}>—</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
    </View>
  );
}

function Btn({
  label,
  onPress,
  disabled,
  destructive,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        destructive && styles.btnDestructive,
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text style={[styles.btnText, destructive && styles.btnTextDestructive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    paddingBottom: spacing[3],
    gap: spacing[2],
  },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 26 },
  body: { padding: spacing[4], gap: spacing[3] },
  h2: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing[3],
  },
  dim: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[3],
  },
  row: { gap: 4 },
  rowLabel: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  rowValue: {},
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: { fontFamily: fonts.mono, fontSize: 11 },
  mono: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  monoWrap: {
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 11,
    flexWrap: 'wrap',
  },
  actions: { flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' },
  btn: {
    backgroundColor: colors.elevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  btnDestructive: {
    backgroundColor: 'rgba(255,59,48,0.08)',
    borderColor: '#FF3B30',
  },
  btnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  btnTextDestructive: { color: '#FF3B30' },
  errBox: {
    backgroundColor: 'rgba(255,59,48,0.08)',
    borderColor: '#FF3B30',
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing[3],
    gap: 4,
  },
  errCode: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  errMsg: { color: colors.text2, fontFamily: fonts.body, fontSize: 12 },
});
```

- [ ] **Step 2: Typecheck**

```bash
pnpm --filter @bystander/mobile typecheck
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/navigation/types.ts apps/mobile/src/screens/dev/SecureEnclaveTestScreen.tsx
git commit -m "feat(mobile): SecureEnclave test screen + route type"
```

---

### Task 7: Register the screen in the root navigator

**Files:**
- Modify: `apps/mobile/src/navigation/RootNavigator.tsx`

- [ ] **Step 1: Add the screen to the root stack**

Replace the contents of `apps/mobile/src/navigation/RootNavigator.tsx` with:

```tsx
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { OnboardingStack } from './OnboardingStack';
import { MainTabs } from './MainTabs';
import SecureEnclaveTestScreen from '../screens/dev/SecureEnclaveTestScreen';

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
      <Stack.Screen name="SecureEnclaveTest" component={SecureEnclaveTestScreen} />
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

Key detail: `SecureEnclaveTest` is declared *outside* the `{completed ? ... : ...}` conditional so it is always reachable from the dev picker, regardless of onboarding state.

- [ ] **Step 2: Typecheck**

```bash
pnpm --filter @bystander/mobile typecheck
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/navigation/RootNavigator.tsx
git commit -m "feat(mobile): register SecureEnclaveTest as root route"
```

---

### Task 8: Wire up the dev picker entry

**Files:**
- Modify: `apps/mobile/src/dev/ScreenPicker.tsx`

- [ ] **Step 1: Add the "Dev tools" group below the existing groups**

In `apps/mobile/src/dev/ScreenPicker.tsx`, find the `ENTRIES` array (begins around line 17) and append a fourth group after the existing "Contacts (f2)" entry. The resulting array should look like:

```ts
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
  {
    group: 'Dev tools',
    items: [
      {
        label: 'Secure Enclave test',
        action: (nav) => nav.dispatch(CommonActions.navigate('SecureEnclaveTest')),
      },
    ],
  },
];
```

Only the last group object is new. Do not alter the other three groups.

- [ ] **Step 2: Typecheck**

```bash
pnpm --filter @bystander/mobile typecheck
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/dev/ScreenPicker.tsx
git commit -m "feat(mobile): dev picker entry for Secure Enclave test"
```

---

### Task 9: Build verification

This task is a pure sanity check — no code changes. The goal is to prove the app compiles and boots with the new native module before we bother running it on hardware.

- [ ] **Step 1: Debug build via xcodebuild**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile/ios
xcodebuild \
  -workspace mobile.xcworkspace \
  -scheme mobile \
  -configuration Debug \
  -destination 'generic/platform=iOS' \
  -quiet \
  build
```

Expected: `** BUILD SUCCEEDED **`.

If it fails, common causes:
- Missing `#import <Security/Security.h>` — ensure Task 2 Step 1 copied the import at the top of `SecureEnclave.m`.
- `Security.framework not found` — re-run the ruby script from Task 3 and check its output.
- `Undefined symbol: _OBJC_CLASS_$_SecureEnclave` — the `.m` file is not in the target's Compile Sources. Re-run the ruby script; verify `grep SecureEnclave.m apps/mobile/ios/mobile.xcodeproj/project.pbxproj` shows an entry under `/* Sources */`.

- [ ] **Step 2: Release build via xcodebuild**

```bash
xcodebuild \
  -workspace mobile.xcworkspace \
  -scheme mobile \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -quiet \
  build
```

Expected: `** BUILD SUCCEEDED **`.

- [ ] **Step 3: No commit — this is a verification task.**

---

### Task 10: Manual verification on a physical iPhone

This is the critical gate. Without physical-device testing we have proven nothing about Secure Enclave access.

**Prerequisite:** the current branch must be running on a physical iPhone. Either:
- Run via Xcode: open `apps/mobile/ios/mobile.xcworkspace`, select the physical device, press ⌘R, or
- Archive and upload to TestFlight (Task 11 covers this — do that first if you prefer testing from TestFlight).

- [ ] **Step 1: Fresh-install check (no key)**

Uninstall the app from the phone first to start from scratch. Launch the app, tap the ⚙︎ floating button → scroll to "Dev tools" → tap "Secure Enclave test."

Expected: screen loads with State = "No key yet." Error area shows "—."

- [ ] **Step 2: Generate**

Tap "Generate key."

Expected:
- `backend` shows a green `secure-enclave` pill
- `keyId` shows `video.bystander.witness.deviceKey`
- `publicKey` shows a 130-character hex string starting with `04`
- Error area reverts to "—."

- [ ] **Step 3: Idempotent generation**

Tap "Generate key" a second time.

Expected: `publicKey` is the *exact same* string as in Step 2 (no new key was generated).

- [ ] **Step 4: Persistence across launches**

Force-quit the app (swipe up from the app switcher). Relaunch. Navigate back to the Secure Enclave test screen.

Expected: the screen auto-loads the same `publicKey` as in Step 2 via the `useEffect` → `getKey()` call.

- [ ] **Step 5: Delete**

Tap "Delete key."

Expected: State reverts to "No key yet." Error stays "—."

- [ ] **Step 6: Regenerate yields a different key**

Tap "Generate key" again.

Expected: `publicKey` is a valid 130-char hex string starting with `04`, **different** from the one in Step 2.

- [ ] **Step 7: Uninstall wipes the key**

Uninstall the app from the home screen. Reinstall from TestFlight / Xcode. Reopen the test screen.

Expected: State = "No key yet." (iOS auto-wipes the Keychain items on app uninstall.)

- [ ] **Step 8: Simulator shows a clean hard error**

Open `apps/mobile/ios/mobile.xcworkspace` in Xcode, select any iOS simulator, press ⌘R. Navigate to the Secure Enclave test screen and tap "Generate key."

Expected: app does **not** crash. The Error area shows code `SE_UNAVAILABLE` and a message mentioning the underlying OSStatus / CFError. State stays "No key yet."

---

### Task 11: Archive + TestFlight upload (optional — only if the user wants to ship this phase to testers)

- [ ] **Step 1: Bump the build number**

Open `apps/mobile/ios/mobile.xcworkspace` in Xcode → select the mobile target → General tab → increment the Build field (e.g. 3 → 4). Marketing Version stays `0.1.0`.

- [ ] **Step 2: Archive**

Xcode → Product → Destination → "Any iOS Device (arm64)" → Product → Archive.

Expected: archive appears in the Organizer after ~3–5 minutes. "Upload Symbols Failed" for Hermes dSYM is cosmetic and can be ignored.

- [ ] **Step 3: Distribute to TestFlight**

In the Organizer window, select the new archive → Distribute App → App Store Connect → Upload. Accept defaults.

Expected: upload succeeds. The build appears in App Store Connect → TestFlight → iOS within ~10 minutes after processing.

- [ ] **Step 4: Add the build to the internal testing group**

In App Store Connect → your app → TestFlight → iOS → click the new build number → Distribution → add it to the existing internal testing group.

- [ ] **Step 5: Run verification Task 10 against the TestFlight build** to confirm the feature works from a distribution install, not just a debug install.

---

## Self-Review Checklist

- [x] **Spec coverage:** every requirement in `docs/superpowers/specs/2026-04-17-secure-enclave-key-generation-design.md` maps to a task. Specifically:
  - Native module (Obj-C, 3 methods, SE attributes) → Tasks 1–3
  - JS interface with `DeviceKey` / `KeyBackend` → Task 4
  - Dev harness screen → Task 6
  - ScreenPicker entry + route registration → Tasks 5, 7, 8
  - Error codes (`SE_UNAVAILABLE`, `SE_GENERATION_FAILED`, `SE_KEYCHAIN_ERROR`, `SE_DELETE_FAILED`) → Task 2
  - 8-step manual verification → Task 10 (1-to-1 mapping)
  - Build checks (typecheck, Debug + Release, TestFlight) → Tasks 4/5/7/8 (typecheck), 9 (builds), 11 (TestFlight)
  - Simulator = hard error → Task 10 Step 8

- [x] **No placeholders:** every step contains complete code or an exact command. No "TBD," no "add error handling," no "similar to above."

- [x] **Type consistency:** `DeviceKey` fields (`backend`, `keyId`, `publicKey`) match between Task 2 (Obj-C `publicKeyDictFromPrivateKey`), Task 4 (TS type), and Task 6 (screen rendering). `RootStackParamList.SecureEnclaveTest: undefined` is declared in Task 5 and consumed in Tasks 7 and 8. Error codes are produced in Task 2 and displayed in Task 6.
