import { Router, Request, Response } from "express";
import webpush from "web-push";
import { getOne } from "../db";

export const wipeRouter = Router();

wipeRouter.post("/:userId", async (req: Request, res: Response) => {
  webpush.setVapidDetails(
    `mailto:${process.env.SMTP_USER || "admin@jotto.com"}`,
    process.env.VAPID_PUBLIC_KEY || "",
    process.env.VAPID_PRIVATE_KEY || ""
  );

  const user = await getOne<{
    id: string;
    push_subscription: any;
  }>("SELECT id, push_subscription FROM users WHERE id = $1", [req.params.userId]);

  if (!user?.push_subscription) {
    res.status(404).json({ error: "No push subscription found for user" });
    return;
  }

  await webpush.sendNotification(
    user.push_subscription,
    JSON.stringify({ type: "wipe" })
  );

  res.json({ status: "wipe command sent" });
});
