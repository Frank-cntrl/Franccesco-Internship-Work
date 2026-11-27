# Android ProGuard/R8 Obfuscation Configuration

This document describes the security-focused ProGuard/R8 configuration for Witness Android release builds.

## Overview

Release builds use R8 (Android's default code shrinker/obfuscator) with aggressive security settings to:

1. **Remove debug logs** - Prevents sensitive information leakage
2. **Obfuscate class/method names** - Makes reverse engineering harder
3. **Remove unused code** - Reduces attack surface
4. **Protect cryptographic code** - Prevents analysis of security implementations

## Build Configuration

### Gradle Settings (`app/build.gradle.kts`)

```kotlin
buildTypes {
    release {
        isMinifyEnabled = true      // Enable R8 code shrinking
        isShrinkResources = true    // Remove unused resources
        proguardFiles(
            getDefaultProguardFile("proguard-android-optimize.txt"),
            "proguard-rules.pro"
        )
        ndk {
            debugSymbolLevel = "NONE"  // Don't include debug symbols
        }
    }
}
```

## Security Rules Explained

### 1. Debug Log Removal

```proguard
-assumenosideeffects class android.util.Log {
    public static int d(...);
    public static int v(...);
}
```

This completely removes `Log.d()` and `Log.v()` calls from release builds. The log statements are not just disabled; they are removed entirely during compilation.

**Why this matters:** Debug logs can leak sensitive information like:
- API endpoints
- Authentication flow details
- Cryptographic operations
- User data being processed

### 2. Aggressive Obfuscation

```proguard
-repackageclasses 'w'
-allowaccessmodification
-optimizationpasses 5
```

- **`-repackageclasses 'w'`**: Moves all classes into a single package named `w`, making the codebase structure unrecognizable
- **`-allowaccessmodification`**: Allows R8 to change access modifiers for better optimization
- **`-optimizationpasses 5`**: Runs multiple optimization passes for thorough code transformation

### 3. Cryptographic Protection

```proguard
-keep,allowobfuscation class com.witness.validation.crypto.** { *; }
```

Crypto classes are kept but obfuscated:
- Class structure is preserved (required for reflection/functionality)
- Names are aggressively obfuscated
- Prevents attackers from easily identifying crypto implementations

### 4. Source File Stripping

```proguard
-renamesourcefileattribute SourceFile
-keepattributes SourceFile,LineNumberTable
```

Keeps minimal source info for crash reporting but doesn't reveal original file names.

## Required Keeps

The configuration preserves functionality for:

| Library | Reason |
|---------|--------|
| Room | Database entities/DAOs use reflection |
| Gson | JSON serialization uses reflection |
| OkHttp | Internal classes must not be removed |
| Media3/ExoPlayer | Media playback framework |
| WorkManager | Background task workers |
| BouncyCastle | Cryptographic provider |
| Sentry | Error tracking |

## Testing Release Builds

### Build the Release APK

```bash
cd witness-validation
./gradlew assembleRelease
```

### Verify Obfuscation

The APK will be at: `app/build/outputs/apk/release/app-release.apk`

To verify obfuscation is working:

1. **Check mapping file exists**: `app/build/outputs/mapping/release/mapping.txt`
2. **Decompile and inspect** (using jadx or similar):
   - Class names should be single letters (a, b, c...)
   - Package structure should be flattened to `w.*`
   - No `Log.d()` or `Log.v()` calls should exist

### Analyze with APK Analyzer

In Android Studio: Build > Analyze APK

Check:
- DEX file is smaller than debug build
- Resources are optimized
- No obvious class names visible

## Crash Reporting

With Sentry configured:

1. **ProGuard mapping files** are generated at build time
2. For production, upload mappings to Sentry:

```bash
# In sentry.properties or CI/CD
sentry {
    autoUploadProguardMapping.set(true)
}
```

This allows Sentry to deobfuscate stack traces while keeping the APK obfuscated.

## Security Considerations

### What This Protects Against

- **Static analysis**: Obfuscated code is harder to read
- **Log scraping**: No debug logs in release
- **Reverse engineering**: Flattened package structure hides architecture
- **String analysis**: Method/class names are meaningless

### What This Does NOT Protect Against

- **Runtime debugging**: Determined attackers can still attach debuggers
- **Network interception**: SSL pinning is separate (see TLS configuration)
- **Memory dumps**: Sensitive data in memory is not encrypted by this
- **Root detection bypass**: This doesn't detect rooted devices

### Additional Hardening (Future)

Consider adding:

1. **Native code obfuscation** (for any JNI code)
2. **String encryption** (DexGuard/commercial tools)
3. **Root/tamper detection** (SafetyNet, Play Integrity)
4. **Certificate pinning** (OkHttp CertificatePinner)

## Troubleshooting

### Build Fails with "Class Not Found"

Add a keep rule for the missing class:
```proguard
-keep class com.example.MissingClass { *; }
```

### Gson Deserialization Fails

Ensure fields are kept:
```proguard
-keepclassmembers class com.witness.validation.YourClass { <fields>; }
```

### WorkManager Workers Don't Run

Workers must have their constructors preserved:
```proguard
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
```

### Crypto Operations Fail

BouncyCastle classes must be kept:
```proguard
-keep class org.bouncycastle.** { *; }
```

## Files

- **`app/proguard-rules.pro`**: Custom ProGuard rules
- **`app/build/outputs/mapping/release/mapping.txt`**: Obfuscation mapping (keep secure!)
- **`app/build/outputs/mapping/release/seeds.txt`**: Classes that were kept
- **`app/build/outputs/mapping/release/usage.txt`**: Removed classes/methods

## Version History

- **2025-02-02**: Initial security-focused configuration
  - Enabled R8 full mode
  - Added debug log removal
  - Added crypto class protection
  - Configured aggressive obfuscation
