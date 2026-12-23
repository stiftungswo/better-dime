import { beforeAll, describe, expect, it } from "vitest";
import { apiJson } from "../helpers/setup.js";
import { createEffort, createProject, invoicePayload, post } from "../helpers/fixtures.js";
import type { ProjectFixture } from "../helpers/fixtures.js";
import { download, readPdf } from "../helpers/files.js";

interface Invoice {
  id: number;
  beginning: string;
  ending: string;
  created_at: string;
  breakdown: Record<string, unknown>;
  positions: { id: number; description: string; amount: number; price_per_rate: number; vat: number; calculated_total: number }[];
  discounts: { id: number; name: string; percentage: boolean; value: number }[];
}

// The calculation behind these amounts is written out at invoicePayload.
describe("Invoice amounts", () => {
  let project: ProjectFixture;
  let invoiceId: number;

  beforeAll(async () => {
    project = await createProject();
    invoiceId = (await post<Invoice>("/v2/invoices", invoicePayload(project))).id;
  });

  it("returns the breakdown as JSON numbers in Rappen", async () => {
    const { status, body } = await apiJson<Invoice>(`/v2/invoices/${invoiceId}`);

    expect(status).toBe(200);
    expect(body.breakdown).toEqual({
      discounts: [{ name: "Rabatt (10.0%)", value: -5012 }, { name: "Gutschein", value: -500 }],
      discountTotal: -5515,
      rawTotal: 44610,
      subtotal: 50125,
      total: 47239,
      vatTotal: 2629,
      rounding: 1,
    });
  });

  it("returns positions and discounts with their decimals", async () => {
    const { body } = await apiJson<Invoice>(`/v2/invoices/${invoiceId}`);

    expect(body.positions).toMatchObject([
      { description: "Pflegearbeiten", amount: 3, price_per_rate: 10000, vat: 0.081, calculated_total: 30000 },
      { description: "Pflanzenlieferung", amount: 2.5, price_per_rate: 8050, vat: 0.026, calculated_total: 20125 },
    ]);
    expect(body.discounts).toMatchObject([
      { name: "Rabatt", percentage: true, value: 0.1 },
      { name: "Gutschein", percentage: false, value: 500 },
    ]);
  });

  it("returns dates and timestamps in the format the frontend expects", async () => {
    const { body } = await apiJson<Invoice>(`/v2/invoices/${invoiceId}`);

    expect(body.beginning).toBe("2026-01-01");
    expect(body.ending).toBe("2026-01-31");
    expect(body.created_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it("prints the same amounts on the invoice", async () => {
    const text = await readPdf(await download(`/v2/invoices/${invoiceId}/print.pdf`));

    expect(text).toContain("Pflegearbeiten 100.00 CHF / h 3.0 8.1% 300.00");
    expect(text).toContain("Pflanzenlieferung 80.50 CHF / h 2.5 2.6% 201.25");
    expect(text).toContain("Abzüge total -55.15");
    expect(text).toContain("8.1% 100 266.99 21.63");
    expect(text).toContain("2.6% 100 179.11 4.66");
    expect(text).toContain("Total 472.40");
    expect(text).toContain("01.01.2026 - 31.01.2026");
  });

  it("prints the payable total and both addresses on the QR bill", async () => {
    const text = await readPdf(await download(`/v2/invoices/${invoiceId}/print_qr_bill.pdf`));

    expect(text).toContain("472.40");
    expect(text).toContain("Teststrasse 1");
    expect(text).toContain("Fixturestrasse 12a");
  });

  it("removes positions and discounts that are missing from an update", async () => {
    const created = await post<Invoice>("/v2/invoices", invoicePayload(project));
    const { status } = await apiJson(`/v2/invoices/${created.id}`, {
      method: "PUT",
      body: JSON.stringify(invoicePayload(project, { positions: [created.positions[0]], discounts: [] })),
    });
    expect(status).toBe(200);

    const { body } = await apiJson<Invoice>(`/v2/invoices/${created.id}`);
    expect(body.positions.map((position) => position.id)).toEqual([created.positions[0].id]);
    expect(body.discounts).toEqual([]);
    // 300.00 plus 8.1% VAT
    expect(body.breakdown).toMatchObject({ subtotal: 30000, vatTotal: 2430, total: 32430 });
  });

  it("splits a fixed price into net amount and VAT", async () => {
    const created = await post<Invoice>(
      "/v2/invoices",
      invoicePayload(project, { fixed_price: 108100, fixed_price_vat: 0.081 }),
    );

    expect(created.breakdown).toMatchObject({ total: 108100, vatTotal: 8100 });
  });

  it("bills a project's efforts in hours over their date range", async () => {
    const billed = await createProject();
    await createEffort(billed, "2026-03-02", 90);
    await createEffort(billed, "2026-03-05", 60);

    const invoice = await post<Invoice>(`/v2/projects/${billed.id}/create_invoice`);

    expect(invoice.beginning).toBe("2026-03-02");
    expect(invoice.ending).toBe("2026-03-05");
    expect(invoice.positions).toMatchObject([{ amount: 2.5, price_per_rate: 12000, vat: 0.081, calculated_total: 30000 }]);
    expect(invoice.breakdown).toMatchObject({ subtotal: 30000, vatTotal: 2430, total: 32430, rounding: 0 });
  });
});
