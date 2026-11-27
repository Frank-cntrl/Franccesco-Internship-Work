import { google, calendar_v3 } from 'googleapis';
import { JWT } from 'google-auth-library';

let _auth: JWT | null = null;

interface CalendarClient {
  calendar: calendar_v3.Calendar;
  calendarId: string;
}

/**
 * Create a Google Calendar API client using JWT + domain-wide delegation.
 *
 * Required env vars:
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL  — service account email
 *   GOOGLE_SERVICE_ACCOUNT_KEY    — service account private key (PEM)
 *   GOOGLE_CALENDAR_ID            — calendar to check (e.g. user@domain.com)
 */
export function createCalendarClient(): CalendarClient {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, '\n');
  const calendarId = process.env.GOOGLE_CALENDAR_ID;

  if (!email || !key || !calendarId) {
    throw new Error(
      'Missing env vars: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_KEY, GOOGLE_CALENDAR_ID',
    );
  }

  if (!_auth) {
    _auth = new google.auth.JWT({
      email,
      key,
      scopes: ['https://www.googleapis.com/auth/calendar'],
      subject: calendarId,
    });
  }

  return {
    calendar: google.calendar({ version: 'v3', auth: _auth }),
    calendarId,
  };
}
