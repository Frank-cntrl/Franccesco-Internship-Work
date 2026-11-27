import { getMany, query } from "../db";
import { R2Storage } from "./r2";

const r2 = new R2Storage();

export async function checkAndCleanupSession(sessionId: string): Promise<boolean> {
  const deliveries = await getMany<{ download_status: string }>(
    "SELECT download_status FROM session_contacts WHERE session_id = $1",
    [sessionId]
  );

  const allDownloaded = deliveries.every((d) => d.download_status === "downloaded");

  if (!allDownloaded) {
    return false;
  }

  await r2.deleteSession(sessionId);

  await query(
    "UPDATE video_sessions SET status = 'wiped' WHERE id = $1",
    [sessionId]
  );

  return true;
}
