import type { CutSegment, DragAction, TimeSegment } from "./types";
import { mapEditedToSourceTime } from "./timeline-utils";

type TimelineProps = {
  timelineRef: React.RefObject<HTMLDivElement | null>;
  videoDuration: number | null;
  timelineMode: "scrub" | "cut";
  setTimelineMode: (mode: "scrub" | "cut") => void;
  keepSegments: TimeSegment[];
  cutSegments: CutSegment[];
  selectedCutId: string | null;
  setSelectedCutId: (id: string | null) => void;
  startTime: number;
  endTime: number;
  currentEditedTime: number;
  editedDuration: number;
  startDrag: (clientX: number, action: DragAction) => void;
  clientXToSourceTime: (clientX: number) => number;
  onTimelineMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  onTimelineTouchStart: (event: React.TouchEvent<HTMLDivElement>) => void;
};

export function Timeline({
  timelineRef,
  videoDuration,
  timelineMode,
  setTimelineMode,
  keepSegments,
  cutSegments,
  selectedCutId,
  setSelectedCutId,
  startTime,
  endTime,
  currentEditedTime,
  editedDuration,
  startDrag,
  onTimelineMouseDown,
  onTimelineTouchStart,
}: TimelineProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          <span>Timeline</span>
          {videoDuration != null && (
            <div className="flex rounded-full border border-jotto-tertiary overflow-hidden">
              <button
                type="button"
                onClick={() => setTimelineMode("scrub")}
                className={`px-2.5 py-0.5 text-[10px] font-medium transition ${
                  timelineMode === "scrub"
                    ? "bg-jotto-highlight text-jotto-primary"
                    : "bg-jotto-tertiary text-slate-300 hover:bg-jotto-tertiary/80"
                }`}
              >
                Scrub
              </button>
              <button
                type="button"
                onClick={() => setTimelineMode("cut")}
                className={`px-2.5 py-0.5 text-[10px] font-medium transition ${
                  timelineMode === "cut"
                    ? "bg-rose-500 text-white"
                    : "bg-jotto-tertiary text-slate-300 hover:bg-jotto-tertiary/80"
                }`}
              >
                Cut
              </button>
            </div>
          )}
        </div>
        {editedDuration > 0 ? (
          <span>
            Edited: {editedDuration.toFixed(2)}s
            {videoDuration != null && videoDuration > 0
              ? ` (source: ${videoDuration.toFixed(2)}s)`
              : ""}
          </span>
        ) : (
          <span>No video duration yet</span>
        )}
      </div>

      {timelineMode === "cut" && (
        <p className="text-[10px] text-rose-400/80">
          Drag on the timeline to mark sections to cut. Drag edges to resize. Press Delete to remove selected.
        </p>
      )}

      <div
        ref={timelineRef}
        className={`relative h-14 sm:h-10 w-full rounded-lg select-none touch-none transition-colors ${
          timelineMode === "cut"
            ? "bg-jotto-tertiary/80 cursor-crosshair ring-1 ring-rose-500/30"
            : "bg-jotto-tertiary/80 cursor-pointer"
        }`}
        onMouseDown={onTimelineMouseDown}
        onTouchStart={onTimelineTouchStart}
      >
        {/* Keep segments (blue) */}
        {videoDuration != null &&
          videoDuration > 0 &&
          keepSegments.map((segment, index) => {
            const left = (segment.start / videoDuration) * 100;
            const width = ((segment.end - segment.start) / videoDuration) * 100;
            return (
              <div
                // eslint-disable-next-line react/no-array-index-key
                key={index}
                className="absolute inset-y-[4px] rounded bg-jotto-highlight/40"
                style={{ left: `${left}%`, width: `${width}%` }}
              />
            );
          })}

        {/* Cut segments (red) with drag handles */}
        {videoDuration != null &&
          videoDuration > 0 &&
          cutSegments.map((segment) => {
            const left = (segment.start / videoDuration) * 100;
            const width = ((segment.end - segment.start) / videoDuration) * 100;
            if (width <= 0) return null;
            const isSelected = segment.id === selectedCutId;
            return (
              <div
                key={segment.id}
                className={`absolute inset-y-[2px] rounded group ${
                  isSelected
                    ? "bg-rose-500/60 ring-1 ring-rose-400"
                    : "bg-rose-500/40 hover:bg-rose-500/50"
                }`}
                style={{ left: `${left}%`, width: `${width}%`, minWidth: "6px" }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setSelectedCutId(segment.id);
                }}
              >
                <span className="absolute inset-0 flex items-center justify-center text-[9px] font-semibold text-rose-200/80 pointer-events-none overflow-hidden whitespace-nowrap">
                  {(segment.end - segment.start).toFixed(1)}s
                </span>
                {/* Left edge handle */}
                <div
                  data-handle="true"
                  className="absolute left-0 top-0 bottom-0 w-4 sm:w-2 cursor-col-resize rounded-l bg-rose-400/0 hover:bg-rose-400/60 transition-colors"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSelectedCutId(segment.id);
                    startDrag(e.clientX, { type: "cut-resize", id: segment.id, edge: "start" });
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    const touch = e.touches[0];
                    if (!touch) return;
                    setSelectedCutId(segment.id);
                    startDrag(touch.clientX, { type: "cut-resize", id: segment.id, edge: "start" });
                  }}
                />
                {/* Right edge handle */}
                <div
                  data-handle="true"
                  className="absolute right-0 top-0 bottom-0 w-4 sm:w-2 cursor-col-resize rounded-r bg-rose-400/0 hover:bg-rose-400/60 transition-colors"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSelectedCutId(segment.id);
                    startDrag(e.clientX, { type: "cut-resize", id: segment.id, edge: "end" });
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    const touch = e.touches[0];
                    if (!touch) return;
                    setSelectedCutId(segment.id);
                    startDrag(touch.clientX, { type: "cut-resize", id: segment.id, edge: "end" });
                  }}
                />
              </div>
            );
          })}

        {videoDuration != null && videoDuration > 0 && (
          <>
            {/* Trim start handle */}
            <div
              data-handle="true"
              className="absolute top-0 bottom-0 w-3 sm:w-1.5 bg-jotto-highlight rounded-l cursor-col-resize hover:bg-jotto-highlight/80 transition-colors z-10"
              style={{ left: `calc(${(startTime / videoDuration) * 100}% - 6px)` }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                startDrag(e.clientX, { type: "trim", edge: "start" });
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                const touch = e.touches[0];
                if (touch) startDrag(touch.clientX, { type: "trim", edge: "start" });
              }}
            />
            {/* Trim end handle */}
            <div
              data-handle="true"
              className="absolute top-0 bottom-0 w-3 sm:w-1.5 bg-jotto-highlight rounded-r cursor-col-resize hover:bg-jotto-highlight/80 transition-colors z-10"
              style={{ left: `${(endTime / videoDuration) * 100}%` }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                startDrag(e.clientX, { type: "trim", edge: "end" });
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                const touch = e.touches[0];
                if (touch) startDrag(touch.clientX, { type: "trim", edge: "end" });
              }}
            />

            {/* Dimmed regions outside trim */}
            {startTime > 0 && (
              <div
                className="absolute inset-y-0 bg-slate-950/60 rounded-l pointer-events-none"
                style={{ left: 0, width: `${(startTime / videoDuration) * 100}%` }}
              />
            )}
            {endTime < videoDuration && (
              <div
                className="absolute inset-y-0 bg-slate-950/60 rounded-r pointer-events-none"
                style={{
                  left: `${(endTime / videoDuration) * 100}%`,
                  width: `${((videoDuration - endTime) / videoDuration) * 100}%`,
                }}
              />
            )}

            {/* Playhead */}
            <div
              className="absolute top-[-4px] bottom-[-4px] w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.4)] z-20 pointer-events-none"
              style={{
                left: `${
                  videoDuration > 0
                    ? (mapEditedToSourceTime(currentEditedTime, keepSegments) / videoDuration) * 100
                    : 0
                }%`,
              }}
            >
              <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-white rounded-sm rotate-45" />
            </div>
          </>
        )}
      </div>

      {/* Time readout */}
      {videoDuration != null && videoDuration > 0 && (
        <div className="flex justify-between text-[10px] text-slate-500 px-0.5">
          <span>{startTime.toFixed(1)}s</span>
          <span>
            {currentEditedTime.toFixed(1)}s / {editedDuration.toFixed(1)}s
          </span>
          <span>{endTime.toFixed(1)}s</span>
        </div>
      )}
    </div>
  );
}
