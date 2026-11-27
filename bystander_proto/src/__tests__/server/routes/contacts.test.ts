/**
 * @jest-environment node
 */
import express from "express";
import request from "supertest";
import { contactsRouter } from "../../../server/routes/contacts";

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { query, getOne, getMany } from "../../../server/db";

const app = express();
app.use(express.json());
// Simulate auth middleware by injecting userId
app.use((req, _res, next) => {
  (req as any).userId = "user-1";
  next();
});
app.use("/contacts", contactsRouter);

describe("contacts routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("GET /contacts returns user's contacts", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { id: "c1", name: "Mom", is_app_user: false },
    ]);

    const res = await request(app).get("/contacts");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: "c1", name: "Mom", is_app_user: false },
    ]);
  });

  test("POST /contacts creates a new contact", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "c2",
      name: "Brother",
      phone: "+1555000000",
      email: null,
      is_app_user: false,
      invite_token: "tok-123",
    });

    const res = await request(app)
      .post("/contacts")
      .send({ name: "Brother", phone: "+1555000000" });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Brother");
    expect(res.body.invite_token).toBe("tok-123");
  });

  test("DELETE /contacts/:id deletes a contact", async () => {
    (query as jest.Mock).mockResolvedValue({ rowCount: 1 });

    const res = await request(app).delete("/contacts/c1");
    expect(res.status).toBe(204);
  });
});
