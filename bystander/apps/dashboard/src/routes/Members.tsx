import React from 'react';
import { dashboardMembers } from '../mocks/incidents';

const roleLabel: Record<(typeof dashboardMembers)[number]['role'], string> = {
  admin: 'Admin',
  reviewer: 'Reviewer',
  observer: 'Observer',
};

export default function Members() {
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-3xl mb-1">Members</h1>
      <p className="text-text3 text-sm mb-6">
        Who has access to this organization's documentation.
      </p>
      <div className="rounded-lg overflow-hidden border border-borderSubtle bg-surface">
        {dashboardMembers.map((m, i) => (
          <div
            key={m.id}
            className={`p-4 flex items-center justify-between ${
              i < dashboardMembers.length - 1 ? 'border-b border-borderSubtle' : ''
            }`}
          >
            <div>
              <div className="text-text1 text-sm">{m.name}</div>
              <div className="text-text3 text-xs font-mono">Last active {new Date(m.lastActive).toLocaleString()}</div>
            </div>
            <div className="text-text2 text-xs font-mono uppercase">{roleLabel[m.role]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
