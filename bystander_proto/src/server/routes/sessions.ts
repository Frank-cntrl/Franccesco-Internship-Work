import { Router, Request, Response } from "express";
import { query, getOne, getMany } from "../db";

export const sessionsRouter = Router();

sessionsRouter.post("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;

  const session = await getOne(
    `INSERT INTO video_sessions (owner_id) VALUES ($1) RETURNING id, status, started_at`,
    [userId]
  );

  const contacts = await getMany(
    "SELECT id FROM contacts WHERE owner_id = $1",
    [userId]
  );

  for (const contact of contacts) {
    await query(
      "INSERT INTO session_contacts (session_id, contact_id) VALUES ($1, $2)",
      [session.id, contact.id]
    );
  }

  res.status(201).json(session);
});

sessionsRouter.get("/:id/status", async (req: Request, res: Response) => {
  const deliveries = await getMany(
    `SELECT sc.contact_id, c.name, sc.download_status, sc.downloaded_at, sc.notified_at
     FROM session_contacts sc
     JOIN contacts c ON c.id = sc.contact_id
     WHERE sc.session_id = $1`,
    [req.params.id]
  );
  res.json(deliveries);
});
