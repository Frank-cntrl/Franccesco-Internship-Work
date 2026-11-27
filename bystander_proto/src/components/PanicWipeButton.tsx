interface PanicWipeButtonProps {
  onWipe: () => void;
}

export function PanicWipeButton({ onWipe }: PanicWipeButtonProps) {
  return (
    <button
      onClick={onWipe}
      className="w-full py-4 bg-black border-2 border-red-600 text-red-500 font-bold text-lg rounded-lg hover:bg-red-950 transition-all"
      aria-label="Emergency Wipe"
    >
      Emergency Wipe
    </button>
  );
}
