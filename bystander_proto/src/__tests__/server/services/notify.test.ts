/**
 * @jest-environment node
 */
import { notifyContacts } from "../../../server/services/notify";

jest.mock("../../../server/db", () => ({
  getMany: jest.fn(),
  getOne: jest.fn(),
  query: jest.fn(),
}));

// Mock Twilio
jest.mock("twilio", () => {
  const createMessage = jest.fn().mockResolvedValue({ sid: "SM123" });
  return jest.fn(() => ({
    messages: { create: createMessage },
    __createMessage: createMessage,
  }));
});

// Mock Nodemailer
const mockSendMail = jest.fn().mockResolvedValue({ messageId: "email-1" });
jest.mock("nodemailer", () => ({
  createTransport: jest.fn(() => ({
    sendMail: mockSendMail,
  })),
}));

import { getMany, getOne, query } from "../../../server/db";

describe("notifyContacts", () => {
  beforeEach(() => jest.clearAllMocks());

  test("sends SMS to contacts with phone numbers", async () => {
    (getOne as jest.Mock).mockResolvedValue({ display_name: "Alice" });
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1", phone: "+15550001111", email: null, is_app_user: false, name: "Mom" },
    ]);

    await notifyContacts("sess-1", "user-1");

    const twilio = require("twilio");
    const client = twilio();
    expect(client.__createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "+15550001111",
      })
    );
  });

  test("sends email to contacts with email addresses", async () => {
    (getOne as jest.Mock).mockResolvedValue({ display_name: "Alice" });
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c2", phone: null, email: "bro@example.com", is_app_user: false, name: "Bro" },
    ]);

    await notifyContacts("sess-1", "user-1");

    const nodemailer = require("nodemailer");
    const transport = nodemailer.createTransport();
    expect(transport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "bro@example.com",
      })
    );
  });
});
