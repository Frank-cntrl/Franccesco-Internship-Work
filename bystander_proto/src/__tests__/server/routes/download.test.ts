/**
 * @jest-environment node
 */
import express from "express";
import request from "supertest";
import { downloadRouter } from "../../../server/routes/download";

jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    getChunkUrl: jest.fn().mockResolvedValue("https://r2.example.com/signed"),
  })),
}));

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { getOne, query } from "../../../server/db";

const app = express();
app.use(express.json());
app.use("/download", downloadRouter);

describe("download routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("GET /download/:sessionId/:contactId returns presigned URLs", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      session_id: "s1",
      contact_id: "c1",
      chunk_count: 3,
    });

    const res = await request(app).get("/download/s1/c1");
    expect(res.status).toBe(200);
    expect(res.body.chunks).toHaveLength(3);
    expect(res.body.chunks[0].url).toBe("https://r2.example.com/signed");
  });

  test("POST /download/:sessionId/:contactId/confirm marks as downloaded", async () => {
    (query as jest.Mock).mockResolvedValue({ rowCount: 1 });

    const res = await request(app).post("/download/s1/c1/confirm");
    expect(res.status).toBe(200);
  });
});
