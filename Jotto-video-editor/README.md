# Jotto Video Editor

A browser-based video editor built with Next.js 16, React 19, TypeScript, and Tailwind CSS v4. Provides in-browser preview with trim, cut, watermark, and intro/outro support, with server-side FFmpeg rendering via a Next.js API route.

## Quick Start

```bash
npm install
npm run dev
# Open http://localhost:3000 -> click "Open editor"
```

Requires `ffmpeg` on `PATH` for the render/export API.

## Tech Stack

- **Next.js 16.1.6** (App Router, Turbopack)
- **React 19.2.3** with React Compiler (`babel-plugin-react-compiler`)
- **TypeScript 5**
- **Tailwind CSS v4** (PostCSS plugin)
- **`@imgly/background-removal`** — client-side ONNX model for watermark background removal

## Project Structure

```
src/
  app/
    page.tsx                    # Landing page with "Open editor" link
    layout.tsx                  # Root layout (Geist font, global CSS)
    globals.css                 # Tailwind imports
    editor/
      page.tsx                  # Main editor orchestrator (969 lines)
      types.ts                  # Shared TypeScript types
      use-history.ts            # Memento-based undo/redo hook
      timeline-utils.ts         # Pure functions for timeline math
      Timeline.tsx              # Timeline bar component
      VideoPreview.tsx          # Video player component (unused in current layout, kept for flexibility)
      WatermarkPanel.tsx        # Watermark upload/bg-removal panel
      CutSegmentsList.tsx       # Sidebar cut segments list
    api/
      render/
        route.ts                # Server-side FFmpeg render endpoint
```

## File-by-File Breakdown

### `src/app/editor/types.ts` (38 lines)

All shared TypeScript types:

| Type | Fields | Purpose |
|---|---|---|
| `CutSegment` | `id`, `start`, `end` | A section of video to remove |
| `EditorState` | `videoFile`, `startTime`, `endTime`, `cutSegments`, `introClip`, `outroClip`, `watermarkFile`, `watermarkEnabled`, `watermarkOpacity`, `resolution` | Full editor state (held in React state via `useHistory`) |
| `EditorMemento` | Same as EditorState minus File fields | Serializable snapshot for undo/redo |
| `TimeSegment` | `start`, `end` | A kept (non-cut) time range |
| `DragAction` | Discriminated union: `"scrub"`, `"cut-create"`, `"cut-resize"`, `"trim"` | Identifies what a drag operation does |

### `src/app/editor/use-history.ts` (82 lines)

Custom hook implementing the **Memento pattern** for undo/redo.

| Export | Description |
|---|---|
| `useHistory(initialState)` | Returns `{ state, setState, pushSnapshot, undo, redo, canUndo, canRedo }` |

Key implementation details:
- Uses a `stateRef` so `pushSnapshot`/`undo`/`redo` always read the latest state (avoids stale closures from `useCallback`)
- `mementosEqual()` deduplicates — won't push if top of stack is identical to current state
- Max 100 undo entries
- Only captures serializable fields (no `File` objects) — files are preserved on the live state
- `pushSnapshot()` is called **only** before discrete edits: cut create, cut resize, cut delete, clear all cuts, resolution change, watermark toggle. **Not** called for: scrubbing, trim slider changes, trim handle drags

### `src/app/editor/timeline-utils.ts` (77 lines)

Pure functions with no React dependency. Used by both the client editor and conceptually mirrored in the server render route.

| Function | Signature | Purpose |
|---|---|---|
| `buildKeepSegmentsForTimeline` | `(startTime, endTime, cutSegments, videoDuration) => TimeSegment[]` | Given trim bounds and cut segments, returns the array of time ranges to **keep** (inverse of cuts). Sorts cuts, walks left-to-right, builds gaps. |
| `mapEditedToSourceTime` | `(editedTime, keepSegments) => number` | Maps a position in the "edited" (cuts-removed) timeline back to the source video's timestamp. Used for seeking — the playhead shows edited time, but `video.currentTime` needs source time. |
| `mapSourceToEditedTime` | `(sourceTime, keepSegments) => number` | Inverse of above. Maps `video.currentTime` back to where the playhead should be in edited time. |

### `src/app/editor/Timeline.tsx` (262 lines)

The interactive timeline bar. Renders inside the bottom strip of the editor.

