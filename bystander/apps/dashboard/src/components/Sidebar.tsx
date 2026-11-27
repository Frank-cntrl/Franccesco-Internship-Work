import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, FileVideo, Users, Settings } from 'lucide-react';
import { cn } from '../lib/cn';

const items = [
  { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/incidents', label: 'Incidents', Icon: FileVideo },
  { to: '/members',   label: 'Members',   Icon: Users },
  { to: '/settings',  label: 'Settings',  Icon: Settings },
];

export function Sidebar() {
  return (
    <aside className="w-60 shrink-0 border-r border-borderSubtle bg-surface flex flex-col">
      <div className="px-5 py-5 border-b border-borderSubtle">
        <div className="font-display text-lg text-text1">Witness</div>
        <div className="font-mono text-xs text-text3">Pacific Legal Aid</div>
      </div>
      <nav className="p-2 flex-1">
        {items.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2 rounded-md text-sm',
                isActive ? 'bg-elevated text-text1' : 'text-text2 hover:bg-elevated hover:text-text1',
              )
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
