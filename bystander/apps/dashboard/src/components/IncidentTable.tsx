import React from 'react';
import { Link } from 'react-router-dom';
import type { DashboardIncident } from '../mocks/incidents';
import { cn } from '../lib/cn';

const statusColor: Record<DashboardIncident['status'], string> = {
  uploading: 'text-warning',
  secured:   'text-secured',
  shared:    'text-secured',
  flagged:   'text-rec',
};

function mmss(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export function IncidentTable({ rows }: { rows: DashboardIncident[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-borderSubtle bg-surface">
      <table className="w-full text-sm">
        <thead className="text-text3 text-xs font-mono uppercase tracking-wider">
          <tr className="text-left border-b border-borderSubtle">
            <th className="py-3 px-4 font-normal">Incident</th>
            <th className="py-3 px-4 font-normal">Recorded</th>
            <th className="py-3 px-4 font-normal">Duration</th>
            <th className="py-3 px-4 font-normal">Location</th>
            <th className="py-3 px-4 font-normal">Uploader</th>
            <th className="py-3 px-4 font-normal">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-borderSubtle last:border-0 hover:bg-elevated/50">
              <td className="py-3 px-4">
                <Link to={`/incidents/${r.id}`} className="text-text1 hover:underline">{r.title}</Link>
              </td>
              <td className="py-3 px-4 text-text2 font-mono text-xs">
                {new Date(r.recordedAt).toLocaleString()}
              </td>
              <td className="py-3 px-4 text-text2 font-mono text-xs">{mmss(r.durationSec)}</td>
              <td className="py-3 px-4 text-text2">{r.location}</td>
              <td className="py-3 px-4 text-text2">{r.uploader}</td>
              <td className={cn('py-3 px-4 font-mono text-xs uppercase', statusColor[r.status])}>
                {r.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
