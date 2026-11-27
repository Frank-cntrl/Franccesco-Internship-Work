import { useCallback, useRef, useState } from "react";
import type { EditorState, EditorMemento } from "./types";

function captureMemento(state: EditorState): EditorMemento {
  return {
    startTime: state.startTime,
    endTime: state.endTime,
    cutSegments: state.cutSegments.map((s) => ({ ...s })),
    watermarkEnabled: state.watermarkEnabled,
    watermarkOpacity: state.watermarkOpacity,
    watermarkX: state.watermarkX,
    watermarkY: state.watermarkY,
    resolution: state.resolution,
  };
}

function applyMemento(state: EditorState, memento: EditorMemento): EditorState {
  return {
    ...state,
    startTime: memento.startTime,
    endTime: memento.endTime,
    cutSegments: memento.cutSegments.map((s) => ({ ...s })),
    watermarkEnabled: memento.watermarkEnabled,
    watermarkOpacity: memento.watermarkOpacity,
    watermarkX: memento.watermarkX,
    watermarkY: memento.watermarkY,
    resolution: memento.resolution,
  };
}

function mementosEqual(a: EditorMemento, b: EditorMemento): boolean {
  if (a.watermarkEnabled !== b.watermarkEnabled) return false;
  if (a.watermarkOpacity !== b.watermarkOpacity) return false;
  if (a.watermarkX !== b.watermarkX) return false;
  if (a.watermarkY !== b.watermarkY) return false;
  if (a.resolution !== b.resolution) return false;
  if (a.startTime !== b.startTime) return false;
  if (a.endTime !== b.endTime) return false;
  if (a.cutSegments.length !== b.cutSegments.length) return false;
  for (let i = 0; i < a.cutSegments.length; i++) {
    if (a.cutSegments[i].id !== b.cutSegments[i].id) return false;
    if (a.cutSegments[i].start !== b.cutSegments[i].start) return false;
    if (a.cutSegments[i].end !== b.cutSegments[i].end) return false;
  }
  return true;
}

const MAX_HISTORY = 100;

export function useHistory(initialState: EditorState) {
  const [state, setState] = useState(initialState);
  const undoStack = useRef<EditorMemento[]>([]);
  const redoStack = useRef<EditorMemento[]>([]);
  // Use a ref so pushSnapshot always reads the latest state, not a stale closure
  const stateRef = useRef(state);
  stateRef.current = state;

  const pushSnapshot = useCallback(() => {
    const memento = captureMemento(stateRef.current);
    // Skip duplicate: don't push if top of stack is identical
    const top = undoStack.current[undoStack.current.length - 1];
    if (top && mementosEqual(top, memento)) return;
    undoStack.current.push(memento);
    if (undoStack.current.length > MAX_HISTORY) {
      undoStack.current.shift();
    }
    redoStack.current = [];
  }, []);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(captureMemento(stateRef.current));
    setState((s) => applyMemento(s, prev));
  }, []);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(captureMemento(stateRef.current));
    setState((s) => applyMemento(s, next));
  }, []);

  const canUndo = undoStack.current.length > 0;
  const canRedo = redoStack.current.length > 0;

  return { state, setState, pushSnapshot, undo, redo, canUndo, canRedo };
}
