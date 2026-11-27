export class ChunkedRecorder {
  private mediaRecorder: MediaRecorder;
  private chunkIndex = 0;
  private recording = false;
  private onChunk: (blob: Blob, index: number) => void;

  constructor(stream: MediaStream, onChunk: (blob: Blob, index: number) => void) {
    this.onChunk = onChunk;
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    this.mediaRecorder = new MediaRecorder(stream, { mimeType });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.onChunk(event.data, this.chunkIndex);
        this.chunkIndex++;
      }
    };
  }

  start(chunkIntervalMs = 5000): void {
    this.chunkIndex = 0;
    this.recording = true;
    this.mediaRecorder.start(chunkIntervalMs);
  }

  stop(): void {
    this.recording = false;
    if (this.mediaRecorder.state !== "inactive") {
      this.mediaRecorder.stop();
    }
  }

  isRecording(): boolean {
    return this.recording;
  }
}
