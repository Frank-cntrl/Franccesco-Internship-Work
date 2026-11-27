# Permission Handling Flow Diagram

## Before Fix (Dead End)

```
┌─────────────────┐
│   App Starts    │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│System Permission│
│     Prompt      │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
Deny│         │Allow
    │         │
    ▼         ▼
┌───────┐  ┌────────────┐
│ Toast │  │Initialize  │
│Message│  │   Camera   │
└───┬───┘  └─────┬──────┘
    │            │
    ▼            ▼
┌───────┐  ┌────────────┐
│Status:│  │Status:     │
│"Denied│  │"Ready"     │
└───────┘  └────────────┘
    │
    ▼
┌───────────────────┐
│   DEAD END!       │
│ Button disabled   │
│ No recovery path  │
│ User stuck        │
└───────────────────┘
```

---

## After Fix (Recovery Paths)

```
                      ┌─────────────────┐
                      │   App Starts    │
                      └────────┬────────┘
                               │
                               ▼
                      ┌─────────────────┐
                      │System Permission│
                      │     Prompt      │
                      └────────┬────────┘
                               │
                    ┌──────────┴───────────┐
                    │                      │
                 Deny                   Allow
                    │                      │
                    ▼                      ▼
           ┌─────────────────┐    ┌────────────────┐
           │Check: Should    │    │   Initialize   │
           │Show Rationale?  │    │     Camera     │
           └────────┬────────┘    └───────┬────────┘
                    │                     │
        ┌───────────┴───────────┐         ▼
        │                       │    ┌────────────┐
     YES│                       │NO  │  Status:   │
  (First│                       │    │  "Ready"   │
   time)│                       │    │            │
        │                       │    │  ✓ Button  │
        ▼                       ▼    │   Enabled  │
┌───────────────┐      ┌──────────────────┐      │
│  Rationale    │      │Settings Required │      │
│    Dialog     │      │     Dialog       │      │
└───────┬───────┘      └────────┬─────────┘      │
        │                       │                 │
   ┌────┴────┐             ┌────┴────┐           │
   │         │             │         │           │
Grant      Exit          Open     Exit           │
Perms                   Settings                 │
   │         │             │         │           │
   │         │             │         │           │
   ▼         ▼             ▼         ▼           │
┌──────┐  ┌─────┐   ┌──────────┐ ┌─────┐        │
│System│  │Close│   │  System  │ │Close│        │
│Prompt│  │ App │   │ Settings │ │ App │        │
└──┬───┘  └─────┘   └────┬─────┘ └─────┘        │
   │                     │                       │
   │                     │                       │
   │                 ┌───┴────┐                  │
   │                 │        │                  │
   │              Grant    Don't                 │
   │                 │      Grant                │
   │                 │        │                  │
   │                 ▼        ▼                  │
   │            ┌─────────┐ ┌──────────┐         │
   │            │onResume()│ │onResume()│         │
   │            │Check    │ │Check     │         │
   │            │Perms    │ │Perms     │         │
   │            └────┬────┘ └────┬─────┘         │
   │                 │           │               │
   │              Granted     Still             │
   │                 │         Denied            │
   └─────────────────┴───────────┘               │
                     │                           │
                     ▼                           ▼
            ┌─────────────────┐         ┌──────────────┐
            │   Initialize    │         │   Status:    │
            │     Camera      │         │ "Permissions │
            └────────┬────────┘         │  required"   │
                     │                  │              │
                     ▼                  │  ✗ Button    │
            ┌─────────────────┐         │   Disabled   │
            │    Status:      │         └──────────────┘
            │    "Ready"      │
            │                 │
            │  ✓ Button       │
            │    Enabled      │
            └─────────────────┘
```

---

## State Transitions

### State 1: Initial (No Permissions)
```
┌──────────────────────────┐
│ Status: "Initializing"   │
│ Button: Disabled         │
│ Action: Request perms    │
└──────────────────────────┘
```

### State 2: Permission Granted
```
┌──────────────────────────┐
│ Status: "Ready to record"│
│ Button: Enabled          │
│ Action: Can record       │
└──────────────────────────┘
```

### State 3: Permission Denied (Recoverable)
```
┌──────────────────────────┐
│ Status: "Permissions     │
│         required"        │
│ Button: Disabled         │
│ Dialog: Rationale        │
│ Action: Retry request    │
└──────────────────────────┘
```

### State 4: Permission Denied ("Don't Ask Again")
```
┌──────────────────────────┐
│ Status: "Permissions     │
│         required"        │
│ Button: Disabled         │
│ Dialog: Settings prompt  │
│ Action: Open Settings    │
└──────────────────────────┘
```

### State 5: In Settings
```
┌──────────────────────────┐
│ App backgrounded         │
│ User in Settings         │
│ Can grant/deny           │
└──────────────────────────┘
```

### State 6: Return from Settings (Granted)
```
┌──────────────────────────┐
│ onResume() detects       │
│ Status: "Ready"          │
│ Button: Enabled          │
│ Action: Initialize       │
└──────────────────────────┘
```

