import {
  encryptFile,
  decryptFile,
  uploadFile,
  downloadFile,
  sha256File,
  deleteFile,
  tempPath,
  writeTextFile,
  readTextFile,
  type RecipientsMetadataV1,
} from './cryptoCore';
import { createVideo, getVideo } from '../api/witnessApi';
import { getKey } from './secureEnclave';
import { getRecoveryPub } from './recoveryStore';

export type StepStatus = 'pending' | 'running' | 'ok' | 'fail';

export type Step = {
  label: string;
  status: StepStatus;
  detail?: string;
};

export type StepEmitter = {
  push: (label: string) => void;
  update: (status: StepStatus, detail?: string) => void;
};

export type UploadFlowResult = {
  ok: boolean;
  videoId: string;
  bytesPlaintext: number;
  bytesCiphertext: number;
  encryptMs: number;
  uploadMs: number;
  downloadMs: number;
  decryptMs: number;
  sha256Original: string;
  sha256Decrypted: string;
  /**
   * Path to the decrypted plaintext file. Caller is responsible for deleting it
   * when no longer needed (the helper does NOT clean this up so the caller can,
   * e.g., play the file back).
   */
  decryptedPath: string;
};

export type ExtraRecipient = {
  label: string;
  pubkeyHex: string;
};

export type RunEncryptUploadOptions = {
  /**
   * Additional recipients (beyond self) who should be able to decrypt the video.
   * The sender's own SE key is always included as 'self'.
   */
  extraRecipients?: ExtraRecipient[];
};

/**
 * Find the recipient entry whose pubkey matches the given device pubkey.
 * Returns null if the device isn't a recipient of this video.
 */
export function findRecipientForPubkey(
  metadata: RecipientsMetadataV1,
  pubkeyHex: string,
): { label: string; recipient_pubkey: string } | null {
  const target = pubkeyHex.toLowerCase();
  const found = metadata.recipients.find(
    (r) => (r.recipient_pubkey || '').toLowerCase() === target,
  );
  return found ? { label: found.label, recipient_pubkey: found.recipient_pubkey } : null;
}

/**
 * Encrypt a local plaintext file, upload to AWS, download it back, decrypt, and verify byte-identity.
 * The plaintext file at `plaintextPath` must already exist on disk.
 */
