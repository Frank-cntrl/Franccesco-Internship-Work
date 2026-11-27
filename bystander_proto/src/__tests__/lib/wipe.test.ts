import { executePanicWipe } from "../../lib/wipe";

jest.mock("../../lib/storage", () => ({
  KeyStore: {
    clearAll: jest.fn().mockResolvedValue(undefined),
  },
}));

import { KeyStore } from "../../lib/storage";

describe("executePanicWipe", () => {
  beforeEach(() => jest.clearAllMocks());

  test("clears all keys from secure storage", async () => {
    const result = await executePanicWipe();
    expect(KeyStore.clearAll).toHaveBeenCalled();
    expect(result.keysCleared).toBe(true);
  });

  test("returns wiped status", async () => {
    const result = await executePanicWipe();
    expect(result.wiped).toBe(true);
    expect(result.timestamp).toBeDefined();
  });

  test("succeeds even if storage clear fails", async () => {
    (KeyStore.clearAll as jest.Mock).mockRejectedValue(new Error("storage error"));
    const result = await executePanicWipe();
    // Still marks as wiped — best effort
    expect(result.wiped).toBe(true);
    expect(result.keysCleared).toBe(false);
  });
});
