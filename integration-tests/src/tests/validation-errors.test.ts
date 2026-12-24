import { describe, expect, it } from "vitest";
import { api, apiJson } from "../helpers/setup.js";
import { createProject, invoicePayload } from "../helpers/fixtures.js";

// The frontend shows these messages, and the API has two shapes for them.
describe("Validation errors", () => {
  it("returns errors and readable descriptions for an invalid invoice", async () => {
    const { status, body } = await apiJson("/v2/invoices", {
      method: "POST",
      body: JSON.stringify(invoicePayload(await createProject(), { name: "" })),
    });

    expect(status).toBe(422);
    expect(body).toEqual({
      errors: { name: ["can't be blank"] },
      human_readable_descriptions: ["Name can't be blank"],
    });
  });

  it("returns a readable message for an invoice that ends before it begins", async () => {
    const { status, body } = await apiJson("/v2/invoices", {
      method: "POST",
      body: JSON.stringify(invoicePayload(await createProject(), { beginning: "2026-01-31", ending: "2026-01-01" })),
    });

    expect(status).toBe(422);
    expect(body).toEqual({
      errors: { ending: ["muss am oder nach dem 31.01.2026 liegen"] },
      human_readable_descriptions: ["Ending muss am oder nach dem 31.01.2026 liegen"],
    });
  });

  it("returns the errors by attribute for an invalid person", async () => {
    const { status, body } = await apiJson("/v2/people", {
      method: "POST",
      body: JSON.stringify({
        person: { type: "Person", first_name: "", last_name: "Invalid", rate_group_id: 1, hidden: false },
        tags: [], phone_numbers: [], addresses: [],
      }),
    });

    expect(status).toBe(422);
    expect(body).toEqual({ first_name: ["can't be blank"] });
  });

  it("returns 404 for an unknown record", async () => {
    expect((await api("/v2/invoices/99999999")).status).toBe(404);
  });
});
