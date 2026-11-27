import React from 'react';
import { FileVideo, Users, Shield, AlertTriangle } from 'lucide-react';
import { StatCard } from '../components/StatCard';
import { dashboardIncidents } from '../mocks/incidents';

export default function DashboardHome() {
  const total = dashboardIncidents.length;
  const secured = dashboardIncidents.filter((i) => i.status === 'secured' || i.status === 'shared').length;
  const flagged = dashboardIncidents.filter((i) => i.status === 'flagged').length;

  return (
    <div className="max-w-5xl">
      <h1 className="font-display text-3xl mb-1">Overview</h1>
      <p className="text-text3 text-sm mb-6">
        Real-time documentation from the field, aggregated across your coverage area.
      </p>
      <div className="grid grid-cols-4 gap-4">
        <StatCard label="Incidents" value={String(total)} Icon={FileVideo} />
        <StatCard label="Secured" value={String(secured)} Icon={Shield} />
        <StatCard label="Flagged" value={String(flagged)} Icon={AlertTriangle} />
        <StatCard label="Members" value="18" Icon={Users} />
      </div>
    </div>
  );
}
