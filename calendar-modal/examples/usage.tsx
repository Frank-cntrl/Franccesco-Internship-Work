/**
 * Example: Using CalendarModal in a React component.
 *
 * Adjust the import path to wherever you placed the calendar-modal folder.
 */

'use client';

import { useState } from 'react';

import CalendarModal from '@/calendar-modal/components/CalendarModal';

export default function BookingPage() {
  const [open, setOpen] = useState(false);

  const handleConfirm = (dateLabel: string, timeLabel: string, dateKey: string, time24: string) => {
    setOpen(false);
    // dateLabel  → "FRI, February 21, 2026"
    // timeLabel  → "10:00am"
    // dateKey    → "2026-02-21"
    // time24     → "10:00"
    console.log('Booked:', { dateLabel, timeLabel, dateKey, time24 });
  };

  return (
    <div>
      <button onClick={() => setOpen(true)}>Book an Appointment</button>

      {/* Default dark theme */}
      <CalendarModal open={open} onClose={() => setOpen(false)} onConfirm={handleConfirm} />

      {/* Or with a custom light theme */}
      {/*
      <CalendarModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={handleConfirm}
        title="Schedule a Call"
        apiUrl="/api/availability"
        theme={{
          panel: "bg-white border-gray-200",
          border: "border-gray-200",
          title: "text-gray-900",
          daySelected: "bg-blue-600 text-white font-bold",
          slotActive: "bg-blue-600 text-white",
          confirmBtn: "bg-blue-600 text-white hover:bg-blue-700",
        }}
      />
      */}
    </div>
  );
}
