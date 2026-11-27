import { NativeModules } from 'react-native';

type NativeRecipientInput = {
  label: string;
  recipientPublicKeyHex: string;
};

type NativeEncryptResult = {
  videoId: string;
  metadataJson: string;
  bytesPlaintext: number;
  bytesCiphertext: number;
  chunkCount: number;
  chunkSize: number;
};

type NativeDecryptResult = {
  bytesCiphertext: number;
  bytesPlaintext: number;
  chunkCount: number;
};

export type RoundTripResult = {
  ok: boolean;
  bytes: number;
  chunkCount: number;
  encryptMs: number;
  decryptMs: number;
  sha256OriginalHex: string;
  sha256DecryptedHex: string;
  metadataJson: string;
};

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    encryptFile(
      plaintextPath: string,
      ciphertextPath: string,
      recipients: NativeRecipientInput[],
    ): Promise<NativeEncryptResult>;
    decryptFile(
      ciphertextPath: string,
      plaintextPath: string,
      metadataJson: string,
      recipientLabel: string,
    ): Promise<NativeDecryptResult>;
    decryptFileWithKey(
      ciphertextPath: string,
      plaintextPath: string,
      keyB64: string,
      chunkSize: number,
    ): Promise<NativeDecryptResult>;
    selfRoundTrip(plaintextSizeBytes: number): Promise<RoundTripResult>;
    uploadFile(
      filePath: string,
      url: string,
      contentType: string,
    ): Promise<{ statusCode: number; body: string }>;
    downloadFile(
      url: string,
      destPath: string,
    ): Promise<{ statusCode: number; bytes: number }>;
    writeRandomFile(path: string, bytes: number): Promise<{ bytes: number }>;
    sha256File(path: string): Promise<{ sha256: string }>;
    deleteFile(path: string): Promise<null>;
    tempPath(suffix: string): Promise<{ path: string }>;
    writeTextFile(path: string, contents: string): Promise<{ bytes: number }>;
    readTextFile(path: string): Promise<{ contents: string }>;
    concatFiles(paths: string[], destPath: string): Promise<{ bytes: number }>;
    generateContentKey(): Promise<{ keyB64: string }>;
    encryptSegmentWithKey(
      plaintextPath: string,
      ciphertextPath: string,
      keyB64: string,
      segmentIndex: number,
      isInit: boolean,
    ): Promise<{
      bytesPlaintext: number;
      bytesCiphertext: number;
      segmentIndex: number;
      isInit: boolean;
    }>;
    decryptSegmentWithKey(
      ciphertextPath: string,
      plaintextPath: string,
      keyB64: string,
      segmentIndex: number,
      isInit: boolean,
    ): Promise<{
      bytesPlaintext: number;
      bytesCiphertext: number;
      segmentIndex: number;
      isInit: boolean;
    }>;
  };
};

export type RecipientLabel = 'self' | string;

export type RecipientEntryV1 = {
  label: RecipientLabel;
  recipient_pubkey: string;
  wrap_nonce: string;
  wrapped_key: string;
};

export type RecipientsMetadataV1 = {
  version: 1;
  video_id: string;
  sender_pubkey: string;
  aes_chunk_size: number;
  recipients: RecipientEntryV1[];
};

export type EncryptArgs = {
  plaintextPath: string;
  ciphertextPath: string;
  recipients: NativeRecipientInput[];
};

export async function encryptFile(args: EncryptArgs): Promise<{
  ciphertextPath: string;
  metadata: RecipientsMetadataV1;
  bytesPlaintext: number;
  bytesCiphertext: number;
  chunkCount: number;
  chunkSize: number;
  videoId: string;
}> {
  const result = await CryptoCore.encryptFile(
    args.plaintextPath,
    args.ciphertextPath,
    args.recipients,
  );
  const metadata = JSON.parse(result.metadataJson) as RecipientsMetadataV1;
  if (metadata.version !== 1) {
    throw new Error(`unsupported metadata version: ${metadata.version}`);
  }
  return {
    ciphertextPath: args.ciphertextPath,
    metadata,
    bytesPlaintext: result.bytesPlaintext,
    bytesCiphertext: result.bytesCiphertext,
    chunkCount: result.chunkCount,
    chunkSize: result.chunkSize,
    videoId: result.videoId,
  };
}

