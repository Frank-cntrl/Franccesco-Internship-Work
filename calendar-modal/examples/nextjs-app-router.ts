/**
 * Example: Next.js App Router API route
 *
 * Place this file at: app/api/availability/route.ts
 *
 * Adjust the import path to wherever you placed the calendar-modal folder.
 */

import { NextResponse } from 'next/server';

import { getAvailability } from '@/calendar-modal/api/availability';

export async function GET() {
  try {
    const data = await getAvailability();
    return NextResponse.json(data);
  } catch (err) {
    console.error('Availability error:', err);
    return NextResponse.json({ error: 'Failed to fetch availability' }, { status: 500 });
  }
}
