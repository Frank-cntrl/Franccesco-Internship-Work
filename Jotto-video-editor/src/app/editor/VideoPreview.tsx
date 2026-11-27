type VideoPreviewProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoSrc: string | null;
  watermarkUrl: string | null;
  watermarkEnabled: boolean;
  watermarkOpacity: number;
  isPlaying: boolean;
  videoDuration: number | null;
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onEnded: () => void;
  onPlayPause: () => void;
};

export function VideoPreview({
  videoRef,
  videoSrc,
  watermarkUrl,
  watermarkEnabled,
  watermarkOpacity,
  isPlaying,
  videoDuration,
  onLoadedMetadata,
  onTimeUpdate,
  onEnded,
  onPlayPause,
}: VideoPreviewProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>Preview player</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPlayPause}
            disabled={!videoSrc}
            className="inline-flex items-center rounded-full border border-jotto-tertiary bg-jotto-tertiary px-3 py-1 font-medium text-slate-100 hover:bg-jotto-tertiary/80 disabled:cursor-not-allowed disabled:border-jotto-tertiary disabled:text-slate-500"
          >
            {isPlaying ? "Pause" : "Play"}
          </button>
        </div>
      </div>

      <div className="relative flex min-h-[240px] items-center justify-center rounded-xl border border-jotto-tertiary bg-black/60 p-2">
        {videoSrc ? (
          <video
            ref={videoRef}
            src={videoSrc}
            onLoadedMetadata={onLoadedMetadata}
            onTimeUpdate={onTimeUpdate}
            onEnded={onEnded}
            className="max-h-[60vh] max-w-full rounded-lg bg-black object-contain"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-slate-400">
            <p>No video loaded.</p>
            <p className="text-xs text-slate-500">
              Use the controls on the right to upload a video file.
            </p>
          </div>
        )}

        {watermarkEnabled && watermarkUrl && videoSrc && (
          <div className="pointer-events-none absolute bottom-3 right-3 rounded bg-black/20 p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={watermarkUrl}
              alt="Watermark preview"
              className="max-h-16 max-w-[30vw] object-contain"
              style={{ opacity: watermarkOpacity }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
