const API_BASE = 'https://e0re9qgumf.execute-api.us-east-1.amazonaws.com/v0';

export type CreateVideoResponse = {
  video_id: string;
  video_put_url: string;
  metadata_put_url: string;
  expires_at: string;
};

export type GetVideoResponse = {
  video_id: string;
  video_get_url: string;
  metadata_get_url: string;
  expires_at: string;
};

export type ListedVideo = {
  video_id: string;
  uploaded_at: string | null;
};

export type ListVideosResponse = {
  videos: ListedVideo[];
};

export type SharedListedVideo = ListedVideo & {
  sender_pubkey: string;
  is_self: boolean;
};

export type ListSharedVideosResponse = {
  videos: SharedListedVideo[];
};

export async function createVideo(): Promise<CreateVideoResponse> {
  const res = await fetch(`${API_BASE}/videos`, { method: 'POST' });
  if (!res.ok) throw new Error(`createVideo: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function getVideo(id: string): Promise<GetVideoResponse> {
  const res = await fetch(`${API_BASE}/videos/${id}`);
  if (!res.ok) throw new Error(`getVideo: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function listVideos(): Promise<ListVideosResponse> {
  const res = await fetch(`${API_BASE}/videos`);
  if (!res.ok) throw new Error(`listVideos: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function listVideosForPubkey(pubkeyHex: string): Promise<ListSharedVideosResponse> {
  const res = await fetch(`${API_BASE}/videos/for/${encodeURIComponent(pubkeyHex.toLowerCase())}`);
  if (!res.ok) throw new Error(`listVideosForPubkey: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Streaming upload (see docs/specs/streaming-upload.md)
// ---------------------------------------------------------------------------

export type PresignedPut = {
  put_url: string;
  expires_at: string;
};

export type PresignedGet = {
  get_url: string;
  expires_at: string;
};

export type IndexedPresignedPut = PresignedPut & { index: number };
export type IndexedPresignedGet = PresignedGet & { index: number };

export type FinalizeResponse = {
  ok: true;
  chunk_count: number;
};

export type GetVideoStreamingResponse = {
  video_id: string;
  init_get_url: string;
  metadata_get_url: string;
  chunk_count: number | null;
  finalized: boolean;
  expires_at: string;
};

/**
 * GET /videos/{id} returns a streaming-shape body if the video was uploaded
 * via the streaming flow, or a legacy-shape body otherwise. Use the
 * `is_streaming` discriminator below.
 */
export type GetVideoAnyResponse =
  | (GetVideoStreamingResponse & { is_streaming: true })
  | (GetVideoResponse & { is_streaming: false });

export async function mintInitPutUrl(videoId: string): Promise<PresignedPut> {
  const res = await fetch(`${API_BASE}/videos/${videoId}/parts/init`, { method: 'POST' });
  if (!res.ok) throw new Error(`mintInitPutUrl: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function mintMetadataPutUrl(videoId: string): Promise<PresignedPut> {
  const res = await fetch(`${API_BASE}/videos/${videoId}/parts/metadata`, { method: 'POST' });
  if (!res.ok) throw new Error(`mintMetadataPutUrl: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function mintMediaPutUrls(
  videoId: string,
  from: number,
  count: number,
): Promise<IndexedPresignedPut[]> {
  const res = await fetch(
    `${API_BASE}/videos/${videoId}/parts/media?from=${from}&count=${count}`,
    { method: 'POST' },
  );
  if (!res.ok) throw new Error(`mintMediaPutUrls: HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { urls: IndexedPresignedPut[] };
  return body.urls;
}

export async function mintMediaGetUrls(
  videoId: string,
  from: number,
  count: number,
): Promise<IndexedPresignedGet[]> {
  const res = await fetch(
    `${API_BASE}/videos/${videoId}/chunks-get?from=${from}&count=${count}`,
    { method: 'POST' },
  );
  if (!res.ok) throw new Error(`mintMediaGetUrls: HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { urls: IndexedPresignedGet[] };
  return body.urls;
}

export async function finalizeVideo(
  videoId: string,
  chunkCount: number,
): Promise<FinalizeResponse> {
  const res = await fetch(`${API_BASE}/videos/${videoId}/finalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chunk_count: chunkCount }),
  });
  if (!res.ok) throw new Error(`finalizeVideo: HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

/**
 * Discriminating fetch for GET /videos/{id} that handles both the legacy
 * single-file shape and the new streaming shape.
 */
export async function getVideoAny(videoId: string): Promise<GetVideoAnyResponse> {
  const res = await fetch(`${API_BASE}/videos/${videoId}`);
  if (!res.ok) throw new Error(`getVideoAny: HTTP ${res.status}: ${await res.text()}`);
  const body = await res.json();
  if (typeof body.init_get_url === 'string') {
    return { ...(body as GetVideoStreamingResponse), is_streaming: true };
  }
  return { ...(body as GetVideoResponse), is_streaming: false };
}

export const apiBase = API_BASE;
