import React from 'react';
import type { DashboardIncident } from '../mocks/incidents';

export function VideoPanel({ incident }: { incident: DashboardIncident }) {
  return (
    <div className="grid grid-cols-[1fr_320px] gap-5">
      <div className="rounded-lg overflow-hidden border border-borderSubtle bg-bg">
        <video
          src="/samples/incident.mp4"
          controls
          className="w-full aspect-video bg-black"
          poster="/samples/map.png"
        />
      </div>
      <aside className="rounded-lg border border-borderSubtle bg-surface p-5 space-y-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Provenance</div>
          <div className="text-sm text-text1">
            {incident.provenance.c2pa ? 'C2PA signed' : 'Unverified'} · {incident.provenance.device}
          </div>
          <div className="font-mono text-xs text-text3 mt-1 truncate">
            {incident.provenance.signatureHash}
          </div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Recorded</div>
          <div className="text-sm text-text1">{new Date(incident.recordedAt).toLocaleString()}</div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Location</div>
          <div className="text-sm text-text1">{incident.location}</div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-text3 mb-1">Uploader</div>
          <div className="text-sm text-text1">{incident.uploader}</div>
        </div>
      </aside>
    </div>
  );
}
