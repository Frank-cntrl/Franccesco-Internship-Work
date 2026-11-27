export class ChunkStreamer {
  private ws: WebSocket;
  private queue: ArrayBuffer[] = [];
  private connected = false;

  constructor(url: string) {
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.connected = true;
      this.flushQueue();
    };

    this.ws.onclose = () => {
      this.connected = false;
    };

    this.ws.onerror = () => {
      this.connected = false;
    };
  }

  sendChunk(payload: ArrayBuffer): void {
    if (this.connected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    } else {
      this.queue.push(payload);
    }
  }

  private flushQueue(): void {
    while (this.queue.length > 0 && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(this.queue.shift()!);
    }
  }

  close(): void {
    this.ws.close();
  }
}
