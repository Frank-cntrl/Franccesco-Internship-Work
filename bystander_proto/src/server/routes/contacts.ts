import { Router, Request, Response } from "express";
import { query, getOne, getMany } from "../db";

export const contactsRouter = Router();

contactsRouter.get("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  const contacts = await getMany(
    "SELECT id, name, phone, email, is_app_user, invite_accepted FROM contacts WHERE owner_id = $1 ORDER BY created_at",
    [userId]
  );
  res.json(contacts);
});

contactsRouter.post("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  const { name, phone, email } = req.body;

  const contact = await getOne(
    `INSERT INTO contacts (owner_id, name, phone, email)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, phone, email, is_app_user, invite_token`,
    [userId, name, phone || null, email || null]
  );

  res.status(201).json(contact);
});

contactsRouter.delete("/:id", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  await query(
    "DELETE FROM contacts WHERE id = $1 AND owner_id = $2",
    [req.params.id, userId]
  );
  res.status(204).send();
});