**Visual layers** (all absolutely positioned inside a `relative h-10` container):
1. **Keep segments** — blue bars (`bg-sky-500/40`) showing kept regions
2. **Cut segments** — red bars (`bg-rose-500/40`) with left/right edge drag handles (`w-2 cursor-col-resize`). Selected cut gets a ring highlight.
3. **Trim handles** — two sky-colored bars at the start/end trim positions, draggable
4. **Dimmed regions** — dark overlay outside the trim range
5. **Playhead** — white vertical line with diamond indicator at top, positioned via `mapEditedToSourceTime`
6. **Time readout** — below the bar: start time, current/total edited time, end time

**Props it receives**: `timelineRef`, `videoDuration`, `timelineMode` ("scrub"/"cut"), `keepSegments`, `cutSegments`, `selectedCutId`, `startTime`, `endTime`, `currentEditedTime`, `editedDuration`, `startDrag`, `onTimelineMouseDown`, `onTimelineTouchStart`

**Mode toggle**: Scrub mode (click/drag seeks) vs Cut mode (click/drag creates a new cut segment)

### `src/app/editor/VideoPreview.tsx` (77 lines)

Standalone video preview component. Currently **not used** in the main layout (video is inlined in `page.tsx` for the compact centered layout), but kept for potential reuse or alternative layouts.

Shows: `<video>` tag, watermark overlay (bottom-right), play/pause button.

### `src/app/editor/WatermarkPanel.tsx` (204 lines)

Watermark management UI, rendered inside the sidebar "Watermark" tab.

**Flow**:
1. User uploads an image -> shown as "Preview" with original
2. User clicks "Remove background" -> runs `@imgly/background-removal` client-side ONNX model
3. After processing, shows **side-by-side** original vs bg-removed, both clickable
4. "Use original" / "Use edited" toggle buttons (highlighted with sky ring when active)
5. Spinner + progress text during processing
6. "Enable watermark" toggle + opacity slider

**Props**: `watermarkUrl`, `originalWatermarkUrl`, `processedWatermarkUrl`, `watermarkEnabled`, `watermarkOpacity`, `watermarkFile`, `isRemovingBg`, `bgRemovalProgress`, + callbacks for file change, toggle, opacity, restore, remove bg

### `src/app/editor/CutSegmentsList.tsx` (85 lines)

Sidebar list of cut segments, rendered in the "Cuts" tab.

- Each cut shows: index, time range (mono font), duration, delete button
- Click a cut to select it (highlights on timeline) and seek to its start
- "Clear all cuts" at the bottom
- Empty state text guides user to switch to Cut mode on the timeline

### `src/app/editor/page.tsx` (969 lines)

The main orchestrator. This is the `"use client"` page component at `/editor`.

**Layout** (compact centered card, no page scroll):
```
+--------------------------------------------------+
| Top bar: "Jotto Editor" | duration | undo redo | Export |
+--------------------------------------------------+
|                              |  Sidebar tabs:     |
|    Video preview             |  [Media|Cuts|      |
|    (flex-1, min-h-0)         |   Watermark|Export] |
|                              |                    |
|    Play/pause overlay btn    |  Tab content       |
|                              |  (overflow-y-auto) |
+------------------------------+                    |
| Timeline strip (shrink-0)    |                    |
+--------------------------------------------------+
```

Card: `h-[min(88vh,780px)]`, `max-w-[1200px]`, centered with `rounded-2xl` + shadow.

**State management**:
- `editorState` via `useHistory` — holds all editing parameters
- Local state: `videoSrc`, `objectUrl`, `introUrl`, `outroUrl`, `watermarkUrl`, `originalWatermarkUrl`, `processedWatermarkUrl`, `videoDuration`, `isRendering`, `renderedUrl`, `currentEditedTime`, `isPlaying`, `isRemovingBg`, `bgRemovalProgress`, `timelineMode`, `selectedCutId`, `sidebarTab`
- Refs: `videoRef`, `timelineRef`, `dragAction`, `wasPlayingBeforeDrag`, `rafId`, `playbackRafId`, `originalWatermarkFile`, `processedWatermarkFile`, `keepSegmentsRef`, `editedDurationRef`, `urlsRef`

**Key systems**:

1. **Unified drag system**: All drag interactions (scrub, cut-create, cut-resize, trim) go through `startDrag(clientX, action)` -> document-level `mousemove`/`touchmove` listeners -> `handleDragMove(clientX)` switch on `action.type` -> `stopDrag()`. Uses `requestAnimationFrame` gating to throttle.

