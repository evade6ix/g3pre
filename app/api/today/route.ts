import { env } from "../../../lib/env";
import { shopifyAdminFetch } from "../../../lib/shopify";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Item = {
  title: string;
  variantTitle: string | null;
  sku: string | null;
  currentQuantity: number;
  image: { url: string } | null;
};
type Order = {
  id: string;
  legacyResourceId: string;
  name: string;
  createdAt: string;
  test: boolean;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string;
  currentTotalPriceSet: { shopMoney: { amount: string } };
  lineItems: Page<Item>;
};

const items = `nodes { title variantTitle sku currentQuantity image { url(transform: { maxWidth: 96, maxHeight: 96 }) } }
  pageInfo { hasNextPage endCursor }`;

// Find the first second of the shop's calendar day, including on DST transitions.
function dayStart(now: Date, timeZone: string) {
  const calendar = new Intl.DateTimeFormat("en-CA", { timeZone });
  const today = calendar.format(now);
  let high = Math.floor(now.getTime() / 1000);
  let low = high - 36 * 3600;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (calendar.format(mid * 1000) === today) high = mid;
    else low = mid + 1;
  }
  return new Date(high * 1000).toISOString();
}

export async function GET() {
  try {
    const { shop } = await shopifyAdminFetch<{ shop: { currencyCode: string; ianaTimezone: string } }>(
      "query TodayShop { shop { currencyCode ianaTimezone } }",
    );
    const now = new Date();
    const start = dayStart(now, shop.ianaTimezone);
    const query = `created_at:>='${start}' created_at:<='${now.toISOString()}'`;
    const orders = [];
    let after: string | null = null;
    do {
      const result: { orders: Page<Order> } = await shopifyAdminFetch(
        `
        query DailyOrders($query: String!, $after: String) {
          orders(first: 30, after: $after, query: $query, sortKey: CREATED_AT, reverse: true) {
            nodes {
              id legacyResourceId name createdAt test cancelledAt displayFinancialStatus displayFulfillmentStatus
              currentTotalPriceSet { shopMoney { amount } }
              lineItems(first: 12) { ${items} }
            }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        { query, after },
      );
      for (const order of result.orders.nodes) {
        if (order.test || order.cancelledAt || Date.parse(order.createdAt) < Date.parse(start)) continue;
        let page = order.lineItems;
        const lines = [...page.nodes];
        while (page.pageInfo.hasNextPage) {
          const more = await shopifyAdminFetch<{ order: { lineItems: Page<Item> } }>(
            `
            query DailyItems($id: ID!, $after: String!) {
              order(id: $id) { lineItems(first: 100, after: $after) { ${items} } }
            }`,
            { id: order.id, after: page.pageInfo.endCursor },
          );
          page = more.order.lineItems;
          lines.push(...page.nodes);
        }
        orders.push({
          name: order.name,
          createdAt: order.createdAt,
          url: `https://${env.shopifyStoreDomain}/admin/orders/${order.legacyResourceId}`,
          payment: order.displayFinancialStatus || "UNKNOWN",
          fulfillment: order.displayFulfillmentStatus,
          value: Number(order.currentTotalPriceSet.shopMoney.amount),
          items: lines,
        });
      }
      after = result.orders.pageInfo.hasNextPage ? result.orders.pageInfo.endCursor : null;
    } while (after);
    return Response.json(
      { orders, currency: shop.currencyCode, timezone: shop.ianaTimezone, updated: now },
      { headers },
    );
  } catch {
    return Response.json(
      { error: "Could not refresh today’s orders from Shopify." },
      { status: 502, headers },
    );
  }
}

export type TodayData = {
  orders: {
    name: string;
    createdAt: string;
    url: string;
    payment: string;
    fulfillment: string;
    value: number;
    items: Item[];
  }[];
  currency: string;
  timezone: string;
  updated: string;
};
