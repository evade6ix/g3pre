import { useEffect, useState } from "react";
import type { TodayData } from "./api/today/route";
import { Icon } from "./Workspace";

const status = (text: string) => text.toLowerCase().replaceAll("_", " ");

export default function Today() {
  const [data, setData] = useState<TodayData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [revision, refresh] = useState(0);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function sync() {
      if (running || document.hidden) return;
      running = true;
      setBusy(true);
      try {
        const response = await fetch("/api/today", { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setData(body);
        setError("");
      } catch (cause) {
        if (!controller.signal.aborted)
          setError((cause instanceof Error && cause.message) || "Shopify is unavailable.");
      } finally {
        running = false;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void sync();
    const timer = window.setInterval(sync, 60000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [revision]);

  const orders = data?.orders || [];
  const total = orders.reduce((sum, o) => sum + o.value, 0);
  const units = orders.flatMap((o) => o.items).reduce((sum, item) => sum + item.currentQuantity, 0);
  const money = (n: number) =>
    n.toLocaleString("en-CA", { style: "currency", currency: data?.currency || "CAD" });
  const time = (date: string) =>
    new Date(date).toLocaleTimeString("en-US", {
      timeZone: data?.timezone,
      hour: "numeric",
      minute: "2-digit",
    });
  const term = search.trim().toLowerCase();
  const matches = orders.filter((o) =>
    [o.name, ...o.items.flatMap((i) => [i.title, i.sku, i.variantTitle])]
      .join(" ")
      .toLowerCase()
      .includes(term),
  );
  const hours = Array<number>(24).fill(0);
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: data?.timezone,
    hour: "2-digit",
    hourCycle: "h23",
  });
  for (const order of orders) hours[Number(clock.format(new Date(order.createdAt)))] += order.value;
  const peak = Math.max(1, ...hours);

  return (
    <>
      <header className="page-heading">
        <div>
          <h1>Today</h1>
          {data && (
            <p>
              {new Date(data.updated).toLocaleDateString("en-US", {
                timeZone: data.timezone,
                dateStyle: "full",
              })}{" "}
              · {data.timezone}
            </p>
          )}
        </div>
        <button className="refresh" disabled={busy} onClick={() => refresh((n) => n + 1)}>
          <Icon name="refresh" />
          {busy ? "Syncing…" : "Refresh"}
        </button>
      </header>
      {error && (
        <p role="alert" className="mb-5 text-amber-200">
          {error} {data && "Showing the last successful update."}
        </p>
      )}
      {!data ? (
        <p role="status">{busy ? "Loading Shopify orders…" : "Refresh to try again."}</p>
      ) : (
        <>
          <section className="metrics" aria-label="Daily totals">
            <div className="metric featured">
              <span>Order value · {data.currency}</span>
              <strong>{money(total)}</strong>
              <div className="bars" aria-label="Order value by hour">
                {hours.map((n, h) => (
                  <i
                    key={h}
                    title={h + ":00 · " + money(n)}
                    style={{ height: Math.max(6, (n / peak) * 100) + "%", opacity: n ? 1 : 0.2 }}
                  />
                ))}
              </div>
              <div className="axis">
                <span>12am</span>
                <span>6am</span>
                <span>12pm</span>
                <span>6pm</span>
              </div>
            </div>
            {(
              [
                ["orders", "Orders", orders.length],
                ["products", "Units sold", units],
                ["average", "Avg. order", orders.length ? money(total / orders.length) : "—"],
              ] as const
            ).map(([icon, label, value]) => (
              <div key={icon} className="metric">
                <div className={"tile " + icon}>
                  <Icon name={icon} />
                </div>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </section>
          <section className="feed">
            <div className="feed-head">
              <div>
                <h2>
                  Today’s orders <small>{matches.length}</small>
                </h2>
                <p>Updated {time(data.updated)} · Newest first</p>
              </div>
              <label>
                <Icon name="search" />
                <input
                  type="search"
                  aria-label="Search daily orders"
                  placeholder="Order, product or SKU"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            <div className="order-grid columns">
              <span>Order</span>
              <span>Products</span>
              <span>Status</span>
              <span>Value</span>
            </div>
            {matches.map((o) => (
              <article key={o.url} className="order-grid">
                <div>
                  <a href={o.url} target="_blank" rel="noopener noreferrer">
                    {o.name} ↗︎
                  </a>
                  <p>{time(o.createdAt)}</p>
                </div>
                <div className="lines">
                  {o.items.map((item, i) => (
                    <div className="line" key={i}>
                      {item.image ? (
                        <img src={item.image.url} alt="" width="42" height="42" loading="lazy" />
                      ) : (
                        <div className="placeholder">
                          <Icon name="products" />
                        </div>
                      )}
                      <div>
                        {item.title}
                        <p>
                          {[item.variantTitle !== "Default Title" && item.variantTitle, item.sku]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <b>×{item.currentQuantity}</b>
                    </div>
                  ))}
                </div>
                <div className="state">
                  <span className={o.payment === "PAID" ? "paid" : ""}>{status(o.payment)}</span>
                  <p>{status(o.fulfillment)}</p>
                </div>
                <strong>{money(o.value)}</strong>
              </article>
            ))}
            {!matches.length && (
              <p className="p-10 text-center">
                {orders.length ? "No matching orders." : "No orders yet today."}
              </p>
            )}
          </section>
          <p className="mt-4 text-xs text-slate-400">
            Current order totals include taxes and shipping. Test and cancelled orders are excluded.
          </p>
        </>
      )}
    </>
  );
}
