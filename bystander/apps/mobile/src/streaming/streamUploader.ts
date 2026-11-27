/**
 * Per-segment streaming uploader. Subscribes to SegmentReady events from
 * the native recorder, encrypts each segment with the recording's CEK, and
 * PUTs each one to S3 via a presigned URL. Maintains a buffer of pre-minted
 * URLs so chunk uploads don't serialize on URL minting.
 *
 * See docs/specs/streaming-upload.md for the contract.
 */

import {
  encryptSegmentWithKey,
  generateContentKey,
  uploadFile,
  tempPath,
  deleteFile,
  writeTextFile,
} from '../crypto/cryptoCore';
import {
  createVideo,
  finalizeVideo,
  mintInitPutUrl,
  mintMediaPutUrls,
  mintMetadataPutUrl,
  type IndexedPresignedPut,
} from '../api/witnessApi';
import { subscribeSegmentReady, type SegmentEvent } from './segmentedRecorder';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SegmentStatus = 'pending' | 'encrypting' | 'uploading' | 'done' | 'failed';

export type SegmentState = {
  type: 'init' | 'media';
  index: number; // -1 for init
  status: SegmentStatus;
  bytesPlaintext?: number;
  bytesCiphertext?: number;
  attempts: number;
  error?: string;
};

export type UploaderState = {
  videoId: string | null;
  recordingId: string | null;
  segments: SegmentState[];
  finalized: boolean;
  finalizing: boolean;
  finalizeError?: string;
  startedAt: number;
};

export type UploaderListener = (state: UploaderState) => void;

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

const MAX_CONCURRENT_UPLOADS = 3;
const URL_BATCH_SIZE = 10;
const URL_BUFFER_REFILL_THRESHOLD = 5;
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 500;

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

type EncryptedSegment = {
  type: 'init' | 'media';
  index: number; // -1 for init
  cipherPath: string;
  bytesPlaintext: number;
  bytesCiphertext: number;
};

export class StreamUploader {
  private readonly listeners = new Set<UploaderListener>();
  private state: UploaderState = {
    videoId: null,
    recordingId: null,
    segments: [],
    finalized: false,
    finalizing: false,
    startedAt: 0,
  };

  private cek: string | null = null;
  private subscription: (() => void) | null = null;
  private urlBuffer: IndexedPresignedPut[] = [];
  private urlBufferNextIndex = 0;
  private urlBufferRefilling = false;
  private inFlight = 0;
  private encryptQueue: SegmentEvent[] = [];
  private uploadQueue: EncryptedSegment[] = [];
  private encryptingNow = false;
  private stopRequested = false;

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  getState(): UploaderState {
    return this.state;
  }

