import React, { useMemo, useState } from 'react';
import { IncidentTable } from '../components/IncidentTable';
import { dashboardIncidents } from '../mocks/incidents';

export default function IncidentsList() {
  const [q, setQ] = useState('');
  const rows = useMemo(
    () =>
      dashboardIncidents.filter((r) =>
        [r.title, r.location, r.uploader].some((f) => f.toLowerCase().includes(q.toLowerCase())),
      ),
    [q],
  );
  return (
    <div>
      <div className="flex items-end justify-between mb-4">
        <div>
          <h1 className="font-display text-3xl">Incidents</h1>
          <p className="text-text3 text-sm">All documentation routed to your organization.</p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
          className="bg-surface border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
      </div>
      <IncidentTable rows={rows} />
    </div>
  );
}