export async function runEncryptUploadVerify(
  plaintextPath: string,
  emit: StepEmitter,
  options: RunEncryptUploadOptions = {},
): Promise<UploadFlowResult> {
  let cipherPath = '';
  let metadataPath = '';
  let downloadedCipherPath = '';
  let downloadedMetadataPath = '';
  let downloadedPlainPath = '';
  let succeeded = false;

  try {
    emit.push('check SE key');
    const seKey = await getKey();
    if (!seKey) throw { code: 'NO_SE_KEY', message: 'Generate the SE key via the Secure Enclave test screen.' };
    emit.update('ok', `${seKey.publicKey.slice(0, 12)}…`);

    emit.push('check recovery key');
    const recoveryPub = await getRecoveryPub();
    if (recoveryPub) {
      emit.update('ok', `${recoveryPub.slice(0, 12)}…`);
    } else {
      // Recovery is opt-in. If the user hasn't set one up, we still upload —
      // they just lose the ability to decrypt this video on a future device.
      // Their call.
      emit.update('ok', 'not set — skipping');
    }

    emit.push('allocate temp paths');
    cipherPath = await tempPath('.enc');
    metadataPath = await tempPath('.metadata.json');
    downloadedCipherPath = await tempPath('.dl.enc');
    downloadedMetadataPath = await tempPath('.dl.metadata.json');
    downloadedPlainPath = await tempPath('.dl.mov');
    emit.update('ok');

    const extraRecipients = [
      ...(options.extraRecipients ?? []),
      ...(recoveryPub ? [{ label: 'recovery', pubkeyHex: recoveryPub }] : []),
    ].filter(
      (c) => c.pubkeyHex.toLowerCase() !== seKey.publicKey.toLowerCase(),
    );
    const encryptStepLabel = extraRecipients.length > 0
      ? `encrypt locally (self + ${extraRecipients.length} contact${extraRecipients.length === 1 ? '' : 's'})`
      : 'encrypt locally';
    emit.push(encryptStepLabel);
    const encStart = Date.now();
    const enc = await encryptFile({
      plaintextPath,
      ciphertextPath: cipherPath,
      recipients: [
        { label: 'self', recipientPublicKeyHex: seKey.publicKey },
        ...extraRecipients.map((c) => ({
          label: c.label,
          recipientPublicKeyHex: c.pubkeyHex,
        })),
      ],
    });
    const encryptMs = Date.now() - encStart;
    emit.update('ok', `${enc.chunkCount} chunks, ${enc.bytesCiphertext.toLocaleString()} B`);

    emit.push('POST /videos');
    const created = await createVideo();
    emit.update('ok', `id=${created.video_id.slice(0, 8)}…`);

    const uploadStart = Date.now();
    emit.push('PUT video.enc');
    const upRes1 = await uploadFile(cipherPath, created.video_put_url, 'application/octet-stream');
    if (upRes1.statusCode !== 200) throw { code: 'UPLOAD_VIDEO_FAILED', message: `HTTP ${upRes1.statusCode}: ${upRes1.body.slice(0, 200)}` };
    emit.update('ok', `HTTP ${upRes1.statusCode}`);

    emit.push('PUT recipients.json');
    await writeTextFile(metadataPath, JSON.stringify(enc.metadata));
    const upRes2 = await uploadFile(metadataPath, created.metadata_put_url, 'application/json');
    if (upRes2.statusCode !== 200) throw { code: 'UPLOAD_METADATA_FAILED', message: `HTTP ${upRes2.statusCode}: ${upRes2.body.slice(0, 200)}` };
    const uploadMs = Date.now() - uploadStart;
    emit.update('ok', `HTTP ${upRes2.statusCode}`);

    emit.push(`GET /videos/${created.video_id.slice(0, 8)}…`);
    const got = await getVideo(created.video_id);
    emit.update('ok');

    const downloadStart = Date.now();
    emit.push('download video.enc');
    const dlRes1 = await downloadFile(got.video_get_url, downloadedCipherPath);
    if (dlRes1.statusCode !== 200) throw { code: 'DOWNLOAD_VIDEO_FAILED', message: `HTTP ${dlRes1.statusCode}` };
    emit.update('ok', `${dlRes1.bytes.toLocaleString()} B`);

    emit.push('download recipients.json');
    const dlRes2 = await downloadFile(got.metadata_get_url, downloadedMetadataPath);
    if (dlRes2.statusCode !== 200) throw { code: 'DOWNLOAD_METADATA_FAILED', message: `HTTP ${dlRes2.statusCode}` };
    const downloadMs = Date.now() - downloadStart;
    const metadataText = await readTextFile(downloadedMetadataPath);
    const metadataDownloaded = JSON.parse(metadataText) as RecipientsMetadataV1;
    emit.update('ok');

    emit.push('decrypt downloaded');
    const decStart = Date.now();
    const myEntry = findRecipientForPubkey(metadataDownloaded, seKey.publicKey);
    if (!myEntry) {
      throw { code: 'NOT_RECIPIENT', message: 'this device is not a recipient of the downloaded video' };
    }
    await decryptFile({
      ciphertextPath: downloadedCipherPath,
      plaintextPath: downloadedPlainPath,
      metadata: metadataDownloaded,
      recipientLabel: myEntry.label,
    });
    const decryptMs = Date.now() - decStart;
    emit.update('ok');

    emit.push('sha256 compare');
    const [h1, h2] = await Promise.all([
      sha256File(plaintextPath),
      sha256File(downloadedPlainPath),
    ]);
    const ok = h1 === h2;
    emit.update(ok ? 'ok' : 'fail', `${h1.slice(0, 8)} vs ${h2.slice(0, 8)}`);

    succeeded = true;
    return {
      ok,
      videoId: created.video_id,
      bytesPlaintext: enc.bytesPlaintext,
      bytesCiphertext: enc.bytesCiphertext,
      encryptMs,
      uploadMs,
      downloadMs,
      decryptMs,
      sha256Original: h1,
      sha256Decrypted: h2,
      decryptedPath: downloadedPlainPath,
    };
  } finally {
    // Always clean up intermediate files. The decrypted plaintext is preserved on
    // success (caller's responsibility); deleted on failure.
    for (const p of [cipherPath, metadataPath, downloadedCipherPath, downloadedMetadataPath]) {
      if (p) try { await deleteFile(p); } catch {}
    }
    if (!succeeded && downloadedPlainPath) {
      try { await deleteFile(downloadedPlainPath); } catch {}
    }
  }
}

