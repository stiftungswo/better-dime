import { describe, it, expect, beforeAll } from "vitest";
import { api, apiPaginated } from "../helpers/setup.js";
import { createEffort, createProject, post } from "../helpers/fixtures.js";
import type { ProjectFixture } from "../helpers/fixtures.js";
import { download, findRow, readPdf, readXlsx } from "../helpers/files.js";
import { signIn } from "../helpers/auth.js";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:38101";

let token: string;

beforeAll(async () => {
  const result = await signIn();
  token = result.token;
});

function tokenUrl(path: string, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ token, ...extra });
  return `${BASE_URL}${path}?${params}`;
}

describe("JSON reports (header auth only)", () => {
  it("GET /v2/reports/daily returns data", async () => {
    const res = await api("/v2/reports/daily?from=2026-01-01&to=2026-01-31");
    expect(res.status).toBe(200);
  });
});

describe("XLSX reports", () => {
  let project: ProjectFixture;
  let period: Record<string, string>;

  beforeAll(async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    // The revenue report also filters by the project's creation time, so the range has to include today.
    period = { from: day(-1), to: day(1), start: day(-1), end: day(1) };
    project = await createProject();
    await createEffort(project, day(-1), 90);
    await createEffort(project, day(0), 60);
    await post(`/v2/projects/${project.id}/create_invoice`);
  });

  async function report(path: string, extra: Record<string, string> = {}) {
    return readXlsx(await download(`/v2/reports/${path}.xlsx`, { ...period, ...extra }));
  }

  it("revenue shows effort and invoice totals in CHF", async () => {
    const row = findRow(await report("revenue"), "Name", project.name);

    expect(row).toMatchObject({
      Typ: "Projekt",
      Auftraggeber: `Petra ${project.customer.lastName}`,
      "Verantwortliche Person": "Mitarbeiter Muster",
      "Umsatz CHF (Rechnung)": 324,
      "100, Default": 324,
    });
  });

  it("costgroup shows hours per employee and cost group", async () => {
    const row = findRow(await report("costgroup"), "Name", "Mitarbeiter Muster");

    // Other tests also enter efforts for this employee, so only the relation is fixed.
    expect(row["100, Default, Stunden"]).toBeGreaterThanOrEqual(2.5);
    expect(row.Total).toBe(row["100, Default, Stunden"]);
    expect(row["100, Default, (%)"]).toBe(1);
  });

  it("service_hours/project shows the project's hours", async () => {
    const row = findRow(await report("service_hours/project"), "Projekt", project.name);
    expect(row).toMatchObject({ "Projekt ID": project.id, [project.serviceName]: 2.5 });
  });

  it("service_hours/project_category shows the category's hours", async () => {
    const row = findRow(await report("service_hours/project_category"), "Tätigkeitsbereich", "Default Category");
    expect(row[project.serviceName]).toBe(2.5);
  });

  it("service_hours/project_split shows the project's hours", async () => {
    const row = findRow(await report("service_hours/project_split"), "Projekt", project.name);
    expect(row).toMatchObject({ "Projekt ID": project.id, [project.serviceName]: 2.5 });
  });

  it("service_costs/project shows the costs without and with VAT", async () => {
    const without = findRow(await report("service_costs/project"), "Projekt", project.name);
    expect(without).toMatchObject({ [project.serviceName]: 300, Total: 300 });

    const included = findRow(await report("service_costs/project", { with_vat: "true" }), "Projekt", project.name);
    expect(included).toMatchObject({ [project.serviceName]: 324.3, Total: 324.3 });
  });

  it.each([
    ["project", "project"],
    ["category", "project_category"],
    ["project_split", "project_split"],
  ])("service_hours grouped by %s redirects to %s.xlsx", async (groupBy, target) => {
    const res = await fetch(tokenUrl("/v2/reports/service_hours", { ...period, group_by: groupBy }), {
      redirect: "manual",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get("location")!).pathname).toBe(`/v2/reports/service_hours/${target}.xlsx`);
  });

  it("GET /v2/reports/service_costs redirects to xlsx", async () => {
    const res = await fetch(tokenUrl("/v2/reports/service_costs", { start: "2026-01-01", end: "2026-01-31" }), {
      redirect: "manual",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(302);
  });
});

describe("PDF reports (token param auth)", () => {
  it("GET /v2/reports/employees_report.pdf returns a PDF", async () => {
    const employees = await apiPaginated<{ id: number }>("/v2/employees");
    const ids = employees.data.slice(0, 2).map((e) => e.id).join(",");
    const res = await fetch(tokenUrl("/v2/reports/employees_report.pdf", { from: "2026-01-01", to: "2026-06-01", employee_ids: ids }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/pdf");
  });

  it("GET /v2/reports/project_report/:id.pdf shows efforts and costs", async () => {
    const project = await createProject();
    await createEffort(project, "2026-03-02", 150);

    const text = await readPdf(
      await download(`/v2/reports/project_report/${project.id}.pdf`, { from: "2026-03-01", to: "2026-03-31" }),
    );

    expect(text).toContain(project.name);
    expect(text).toContain("02.03.2026 2.5");
    expect(text).toContain("2.5 h * 120.0 CHF / h 300.00");
  });

  it("GET /v2/reports/project_report/:id.pdf adds up several efforts of a day in one line", async () => {
    const project = await createProject();
    await createEffort(project, "2026-03-02", 60);
    await createEffort(project, "2026-03-02", 90);
    await createEffort(project, "2026-03-03", 30);

    const text = await readPdf(
      await download(`/v2/reports/project_report/${project.id}.pdf`, { from: "2026-03-01", to: "2026-03-31" }),
    );

    expect(text.match(/0[23]\.03\.2026 \d+\.\d/g)).toEqual(["02.03.2026 2.5", "03.03.2026 0.5"]);
    expect(text).toContain("3.0 h * 120.0 CHF / h 360.00");
  });

  it.skip("GET /v2/reports/:id.pdf returns a PDF — route exists but action is not implemented", async () => {
    const projects = await apiPaginated<{ id: number }>("/v2/projects");
    expect(projects.data.length).toBeGreaterThan(0);
    const id = projects.data[0].id;
    const res = await fetch(tokenUrl(`/v2/reports/${id}.pdf`));
    expect(res.status).toBe(200);
  });
});
