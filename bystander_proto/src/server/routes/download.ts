import { Router, Request, Response } from "express";
import { R2Storage } from "../services/r2";
import { query, getOne } from "../db";

export const downloadRouter = Router();
const r2 = new R2Storage();

downloadRouter.get("/:sessionId/:contactId", async (req: Request, res: Response) => {
  const { sessionId, contactId } = req.params;

  const session = await getOne(
    `SELECT sc.session_id, sc.contact_id, vs.chunk_count
     FROM session_contacts sc
     JOIN video_sessions vs ON vs.id = sc.session_id
     WHERE sc.session_id = $1 AND sc.contact_id = $2`,
    [sessionId, contactId]
  );

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const chunks = [];
  for (let i = 0; i < session.chunk_count; i++) {
    const url = await r2.getChunkUrl(sessionId, contactId, i);
    chunks.push({ index: i, url });
  }

  res.json({ chunks });
});

downloadRouter.post("/:sessionId/:contactId/confirm", async (req: Request, res: Response) => {
  const { sessionId, contactId } = req.params;

  await query(
    `UPDATE session_contacts
     SET download_status = 'downloaded', downloaded_at = NOW()
     WHERE session_id = $1 AND contact_id = $2`,
    [sessionId, contactId]
  );

  res.json({ status: "confirmed" });
});
