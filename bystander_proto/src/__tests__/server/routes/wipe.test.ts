/**
 * @jest-environment node
 */
import express from "express";
import request from "supertest";
import { wipeRouter } from "../../../server/routes/wipe";

jest.mock("../../../server/db", () => ({
  getOne: jest.fn(),
  query: jest.fn(),
}));

// Mock web-push
jest.mock("web-push", () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn().mockResolvedValue({}),
}));

import { getOne } from "../../../server/db";
import webpush from "web-push";

const app = express();
app.use(express.json());
app.use("/wipe", wipeRouter);

describe("wipe routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("POST /wipe/:userId sends push notification with wipe command", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "user-1",
      push_subscription: { endpoint: "https://push.example.com", keys: {} },
    });

    const res = await request(app)
      .post("/wipe/user-1")
      .send({ requestedBy: "contact-1" });

    expect(res.status).toBe(200);
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      { endpoint: "https://push.example.com", keys: {} },
      JSON.stringify({ type: "wipe" })
    );
  });

  test("POST /wipe/:userId returns 404 if no push subscription", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "user-1",
      push_subscription: null,
    });

    const res = await request(app)
      .post("/wipe/user-1")
      .send({ requestedBy: "contact-1" });

    expect(res.status).toBe(404);
  });
});
