import { calendar_v3 } from 'googleapis';

import { createCalendarClient } from '../lib/google-calendar';

const BLOCKING_TRANSPARENT_TYPES = new Set(['outOfOffice', 'focusTime']);

interface WorkingHours {
  start: number;
  end: number;
}

interface AvailabilityOptions {
  workingHours?: WorkingHours;
  slotMinutes?: number;
  lookaheadDays?: number;
  timeZone?: string;
  timeZoneLabel?: string;
}

interface ResolvedOptions {
  workingHours: WorkingHours;
  slotMinutes: number;
  lookaheadDays: number;
  timeZone: string;
  timeZoneLabel: string;
}

interface BusyBlock {
  start: string;
  end: string;
}

interface CalendarEvent {
  summary: string;
  start: string;
  end: string;
  eventType: string;
  transparency: string;
  status: string | null | undefined;
  declined: boolean;
  blocking: boolean;
}

export interface AvailabilityResult {
  timeZone: string;
  timeZoneLabel: string;
  availableSlots: Record<string, string[]>;
  events: CalendarEvent[];
}

const DEFAULTS: ResolvedOptions = {
  workingHours: { start: 9, end: 18 },
  slotMinutes: 15,
  lookaheadDays: 30,
  timeZone: 'America/New_York',
  timeZoneLabel: '(GMT-05:00) Eastern Time – New York',
};

function getTZOffsetMs(date: Date, timeZone: string): number {
  const utc = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tz = new Date(date.toLocaleString('en-US', { timeZone }));
  return utc.getTime() - tz.getTime();
}

function ownerDeclined(event: calendar_v3.Schema$Event, calendarId: string): boolean {
  if (!event.attendees) return false;
  const self = event.attendees.find(a => a.email === calendarId || a.self === true);
  return self?.responseStatus === 'declined';
}

function shouldBlock(event: calendar_v3.Schema$Event, calendarId: string): boolean {
  if (event.status === 'cancelled') return false;
  if (ownerDeclined(event, calendarId)) return false;

  const transparency = event.transparency || 'opaque';
  const eventType = event.eventType || 'default';

  if (transparency === 'opaque') return true;
  if (BLOCKING_TRANSPARENT_TYPES.has(eventType)) return true;

  return false;
}

async function fetchCalendarData(
  calendar: calendar_v3.Calendar,
  calendarId: string,
  timeMin: Date,
  timeMax: Date,
  timeZone: string,
): Promise<{ blocks: BusyBlock[]; allEvents: CalendarEvent[] }> {
  const eventsRes = await calendar.events.list({
    calendarId,
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    timeZone,
    maxResults: 2500,
  });

  const blocks: BusyBlock[] = [];
  const allEvents: CalendarEvent[] = [];

  for (const event of eventsRes.data.items || []) {
    const start = event.start?.dateTime || event.start?.date;
    const end = event.end?.dateTime || event.end?.date;
    if (!start || !end) continue;

    const blocked = shouldBlock(event, calendarId);

    allEvents.push({
      summary: event.summary || '(no title)',
      start,
      end,
      eventType: event.eventType || 'default',
      transparency: event.transparency || 'opaque',
      status: event.status,
      declined: ownerDeclined(event, calendarId),
      blocking: blocked,
    });

    if (!blocked) continue;

    if (!event.start!.dateTime) {
      blocks.push({
        start: `${event.start!.date}T00:00:00`,
        end: `${event.end!.date}T00:00:00`,
      });
    } else {
      blocks.push({ start, end });
    }
  }

  return { blocks, allEvents };
}

function computeAvailableSlots(
  busyBlocks: BusyBlock[],
  opts: ResolvedOptions,
): Record<string, string[]> {
  const { workingHours, slotMinutes, lookaheadDays, timeZone } = opts;
  const now = new Date();
  const todayKey = now.toLocaleDateString('en-CA', { timeZone });
  const slots: Record<string, string[]> = {};

  for (let d = 0; d < lookaheadDays; d++) {
    const refDate = new Date(now);
    refDate.setDate(refDate.getDate() + d);

    const dateKey = refDate.toLocaleDateString('en-CA', { timeZone });
    const dayOfWeek = new Date(dateKey + 'T12:00:00Z').getUTCDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;
    if (slots[dateKey] !== undefined) continue;

    const offsetMs = getTZOffsetMs(refDate, timeZone);

    const dayStartUTC = new Date(
      `${dateKey}T${String(workingHours.start).padStart(2, '0')}:00:00Z`,
    );
    dayStartUTC.setTime(dayStartUTC.getTime() + offsetMs);

    const dayEndUTC = new Date(
      `${dateKey}T${String(workingHours.end).padStart(2, '0')}:00:00Z`,
    );
    dayEndUTC.setTime(dayEndUTC.getTime() + offsetMs);

    const dayBusy = busyBlocks
      .map(b => ({ start: new Date(b.start), end: new Date(b.end) }))
      .filter(b => b.start < dayEndUTC && b.end > dayStartUTC);

    const available: string[] = [];
    let cursor = new Date(dayStartUTC);

    if (dateKey === todayKey) {
      const rounded = new Date(now);
      rounded.setMinutes(Math.ceil(rounded.getMinutes() / slotMinutes) * slotMinutes, 0, 0);
      if (rounded > cursor) cursor = rounded;
    }

    while (cursor < dayEndUTC) {
      const slotEnd = new Date(cursor.getTime() + slotMinutes * 60000);
      const blocked = dayBusy.some(b => cursor < b.end && slotEnd > b.start);

      if (!blocked) {
        const timeStr = cursor
          .toLocaleTimeString('en-GB', { timeZone, hour12: false })
          .slice(0, 5);
        available.push(timeStr);
      }
      cursor = slotEnd;
    }

    if (available.length > 0) {
      slots[dateKey] = available;
    }
  }

  return slots;
}

/**
 * Fetch availability from Google Calendar.
 *
 * @param options  Override any default (workingHours, slotMinutes,
 *                 lookaheadDays, timeZone, timeZoneLabel).
 * @returns        { timeZone, timeZoneLabel, availableSlots, events }
 */
export async function getAvailability(
  options: AvailabilityOptions = {},
): Promise<AvailabilityResult> {
  const opts: ResolvedOptions = { ...DEFAULTS, ...options };
  const { calendar, calendarId } = createCalendarClient();

  const now = new Date();
  const until = new Date(now);
  until.setDate(until.getDate() + opts.lookaheadDays);

  const { blocks, allEvents } = await fetchCalendarData(
    calendar,
    calendarId,
    now,
    until,
    opts.timeZone,
  );
  const availableSlots = computeAvailableSlots(blocks, opts);

  return {
    timeZone: opts.timeZone,
    timeZoneLabel: opts.timeZoneLabel,
    availableSlots,
    events: allEvents,
  };
}
