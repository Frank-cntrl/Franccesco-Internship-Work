import { ChunkStreamer } from "../../lib/stream";

// Mock WebSocket
class MockWebSocket {
  readyState = 1; // OPEN
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onmessage: ((e: any) => void) | null = null;
  send = jest.fn();
  close = jest.fn();
  static OPEN = 1;
  static CLOSED = 3;
}

(globalThis as any).WebSocket = MockWebSocket;

describe("ChunkStreamer", () => {
  test("sends data over WebSocket when connected", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    // Simulate open
    (streamer as any).ws.onopen?.();

    streamer.sendChunk(new ArrayBuffer(100));
    expect((streamer as any).ws.send).toHaveBeenCalled();
  });

  test("queues chunks when WebSocket is not connected", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    (streamer as any).ws.readyState = 0; // CONNECTING

    streamer.sendChunk(new ArrayBuffer(100));
    expect((streamer as any).queue).toHaveLength(1);
    expect((streamer as any).ws.send).not.toHaveBeenCalled();
  });

  test("flushes queue when connection opens", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    (streamer as any).ws.readyState = 0;

    streamer.sendChunk(new ArrayBuffer(50));
    streamer.sendChunk(new ArrayBuffer(60));

    // Simulate connection open
    (streamer as any).ws.readyState = 1;
    (streamer as any).ws.onopen?.();

    expect((streamer as any).ws.send).toHaveBeenCalledTimes(2);
    expect((streamer as any).queue).toHaveLength(0);
  });
});