export type DecryptArgs = {
  ciphertextPath: string;
  plaintextPath: string;
  metadata: RecipientsMetadataV1;
  recipientLabel?: RecipientLabel;
};

export async function decryptFile(args: DecryptArgs): Promise<{
  plaintextPath: string;
  bytes: number;
}> {
  const result = await CryptoCore.decryptFile(
    args.ciphertextPath,
    args.plaintextPath,
    JSON.stringify(args.metadata),
    args.recipientLabel ?? 'self',
  );
  return { plaintextPath: args.plaintextPath, bytes: result.bytesPlaintext };
}

export async function decryptFileWithKey(args: {
  ciphertextPath: string;
  plaintextPath: string;
  keyB64: string;
  chunkSize: number;
}): Promise<{ plaintextPath: string; bytes: number }> {
  const result = await CryptoCore.decryptFileWithKey(
    args.ciphertextPath,
    args.plaintextPath,
    args.keyB64,
    args.chunkSize,
  );
  return { plaintextPath: args.plaintextPath, bytes: result.bytesPlaintext };
}

export async function selfRoundTrip(plaintextSizeBytes: number): Promise<RoundTripResult> {
  return CryptoCore.selfRoundTrip(plaintextSizeBytes);
}

export async function uploadFile(
  filePath: string,
  url: string,
  contentType: string,
): Promise<{ statusCode: number; body: string }> {
  return CryptoCore.uploadFile(filePath, url, contentType);
}

export async function downloadFile(
  url: string,
  destPath: string,
): Promise<{ statusCode: number; bytes: number }> {
  return CryptoCore.downloadFile(url, destPath);
}

export async function writeRandomFile(path: string, bytes: number): Promise<number> {
  const r = await CryptoCore.writeRandomFile(path, bytes);
  return r.bytes;
}

export async function sha256File(path: string): Promise<string> {
  const r = await CryptoCore.sha256File(path);
  return r.sha256;
}

export async function deleteFile(path: string): Promise<void> {
  await CryptoCore.deleteFile(path);
}

export async function tempPath(suffix: string): Promise<string> {
  const r = await CryptoCore.tempPath(suffix);
  return r.path;
}

export async function writeTextFile(path: string, contents: string): Promise<number> {
  const r = await CryptoCore.writeTextFile(path, contents);
  return r.bytes;
}

export async function readTextFile(path: string): Promise<string> {
  const r = await CryptoCore.readTextFile(path);
  return r.contents;
}

export async function concatFiles(paths: string[], destPath: string): Promise<number> {
  const r = await CryptoCore.concatFiles(paths, destPath);
  return r.bytes;
}

// Streaming upload: per-segment AEAD with externally-provided CEK.

export async function generateContentKey(): Promise<string> {
  const r = await CryptoCore.generateContentKey();
  return r.keyB64;
}

export async function encryptSegmentWithKey(args: {
  plaintextPath: string;
  ciphertextPath: string;
  keyB64: string;
  segmentIndex: number;
  isInit: boolean;
}): Promise<{ bytesPlaintext: number; bytesCiphertext: number }> {
  const r = await CryptoCore.encryptSegmentWithKey(
    args.plaintextPath,
    args.ciphertextPath,
    args.keyB64,
    args.segmentIndex,
    args.isInit,
  );
  return { bytesPlaintext: r.bytesPlaintext, bytesCiphertext: r.bytesCiphertext };
}

export async function decryptSegmentWithKey(args: {
  ciphertextPath: string;
  plaintextPath: string;
  keyB64: string;
  segmentIndex: number;
  isInit: boolean;
}): Promise<{ bytesPlaintext: number; bytesCiphertext: number }> {
  const r = await CryptoCore.decryptSegmentWithKey(
    args.ciphertextPath,
    args.plaintextPath,
    args.keyB64,
    args.segmentIndex,
    args.isInit,
  );
  return { bytesPlaintext: r.bytesPlaintext, bytesCiphertext: r.bytesCiphertext };
}
