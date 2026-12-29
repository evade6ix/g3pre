import { NextResponse } from "next/server";
import { shopifyAdminFetch } from "../../../lib/shopify";
import { env } from "../../../lib/env";
import { getUnfulfilledOrders } from "../../../lib/orders";
import { unstable_cache } from "next/cache";
import { remainingQuantity } from "../../../lib/line-items";

type ProductNode = {
  id: string;
  title: string;
  handle: string;
  featuredImage?: {
    url: string;
  };
  metafield?: {
    value: string;
  };
};

type CollectionResponse = {
  collection: {
    products: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      edges: {
        node: ProductNode;
      }[];
    };
  } | null;
};

const collectionQuery = `
  query GetCollection($id: ID!, $cursor: String) {
    collection(id: $id) {
      products(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        edges { node {
          id title handle featuredImage { url(transform: { maxWidth: 400, maxHeight: 400 }) }
          metafield(namespace: "${env.releaseDateNamespace}", key: "${env.releaseDateKey}") { value }
        } }
      }
    }
  }
`;

const getCollectionProducts = unstable_cache(async (): Promise<ProductNode[]> => {
  const products: ProductNode[] = [];
  let cursor: string | null = null;
  const collectionId = `gid://shopify/Collection/${env.preorderCollectionId}`;

  do {
    const data: CollectionResponse = await shopifyAdminFetch<CollectionResponse>(collectionQuery, {
      id: collectionId,
      cursor,
    });
    if (!data.collection) throw new Error("Preorder collection not found");

    const page = data.collection.products;
    products.push(...page.edges.map(({ node }) => node));
    if (!page.pageInfo.hasNextPage) break;
    if (!page.pageInfo.endCursor || page.pageInfo.endCursor === cursor) {
      throw new Error("Shopify returned an incomplete collection page");
    }
    cursor = page.pageInfo.endCursor;
  } while (true);

  return products;
}, ["g3pre-preorder-collection-v2"], { revalidate: 60 });

function parseReleaseDate(dateStr: string | null): Date | null {
  if (!dateStr) return null;

  const cleaned = dateStr.replace(/(\d+)(st|nd|rd|th)/g, "$1");
  const parsed = new Date(cleaned);

  if (isNaN(parsed.getTime())) {
    const parts = cleaned.split(" ");
    if (parts.length === 2) {
      return new Date(`${parts[0]} 1, ${parts[1]}`);
    }
    return null;
  }

  return parsed;
}

type Stock = { available: number | null; oversell: boolean };
type StockNode = {
  id: string;
  tracksInventory: boolean;
  variants: {
    nodes: { sellableOnlineQuantity: number; inventoryPolicy: string; inventoryItem?: { tracked: boolean } }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };
};

async function readStock(ids: string[], cursor: string | null, detailed: boolean) {
  const data = await shopifyAdminFetch<{ nodes: (StockNode | null)[] }>(`
    query PreorderStock($ids: [ID!]!, $cursor: String) {
      nodes(ids: $ids) {
        ... on Product {
          id tracksInventory
          variants(first: 20, after: $cursor) {
            nodes { sellableOnlineQuantity inventoryPolicy ${detailed ? "inventoryItem { tracked }" : ""} }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }`, { ids, cursor });
  return data.nodes;
}

// Keep the order queue usable even if inventory access fails.
async function currentStock(ids: string[]) {
  const result = new Map<string, Stock>();
  let detailed = true;
  for (let i = 0; i < ids.length; i += 15) {
    const batch = ids.slice(i, i + 15);
    try {
      let rows: (StockNode | null)[];
      try {
        rows = await readStock(batch, null, detailed);
      } catch (error) {
        if (!detailed) throw error;
        detailed = false;
        rows = await readStock(batch, null, false);
      }
      for (const row of rows) {
        if (!row) continue;
        const variants = [...row.variants.nodes];
        let info = row.variants.pageInfo;
        const seen = new Set<string>();
        while (info.hasNextPage) {
          if (!info.endCursor || seen.has(info.endCursor)) throw new Error("Incomplete stock data");
          seen.add(info.endCursor);
          const [next] = await readStock([row.id], info.endCursor, detailed);
          if (!next) throw new Error("Missing product");
          variants.push(...next.variants.nodes);
          info = next.variants.pageInfo;
        }
        const tracked = variants.length > 0 && variants.every(v =>
          (v.inventoryItem?.tracked ?? (variants.length === 1 && row.tracksInventory)) &&
          Number.isFinite(v.sellableOnlineQuantity));
        result.set(row.id, {
          available: tracked ? variants.reduce((n, v) => n + Math.max(0, v.sellableOnlineQuantity), 0) : null,
          oversell: variants.some(v => v.inventoryPolicy === "CONTINUE"),
        });
      }
    } catch {
      console.warn("Could not load complete preorder stock");
    }
  }
  return result;
}

export async function GET() {
  try {
    const [collectionProducts, allOrders] = await Promise.all([
      getCollectionProducts(),
      getUnfulfilledOrders(),
    ]);
    const now = new Date();

    const orderMap: Record<string, number> = {};

    for (const order of allOrders) {
      for (const itemEdge of order.lineItems.edges) {
        const item = itemEdge.node;
        const productId = item.product?.id;

        if (!productId) continue;

        orderMap[productId] = (orderMap[productId] || 0) + remainingQuantity(item);
      }
    }

    const products = collectionProducts
      .map((p) => {
        const parsedDate = parseReleaseDate(p.metafield?.value || null);

        return {
          id: p.id,
          title: p.title,
          handle: p.handle,
          image: p.featuredImage?.url || null,
          rawDate: p.metafield?.value || null,
          releaseDate: parsedDate,
          orderCount: orderMap[p.id] || 0,
        };
      })
      .filter((p) => !p.releaseDate || p.releaseDate.getTime() >= now.getTime() || p.orderCount > 0)
      .sort((a, b) => (a.releaseDate?.getTime() ?? Number.MAX_SAFE_INTEGER) -
        (b.releaseDate?.getTime() ?? Number.MAX_SAFE_INTEGER));

    const stock = await currentStock(products.map(p => p.id));
    return NextResponse.json({
      ok: true,
      count: products.length,
      scannedUnfulfilledOrders: allOrders.length,
      products: products.map(p => ({ ...p, stock: stock.get(p.id) ?? null })),
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
