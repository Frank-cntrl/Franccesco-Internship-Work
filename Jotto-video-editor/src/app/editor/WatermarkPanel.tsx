type WatermarkPanelProps = {
  watermarkUrl: string | null;
  originalWatermarkUrl: string | null;
  processedWatermarkUrl: string | null;
  watermarkEnabled: boolean;
  watermarkOpacity: number;
  watermarkFile: File | null;
  isRemovingBg: boolean;
  bgRemovalProgress: string;
  onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleEnabled: () => void;
  onOpacityChange: (value: string) => void;
  onUseOriginal: () => void;
  onRemoveBackground: () => void;
};

export function WatermarkPanel({
  watermarkUrl,
  originalWatermarkUrl,
  processedWatermarkUrl,
  watermarkEnabled,
  watermarkOpacity,
  watermarkFile,
  isRemovingBg,
  bgRemovalProgress,
  onFileChange,
  onToggleEnabled,
  onOpacityChange,
  onUseOriginal,
  onRemoveBackground,
}: WatermarkPanelProps) {
  const isUsingOriginal = watermarkUrl === originalWatermarkUrl;
  const isUsingProcessed = watermarkUrl === processedWatermarkUrl;
  const hasProcessedVersion = processedWatermarkUrl != null;

  return (
    <div className="space-y-3">

      <div className="space-y-2 text-[11px]">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-300">
            Watermark image
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={onFileChange}
            disabled={isRemovingBg}
            className="block w-full text-[11px] text-slate-200 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-[11px] file:font-medium file:text-slate-950 file:hover:bg-white disabled:opacity-50"
          />
          <p className="text-[11px] text-slate-500">
            Upload an image, then optionally remove its background.
          </p>
        </div>

        {/* Background removal status */}
        {isRemovingBg && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-800/50 bg-sky-950/30 px-3 py-2">
            <svg className="h-3.5 w-3.5 animate-spin text-jotto-highlight" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span className="text-[11px] text-sky-300">{bgRemovalProgress || "Removing background..."}</span>
          </div>
        )}

        {!isRemovingBg && bgRemovalProgress && (
          <p className="text-[11px] text-amber-400">{bgRemovalProgress}</p>
        )}

        {/* Preview & controls */}
        {watermarkUrl && !isRemovingBg && (
          <div className="space-y-2 pt-1">
            {/* Side-by-side preview when we have both versions */}
            {hasProcessedVersion ? (
              <div className="flex gap-2">
                <div className="flex-1 space-y-1">
                  <span className="text-[10px] text-slate-500">Original</span>
                  <div
                    className={`flex items-center justify-center rounded-lg border p-2 min-h-[60px] transition cursor-pointer ${
                      isUsingOriginal
                        ? "border-jotto-highlight bg-jotto-primary ring-1 ring-jotto-highlight/40"
                        : "border-jotto-tertiary bg-jotto-primary hover:border-jotto-tertiary"
                    }`}
                    onClick={onUseOriginal}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={originalWatermarkUrl!}
                      alt="Original"
                      className="max-h-16 max-w-full object-contain"
                    />
                  </div>
                </div>
                <div className="flex-1 space-y-1">
                  <span className="text-[10px] text-slate-500">Background removed</span>
                  <div
                    className={`flex items-center justify-center rounded-lg border p-2 min-h-[60px] transition cursor-pointer ${
                      isUsingProcessed
                        ? "border-jotto-highlight ring-1 ring-jotto-highlight/40"
                        : "border-jotto-tertiary hover:border-jotto-tertiary"
                    }`}
                    style={{ background: "repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%) 50% / 12px 12px" }}
                    onClick={onRemoveBackground}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={processedWatermarkUrl}
                      alt="Background removed"
                      className="max-h-16 max-w-full object-contain"
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* Single preview when only original exists */
              <div className="space-y-1">
                <span className="text-[10px] text-slate-500">Preview</span>
                <div className="flex items-center justify-center rounded-lg border border-jotto-tertiary bg-jotto-primary p-2 min-h-[60px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={watermarkUrl}
                    alt="Watermark"
                    className="max-h-16 max-w-full object-contain"
                  />
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-2">
              {hasProcessedVersion ? (
                <>
                  <button
                    type="button"
                    onClick={onUseOriginal}
                    className={`rounded-full border px-3 py-1 text-[10px] font-medium transition ${
                      isUsingOriginal
                        ? "border-jotto-highlight bg-jotto-highlight/20 text-jotto-highlight"
                        : "border-jotto-tertiary bg-jotto-tertiary text-slate-300 hover:bg-jotto-tertiary"
                    }`}
                  >
                    Use original
                  </button>
                  <button
                    type="button"
                    onClick={onRemoveBackground}
                    className={`rounded-full border px-3 py-1 text-[10px] font-medium transition ${
                      isUsingProcessed
                        ? "border-jotto-highlight bg-jotto-highlight/20 text-jotto-highlight"
                        : "border-jotto-tertiary bg-jotto-tertiary text-slate-300 hover:bg-jotto-tertiary"
                    }`}
                  >
                    Use edited
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onRemoveBackground}
                  className="rounded-full border border-jotto-tertiary bg-jotto-tertiary px-3 py-1 text-[10px] font-medium text-slate-300 hover:bg-jotto-tertiary transition"
                >
                  Remove background
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleEnabled}
            disabled={!watermarkFile || isRemovingBg}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              watermarkEnabled && watermarkFile
                ? "border-jotto-highlight bg-jotto-highlight text-slate-950 hover:bg-jotto-highlight/80"
                : "border-jotto-tertiary bg-jotto-tertiary text-slate-200 hover:bg-jotto-tertiary"
            } disabled:cursor-not-allowed disabled:border-jotto-tertiary disabled:bg-jotto-tertiary disabled:text-slate-500`}
          >
            {watermarkEnabled ? "Watermark enabled" : "Enable watermark"}
          </button>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <label className="text-[11px] text-slate-400">Opacity</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={watermarkOpacity}
            onChange={(event) => onOpacityChange(event.target.value)}
            disabled={!watermarkFile}
            className="h-1 w-32 cursor-pointer accent-[#00E5FF] disabled:cursor-not-allowed"
          />
          <span className="text-[11px] text-slate-400">
            {(watermarkOpacity * 100).toFixed(0)}%
          </span>
        </div>
      </div>
    </div>
  );
}
