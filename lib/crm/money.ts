import type { Discount, LineItem, Settings } from "./types";

/** Round to cents. Every sum in the CRM and the books goes through this. */
export const r2 = (n: number) => Math.round((Number(n) || 0) * 100 + Number.EPSILON * 100) / 100;
export const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + (Number(b) || 0), 0));

/** A line counts toward the total unless it is optional and the client did not pick it. */
export const lineCounts = (l: LineItem) => !l.optional || !!l.selected;
export const lineTotal = (l: LineItem) => r2((Number(l.qty) || 0) * (Number(l.unitPrice) || 0));
export const lineCost = (l: LineItem) => r2((Number(l.qty) || 0) * (Number(l.unitCost) || 0));

export type Totals = { subtotal: number; discount: number; taxable: number; taxRate: number; tax: number; total: number; cost: number; deposit: number };

/** Totals for a quote, job or invoice. The discount comes off before tax, spread over taxable lines pro rata. */
export function totals(
  doc: { items: LineItem[]; discount?: Discount; taxRateId?: string | null; deposit?: Discount },
  settings: Pick<Settings, "taxRates">,
  opts: { includeUnselected?: boolean } = {},
): Totals {
  const lines = doc.items.filter((l) => opts.includeUnselected || lineCounts(l));
  const subtotal = sum(lines.map(lineTotal));
  const cost = sum(lines.map(lineCost));
  const d = doc.discount;
  const discount = !d || !d.value ? 0 : Math.min(subtotal, r2(d.kind === "pct" ? (subtotal * d.value) / 100 : d.value));
  const taxableGross = sum(lines.filter((l) => l.taxable !== false).map(lineTotal));
  const taxable = subtotal ? r2(taxableGross - (discount * taxableGross) / subtotal) : 0;
  const rate = doc.taxRateId ? settings.taxRates.find((t) => t.id === doc.taxRateId)?.rate ?? 0 : 0;
  const tax = r2((taxable * rate) / 100);
  const total = r2(subtotal - discount + tax);
  const dep = doc.deposit;
  const deposit = !dep || !dep.value ? 0 : Math.min(total, r2(dep.kind === "pct" ? (total * dep.value) / 100 : dep.value));
  return { subtotal, discount, taxable, taxRate: rate, tax, total, cost, deposit };
}

export const money = (n: number | undefined | null, cents = true) => {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${v < 0 ? "-" : ""}$${s}`;
};

/** Terms code -> days until due. */
export const TERMS: { id: string; label: string; days: number }[] = [
  { id: "receipt", label: "Due on receipt", days: 0 },
  { id: "net7", label: "Net 7", days: 7 },
  { id: "net15", label: "Net 15", days: 15 },
  { id: "net30", label: "Net 30", days: 30 },
  { id: "net45", label: "Net 45", days: 45 },
  { id: "net60", label: "Net 60", days: 60 },
  { id: "custom", label: "Custom date", days: 0 },
];
export const termsDays = (t: string) => TERMS.find((x) => x.id === t)?.days ?? 0;
