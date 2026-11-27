# Firebase Crashlytics Setup Guide

This document explains how to configure Firebase Crashlytics for the Witness app.

## Overview

Firebase Crashlytics provides crash reporting for the app. The code infrastructure is already in place, but the actual Firebase project must be created manually.

## Prerequisites

- Google account with access to Firebase Console
- Android Studio installed
- The Witness app codebase

## Setup Steps

### 1. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Click "Add project"
3. Enter project name: `witness-app` (or your preferred name)
4. Disable Google Analytics if not needed (or enable for additional insights)
5. Click "Create project"

### 2. Add Android App to Firebase

1. In your Firebase project, click "Add app" and select Android
2. Enter the package name: `com.witness.validation`
3. Enter app nickname: `Witness Validation`
4. (Optional) Enter SHA-1 signing certificate for authentication features
5. Click "Register app"

### 3. Download google-services.json

1. Download the `google-services.json` file from Firebase Console
2. Copy it to: `witness-validation/app/google-services.json`
3. This file is gitignored for security - never commit it

### 4. Enable Crashlytics in Firebase Console

1. In Firebase Console, go to "Crashlytics" in the left menu
2. Click "Enable Crashlytics"
3. The first crash report will appear after the app crashes (or you can force a test crash)

### 5. Verify Setup

Build and run the app. Check the Android Studio logcat for:
```
Firebase Crashlytics initialized
```

To test crash reporting:
1. Add a test crash button (debug builds only)
2. Or use: `FirebaseCrashlytics.getInstance().recordException(Exception("Test"))`
3. Check Firebase Console for the crash report (may take a few minutes)

## Configuration Notes

### Privacy-Preserving Settings

The app initializes Crashlytics with privacy in mind:
- Crashlytics is **disabled in debug builds** to avoid polluting reports with development crashes
- No user identifiers are collected
- Only anonymized session IDs are logged for correlation

### Custom Keys

The app logs these custom keys for debugging:
- `session_id`: Anonymous session identifier for correlating crashes

### Build Variants

| Build Type | Crashlytics Enabled |
|------------|---------------------|
| Debug      | No                  |
| Release    | Yes                 |

## Troubleshooting

### "google-services.json not found"

The build will fail without this file. Either:
1. Download from Firebase Console (production)
2. Copy `google-services.json.example` to `google-services.json` for local development (crashes won't be reported)

### Crashes not appearing in Console

1. Wait 5-10 minutes - there's a delay
2. Ensure the app was built as a release build
3. Check that Crashlytics is enabled in the app (not disabled for debug)
4. Verify the `google-services.json` matches your Firebase project

### Multiple Build Flavors

If you add build flavors later, you may need separate `google-services.json` files for each. Place them in:
- `app/src/debug/google-services.json`
- `app/src/release/google-services.json`

## Security Considerations

- Never commit `google-services.json` to version control
- The API key in this file is restricted to Firebase services
- For CI/CD, use encrypted secrets or environment variables
