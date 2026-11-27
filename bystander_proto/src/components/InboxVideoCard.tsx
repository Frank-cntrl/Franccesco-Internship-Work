interface InboxVideoCardProps {
  sessionId: string;
  senderName: string;
  timestamp: string;
  onView: (sessionId: string) => void;
}

export function InboxVideoCard({ sessionId, senderName, timestamp, onView }: InboxVideoCardProps) {
  return (
    <div className="bg-gray-800 rounded-lg p-4 flex items-center justify-between">
      <div>
        <div className="font-medium text-red-400">Emergency Video</div>
        <div className="text-sm text-gray-300">From: {senderName}</div>
        <div className="text-xs text-gray-500 mt-1">
          {new Date(timestamp).toLocaleString()}
        </div>
      </div>
      <button
        onClick={() => onView(sessionId)}
        className="px-4 py-2 bg-blue-600 rounded font-medium text-sm hover:bg-blue-700"
      >
        View
      </button>
    </div>
  );
}
