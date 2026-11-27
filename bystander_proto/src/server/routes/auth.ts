import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { getOne } from "../db";
import { signToken } from "../middleware/auth";

export const authRouter = Router();

authRouter.post("/register", async (req: Request, res: Response) => {
  const { email, password, displayName } = req.body;

  const existing = await getOne("SELECT id FROM users WHERE email = $1", [email]);
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await getOne(
    `INSERT INTO users (email, password_hash, display_name)
     VALUES ($1, $2, $3) RETURNING id, email, display_name`,
    [email, passwordHash, displayName]
  );

  const token = signToken(user.id);
  res.status(201).json({ user, token });
});

authRouter.post("/login", async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const user = await getOne(
    "SELECT id, email, display_name, password_hash FROM users WHERE email = $1",
    [email]
  );

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const token = signToken(user.id);
  res.json({ user: { id: user.id, email: user.email, display_name: user.display_name }, token });
});

authRouter.post("/checkin", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  await getOne("UPDATE users SET last_checkin = NOW() WHERE id = $1 RETURNING id", [userId]);
  res.json({ status: "checked in" });
});
