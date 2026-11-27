import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile, unlink, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

export const runtime = "nodejs";

type CutSegment = {
  start: number;
  end: number;
};

type RenderSettings = {
  startTime: number;
  endTime: number;
  cutSegments: CutSegment[];
};

const projectRoot = resolve(process.cwd());

async function runFfmpeg(args: string[], cwd?: string) {
  return new Promise<void>((resolvePromise, rejectPromise) => {
    const ffmpeg = spawn("ffmpeg", args, {
      cwd,
      stdio: "inherit",
    });

    ffmpeg.on("error", (error) => {
      rejectPromise(error);
    });

    ffmpeg.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        rejectPromise(
          new Error(`ffmpeg exited with non-zero code: ${code}`),
        );
      }
    });
  });
}

function computeKeepSegments(settings: RenderSettings): CutSegment[] {
  const { startTime, endTime } = settings;
  const baseStart = Math.max(0, startTime);
  const baseEnd = Math.max(baseStart, endTime);

  if (!Number.isFinite(baseStart) || !Number.isFinite(baseEnd)) {
    return [];
  }

  const sortedCuts = [...settings.cutSegments].sort(
    (a, b) => a.start - b.start,
  );

  const keep: CutSegment[] = [];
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

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const mainVideo = formData.get("video");
    if (!(mainVideo instanceof File)) {
      return NextResponse.json(
        { error: "Main video file is required." },
        { status: 400 },
      );
    }

    const intro = formData.get("introClip");
    const outro = formData.get("outroClip");
    const watermark = formData.get("watermark");

    const startTimeRaw = formData.get("startTime");
    const endTimeRaw = formData.get("endTime");
    const cutSegmentsRaw = formData.get("cutSegments");
    const resolutionRaw = formData.get("resolution");

    const startTime =
      typeof startTimeRaw === "string" ? Number(startTimeRaw) : NaN;
    const endTime =
      typeof endTimeRaw === "string" ? Number(endTimeRaw) : NaN;

    if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
      return NextResponse.json(
        { error: "startTime and endTime must be valid numbers." },
        { status: 400 },
      );
    }

    const resolution =
      typeof resolutionRaw === "string" ? resolutionRaw : "1080p";

    let width: number;
    let height: number;

    if (resolution === "720p") {
      width = 1280;
      height = 720;
    } else if (resolution === "480p") {
      width = 854;
      height = 480;
    } else {
      width = 1920;
      height = 1080;
    }

    let cutSegments: CutSegment[] = [];
    if (typeof cutSegmentsRaw === "string" && cutSegmentsRaw.length > 0) {
      try {
        const parsed = JSON.parse(cutSegmentsRaw) as CutSegment[];
        if (Array.isArray(parsed)) {
          cutSegments = parsed
            .map((segment) => ({
              start: Number(segment.start),
              end: Number(segment.end),
            }))
            .filter(
              (segment) =>
                Number.isFinite(segment.start) &&
                Number.isFinite(segment.end),
            );
        }
      } catch {
        return NextResponse.json(
          { error: "cutSegments must be valid JSON." },
          { status: 400 },
        );
      }
    }

    const settings: RenderSettings = {
      startTime,
      endTime,
      cutSegments,
    };

    const tmpRoot = join(projectRoot, "tmp");
    const jobId = `render-${Date.now()}-${Math.random()
      .toString(16)
      .slice(2)}`;
    const jobDir = join(tmpRoot, jobId);

    await mkdir(jobDir, { recursive: true });

    const saveFile = async (name: string, file: File | null) => {
      if (!file) return null;
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const filePath = join(jobDir, name);
      await writeFile(filePath, buffer);
      return filePath;
    };

    const mainPath = await saveFile("main.mp4", mainVideo);
    const introPath =
      intro instanceof File ? await saveFile("intro", intro) : null;
    const outroPath =
      outro instanceof File ? await saveFile("outro", outro) : null;
    const watermarkPath =
      watermark instanceof File
        ? await saveFile("watermark.png", watermark)
        : null;

    if (!mainPath) {
      return NextResponse.json(
        { error: "Failed to persist main video file." },
        { status: 500 },
      );
    }

    const keepSegments = computeKeepSegments(settings);

    const segmentPaths: string[] = [];

    if (keepSegments.length === 0) {
      const copyPath = join(jobDir, "segment-0.mp4");
      await runFfmpeg(
        [
          "-y",
          "-i",
          mainPath,
          "-c",
          "copy",
          copyPath,
        ],
        jobDir,
      );
      segmentPaths.push(copyPath);
    } else {
      let index = 0;
      for (const segment of keepSegments) {
        const segPath = join(jobDir, `segment-${index}.mp4`);
        await runFfmpeg(
          [
            "-y",
            "-i",
            mainPath,
            "-ss",
            segment.start.toString(),
            "-to",
            segment.end.toString(),
            "-c",
            "copy",
            segPath,
          ],
          jobDir,
        );
        segmentPaths.push(segPath);
        index += 1;
      }
    }

    const concatInputs: string[] = [];
    if (introPath) concatInputs.push(introPath);
    concatInputs.push(...segmentPaths);
    if (outroPath) concatInputs.push(outroPath);

    const concatListPath = join(jobDir, "concat-list.txt");
    const concatListContent = concatInputs
      .map((path) => `file '${path.replace(/'/g, "'\\''")}'`)
      .join("\n");
    await writeFile(concatListPath, concatListContent, "utf8");

    const concatOutputPath = join(jobDir, "concat-output.mp4");
    await runFfmpeg(
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatListPath,
        "-c",
        "copy",
        concatOutputPath,
      ],
      jobDir,
    );

    const finalOutputPath = join(jobDir, "final-video.mp4");
    const scaledInputPath = join(jobDir, "scaled-input.mp4");

    const watermarkEnabledRaw = formData.get("watermarkEnabled");
    const watermarkOpacityRaw = formData.get("watermarkOpacity");
    const watermarkXRaw = formData.get("watermarkX");
    const watermarkYRaw = formData.get("watermarkY");

    const watermarkEnabled = watermarkEnabledRaw === "true";
    const watermarkOpacity = Math.min(1, Math.max(0, Number(watermarkOpacityRaw) || 0.8));
    const watermarkX = Math.min(100, Math.max(0, Number(watermarkXRaw) || 85));
    const watermarkY = Math.min(100, Math.max(0, Number(watermarkYRaw) || 85));

    if (watermarkPath && watermarkEnabled) {
      // Scale video first, then overlay watermark so positioning matches the preview.
      // The preview shows the watermark at max-h-12 (48px) in a ~430px tall preview area,
      // which is roughly 1/9 of the video height. Scale watermark to match.
      const wmMaxH = Math.round(height / 9);
      const wmMaxW = Math.round(width / 5);

      // Position: watermarkX/Y are 0-100 percentages (center of watermark, like CSS translate(-50%,-50%))
      const overlayX = `(${width}*${watermarkX}/100 - overlay_w/2)`;
      const overlayY = `(${height}*${watermarkY}/100 - overlay_h/2)`;

      const filterComplex = [
        `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black[base]`,
        `[1:v]scale=${wmMaxW}:${wmMaxH}:force_original_aspect_ratio=decrease,format=argb,colorchannelmixer=aa=${watermarkOpacity}[wm]`,
        `[base][wm]overlay=${overlayX}:${overlayY}[out]`,
      ].join(";");

      await runFfmpeg(
        [
          "-y",
          "-i",
          concatOutputPath,
          "-i",
          watermarkPath,
          "-filter_complex",
          filterComplex,
          "-map",
          "[out]",
          "-map",
          "0:a?",
          "-c:a",
          "copy",
          finalOutputPath,
        ],
        jobDir,
      );
    } else {
      await runFfmpeg(
        [
          "-y",
          "-i",
          concatOutputPath,
          "-vf",
          `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`,
          "-c:a",
          "copy",
          finalOutputPath,
        ],
        jobDir,
      );
    }

    const fileBuffer = await readFile(finalOutputPath);

    try {
      const files = await readdir(jobDir);
      await Promise.all(
        files.map((fileName) =>
          unlink(join(jobDir, fileName)).catch(() => {}),
        ),
      );
    } catch {
      // Best-effort cleanup; ignored.
    }

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": 'attachment; filename="rendered-video.mp4"',
      },
    });
  } catch (error) {
    console.error("Render API error:", error);
    return NextResponse.json(
      { error: "Failed to render video." },
      { status: 500 },
    );
  }
}

