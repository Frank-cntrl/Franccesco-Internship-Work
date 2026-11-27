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
