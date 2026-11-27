import { NativeModules, NativeEventEmitter } from 'react-native';

const { SegmentedRecorderBridge } = NativeModules as {
  SegmentedRecorderBridge: {
    configure(): Promise<null>;
    teardown(): Promise<null>;
    startRecording(segmentIntervalSeconds: number): Promise<{ recordingId: string }>;
    stopRecording(): Promise<null>;
  };
};

const emitter = new NativeEventEmitter(SegmentedRecorderBridge as unknown as any);

export type SegmentEvent = {
  recordingId: string;
  segmentType: 'init' | 'media';
  index: number; // -1 for init segments
  path: string;
  bytes: number;
};

export async function configure(): Promise<void> {
  await SegmentedRecorderBridge.configure();
}

export async function teardown(): Promise<void> {
  await SegmentedRecorderBridge.teardown();
}

export async function startRecording(segmentIntervalSeconds: number = 2): Promise<string> {
  const r = await SegmentedRecorderBridge.startRecording(segmentIntervalSeconds);
  return r.recordingId;
}

export async function stopRecording(): Promise<void> {
  await SegmentedRecorderBridge.stopRecording();
}

export function subscribeSegmentReady(
  listener: (e: SegmentEvent) => void,
): () => void {
  const sub = emitter.addListener('SegmentReady', listener);
  return () => sub.remove();
}
