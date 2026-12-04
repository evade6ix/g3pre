"use client";

import { useEffect, useState } from "react";
import type { SalesInterval, SalesReport } from "../lib/sales-report";

type Preset = "today" | "yesterday" | "last7" | "last30" | "month" | "lastMonth" | "year" | "lastYear" | "custom";
const presets: [Preset, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["last7", "Last 7 days"], ["last30", "Last 30 days"], ["month", "This month"], ["lastMonth", "Last month"], ["year", "This year"], ["lastYear", "Last year"], ["custom", "Custom range"]];
const panel = "rounded-2xl border border-white/10 bg-[#151e2c]";
const input = "rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300 [color-scheme:dark]";

export function presetRange(preset: Preset, timezone: string) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const end = new Date(`${today}T00:00:00Z`);
  const start = new Date(end);
  if (preset === "yesterday") { start.setUTCDate(start.getUTCDate() - 1); end.setUTCDate(end.getUTCDate() - 1); }
  if (preset === "last7") start.setUTCDate(start.getUTCDate() - 6);
  if (preset === "last30") start.setUTCDate(start.getUTCDate() - 29);
  if (preset === "month") start.setUTCDate(1);
  if (preset === "lastMonth") { start.setUTCDate(1); start.setUTCMonth(start.getUTCMonth() - 1); end.setUTCDate(0); }
  if (preset === "year") { start.setUTCMonth(0, 1); }
  if (preset === "lastYear") { start.setUTCFullYear(start.getUTCFullYear() - 1, 0, 1); end.setUTCMonth(0, 0); }
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function periodLabel(value: string, interval: SalesInterval) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", ...(interval !== "year" ? { month: "short" as const } : {}), ...(interval === "day" ? { day: "numeric" as const } : {}) }).format(new Date(`${value}T00:00:00Z`));
}

