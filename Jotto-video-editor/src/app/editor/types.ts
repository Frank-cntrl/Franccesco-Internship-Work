export type CutSegment = {
  id: string;
  start: number;
  end: number;
};

export type EditorState = {
  videoFile: File | null;
  startTime: number;
  endTime: number;
  cutSegments: CutSegment[];
  introClip: File | null;
  outroClip: File | null;
  watermarkFile: File | null;
  watermarkEnabled: boolean;
  watermarkOpacity: number;
  watermarkX: number; // 0-100, percentage from left
  watermarkY: number; // 0-100, percentage from top
  resolution: "1080p" | "720p" | "480p";
};

export type EditorMemento = {
  startTime: number;
  endTime: number;
  cutSegments: CutSegment[];
  watermarkEnabled: boolean;
  watermarkOpacity: number;
  watermarkX: number;
  watermarkY: number;
  resolution: "1080p" | "720p" | "480p";
};

export type TimeSegment = {
  start: number;
  end: number;
};

export type DragAction =
  | { type: "scrub" }
  | { type: "cut-create"; id: string; anchorTime: number }
  | { type: "cut-resize"; id: string; edge: "start" | "end" }
  | { type: "trim"; edge: "start" | "end" };