### State 7: Return from Settings (Still Denied)
```
┌──────────────────────────┐
│ onResume() detects       │
│ Status: "Permissions     │
│         required"        │
│ Button: Disabled         │
│ Action: Wait for perms   │
└──────────────────────────┘
```

---

## Decision Tree

```
                    ┌──────────────┐
                    │ Permission   │
                    │   Needed?    │
                    └──────┬───────┘
                           │
                    ┌──────┴──────┐
                    │             │
                   NO            YES
                    │             │
                    ▼             ▼
              ┌──────────┐  ┌──────────┐
              │ Proceed  │  │  Check   │
              │          │  │ Granted? │
              └──────────┘  └─────┬────┘
                                  │
                           ┌──────┴──────┐
                           │             │
                          YES            NO
                           │             │
                           ▼             ▼
                     ┌──────────┐  ┌──────────────┐
                     │Initialize│  │  Request     │
                     │          │  │  Permission  │
                     └──────────┘  └──────┬───────┘
                                          │
                                   ┌──────┴──────┐
                                   │             │
                                Granted       Denied
                                   │             │
                                   ▼             ▼
                             ┌──────────┐  ┌────────────┐
                             │Initialize│  │Should Show │
                             │          │  │ Rationale? │
                             └──────────┘  └──────┬─────┘
                                                  │
                                           ┌──────┴──────┐
                                           │             │
                                          YES            NO
                                           │             │
                                           ▼             ▼
                                    ┌───────────┐ ┌────────────┐
                                    │ Rationale │ │  Settings  │
                                    │  Dialog   │ │   Dialog   │
                                    └─────┬─────┘ └──────┬─────┘
                                          │              │
                                    ┌─────┴─────┐   ┌────┴────┐
                                    │           │   │         │
                                 Retry       Exit  Open    Exit
                                    │           │   Settings  │
                                    ▼           ▼      │      ▼
                               ┌─────────┐ ┌──────┐   │   ┌──────┐
                               │ Request │ │Close │   │   │Close │
                               │  Again  │ │ App  │   │   │ App  │
                               └─────────┘ └──────┘   │   └──────┘
                                                       ▼
                                                  ┌─────────┐
                                                  │ System  │
                                                  │Settings │
                                                  └────┬────┘
                                                       │
                                                  ┌────┴────┐
                                                  │         │
                                               Grant     Return
                                                  │      Without
                                                  │      Granting
                                                  ▼         │
                                             ┌─────────┐    │
                                             │onResume │◄───┘
                                             │  Check  │
                                             └────┬────┘
                                                  │
                                           ┌──────┴──────┐
                                           │             │
                                        Granted      Denied
                                           │             │
                                           ▼             ▼
                                    ┌──────────┐  ┌──────────┐
                                    │Initialize│  │  Status  │
                                    │  Camera  │  │ "Perms   │
                                    │          │  │ Required"│
                                    └──────────┘  └──────────┘
```

---

## User Journey Map

### Journey 1: Happy Path
```
1. Launch app → 2. Grant permission → 3. Record video
   [Quick, frictionless]
```

### Journey 2: First Denial, Then Grant
```
1. Launch app
2. Deny permission
3. See rationale dialog
4. Understand why needed
5. Tap "Grant Permissions"
6. Grant on second request
7. Record video
   [One extra step, but clear]
```

### Journey 3: "Don't Ask Again" Path
```
1. Launch app
2. Deny with "Don't ask again"
3. See Settings dialog
4. Understand must use Settings
5. Tap "Open Settings"
6. Grant in Settings
7. Return to app
8. App auto-detects and initializes
9. Record video
   [Longer, but guided]
```

### Journey 4: User Decides to Exit
```
1. Launch app
2. Deny permission
3. See dialog
4. Decide app isn't for them
5. Tap "Exit"
6. App closes cleanly
   [Respectful of user choice]
```

---

## Key Improvements

### Before (Problems)
- ❌ Dead end after denial
- ❌ No explanation why needed
- ❌ Can't retry request
- ❌ Can't access Settings
- ❌ Button disabled forever
- ❌ Only toast message (easy to miss)

### After (Solutions)
- ✅ Always has next action
- ✅ Clear explanation in dialog
- ✅ Can retry request
- ✅ Can open Settings directly
- ✅ Re-enables when permissions granted
- ✅ Persistent dialog (must act)

---

## Implementation Notes

### Android API Behavior
```kotlin
// First denial: returns true
shouldShowRequestPermissionRationale(permission) == true

// "Don't ask again" checked: returns false
shouldShowRequestPermissionRationale(permission) == false

// Permission granted: N/A (already have it)
```

### Edge Case: Both Return False
If permission never requested, also returns `false`.
Our code handles this by checking `deniedPermissions.isNotEmpty()`.

### Recovery Detection
```kotlin
// In onResume()
if (hasAllPermissions()) {
    // User granted in Settings
    initializeCamera()
} else {
    // Still denied
    showPermissionRequired()
}
```

This creates a continuous check that recovers automatically.
