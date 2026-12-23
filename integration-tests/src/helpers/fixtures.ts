import { api, apiArray } from "./setup.js";

// Employee 2 in seed.sql. Belongs to "SWO Angestellte", the group the cost group report covers.
export const SEED_EMPLOYEE_ID = 2;
export const SEED_COSTGROUP_NUMBER = 100;
export const SEED_CATEGORY_ID = 1;

let counter = 0;

/** A name no other test, file or earlier run has used. */
export function unique(prefix: string): string {
  counter += 1;
  return `${prefix} ${Date.now()}-${counter}`;
}

export async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await api(path, { method: "POST", body: JSON.stringify(body) });
  if (res.status !== 200) {
    throw new Error(`POST ${path} failed: ${res.status} ${(await res.text()).slice(0, 500)}`);
  }
  return (await res.json()) as T;
}

export interface Customer {
  id: number;
  addressId: number;
  lastName: string;
  rateGroupId: number;
}

export async function createCustomer(): Promise<Customer> {
  const [rateGroup] = await apiArray<{ id: number }>("/v2/rate_groups");
  const lastName = unique("Fixture");
  const person = await post<{ id: number; addresses: { id: number }[] }>("/v2/people", {
    person: {
      type: "Person", first_name: "Petra", last_name: lastName, email: `${lastName.replace(" ", "-")}@example.com`,
      rate_group_id: rateGroup.id, hidden: false, comment: "",
    },
    tags: [],
    phone_numbers: [],
    addresses: [{ city: "Teststadt", country: "Schweiz", zip: 8000, street: "Fixturestrasse", street_number: "12a" }],
  });
  return { id: person.id, addressId: person.addresses[0].id, lastName, rateGroupId: rateGroup.id };
}

/** Efforts are entered in minutes and billed in hours. */
export async function createHourlyRateUnit(): Promise<{ id: number }> {
  return post("/v2/rate_units", {
    name: unique("Stunden"), billing_unit: "CHF / h", effort_unit: "h", factor: 60, is_time: true, archived: false,
  });
}

export interface ProjectFixture {
  id: number;
  name: string;
  customer: Customer;
  positionId: number;
  rateUnitId: number;
  serviceName: string;
}

/** A project with one position: CHF 120.00 per hour, 8.1% VAT. */
export async function createProject(): Promise<ProjectFixture> {
  const customer = await createCustomer();
  const rateUnit = await createHourlyRateUnit();
  const serviceName = unique("Service");
  const service = await post<{ id: number }>("/v2/services", {
    name: serviceName, description: "", vat: 0.081, archived: false,
  });
  const name = unique("Project");
  const project = await post<{ id: number; positions: { id: number }[] }>("/v2/projects", {
    accountant_id: SEED_EMPLOYEE_ID, address_id: customer.addressId, customer_id: customer.id,
    description: "Fixture project", name, rate_group_id: customer.rateGroupId,
    location_id: null, deadline: null, fixed_price: null, archived: false, chargeable: true, vacation_project: false,
    positions: [
      { description: "Fixture position", order: 1, price_per_rate: 12000, rate_unit_id: rateUnit.id, service_id: service.id, vat: 0.081 },
    ],
    costgroup_distributions: [{ costgroup_number: SEED_COSTGROUP_NUMBER, weight: 100 }],
    category_distributions: [{ category_id: SEED_CATEGORY_ID, weight: 100 }],
    position_groupings: [],
  });
  return { id: project.id, name, customer, positionId: project.positions[0].id, rateUnitId: rateUnit.id, serviceName };
}

export async function createEffort(project: ProjectFixture, date: string, minutes: number): Promise<{ id: number }> {
  return post("/v2/project_efforts", {
    date, value: minutes, employee_id: SEED_EMPLOYEE_ID, position_id: project.positionId, costgroup_number: SEED_COSTGROUP_NUMBER,
  });
}

/**
 * Two VAT rates, a percentage and a fixed discount. Amounts are in Rappen:
 *
 *   3 x 100.00 at 8.1%                      30000
 *   2.5 x 80.50 at 2.6%                     20125
 *   subtotal                                50125
 *   10% discount: 5012, up to 5 Rappen      -5015
 *   fixed discount                           -500
 *   net                                     44610  (26699 at 8.1%, 17911 at 2.6%)
 *   VAT: 2163 + 466                          2629
 *   total                                   47239, printed and paid as CHF 472.40
 */
export function invoicePayload(project: ProjectFixture, overrides: Record<string, unknown> = {}) {
  return {
    accountant_id: SEED_EMPLOYEE_ID, address_id: project.customer.addressId, customer_id: project.customer.id,
    project_id: project.id, description: "Fixture invoice", name: unique("Invoice"),
    beginning: "2026-01-01", ending: "2026-01-31", fixed_price: null, fixed_price_vat: null,
    positions: [
      { description: "Pflegearbeiten", order: 1, amount: 3, price_per_rate: 10000, vat: 0.081, rate_unit_id: project.rateUnitId },
      { description: "Pflanzenlieferung", order: 2, amount: 2.5, price_per_rate: 8050, vat: 0.026, rate_unit_id: project.rateUnitId },
    ],
    discounts: [
      { name: "Rabatt", percentage: true, value: 0.1 },
      { name: "Gutschein", percentage: false, value: 500 },
    ],
    costgroup_distributions: [{ costgroup_number: SEED_COSTGROUP_NUMBER, weight: 100 }],
    ...overrides,
  };
}
