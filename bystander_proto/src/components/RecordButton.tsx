interface RecordButtonProps {
  onStart: () => void;
  onStop: () => void;
  isRecording: boolean;
}

export function RecordButton({ onStart, onStop, isRecording }: RecordButtonProps) {
  return (
    <button
      onClick={isRecording ? onStop : onStart}
      className={`w-24 h-24 rounded-full flex items-center justify-center text-white font-bold text-lg transition-all ${
        isRecording
          ? "bg-red-600 animate-pulse"
          : "bg-red-500 hover:bg-red-600"
      }`}
      aria-label={isRecording ? "Stop recording" : "Record"}
    >
      {isRecording ? "Stop" : "Record"}
    </button>
  );
}
