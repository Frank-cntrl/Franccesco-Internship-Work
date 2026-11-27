import React from 'react';
import type { LucideIcon } from 'lucide-react';

export function StatCard({
  label,
  value,
  Icon,
}: {
  label: string;
  value: string;
  Icon: LucideIcon;
}) {
  return (
    <div className="rounded-lg border border-borderSubtle bg-surface p-5">
      <div className="flex items-center justify-between mb-3 text-text3">
        <span className="text-xs font-mono uppercase tracking-wider">{label}</span>
        <Icon size={16} />
      </div>
      <div className="font-display text-3xl text-text1">{value}</div>
    </div>
  );
}
