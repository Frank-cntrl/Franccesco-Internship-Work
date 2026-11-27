import type { CutSegment, TimeSegment } from "./types";

export function buildKeepSegmentsForTimeline(
  startTime: number,
  endTime: number,
  cutSegments: CutSegment[],
  videoDuration: number | null,
): TimeSegment[] {
  if (videoDuration == null || videoDuration <= 0) return [];

  const baseStart = Math.max(0, Math.min(startTime, videoDuration));
  const baseEnd = Math.max(baseStart, Math.min(endTime, videoDuration));

  const sortedCuts = [...cutSegments].sort((a, b) => a.start - b.start);
  
  const keep: TimeSegment[] = [];
  let current = baseStart;

  for (const cut of sortedCuts) {
    const cutStart = Math.max(cut.start, baseStart);
    const cutEnd = Math.min(cut.end, baseEnd);

    if (cutEnd <= cutStart) continue;
    if (cutStart > current) {
      keep.push({ start: current, end: cutStart });
    }
    current = Math.max(current, cutEnd);
  }

  if (current < baseEnd) {
    keep.push({ start: current, end: baseEnd });
  }

  return keep;
}

export function mapEditedToSourceTime(
  editedTime: number,
  keepSegments: TimeSegment[],
): number {
  if (keepSegments.length === 0) return editedTime;

  let accumulated = 0;

  for (const segment of keepSegments) {
    const duration = segment.end - segment.start;
    if (editedTime <= accumulated + duration) {
      const offset = editedTime - accumulated;
      return segment.start + Math.max(0, offset);
    }
    accumulated += duration;
  }

  const last = keepSegments[keepSegments.length - 1];
  return last.end;
}

export function mapSourceToEditedTime(
  sourceTime: number,
  keepSegments: TimeSegment[],
): number {
  if (keepSegments.length === 0) return sourceTime;

  let accumulated = 0;

  for (const segment of keepSegments) {
    if (sourceTime < segment.start) {
      return accumulated;
    }
    if (sourceTime <= segment.end) {
      return accumulated + (sourceTime - segment.start);
    }
    accumulated += segment.end - segment.start;
  }

  return accumulated;
}
