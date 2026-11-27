import type { CutSegment } from "./types";

type CutSegmentsListProps = {
  cutSegments: CutSegment[];
  selectedCutId: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  setSelectedCutId: (id: string | null) => void;
  deleteCutSegment: (id: string) => void;
  clearAllCuts: () => void;
};

export function CutSegmentsList({
  cutSegments,
  selectedCutId,
  videoRef,
  setSelectedCutId,
  deleteCutSegment,
  clearAllCuts,
}: CutSegmentsListProps) {
  return (
    <div className="space-y-3">

      {cutSegments.length === 0 ? (
        <p className="text-[11px] text-slate-500">
          No cuts yet. Switch to <span className="text-rose-400 font-medium">Cut</span> mode
          on the timeline and drag to mark sections to remove.
        </p>
      ) : (
        <ul className="space-y-1.5 text-[11px] text-slate-300">
          {cutSegments.map((segment, index) => {
            const isSelected = segment.id === selectedCutId;
            return (
              <li
                key={segment.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition ${
                  isSelected
                    ? "border-rose-500/60 bg-rose-950/30"
                    : "border-jotto-tertiary bg-jotto-primary hover:border-jotto-tertiary"
                }`}
                onClick={() => {
                  setSelectedCutId(isSelected ? null : segment.id);
                  if (videoRef.current) {
                    videoRef.current.currentTime = segment.start;
                  }
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-500">#{index + 1}</span>
                  <span className="font-mono text-[11px]">
                    {segment.start.toFixed(1)}s — {segment.end.toFixed(1)}s
                  </span>
                  <span className="text-[10px] text-rose-400/60">
                    ({(segment.end - segment.start).toFixed(1)}s)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteCutSegment(segment.id);
                    if (isSelected) setSelectedCutId(null);
                  }}
                  className="rounded-full px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 transition"
                >
                  ✕
                </button>
              </li>
            );
          })}
          {cutSegments.length > 0 && (
            <li className="pt-1">
              <button
                type="button"
                onClick={clearAllCuts}
                className="text-[10px] text-slate-500 hover:text-rose-400 transition"
              >
                Clear all cuts
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
