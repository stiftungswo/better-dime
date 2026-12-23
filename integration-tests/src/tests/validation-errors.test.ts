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
