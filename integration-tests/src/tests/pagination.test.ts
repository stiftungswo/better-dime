import { describe, it, expect } from "vitest";
import { apiJson } from "../helpers/setup.js";
import type { PaginatedResponse } from "../helpers/setup.js";

describe("Pagination", () => {
  it("returns pagination envelope with expected fields", async () => {
    const { status, body } =
      await apiJson<PaginatedResponse>("/v2/employees");

    expect(status).toBe(200);
    expect(body).toHaveProperty("current_page");
    expect(body).toHaveProperty("total");
    expect(body).toHaveProperty("per_page");
    expect(body).toHaveProperty("data");
    expect(typeof body.current_page).toBe("number");
    expect(typeof body.total).toBe("number");
    expect(typeof body.per_page).toBe("number");
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("respects page and pageSize params", async () => {
    const { body } = await apiJson<PaginatedResponse>(
      "/v2/employees?page=1&pageSize=1",
    );

    expect(body.current_page).toBe(1);
    expect(body.per_page).toBe(1);
    expect(body.data.length).toBeLessThanOrEqual(1);
  });

  it("filters with filterSearch", async () => {
    const { status, body } = await apiJson<PaginatedResponse<{ email: string }>>(
      "/v2/employees?filterSearch=zivi@example.com",
    );

    expect(status).toBe(200);
    expect(body.data.map((employee) => employee.email)).toEqual(["zivi@example.com"]);
  });

  it("sorts with orderByTag and orderByDir", async () => {
    const ids = async (direction: string) => {
      const { body } = await apiJson<PaginatedResponse<{ id: number }>>(
        `/v2/employees?orderByTag=id&orderByDir=${direction}&filterSearch=example.com`,
      );
      return body.data.map((employee) => employee.id);
    };

    const ascending = await ids("asc");
    expect(ascending.slice(0, 3)).toEqual([1, 2, 3]);
    const descending = await ids("desc");
    expect(descending).toEqual([...descending].sort((a, b) => b - a));
  });
});
