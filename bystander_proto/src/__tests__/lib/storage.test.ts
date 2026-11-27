import { KeyStore } from "../../lib/storage";

// Mock Capacitor Preferences
jest.mock("@capacitor/preferences", () => ({
  Preferences: {
    set: jest.fn(),
    get: jest.fn(),
    remove: jest.fn(),
    clear: jest.fn(),
    keys: jest.fn(),
  },
}));

import { Preferences } from "@capacitor/preferences";

const mockPreferences = Preferences as jest.Mocked<typeof Preferences>;

describe("KeyStore", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("saveContactKey stores key with prefixed key name", async () => {
    await KeyStore.saveContactKey("contact-123", "base64keydata");
    expect(mockPreferences.set).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
      value: "base64keydata",
    });
  });

  test("getContactKey retrieves key by contact ID", async () => {
    mockPreferences.get.mockResolvedValue({ value: "base64keydata" });
    const key = await KeyStore.getContactKey("contact-123");
    expect(key).toBe("base64keydata");
    expect(mockPreferences.get).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
    });
  });

  test("getContactKey returns null for missing key", async () => {
    mockPreferences.get.mockResolvedValue({ value: null });
    const key = await KeyStore.getContactKey("nonexistent");
    expect(key).toBeNull();
  });

  test("deleteContactKey removes key by contact ID", async () => {
    await KeyStore.deleteContactKey("contact-123");
    expect(mockPreferences.remove).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
    });
  });

  test("clearAll removes all stored keys", async () => {
    await KeyStore.clearAll();
    expect(mockPreferences.clear).toHaveBeenCalled();
  });

  test("getAllContactIds returns IDs from prefixed keys", async () => {
    mockPreferences.keys.mockResolvedValue({
      keys: ["contact_key_abc", "contact_key_def", "other_setting"],
    });
    const ids = await KeyStore.getAllContactIds();
    expect(ids).toEqual(["abc", "def"]);
  });
});
