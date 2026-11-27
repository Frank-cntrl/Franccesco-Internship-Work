import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function Auth() {
  const nav = useNavigate();
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-xl border border-borderSubtle bg-surface p-8 space-y-5">
        <div>
          <div className="font-display text-2xl">Witness</div>
          <div className="text-text3 text-sm">Organization sign-in</div>
        </div>
        <input
          type="email"
          placeholder="Email"
          className="w-full bg-bg border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
        <input
          type="password"
          placeholder="Password"
          className="w-full bg-bg border border-borderSubtle rounded-md px-3 py-2 text-sm text-text1 placeholder:text-text3 focus:outline-none focus:border-border"
        />
        <button
          onClick={() => nav('/dashboard')}
          className="w-full bg-text1 text-bg rounded-md py-2 text-sm font-semibold"
        >
          Continue
        </button>
        <div className="text-text3 text-xs text-center">SSO not wired in this phase.</div>
      </div>
    </div>
  );
}
