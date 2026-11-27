"use client";

import { useState } from "react";
import { InboxVideoCard } from "../../components/InboxVideoCard";
import { SecureVideoPlayer } from "../../components/SecureVideoPlayer";
import { KeyStore } from "../../lib/storage";
import { importKey } from "../../lib/crypto";

interface InboxSession {
  id: string;
  senderName: string;
  timestamp: string;
  contactId: string;
}

export default function InboxPage() {
  const [sessions] = useState<InboxSession[]>([]); // TODO: fetch from API
  const [viewing, setViewing] = useState<{
    chunkUrls: { index: number; url: string }[];
    key: CryptoKey;
  } | null>(null);

  const handleView = async (sessionId: string) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const keyBase64 = await KeyStore.getContactKey(session.contactId);
    if (!keyBase64) return;

    const key = await importKey(keyBase64);
    const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";
    const res = await fetch(`${API_URL}/download/${sessionId}/${session.contactId}`);
    const { chunks } = await res.json();

    setViewing({ chunkUrls: chunks, key });
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Emergency Inbox</h1>

        {viewing ? (
          <div>
            <button
              onClick={() => setViewing(null)}
              className="text-blue-400 text-sm mb-4"
            >
              Back to inbox
            </button>
            <SecureVideoPlayer
              chunkUrls={viewing.chunkUrls}
              encryptionKey={viewing.key}
            />
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="text-center text-gray-500 py-8">
                No emergency videos received.
              </div>
            ) : (
              sessions.map((s) => (
                <InboxVideoCard
                  key={s.id}
                  sessionId={s.id}
                  senderName={s.senderName}
                  timestamp={s.timestamp}
                  onView={handleView}
                />
              ))
            )}
          </div>
        )}
      </div>
    </main>
  );
}