2. **Playback gap-skipping**: A `requestAnimationFrame` loop (`skipCutGaps`) runs at ~60fps while playing. Reads `keepSegmentsRef.current` (not a stale closure) to detect if `video.currentTime` is inside a cut gap and instantly jumps to the next keep segment. The `handleTimeUpdate` event only updates the edited time display when **not** playing (for scrub/seek).

3. **Blob URL lifecycle**: URLs are revoked explicitly in handlers when replaced (not in useEffect deps). A single unmount-only cleanup effect revokes all remaining URLs via `urlsRef`.

4. **Background removal**: `processBackgroundRemoval()` runs `@imgly/background-removal` with progress callback. Results cached in `processedWatermarkFile` ref + `processedWatermarkUrl` state — switching back to "Use edited" reuses the cached version without re-running the model.

**Sidebar tabs**:
- **Media**: Upload main video, intro clip, outro clip. Trim range number inputs (start/end seconds).
- **Cuts**: `CutSegmentsList` component
- **Watermark**: `WatermarkPanel` component
- **Export**: Resolution picker (1080p/720p/480p), "Render & Export" button, download link after render

### `src/app/api/render/route.ts` (340 lines)

Server-side `POST /api/render` endpoint. Receives `FormData`:

| Field | Type | Required |
|---|---|---|
| `video` | File | Yes |
| `introClip` | File | No |
| `outroClip` | File | No |
| `watermark` | File | No |
| `startTime` | string (number) | Yes |
| `endTime` | string (number) | Yes |
| `cutSegments` | JSON string | No |
| `resolution` | `"1080p"` / `"720p"` / `"480p"` | No (default 1080p) |

**Pipeline**:
1. Parse form data, validate inputs
2. Save files to `tmp/render-{jobId}/`
3. `computeKeepSegments()` — same algorithm as client-side `buildKeepSegmentsForTimeline`
4. FFmpeg: extract each keep segment as `segment-N.mp4` (`-ss`/`-to`, `-c copy`)
5. FFmpeg: concat intro + segments + outro via concat demuxer
6. FFmpeg: overlay watermark if present (`overlay=W-w-10:H-h-10`)
7. FFmpeg: scale to target resolution with padding
8. Read final file, return as `video/mp4` blob, best-effort cleanup

**Requires `ffmpeg` on PATH.**

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y` | Redo |
| `Delete` / `Backspace` | Delete selected cut segment |

## Architecture Decisions

- **No external state library** — all state lives in React hooks. `useHistory` provides undo/redo via the Memento pattern without Redux/Zustand.
- **Unified drag system** — a single `DragAction` discriminated union + document-level listeners handles 4 different drag operations. This avoids duplicate listener code and ensures drags work even when the cursor leaves the timeline element.
- **rAF for gap-skipping** — `timeupdate` fires ~4x/second which caused visible freezing at cut boundaries. A `requestAnimationFrame` loop during playback checks at ~60fps for instant skipping. Uses refs (not closure state) so the loop always sees current `keepSegments`.
- **Blob URL refs** — original and processed watermark `File` objects stored in refs to avoid `fetch()` on blob URLs (which can fail). Switching between original/edited is instant.
- **Client-side bg removal** — `@imgly/background-removal` runs an ONNX model entirely in the browser. No server round-trip needed. Results are cached so toggling doesn't re-process.

## Git Branches

| Branch | Description |
|---|---|
| `main` | Initial project setup |
| `feat/interactive-timeline-undo` | Interactive timeline cutting, improved scrubbing, undo/redo, bg removal |
| `feat/component-split-watermark` | Split monolith into components, watermark UX fixes, blob URL fixes |
| `feat/playback-undo-fixes` | rAF gap-skipping, undo scoping fixes |
| `feat/ui-redesign` | Compact centered layout with tabbed sidebar |

## Known Limitations / TODOs

- `VideoPreview.tsx` is not currently used (video is inlined in `page.tsx` for the compact layout) — could be removed or re-integrated
- The render API does a full re-encode for watermark overlay; could be optimized
- No audio waveform visualization on the timeline
- No drag-and-drop for file uploads
- No progress indicator for server-side rendering
- The "Structure" info panel from the old layout was removed in the UI redesign
- Intro/outro clips are not previewed in the browser (only sent to the render API)
