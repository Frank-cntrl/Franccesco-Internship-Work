import { handleChunkConnection } from "../../../server/ws/chunks";

// Mock R2
jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    uploadChunk: jest.fn().mockResolvedValue(undefined),
  })),
}));

// Mock db
jest.mock("../../../server/db", () => ({
  query: jest.fn().mockResolvedValue({ rows: [] }),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { query, getMany } from "../../../server/db";

describe("handleChunkConnection", () => {
  let mockWs: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockWs = {
      on: jest.fn(),
      send: jest.fn(),
      close: jest.fn(),
    };
  });

  test("registers message and close handlers", () => {
    handleChunkConnection(mockWs, "user-1", "session-1");
    const events = mockWs.on.mock.calls.map((c: any[]) => c[0]);
    expect(events).toContain("message");
    expect(events).toContain("close");
  });

  test("on message, uploads chunk to R2 for each contact", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1" },
      { contact_id: "c2" },
    ]);

    handleChunkConnection(mockWs, "user-1", "session-1");

    const messageHandler = mockWs.on.mock.calls.find(
      (c: any[]) => c[0] === "message"
    )[1];

    const fakeChunk = Buffer.from("encrypted-chunk-data");
    await messageHandler(fakeChunk);

    const { R2Storage } = jest.requireMock("../../../server/services/r2");
    const r2Instance = R2Storage.mock.results[0].value;
    expect(r2Instance.uploadChunk).toHaveBeenCalledTimes(2);
  });
});
