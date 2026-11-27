import { query, getOne, getMany } from "../../server/db";

// Mock pg
jest.mock("pg", () => {
  const mockQuery = jest.fn();
  return {
    Pool: jest.fn(() => ({ query: mockQuery })),
    __mockQuery: mockQuery,
  };
});

const { __mockQuery: mockQuery } = jest.requireMock("pg");

describe("db", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  test("query passes text and params to pool", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    await query("SELECT 1 WHERE id = $1", ["abc"]);
    expect(mockQuery).toHaveBeenCalledWith("SELECT 1 WHERE id = $1", ["abc"]);
  });

  test("getOne returns first row or null", async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: "1", name: "test" }] });
    const result = await getOne("SELECT * FROM users WHERE id = $1", ["1"]);
    expect(result).toEqual({ id: "1", name: "test" });
  });

  test("getOne returns null for empty result", async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    const result = await getOne("SELECT * FROM users WHERE id = $1", ["999"]);
    expect(result).toBeNull();
  });

  test("getMany returns all rows", async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: "1" }, { id: "2" }] });
    const result = await getMany("SELECT * FROM contacts");
    expect(result).toEqual([{ id: "1" }, { id: "2" }]);
  });
});
