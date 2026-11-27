import { CameraRoll } from '@react-native-camera-roll/camera-roll';

/**
 * Save a local plaintext video file to the Photos library. The path is the
 * decrypted on-disk path; CameraRoll.save accepts a file:// URI.
 *
 * Throws on failure (permission denied, save failed, etc.). Caller should
 * surface the error to the user.
 */
export async function saveVideoToPhotos(filePath: string): Promise<void> {
  const uri = filePath.startsWith('file://') ? filePath : 'file://' + filePath;
  await CameraRoll.save(uri, { type: 'video' });
}
