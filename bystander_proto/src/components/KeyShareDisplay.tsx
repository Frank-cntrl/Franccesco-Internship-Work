"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface KeyShareDisplayProps {
  contactName: string;
  encodedKey: string;
  inviteToken: string;
}

export function KeyShareDisplay({ contactName, encodedKey, inviteToken }: KeyShareDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://app.jotto.com";
  const shareUrl = `${appUrl}/invite/${inviteToken}#${encodedKey}`;

  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, shareUrl, { width: 200 });
    }
  }, [shareUrl]);

  return (
    <div className="flex flex-col items-center gap-4 p-6 bg-gray-800 rounded-lg">
      <h3 className="text-lg font-bold">Share with {contactName}</h3>
      <p className="text-gray-400 text-sm text-center">
        Have them scan this QR code or share the link below. The encryption key is embedded in the link.
      </p>
      <canvas ref={canvasRef} />
      <div className="w-full">
        <input
          readOnly
          value={shareUrl}
          className="w-full bg-gray-900 text-gray-300 text-xs p-2 rounded border border-gray-700"
          onClick={(e) => (e.target as HTMLInputElement).select()}
        />
      </div>
      <p className="text-yellow-500 text-xs text-center">
        This key is shown only once. Make sure your contact saves it.
      </p>
    </div>
  );
}