/**
 * Download an existing video uploaded by another user (or self) and decrypt it
 * to a local file path the caller can play.
 */
export async function runDownloadDecrypt(
  videoId: string,
  emit: StepEmitter,
): Promise<{ decryptedPath: string; senderPubkey: string }> {
  let downloadedCipherPath = '';
  let downloadedMetadataPath = '';
  let downloadedPlainPath = '';
  let succeeded = false;

  try {
    emit.push('check SE key');
    const seKey = await getKey();
    if (!seKey) throw { code: 'NO_SE_KEY', message: 'Generate the SE key via the Secure Enclave test screen.' };
    emit.update('ok', `${seKey.publicKey.slice(0, 12)}…`);

    emit.push('allocate temp paths');
    downloadedCipherPath = await tempPath('.dl.enc');
    downloadedMetadataPath = await tempPath('.dl.metadata.json');
    downloadedPlainPath = await tempPath('.dl.mov');
    emit.update('ok');

    emit.push(`GET /videos/${videoId.slice(0, 8)}…`);
    const got = await getVideo(videoId);
    emit.update('ok');

    emit.push('download video.enc');
    const dlRes1 = await downloadFile(got.video_get_url, downloadedCipherPath);
    if (dlRes1.statusCode !== 200) throw { code: 'DOWNLOAD_VIDEO_FAILED', message: `HTTP ${dlRes1.statusCode}` };
    emit.update('ok', `${dlRes1.bytes.toLocaleString()} B`);

    emit.push('download recipients.json');
    const dlRes2 = await downloadFile(got.metadata_get_url, downloadedMetadataPath);
    if (dlRes2.statusCode !== 200) throw { code: 'DOWNLOAD_METADATA_FAILED', message: `HTTP ${dlRes2.statusCode}` };
    const metadataText = await readTextFile(downloadedMetadataPath);
    const metadata = JSON.parse(metadataText) as RecipientsMetadataV1;
    emit.update('ok');

    emit.push('decrypt as recipient');
    const myEntry = findRecipientForPubkey(metadata, seKey.publicKey);
    if (!myEntry) {
      throw { code: 'NOT_RECIPIENT', message: 'this device is not a recipient of this video' };
    }
    await decryptFile({
      ciphertextPath: downloadedCipherPath,
      plaintextPath: downloadedPlainPath,
      metadata,
      recipientLabel: myEntry.label,
    });
    emit.update('ok');

    succeeded = true;
    return { decryptedPath: downloadedPlainPath, senderPubkey: metadata.sender_pubkey };
  } finally {
    for (const p of [downloadedCipherPath, downloadedMetadataPath]) {
      if (p) try { await deleteFile(p); } catch {}
    }
    if (!succeeded && downloadedPlainPath) {
      try { await deleteFile(downloadedPlainPath); } catch {}
    }
  }
}
