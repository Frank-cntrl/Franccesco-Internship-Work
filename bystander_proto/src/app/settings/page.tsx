"use client";

import { useState } from "react";

export default function SettingsPage() {
  const [deadmanHours, setDeadmanHours] = useState(24);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";
    const token = ""; // TODO: get from auth context

    await fetch(`${API_URL}/auth/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deadmanIntervalHours: deadmanHours }),
    });

    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Settings</h1>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Dead-Man's Switch Interval
            </label>
            <p className="text-xs text-gray-500 mb-3">
              If you don't check in within this time, your device will auto-wipe.
            </p>
            <select
              value={deadmanHours}
              onChange={(e) => setDeadmanHours(Number(e.target.value))}
              className="w-full bg-gray-800 text-white p-3 rounded border border-gray-700"
            >
              <option value={6}>6 hours</option>
              <option value={12}>12 hours</option>
              <option value={24}>24 hours (default)</option>
              <option value={48}>48 hours</option>
              <option value={72}>72 hours</option>
            </select>
          </div>

          <button
            onClick={handleSave}
            className="w-full py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            {saved ? "Saved!" : "Save Settings"}
          </button>
        </div>
      </div>
    </main>
  );
}
