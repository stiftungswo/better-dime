import { expect } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";
import { getAuthToken } from "./setup.js";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:38101";

export type Cell = string | number | null;

/** Downloads a file the way the frontend does: a plain link with the token in the query string. */
export async function download(path: string, params: Record<string, string> = {}): Promise<Response> {
  const query = new URLSearchParams({ token: await getAuthToken(), ...params });
  return fetch(`${BASE_URL}${path}?${query}`);
}

/** Checks that the response is a real PDF and returns its text with whitespace collapsed. */
export async function readPdf(res: Response): Promise<string> {
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("application/pdf");
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect(strFromU8(bytes.slice(0, 5))).toBe("%PDF-");
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
  return text.replace(/\s+/g, " ");
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function columnIndex(reference: string): number {
  const letters = reference.replace(/\d+/g, "");
  return [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/** Checks that the response is a real XLSX file and returns the rows of its first sheet. */
export async function readXlsx(res: Response): Promise<Cell[][]> {
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("spreadsheetml");
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const text = (xml: string) => decodeXml([...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

  const shared = files["xl/sharedStrings.xml"]
    ? [...strFromU8(files["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]))
    : [];
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);

  return [...sheet.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) => {
    const cells: Cell[] = [];
    for (const [, attributes, content = ""] of row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attributes.match(/\bt="(\w+)"/)?.[1];
      const value = content.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const index = columnIndex(attributes.match(/\br="([A-Z]+\d+)"/)![1]);
      while (cells.length < index) cells.push(null);
      if (type === "inlineStr") cells.push(text(content));
      else if (value === undefined) cells.push(null);
      else if (type === "s") cells.push(shared[Number(value)]);
      else cells.push(type === "str" ? decodeXml(value) : Number(value));
    }
    return cells;
  });
}

/** Turns a report into one object per row, keyed by its header, and picks the only row where `column` is `value`. */
export function findRow(rows: Cell[][], column: string, value: Cell): Record<string, Cell> {
  const [header, ...body] = rows;
  const matches = body.filter((row) => row[header.indexOf(column)] === value);
  expect(matches, `rows where ${column} is ${value}`).toHaveLength(1);
  return Object.fromEntries(header.map((name, index) => [name, matches[0][index] ?? null]));
}
