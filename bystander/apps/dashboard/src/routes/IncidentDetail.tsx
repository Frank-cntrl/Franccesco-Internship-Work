import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { dashboardIncidents } from '../mocks/incidents';
import { VideoPanel } from '../components/VideoPanel';

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const incident = dashboardIncidents.find((i) => i.id === id);
  if (!incident) return <div className="text-text2">Incident not found.</div>;
  return (
    <div className="max-w-5xl">
      <Link to="/incidents" className="inline-flex items-center gap-1 text-text3 hover:text-text1 text-sm mb-4">
        <ChevronLeft size={14} /> All incidents
      </Link>
      <h1 className="font-display text-3xl mb-4">{incident.title}</h1>
      <VideoPanel incident={incident} />
    </div>
  );
}
