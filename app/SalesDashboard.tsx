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
  return <section aria-label="Sales dashboard" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="text-2xl font-semibold tracking-tight text-white">Sales</h2>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Date range" value={preset} onChange={(event) => choosePreset(event.target.value as Preset)} disabled={!timezone} className={input}>{presets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="Group by" value={interval} onChange={(event) => { const value = event.target.value as SalesInterval; setInterval(value); if (selection) setSelection({ ...selection, interval: value }); }} className={input}><option value="day">By day</option><option value="month">By month</option><option value="year">By year</option></select>
        <button aria-label="Refresh sales" disabled={loading} onClick={() => selection ? setSelection({ ...selection }) : setReload(reload + 1)} className={`${input} disabled:opacity-50`}>↻</button>
      </div>
    </div>
    {preset === "custom" && <form onSubmit={(event) => { event.preventDefault(); setSelection({ start, end, interval }); }} className="flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-col gap-2 text-xs text-slate-400">From<input type="date" required value={start} onChange={(event) => setStart(event.target.value)} className={input} /></label>
      <label className="flex min-w-0 flex-col gap-2 text-xs text-slate-400">To<input type="date" required min={start} value={end} onChange={(event) => setEnd(event.target.value)} className={input} /></label>
      <button disabled={!timezone || !start || !end || start > end} className="rounded-lg bg-cyan-300 px-5 py-2.5 text-sm font-semibold text-[#0b1220] hover:bg-cyan-200 disabled:opacity-50">Apply</button>
    </form>}
    {error && <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-200">{error}<button onClick={() => selection ? setSelection({ ...selection }) : setReload(reload + 1)} className="ml-3 underline">Retry</button></div>}
    {loading && <div role="status" className={`${panel} p-10 text-center text-slate-400`}>Loading sales…</div>}
    {!loading && !error && report && <>
      <div className={`${panel} p-6`}>
        <p className="text-sm text-slate-400">Total sales</p>
        <p className="mt-2 text-4xl font-semibold tracking-tight text-white">{money(report.totals.total_sales)} <span className="text-sm font-normal text-slate-500">{report.currency}</span></p>
        <p className="mt-3 text-xs text-slate-500">{periodLabel(report.start, "day")} – {periodLabel(report.end, "day")} · {report.timezone}</p>
      </div>
      <div className={`${panel} overflow-hidden`}><div className="max-h-[600px] overflow-auto"><table className="w-full text-right text-sm tabular-nums"><thead className="sticky top-0 bg-[#1b2737] text-xs text-slate-400"><tr><th scope="col" className="p-4 text-left capitalize">{report.interval}</th><th scope="col" className="p-4">Total sales</th></tr></thead><tbody>{report.rows.map((row) => <tr key={row.period} className="border-t border-white/[.06] hover:bg-white/[.03]"><th scope="row" className="whitespace-nowrap p-4 text-left font-normal text-slate-300">{periodLabel(row.period, report.interval)}</th><td className="whitespace-nowrap p-4 font-medium text-white">{money(row.total_sales)}</td></tr>)}</tbody><tfoot className="border-t border-white/15 bg-white/[.04] font-semibold"><tr><th scope="row" className="p-4 text-left">Total</th><td className="whitespace-nowrap p-4">{money(report.totals.total_sales)}</td></tr></tfoot></table></div></div>
    </>}
  </section>;
}
