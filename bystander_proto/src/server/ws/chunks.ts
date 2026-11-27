import { WebSocket } from "ws";
import { R2Storage } from "../services/r2";
import { query, getMany } from "../db";

export function handleChunkConnection(
  ws: WebSocket,
  userId: string,
  sessionId: string
): void {
  const r2 = new R2Storage();
  let chunkIndex = 0;

  ws.on("message", async (data: Buffer) => {
    const contacts = await getMany<{ contact_id: string }>(
      "SELECT contact_id FROM session_contacts WHERE session_id = $1",
      [sessionId]
    );

    await Promise.all(
      contacts.map((c) =>
        r2.uploadChunk(sessionId, c.contact_id, chunkIndex, data)
      )
    );

    await query(
      "UPDATE video_sessions SET chunk_count = $1 WHERE id = $2",
      [chunkIndex + 1, sessionId]
    );

    chunkIndex++;

    ws.send(JSON.stringify({ type: "ack", chunkIndex: chunkIndex - 1 }));
  });

  ws.on("close", async () => {
    await query(
      "UPDATE video_sessions SET status = 'complete', completed_at = NOW() WHERE id = $1",
      [sessionId]
    );
  });
}
