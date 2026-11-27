/**
 * @jest-environment node
 */
import { checkAndCleanupSession } from "../../../server/services/cleanup";

jest.mock("../../../server/db", () => ({
  getOne: jest.fn(),
  getMany: jest.fn(),
  query: jest.fn(),
}));

jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    deleteSession: jest.fn().mockResolvedValue(undefined),
  })),
}));

import { getOne, getMany, query } from "../../../server/db";

describe("cleanup", () => {
  beforeEach(() => jest.clearAllMocks());

  test("deletes R2 data when all contacts have downloaded", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { download_status: "downloaded" },
      { download_status: "downloaded" },
    ]);

    const deleted = await checkAndCleanupSession("sess-1");
    expect(deleted).toBe(true);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE video_sessions"),
      expect.arrayContaining(["sess-1"])
    );
  });

  test("does not delete when some contacts haven't downloaded", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { download_status: "downloaded" },
      { download_status: "pending" },
    ]);

    const deleted = await checkAndCleanupSession("sess-1");
    expect(deleted).toBe(false);
  });
});
