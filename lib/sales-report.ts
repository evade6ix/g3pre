export type SalesInterval = "day" | "month" | "year";
export const SALES_METRICS = ["total_sales", "orders", "gross_sales", "discounts", "returns", "net_sales", "shipping_charges", "taxes"] as const;
export type SalesMetric = typeof SALES_METRICS[number];
export type SalesValues = Record<SalesMetric, number>;
export type SalesRow = SalesValues & { period: string };
export type SalesReport = {
  start: string; end: string; interval: SalesInterval; currency: string; timezone: string;
  totals: SalesValues; rows: SalesRow[]; fetchedAt: string;
};

export function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900 &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function periodKeys(start: string, end: string, interval: SalesInterval): string[] {
  const date = new Date(`${start}T00:00:00Z`);
  if (interval !== "day") date.setUTCDate(1);
  if (interval === "year") date.setUTCMonth(0);
  const keys: string[] = [];
  while (date.toISOString().slice(0, 10) <= end) {
    keys.push(date.toISOString().slice(0, 10));
    if (keys.length > 1000) throw new Error("This range has more than 1,000 periods. Group by month or year, or choose a shorter range.");
    if (interval === "day") date.setUTCDate(date.getUTCDate() + 1);
    else if (interval === "month") date.setUTCMonth(date.getUTCMonth() + 1);
    else date.setUTCFullYear(date.getUTCFullYear() + 1);
  }
  return keys;
}

export function salesValues(row: Record<string, unknown>): SalesValues {
  return Object.fromEntries(SALES_METRICS.map((key) => {
    const value = row[key] == null ? 0 : Number(row[key]);
    if (!Number.isFinite(value)) throw new Error(`Shopify returned an invalid ${key} value.`);
    return [key, value];
  })) as SalesValues;
}

export function salesQueries(start: string, end: string, interval: SalesInterval) {
  if (!validDate(start) || !validDate(end) || start > end) throw new Error("Choose a valid start and end date, with the start on or before the end.");
  if (!["day", "month", "year"].includes(interval)) throw new Error("Choose day, month, or year.");
  periodKeys(start, end, interval);
  const base = `FROM sales SHOW ${SALES_METRICS.join(", ")}`;
  const dates = `SINCE ${start} UNTIL ${end}`;
  return {
    series: `${base} TIMESERIES ${interval} ${dates} ORDER BY ${interval} ASC LIMIT 1000`,
    totals: `${base} ${dates}`,
  };
}
