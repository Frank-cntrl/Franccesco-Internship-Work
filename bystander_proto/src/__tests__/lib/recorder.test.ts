import { ChunkedRecorder } from "../../lib/recorder";

// Mock MediaRecorder
class MockMediaRecorder {
  state = "inactive";
  ondataavailable: ((e: any) => void) | null = null;
  onstop: (() => void) | null = null;
  start = jest.fn(() => {
    this.state = "recording";
  });
  stop = jest.fn(() => {
    this.state = "inactive";
    this.onstop?.();
  });
  static isTypeSupported = jest.fn(() => true);
}

(globalThis as any).MediaRecorder = MockMediaRecorder;

describe("ChunkedRecorder", () => {
  let mockStream: any;

  beforeEach(() => {
    mockStream = { getTracks: () => [{ stop: jest.fn() }] };
  });

  test("start begins recording with chunk interval", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();
    expect(recorder.isRecording()).toBe(true);
  });

  test("stop ends recording", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();
    recorder.stop();
    expect(recorder.isRecording()).toBe(false);
  });

  test("calls onChunk when data is available", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();

    // Simulate MediaRecorder producing data
    const blob = new Blob(["video-data"]);
    (recorder as any).mediaRecorder.ondataavailable({ data: blob });

    expect(onChunk).toHaveBeenCalledWith(blob, 0);
  });
});
