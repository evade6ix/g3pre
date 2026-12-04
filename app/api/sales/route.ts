import { NextResponse } from "next/server";
import { shopifyAdminFetch } from "../../../lib/shopify";
import { periodKeys, salesQueries, salesValues, type SalesInterval } from "../../../lib/sales-report";

type Table = { rows: Record<string, unknown>[] };
type Result = { tableData: Table | null; parseErrors: string[] };
type Shop = { currencyCode: string; ianaTimezone: string };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    if (params.get("metadata") === "1") {
      const { shop } = await shopifyAdminFetch<{ shop: Shop }>(`query SalesShop { shop { currencyCode ianaTimezone } }`);
      return NextResponse.json({ ok: true, currency: shop.currencyCode, timezone: shop.ianaTimezone }, { headers });
    }
    const start = params.get("start") || "";
    const end = params.get("end") || "";
    const interval = (params.get("interval") || "day") as SalesInterval;
    let queries;
    try { queries = salesQueries(start, end, interval); }
    catch (error) {
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Invalid range" }, { status: 400, headers });
    }
    const data = await shopifyAdminFetch<{ shop: Shop; series: Result; totals: Result }>(`
      query SalesReport($series: String!, $totals: String!) {
        shop { currencyCode ianaTimezone }
        series: shopifyqlQuery(query: $series) { tableData { rows } parseErrors }
        totals: shopifyqlQuery(query: $totals) { tableData { rows } parseErrors }
      }`, queries);
    for (const result of [data.series, data.totals]) {
      if (result.parseErrors.length) throw new Error(`Shopify report: ${result.parseErrors.join("; ")}`);
      if (!result.tableData) throw new Error("Shopify did not return a sales report. Please retry.");
    }
    const byPeriod = new Map(data.series.tableData!.rows.map((row) => [String(row[interval]).slice(0, 10), salesValues(row)]));
    const rows = periodKeys(start, end, interval).map((period) => ({ period, ...salesValues({}), ...byPeriod.get(period) }));
    return NextResponse.json({ ok: true, start, end, interval, currency: data.shop.currencyCode, timezone: data.shop.ianaTimezone,
      totals: salesValues(data.totals.tableData!.rows[0] || {}), rows, fetchedAt: new Date().toISOString() }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load sales";
    const denied = /access denied|read_reports|protected customer|permission/i.test(message);
    return NextResponse.json({ ok: false, error: denied
      ? "Shopify reporting access is unavailable. The existing Shopify app needs read_reports and the required protected customer data access to show sales analytics."
      : "Could not load the Shopify sales report. Please retry.", }, { status: denied ? 403 : 502, headers });
  }
}
