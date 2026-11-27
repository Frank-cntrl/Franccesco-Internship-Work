import React from 'react';

const groups: { header: string; rows: { label: string; value: string }[] }[] = [
  {
    header: 'Organization',
    rows: [
      { label: 'Name', value: 'Pacific Legal Aid' },
      { label: 'Coverage', value: 'California' },
      { label: 'Time zone', value: 'America/Los_Angeles' },
    ],
  },
  {
    header: 'Intake',
    rows: [
      { label: 'Routing', value: 'Direct to reviewer queue' },
      { label: 'Provenance requirement', value: 'C2PA only' },
    ],
  },
  {
    header: 'Security',
    rows: [
      { label: 'SSO', value: 'Okta' },
      { label: 'Session timeout', value: '30 minutes' },
    ],
  },
];

export default function SettingsRoute() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-3xl">Settings</h1>
      {groups.map((g) => (
        <div key={g.header}>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-2">
            {g.header}
          </div>
          <div className="rounded-lg overflow-hidden border border-borderSubtle bg-surface">
            {g.rows.map((r, i) => (
              <div
                key={r.label}
                className={`px-4 py-3 flex items-center justify-between ${
                  i < g.rows.length - 1 ? 'border-b border-borderSubtle' : ''
                }`}
              >
                <span className="text-text2 text-sm">{r.label}</span>
                <span className="text-text1 text-sm font-mono">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
