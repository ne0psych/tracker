import type { TrackerEntry } from "../../db/db.js";

export function eventData(entry: TrackerEntry): Record<string, unknown> | null {
  if (!entry.dataJson) return null;
  try {
    const value: unknown = JSON.parse(entry.dataJson);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function numberField(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function textField(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function entriesOfKind(entries: TrackerEntry[], kind: string): { entry: TrackerEntry; data: Record<string, unknown> }[] {
  return entries.flatMap((entry) => {
    if (entry.deletedAt) return [];
    const data = eventData(entry);
    return data?.kind === kind ? [{ entry, data }] : [];
  });
}

export function localIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function weekStart(date = new Date()): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localIsoDate(monday);
}

export function currencyLabel(amount: number, currency = "USD"): string {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
}
