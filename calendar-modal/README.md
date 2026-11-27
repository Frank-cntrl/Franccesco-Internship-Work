# Calendar Modal

A drop-in Google Calendar appointment scheduling widget for React + Tailwind CSS + TypeScript projects.

Copy this folder into your project, create an API route, and you have a working calendar modal that checks real-time availability against a Google Calendar.

## Quick start

### 1. Copy the folder

Copy the contents of this repo (or the whole folder) into your project's `src/` directory:

```
your-project/
└── src/
    └── calendar-modal/
        ├── components/CalendarModal.tsx
        ├── api/availability.ts
        ├── lib/google-calendar.ts
        └── index.ts
```

### 2. Install the dependency

```bash
npm install googleapis
```

### 3. Set environment variables

Copy `.env.example` to `.env.local` and fill in your values:

```env
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-sa@project.iam.gserviceaccount.com
GOOGLE_SERVICE_ACCOUNT_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_CALENDAR_ID=user@yourdomain.com
```

**Prerequisites:**
- Google Calendar API enabled in the GCP project
- Domain-wide delegation configured in Google Workspace Admin
- The `https://www.googleapis.com/auth/calendar` scope authorized for the service account

### 4. Create an API route

**Next.js App Router** — `app/api/availability/route.ts`:

```ts
import { NextResponse } from 'next/server';
import { getAvailability } from '@/calendar-modal/api/availability';

export async function GET() {
  try {
    const data = await getAvailability();
    return NextResponse.json(data);
  } catch (err) {
    console.error('Availability error:', err);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
```

See `examples/` for more framework examples.

### 5. Use the component

```tsx
'use client';
import { useState } from 'react';
import CalendarModal from '@/calendar-modal/components/CalendarModal';

export default function Page() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button onClick={() => setOpen(true)}>Book Appointment</button>
      <CalendarModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={(dateLabel, timeLabel, dateKey, time24) => {
          setOpen(false);
          console.log('Booked:', dateLabel, timeLabel);
        }}
      />
    </>
  );
}
```

**Important:** Import the component directly from `components/CalendarModal` and the server function from `api/availability` — do NOT import both from `index.ts` in the same file, as it will pull server-only code into the client bundle.

---

## Component props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `open` | `boolean` | — | Controls modal visibility |
| `onClose` | `() => void` | — | Called on backdrop click, X, or Escape |
| `onConfirm` | `(dateLabel, timeLabel, dateKey, time24) => void` | — | Callback with selected slot |
| `title` | `string` | `"Select an appointment time"` | Modal header |
| `subtitle` | `string` | auto | Defaults to "15 min · timezone" |
| `apiUrl` | `string` | `"/api/availability"` | Availability endpoint URL |
| `theme` | `Partial<CalendarModalTheme>` | dark theme | Partial overrides (see Theming) |

## Exported types

```ts
import type { CalendarModalProps, CalendarModalTheme } from '@/calendar-modal';
import type { AvailabilityResult } from '@/calendar-modal';
```

## Theming

Pass a `theme` prop with any keys you want to override. Unspecified keys fall back to the built-in dark theme.

```tsx
<CalendarModal
  theme={{
    panel: "bg-white border-gray-200",
    border: "border-gray-200",
    title: "text-gray-900",
    daySelected: "bg-blue-600 text-white font-bold",
    slotActive: "bg-blue-600 text-white",
    confirmBtn: "bg-blue-600 text-white hover:bg-blue-700",
  }}
/>
```

All theme keys:

| Key | Styles |
|-----|--------|
| `backdrop` | Modal overlay |
| `panel` | Modal container |
| `border` | Internal borders |
| `title` | Header title |
| `subtitle` | Header subtitle |
| `closeBtn` | Close button |
| `loadingText` | Loading message |
| `errorText` | Error message |
| `monthLabel` | Month/year label |
| `dayOfWeekLabel` | Day-of-week headers |
| `navArrow` | Month nav arrows |
| `dayAvailable` | Available day cell |
| `dayUnavailable` | Unavailable day cell |
| `daySelected` | Selected day cell |
| `dayToday` | Today ring |
| `colLabel` | Day column label |
| `colLabelActive` | Active day column label |
| `colDateBtn` | Day column button |
| `colDateBtnActive` | Active day column button |
| `colArrow` | Day column arrows |
| `colArrowDisabled` | Disabled arrows |
| `slot` | Time slot button |
| `slotActive` | Selected time slot |
| `confirmText` | Confirm bar text |
| `confirmBtn` | Confirm button |

## Availability options

`getAvailability()` accepts an options object:

```ts
const data = await getAvailability({
  workingHours: { start: 10, end: 17 },  // 10am–5pm
  slotMinutes: 30,                        // 30-min slots
  lookaheadDays: 14,                      // 2 weeks out
  timeZone: 'America/Chicago',
  timeZoneLabel: '(GMT-06:00) Central Time',
});
```

## Event filtering logic

Mirrors Google Calendar's appointment scheduling:

| Event type | Blocks slot? |
|------------|-------------|
| Busy (opaque) | Yes |
| Out-of-office | Yes |
| Focus time | Yes |
| Declined by owner | No |
| Cancelled | No |
| Free/transparent | No |

## Folder structure

```
calendar-modal/
├── components/
│   └── CalendarModal.tsx       ← React modal component (client-side)
├── api/
│   └── availability.ts        ← Availability logic (server-side)
├── lib/
│   └── google-calendar.ts     ← Google Calendar JWT auth
├── examples/
│   ├── nextjs-app-router.ts   ← Example API route
│   └── usage.tsx              ← Example component usage
├── index.ts                   ← Entry point (barrel exports + types)
├── .env.example               ← Required env vars template
└── README.md
```

## Requirements

- React 18+
- TypeScript 5+
- Tailwind CSS
- `googleapis` npm package (server-side)