export default function SalesDashboard() {
  const [timezone, setTimezone] = useState("");
  const [preset, setPreset] = useState<Preset>("month");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [interval, setInterval] = useState<SalesInterval>("day");
  const [selection, setSelection] = useState<{ start: string; end: string; interval: SalesInterval } | null>(null);
  const [report, setReport] = useState<SalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/sales?metadata=1", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Unable to load store settings");
        const range = presetRange("month", data.timezone);
        setTimezone(data.timezone); setStart(range.start); setEnd(range.end);
        setSelection({ ...range, interval: "day" });
      } catch (cause) {
        if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : "Unable to load store settings"); setLoading(false); }
      }
    })();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    setLoading(true); setError(""); setReport(null);
    void (async () => {
      try {
        const response = await fetch(`/api/sales?${new URLSearchParams(selection)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Unable to load sales");
        setReport(data);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Unable to load sales");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [selection]);

  function choosePreset(value: Preset) {
    setPreset(value);
    if (value === "custom" || !timezone) return;
    const range = presetRange(value, timezone);
    const grouping = value === "year" || value === "lastYear" ? "month" : "day";
    setStart(range.start); setEnd(range.end); setInterval(grouping);
    setSelection({ ...range, interval: grouping });
  }

  const money = (value: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: report?.currency || "CAD" }).format(value);
  const number = (value: number) => value.toLocaleString("en-CA");

  return <section aria-label="Sales dashboard" className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-3xl font-semibold tracking-tight text-white">Sales</h2><p className="mt-2 text-sm text-slate-400">Total sales across your store, directly from Shopify.</p></div><button disabled={loading} onClick={() => selection ? setSelection({ ...selection }) : setReload(reload + 1)} className={`${input} disabled:opacity-50`}>{loading ? "Loading…" : "↻ Refresh sales"}</button></div>
    <form onSubmit={(event) => { event.preventDefault(); setSelection({ start, end, interval }); }} className={`${panel} flex flex-wrap items-end gap-4 p-5`}>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-400">Date range<select value={preset} onChange={(event) => choosePreset(event.target.value as Preset)} disabled={!timezone} className={input}>{presets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="flex min-w-0 flex-col gap-2 text-xs font-medium text-slate-400">From<input type="date" required value={start} onChange={(event) => { setPreset("custom"); setStart(event.target.value); }} className={input} /></label>
      <label className="flex min-w-0 flex-col gap-2 text-xs font-medium text-slate-400">To<input type="date" required min={start} value={end} onChange={(event) => { setPreset("custom"); setEnd(event.target.value); }} className={input} /></label>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-400">Group by<select value={interval} onChange={(event) => { const value = event.target.value as SalesInterval; setInterval(value); if (start && end && start <= end) setSelection({ start, end, interval: value }); }} className={input}><option value="day">Day</option><option value="month">Month</option><option value="year">Year</option></select></label>
      <button disabled={!timezone || !start || !end || start > end} className="rounded-lg bg-cyan-300 px-5 py-2.5 text-sm font-semibold text-[#0b1220] hover:bg-cyan-200 disabled:opacity-50">Apply</button>
    </form>
    {error && <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-200">{error}<button onClick={() => selection ? setSelection({ ...selection }) : setReload(reload + 1)} className="ml-3 underline">Retry</button></div>}
    {loading && <div role="status" className={`${panel} p-14 text-center text-slate-400`}>Loading your sales from Shopify…</div>}
    {!loading && !error && report && <>
      <p className="text-xs text-slate-400">{periodLabel(report.start, "day")} – {periodLabel(report.end, "day")} · {report.currency} · {report.timezone} · Updated {new Date(report.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
      <div className="grid gap-4 sm:grid-cols-3">{[["Total sales", money(report.totals.total_sales), "After discounts and returns, including shipping and taxes"], ["Orders", number(report.totals.orders), "Orders reported by Shopify for this period"], ["Net sales", money(report.totals.net_sales), "Product sales after discounts and returns"]].map(([label, value, hint]) => <div key={label} className={`${panel} p-5`}><p className="text-sm text-slate-400">{label}</p><p className="mt-3 break-words text-3xl font-semibold text-white">{value}</p><p className="mt-2 text-xs leading-5 text-slate-500">{hint}</p></div>)}</div>
      <div className={`${panel} p-5 sm:p-6`}><h3 className="font-semibold">Total sales over time</h3><p className="mt-1 text-xs text-slate-500">Grouped by {report.interval} · {report.currency}</p><SalesChart report={report} money={money} /></div>
      <div className={`${panel} overflow-hidden`}><div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-5"><h3 className="font-semibold">Sales by {report.interval}</h3><span className="text-xs text-slate-500">{report.rows.length} periods · dates include both endpoints</span></div><div className="max-h-[560px] overflow-auto"><table className="w-full text-right text-sm tabular-nums"><thead className="sticky top-0 bg-[#1b2737] text-xs text-slate-400"><tr><th scope="col" className="p-4 text-left capitalize">{report.interval}</th><th scope="col" className="p-4">Total sales</th><th scope="col" className="p-4">Orders</th><th scope="col" className="p-4">Net sales</th></tr></thead><tbody>{report.rows.map((row) => <tr key={row.period} className="border-t border-white/[.06] hover:bg-white/[.03]"><th scope="row" className="whitespace-nowrap p-4 text-left font-normal text-slate-300">{periodLabel(row.period, report.interval)}</th><td className="whitespace-nowrap p-4 font-medium text-cyan-200">{money(row.total_sales)}</td><td className="p-4 text-slate-300">{number(row.orders)}</td><td className="whitespace-nowrap p-4 text-slate-300">{money(row.net_sales)}</td></tr>)}</tbody><tfoot className="border-t border-white/15 bg-white/[.04] font-semibold"><tr><th scope="row" className="p-4 text-left">Total</th><td className="whitespace-nowrap p-4">{money(report.totals.total_sales)}</td><td className="p-4">{number(report.totals.orders)}</td><td className="whitespace-nowrap p-4">{money(report.totals.net_sales)}</td></tr></tfoot></table></div></div>
      <p className="text-xs leading-5 text-slate-500">Uses Shopify’s sales report across all channels. Returns and adjustments appear on the date Shopify records them. Recent sales can take time to appear in Shopify analytics.</p>
    </>}
  </section>;
}

function SalesChart({ report, money }: { report: SalesReport; money: (value: number) => string }) {
  const values = report.rows.map((row) => row.total_sales);
  const low = Math.min(0, ...values); const high = Math.max(0, ...values);
  const span = high - low || 1;
  const x = (i: number) => 85 + i * 850 / Math.max(1, values.length - 1);
  const y = (value: number) => 20 + (high - value) / span * 180;
  const path = values.map((value, i) => `${i ? "L" : "M"}${x(i)},${y(value)}`).join(" ");
  return <><div className="mt-6 overflow-x-auto"><svg viewBox="0 0 960 250" role="img" aria-label={`Total sales by ${report.interval}. Exact amounts are listed in the table below.`} className="h-auto min-w-[520px] w-full">
    {[high, (high + low) / 2, low].map((value, i) => <g key={i}><line x1="85" x2="935" y1={y(value)} y2={y(value)} stroke="#ffffff15" /><text x="75" y={y(value) + 4} textAnchor="end" fill="#94a3b8" fontSize="11">{money(value)}</text></g>)}
    <line x1="85" x2="935" y1={y(0)} y2={y(0)} stroke="#ffffff30" /><path d={path} fill="none" stroke="#67e8f9" strokeWidth="2.5" />
    {report.rows.map((row, i) => <circle key={row.period} cx={x(i)} cy={y(row.total_sales)} r={values.length > 100 ? 1.5 : 3} fill="#67e8f9"><title>{periodLabel(row.period, report.interval)}: {money(row.total_sales)}</title></circle>)}
    {[0, Math.floor((values.length - 1) / 2), values.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => report.rows[i] && <text key={i} x={x(i)} y="235" textAnchor={i === 0 ? "start" : i === values.length - 1 ? "end" : "middle"} fill="#94a3b8" fontSize="11">{periodLabel(report.rows[i].period, report.interval)}</text>)}
  </svg></div>{values.every((value) => value === 0) && <p className="text-center text-sm text-slate-400">No sales activity in this date range.</p>}</>;
}
