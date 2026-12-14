import { Prisma } from "@prisma/client";

// Today's date in Karachi as YYYY-MM-DD.
export const pkToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
export const addDays = (ymd: string, n: number) => { const d = new Date(ymd + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const asDate = (ymd: string) => new Date(ymd + "T00:00:00Z");

// Makes database rows look the way the web app expects: dates as YYYY-MM-DD, numbers as numbers.
export function clean<T>(row: T): T {
  if (row === null || row === undefined) return row;
  if (Array.isArray(row)) return row.map(clean) as T;
  if (typeof row !== "object" || row instanceof Date) return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (k === "password_hash" || k === "data") continue;
    if (v instanceof Date) out[k] = k === "date" ? v.toISOString().slice(0, 10) : v.toISOString();
    else if (v instanceof Prisma.Decimal) out[k] = Number(v);
    else out[k] = v;
  }
  return out as T;
}