  subscribe(listener: UploaderListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Initialize a new streaming upload. Subscribes to segment events FIRST so
   * any segments emitted while the network handshake (createVideo + metadata
   * PUT + URL mint) is in flight queue up safely. The encrypt queue won't
   * actually drain until videoId and cek are both set, so early segments
   * just wait their turn.
   *
   * The uploader assumes it's the sole consumer of `SegmentReady` events
   * during its lifetime (i.e. one recorder, one uploader at a time).
   */
  async start(): Promise<{ videoId: string }> {
    if (this.state.videoId || this.subscription) {
      throw new Error('uploader already started');
    }

    // Phase 0: subscribe right now. Segments queue up; processing waits for
    // videoId + cek (see drainEncryptQueue gate).
    this.subscription = subscribeSegmentReady((e) => {
      this.state.segments.push({
        type: e.segmentType,
        index: e.index,
        status: 'pending',
        attempts: 0,
      });
      this.encryptQueue.push(e);
      this.emit();
      void this.drainEncryptQueue();
    });

    try {
      this.cek = await generateContentKey();
      const created = await createVideo();
      const videoId = created.video_id;

      // Metadata first — keeps the upload decryptable even if recording is
      // interrupted. Recipients are currently empty + a `_dev_cek` sidecar
      // is included so the demo flow can decrypt without recipient wrapping.
      // Production must replace this with real per-recipient wrapping.
      const metaPut = await mintMetadataPutUrl(videoId);
      const metaPath = await tempPath('.metadata.json');
      try {
        const metadataDoc = {
          version: 1,
          video_id: videoId,
          sender_pubkey: '',
          aes_chunk_size: 0,
          recipients: [],
          _dev_cek: this.cek,
        };
        await writeTextFile(metaPath, JSON.stringify(metadataDoc));
        const r = await uploadFile(metaPath, metaPut.put_url, 'application/json');
        if (r.statusCode !== 200) {
          throw new Error(`metadata PUT failed: HTTP ${r.statusCode}`);
        }
      } finally {
        await deleteFile(metaPath).catch(() => {});
      }

      await this.refillUrlBuffer(videoId);

      this.state.videoId = videoId;
      this.state.startedAt = Date.now();
      this.emit();

      // Anything that arrived during the handshake is now ready to process.
      void this.drainEncryptQueue();

      return { videoId };
    } catch (e) {
      this.cleanupSubscription();
      throw e;
    }
  }

  /**
   * Called when the user hits Stop. The recorder will emit any final segments
   * shortly after; this method waits for the queue to drain, then calls
   * finalize.
   */
  async stop(): Promise<void> {
    this.stopRequested = true;
    // Wait for in-flight encrypts and uploads to drain.
    while (
      this.encryptingNow ||
      this.encryptQueue.length > 0 ||
      this.uploadQueue.length > 0 ||
      this.inFlight > 0
    ) {
      await sleep(100);
    }
    this.cleanupSubscription();

    if (!this.state.videoId) return;

    // Compute chunk_count = highest media-segment index + 1, or 0 if none.
    const mediaIndices = this.state.segments
      .filter((s) => s.type === 'media' && s.status === 'done')
      .map((s) => s.index);
    const chunkCount = mediaIndices.length === 0 ? 0 : Math.max(...mediaIndices) + 1;

    this.state.finalizing = true;
    this.emit();
    try {
      await finalizeVideo(this.state.videoId, chunkCount);
      this.state.finalized = true;
    } catch (e: any) {
      this.state.finalizeError = e?.message ?? String(e);
    } finally {
      this.state.finalizing = false;
      this.emit();
    }
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private cleanupSubscription() {
    if (this.subscription) {
      this.subscription();
      this.subscription = null;
    }
  }

  private emit() {
    // Snapshot a shallow copy so React-style consumers see a new reference.
    const snap: UploaderState = {
      ...this.state,
      segments: this.state.segments.slice(),
    };
    this.state = snap;
    for (const l of this.listeners) l(snap);
  }

  private updateSegment(
    type: 'init' | 'media',
    index: number,
    patch: Partial<SegmentState>,
  ) {
    const seg = this.state.segments.find(
      (s) => s.type === type && s.index === index,
    );
    if (!seg) return;
    Object.assign(seg, patch);
    this.emit();
  }

  private async drainEncryptQueue() {
    // Wait for uploader to be ready — segments arriving during the createVideo
    // / metadata-PUT handshake queue up here until videoId + cek are set.
    if (!this.state.videoId || !this.cek) return;
    if (this.encryptingNow) return;
    this.encryptingNow = true;
    try {
      while (this.encryptQueue.length > 0) {
        const ev = this.encryptQueue.shift()!;
        await this.encryptOne(ev);
      }
    } finally {
      this.encryptingNow = false;
    }
  }

  private async encryptOne(ev: SegmentEvent): Promise<void> {
    if (!this.cek) {
      this.updateSegment(ev.segmentType, ev.index, {
        status: 'failed',
        error: 'no CEK',
      });
      return;
    }
    this.updateSegment(ev.segmentType, ev.index, { status: 'encrypting' });
    try {
      const cipherPath = await tempPath(
        ev.segmentType === 'init' ? '.init.enc' : `.chunk_${ev.index}.enc`,
      );
      const r = await encryptSegmentWithKey({
        plaintextPath: ev.path,
        ciphertextPath: cipherPath,
        keyB64: this.cek,
        segmentIndex: ev.segmentType === 'init' ? 0xffffffff : ev.index,
        isInit: ev.segmentType === 'init',
      });
      this.updateSegment(ev.segmentType, ev.index, {
        bytesPlaintext: r.bytesPlaintext,
        bytesCiphertext: r.bytesCiphertext,
      });
      this.uploadQueue.push({
        type: ev.segmentType,
        index: ev.index,
        cipherPath,
        bytesPlaintext: r.bytesPlaintext,
        bytesCiphertext: r.bytesCiphertext,
      });
      void this.pumpUploads();
    } catch (e: any) {
      this.updateSegment(ev.segmentType, ev.index, {
        status: 'failed',
        error: e?.message ?? String(e),
      });
    }
  }

  private async pumpUploads() {
    while (this.inFlight < MAX_CONCURRENT_UPLOADS && this.uploadQueue.length > 0) {
      const seg = this.uploadQueue.shift()!;
      this.inFlight += 1;
      void this.uploadOne(seg).finally(() => {
        this.inFlight -= 1;
        if (this.uploadQueue.length > 0) void this.pumpUploads();
      });
    }
  }

  private async uploadOne(seg: EncryptedSegment): Promise<void> {
    const videoId = this.state.videoId!;
    this.updateSegment(seg.type, seg.index, { status: 'uploading' });

    let lastErr: any = null;
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
      this.updateSegment(seg.type, seg.index, { attempts: attempt });
      try {
        const url = await this.urlForSegment(videoId, seg);
        const res = await uploadFile(seg.cipherPath, url, 'application/octet-stream');
        if (res.statusCode !== 200) {
          throw new Error(`HTTP ${res.statusCode}: ${res.body.slice(0, 160)}`);
        }
        this.updateSegment(seg.type, seg.index, { status: 'done' });
        await deleteFile(seg.cipherPath).catch(() => {});
        return;
      } catch (e: any) {
        lastErr = e;
        if (attempt < MAX_RETRY_ATTEMPTS) {
          await sleep(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
        }
      }
    }
    this.updateSegment(seg.type, seg.index, {
      status: 'failed',
      error: lastErr?.message ?? String(lastErr),
    });
    await deleteFile(seg.cipherPath).catch(() => {});
  }

  private async urlForSegment(videoId: string, seg: EncryptedSegment): Promise<string> {
    if (seg.type === 'init') {
      const r = await mintInitPutUrl(videoId);
      return r.put_url;
    }
    return this.popMediaUrl(videoId, seg.index);
  }

  private async popMediaUrl(videoId: string, wantIndex: number): Promise<string> {
    // Keep buffer well-fed. Drop any URLs whose index < wantIndex (stale because
    // an earlier index already used and consumed; shouldn't happen in normal
    // sequential flow, but defensive).
    while (true) {
      const head = this.urlBuffer[0];
      if (head === undefined || head.index >= wantIndex) break;
      this.urlBuffer.shift();
    }
    if (
      this.urlBuffer.length <= URL_BUFFER_REFILL_THRESHOLD &&
      !this.urlBufferRefilling
    ) {
      void this.refillUrlBuffer(videoId);
    }
    const head = this.urlBuffer[0];
    if (head === undefined || head.index !== wantIndex) {
      // Buffer doesn't have the URL we need. Mint exactly that index.
      const oneoff = await mintMediaPutUrls(videoId, wantIndex, 1);
      const first = oneoff[0];
      if (!first) throw new Error('mintMediaPutUrls returned no URLs');
      return first.put_url;
    }
    this.urlBuffer.shift();
    return head.put_url;
  }

  private async refillUrlBuffer(videoId: string): Promise<void> {
    if (this.urlBufferRefilling) return;
    this.urlBufferRefilling = true;
    try {
      const tail = this.urlBuffer[this.urlBuffer.length - 1];
      const startIndex = tail !== undefined ? tail.index + 1 : this.urlBufferNextIndex;
      const minted = await mintMediaPutUrls(videoId, startIndex, URL_BATCH_SIZE);
      this.urlBuffer.push(...minted);
      this.urlBufferNextIndex = startIndex + URL_BATCH_SIZE;
    } catch {
      // Refill failures aren't fatal; popMediaUrl will fall back to a single
      // mint per segment if the buffer stays empty.
    } finally {
      this.urlBufferRefilling = false;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
