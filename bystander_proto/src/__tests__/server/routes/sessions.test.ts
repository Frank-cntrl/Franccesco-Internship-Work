/**
 * @jest-environment node
 */
import express from "express";
import request from "supertest";
import { sessionsRouter } from "../../../server/routes/sessions";

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { getOne, getMany, query } from "../../../server/db";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  (req as any).userId = "user-1";
  next();
});
app.use("/sessions", sessionsRouter);

describe("sessions routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("POST /sessions creates a session and links contacts", async () => {
    (getOne as jest.Mock).mockResolvedValue({ id: "sess-1", status: "recording" });
    (getMany as jest.Mock).mockResolvedValue([{ id: "c1" }, { id: "c2" }]);

    const res = await request(app).post("/sessions");
    expect(res.status).toBe(201);
    expect(res.body.id).toBe("sess-1");
  });

  test("GET /sessions/:id/status returns delivery status", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1", name: "Mom", download_status: "downloaded" },
      { contact_id: "c2", name: "Bro", download_status: "pending" },
    ]);

    const res = await request(app).get("/sessions/sess-1/status");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].download_status).toBe("downloaded");
  });
});
