import React from 'react';
import { User } from 'lucide-react';

export function TopBar() {
  return (
    <header className="h-14 border-b border-borderSubtle bg-bg flex items-center justify-between px-6">
      <div className="font-mono text-xs text-text3">April 15 · California · 4 active incidents</div>
      <div className="flex items-center gap-3 text-sm text-text2">
        <User size={16} />
        <span>Alex Rivera</span>
      </div>
    </header>
  );
}
