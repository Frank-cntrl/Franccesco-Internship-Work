import { R2Storage } from "../../../server/services/r2";

// Mock AWS SDK
jest.mock("@aws-sdk/client-s3", () => {
  const sendMock = jest.fn();
  return {
    S3Client: jest.fn(() => ({ send: sendMock })),
    PutObjectCommand: jest.fn((params) => ({ ...params, _type: "PutObject" })),
    GetObjectCommand: jest.fn((params) => ({ ...params, _type: "GetObject" })),
    DeleteObjectCommand: jest.fn((params) => ({ ...params, _type: "DeleteObject" })),
    ListObjectsV2Command: jest.fn((params) => ({ ...params, _type: "ListObjects" })),
    __sendMock: sendMock,
  };
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn().mockResolvedValue("https://r2.example.com/signed-url"),
}));

const { __sendMock: sendMock } = jest.requireMock("@aws-sdk/client-s3");
const { getSignedUrl } = jest.requireMock("@aws-sdk/s3-request-presigner");

describe("R2Storage", () => {
  const r2 = new R2Storage();

  beforeEach(() => {
    sendMock.mockReset();
    (getSignedUrl as jest.Mock).mockClear();
  });

  test("uploadChunk stores blob at correct key path", async () => {
    sendMock.mockResolvedValue({});
    await r2.uploadChunk("session-1", "contact-1", 0, Buffer.from("encrypted"));
    const { PutObjectCommand } = jest.requireMock("@aws-sdk/client-s3");
    expect(PutObjectCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        Key: "sessions/session-1/contacts/contact-1/chunk_0",
        Body: Buffer.from("encrypted"),
      })
    );
  });

  test("getChunkUrl returns a presigned URL", async () => {
    const url = await r2.getChunkUrl("session-1", "contact-1", 0);
    expect(url).toBe("https://r2.example.com/signed-url");
  });

  test("deleteSession removes all chunks for a session", async () => {
    sendMock
      .mockResolvedValueOnce({
        Contents: [
          { Key: "sessions/s1/contacts/c1/chunk_0" },
          { Key: "sessions/s1/contacts/c1/chunk_1" },
        ],
        IsTruncated: false,
      })
      .mockResolvedValue({});

    await r2.deleteSession("s1");
    // 1 list + 2 deletes
    expect(sendMock).toHaveBeenCalledTimes(3);
  });
});
