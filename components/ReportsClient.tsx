"use client";

// Reports client: preset period filters, results table, export buttons.

import { useCallback, useEffect, useState } from "react";
import { Download, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Calendar, Loader2 } from "lucide-react";
import { formatDay } from "@/lib/dates";
import type { ReportFilters, ReportPeriod } from "@/lib/server/report-filter";

const PH_OPTIONS = ["None", "Mild", "Moderate", "Severe"] as const;
const SEX_OPTIONS = ["Male", "Female"] as const;
const DISCHARGE_OPTIONS = ["Alive", "Died in hospital"] as const;
const RESIDENCE_OPTIONS = [
  "Kigali",
  "Northern",
  "Southern",
  "Eastern",
  "Western",
  "Foreign",
] as const;

const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "15d", label: "Last 15 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

interface ReportRow {
  clientId: string;
  patientName: string;
  surgeryDate: string | null;
  urgency: string;
  dischargeStatus: string;
  phSeverity: string;
  sex: string;
  residence: string;
  completion: string;
  // Additional clinical fields
  nyhaPreop: string;
  lvefPreop: string;
  paspPreop: string;
  tapsePreop: string;
  cpbTime: string;
  crossClampTime: string;
  procedures: string;
  icuLos: string;
  hospitalLos: string;
  nyhaDischarge: string;
  vitalStatus30d: string;
  readmission30d: string;
}

interface ReportsClientProps {
  role: "admin" | "viewer";
}

export function ReportsClient({ role }: ReportsClientProps) {
  const [filters, setFilters] = useState<ReportFilters>({ period: "30d" });
  const [counts, setCounts] = useState({ total: 0, complete: 0, incomplete: 0 });
  const [deidentified, setDeidentified] = useState(role === "viewer");
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [page, setPage] = useState(1);
  const [exportState, setExportState] = useState<{ format: "xlsx" | "csv"; phase: "running" | "done" | "error"; error?: string } | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: "asc" | "desc" }>({
    key: "surgeryDate",
    direction: "desc",
  });
  const [customDateOpen, setCustomDateOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const ROWS_PER_PAGE = 25;

  const loadCounts = useCallback(async (active: ReportFilters) => {
    const params = new URLSearchParams();
    if (active.period) params.set("period", active.period);
    if (active.from) params.set("from", active.from);
    if (active.to) params.set("to", active.to);
    if (active.ph) params.set("ph", active.ph);
    if (active.sex) params.set("sex", active.sex);
    if (active.dischargeStatus) params.set("dischargeStatus", active.dischargeStatus);
    if (active.completion) params.set("completion", active.completion);
    if (active.residence) params.set("residence", active.residence);
    const response = await fetch(`/api/reports/counts?${params.toString()}`);
    if (response.ok) setCounts(await response.json());
  }, []);

  const loadRows = useCallback(async (active: ReportFilters, pageNum = 1) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (active.period) params.set("period", active.period);
    if (active.from) params.set("from", active.from);
    if (active.to) params.set("to", active.to);
    if (active.ph) params.set("ph", active.ph);
    if (active.sex) params.set("sex", active.sex);
    if (active.dischargeStatus) params.set("dischargeStatus", active.dischargeStatus);
    if (active.completion) params.set("completion", active.completion);
    if (active.residence) params.set("residence", active.residence);
    params.set("page", String(pageNum));
    params.set("limit", String(ROWS_PER_PAGE));
    if (sortConfig.key) {
      params.set("sort", sortConfig.key);
      params.set("order", sortConfig.direction);
    }
    const response = await fetch(`/api/reports/rows?${params.toString()}`);
    if (response.ok) {
      const data = await response.json();
      setRows(data.rows);
    }
    setLoading(false);
  }, [sortConfig]);

  useEffect(() => {
    void loadCounts(filters);
    void loadRows(filters, 1);
    setPage(1);
  }, [filters, loadCounts, loadRows]);

  useEffect(() => {
    void loadRows(filters, page);
  }, [page, filters, loadRows]);

  const handleSort = (key: string) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
    }));
  };

  const exportUrl = (format: "xlsx" | "csv") => {
    const params = new URLSearchParams({ format, mode: "report" });
    if (deidentified) params.set("deidentified", "1");
    if (filters.period) params.set("period", filters.period);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.ph) params.set("ph", filters.ph);
    if (filters.sex) params.set("sex", filters.sex);
    if (filters.dischargeStatus) params.set("dischargeStatus", filters.dischargeStatus);
    if (filters.completion) params.set("completion", filters.completion);
    if (filters.residence) params.set("residence", filters.residence);
    return `/api/reports/export?${params.toString()}`;
  };

  const runExport = async (format: "xlsx" | "csv") => {
    setExportState({ format, phase: "running" });
    try {
      const res = await fetch(exportUrl(format), { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rhd-report-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportState({ format, phase: "done" });
    } catch (err) {
      setExportState({
        format,
        phase: "error",
        error: err instanceof Error ? err.message : "Export failed. Please try again.",
      });
    }
  };

  const periodLabels: Record<ReportPeriod, string> = {
    "7d": "7 days",
    "15d": "15 days",
    "30d": "30 days",
    all: "All time",
  };

  const statusBadge = (status: string) => {
    if (status === "Alive" || status === "Complete") {
      return <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">{status}</span>;
    }
    if (status === "Died in hospital" || status === "Incomplete") {
      return <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">{status}</span>;
    }
    return <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">{status}</span>;
  };

  const sortIcon = (key: string) => {
    if (sortConfig.key !== key) return <ChevronDown className="w-4 h-4 text-muted" />;
    return sortConfig.direction === "asc" ? <ChevronUp className="w-4 h-4 text-accent" /> : <ChevronDown className="w-4 h-4 text-accent" />;
  };

  const th = (label: string, key: string) => (
    <th
      className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted hover:text-accent cursor-pointer select-none"
      onClick={() => handleSort(key)}
      style={{ userSelect: "none" }}
    >
      <div className="flex items-center gap-1">{label} {sortIcon(key)}</div>
    </th>
  );

  return (
    <main className="mx-auto w-full max-w-[1400px] px-3 py-4">
      {/* Header with counts */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text)]">Reports</h1>
          <p className="text-sm text-muted">Research records by completion date</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 border border-border px-3 py-1 rounded">
            <span className="text-muted">Total:</span>
            <span className="font-mono text-lg font-semibold">{counts.total}</span>
          </div>
          <div className="flex items-center gap-2 border border-border px-3 py-1 rounded">
            <span className="text-muted">Complete:</span>
            <span className="font-mono text-lg font-semibold text-green-600">{counts.complete}</span>
          </div>
          <div className="flex items-center gap-2 border border-border px-3 py-1 rounded">
            <span className="text-muted">Incomplete:</span>
            <span className="font-mono text-lg font-semibold text-red-600">{counts.incomplete}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-4 grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
        {/* Period preset buttons + custom date */}
        <div className="lg:col-span-2">
          <label className="block mb-1 text-sm text-muted">Period (research date)</label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Report period">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, period: p.value }))}
                className={`flex min-h-[44px] items-center gap-1.5 rounded border px-3 py-1.5 text-sm font-medium transition-colors ${
                  filters.period === p.value
                    ? "bg-accent border-accent text-bg"
                    : "border-border bg-surface text-muted hover:border-accent hover:text-accent"
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCustomDateOpen(true);
                if (!customFrom) setCustomFrom(new Date().toISOString().slice(0, 10));
                if (!customTo) setCustomTo(new Date().toISOString().slice(0, 10));
              }}
              className="flex min-h-[44px] items-center gap-1.5 rounded border px-3 py-1.5 text-sm font-medium transition-colors border-border bg-surface text-muted hover:border-accent hover:text-accent"
            >
              <Calendar size={14} /> Custom date range
            </button>
          </div>
        </div>

        {/* Custom date range modal */}
        {customDateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setCustomDateOpen(false)}>
            <div
              className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="custom-date-title"
            >
              <div className="flex items-start justify-between">
                <h2 id="custom-date-title" className="text-lg font-semibold text-[var(--text)]">Custom date range</h2>
                <button
                  type="button"
                  onClick={() => setCustomDateOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-[var(--error)]"
                  aria-label="Close"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>
              <p className="mt-1 text-sm text-muted">Filter by the date the record was created (research done date).</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="block mb-1 text-sm text-muted">From</span>
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block mb-1 text-sm text-muted">To</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 font-mono"
                  />
                </label>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomDateOpen(false)}
                  className="flex min-h-[44px] items-center rounded border border-border px-4 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilters((prev) => ({
                      ...prev,
                      period: undefined,
                      from: customFrom || undefined,
                      to: customTo || undefined,
                    }));
                    setCustomDateOpen(false);
                    setPage(1);
                  }}
                  className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-4 font-medium text-bg"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PH severity */}
        <label className="block">
          <span className="block mb-1 text-sm text-muted">PH severity</span>
          <select
            value={filters.ph ?? "all"}
            onChange={(e) => setFilters((prev) => ({ ...prev, ph: e.target.value || undefined }))}
            className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 text-sm"
          >
            <option value="all">All</option>
            {PH_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        {/* Sex */}
        <label className="block">
          <span className="block mb-1 text-sm text-muted">Sex</span>
          <select
            value={filters.sex ?? "all"}
            onChange={(e) => setFilters((prev) => ({ ...prev, sex: e.target.value || undefined }))}
            className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 text-sm"
          >
            <option value="all">All</option>
            {SEX_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        {/* Discharge status */}
        <label className="block">
          <span className="block mb-1 text-sm text-muted">Discharge status</span>
          <select
            value={filters.dischargeStatus ?? "all"}
            onChange={(e) => setFilters((prev) => ({ ...prev, dischargeStatus: e.target.value || undefined }))}
            className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 text-sm"
          >
            <option value="all">All</option>
            {DISCHARGE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        {/* Completion */}
        <label className="block">
          <span className="block mb-1 text-sm text-muted">Completion</span>
          <select
            value={filters.completion ?? "all"}
            onChange={(e) => setFilters((prev) => ({ ...prev, completion: e.target.value as ReportFilters["completion"] }))}
            className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 text-sm"
          >
            <option value="all">All records</option>
            <option value="complete">Complete only</option>
          </select>
        </label>

        {/* Residence */}
        <label className="block">
          <span className="block mb-1 text-sm text-muted">Residence</span>
          <select
            value={filters.residence ?? "all"}
            onChange={(e) => setFilters((prev) => ({ ...prev, residence: e.target.value || undefined }))}
            className="w-full min-h-[44px] rounded border border-border bg-bg px-2 py-1.5 text-sm"
          >
            <option value="all">All</option>
            {RESIDENCE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        {/* Actions */}
        <div className="lg:col-span-6 flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={() => {
              setFilters({ period: "30d" });
              setPage(1);
            }}
            className="flex min-h-[44px] items-center gap-1.5 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            Clear filters
          </button>
          <div className="flex items-center gap-3 border-l border-border pl-3">
            <label className="relative flex min-h-[44px] cursor-pointer items-start gap-3 rounded border px-3 py-2 transition-colors hover:border-accent">
              <input
                type="checkbox"
                checked={deidentified}
                disabled={role === "viewer"}
                onChange={(e) => setDeidentified(e.target.checked)}
                className="peer sr-only"
              />
              <span className="mt-0.5">De-identify export</span>
            </label>
            <button
              type="button"
              onClick={() => void runExport("xlsx")}
              disabled={exportState?.phase === "running"}
              className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-3 text-bg disabled:opacity-60"
            >
              <Download size={16} /> Export Report (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => void runExport("csv")}
              disabled={exportState?.phase === "running"}
              className="flex min-h-[44px] items-center gap-1.5 rounded border border-border px-3 hover:border-accent disabled:opacity-60"
            >
              <Download size={16} /> Export Report (.csv)
            </button>
          </div>
        </div>
      </div>

      {/* Export progress dialog */}
      {exportState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-label="Export progress"
          >
            {exportState.phase === "running" && (
              <>
                <div className="flex items-center gap-3">
                  <Loader2 size={22} className="animate-spin text-accent" />
                  <h2 className="text-lg font-semibold text-[var(--text)]">Exporting report…</h2>
                </div>
                <p className="mt-4 text-sm text-muted">Building your {exportState.format.toUpperCase()} file. Please wait.</p>
              </>
            )}
            {exportState.phase === "done" && (
              <>
                <h2 className="text-lg font-semibold text-[var(--text)]">Export complete</h2>
                <p className="mt-4 text-sm text-muted">Your {exportState.format.toUpperCase()} report is ready.</p>
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setExportState(null)}
                    className="min-h-[40px] rounded-lg border border-border bg-white px-4 font-medium text-[var(--text)] hover:border-accent hover:text-accent"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
            {exportState.phase === "error" && (
              <>
                <h2 className="text-lg font-semibold text-error">Export failed</h2>
                <p className="mt-4 text-sm text-muted">{exportState.error ?? "Export failed. Please try again."}</p>
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setExportState(null)}
                    className="min-h-[40px] rounded-lg border border-border bg-white px-4 font-medium text-[var(--text)] hover:border-accent hover:text-accent"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Results table */}
      <div className="mt-4 rounded-card border border-border bg-surface overflow-hidden">
        {loading && rows.length === 0 && (
          <div className="flex min-h-[200px] items-center justify-center text-muted">
            Loading records…
          </div>
        )}

        {!loading && rows.length === 0 && (
          <div className="flex min-h-[200px] items-center justify-center text-muted">
            No records match the current filters.
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" role="grid">
                <thead className="bg-[var(--surface)] border-b border-border">
                  <tr>
                    {th("Patient Name", "patientName")}
                    {th("Date of Surgery", "surgeryDate")}
                    {th("Urgency", "urgency")}
                    {th("Status", "dischargeStatus")}
                    {th("PH Severity", "phSeverity")}
                    {th("Sex", "sex")}
                    {th("Residence", "residence")}
                    {th("Completion", "completion")}
                    {th("NYHA (preop)", "nyhaPreop")}
                    {th("LVEF % (preop)", "lvefPreop")}
                    {th("PASP (preop)", "paspPreop")}
                    {th("TAPSE (preop)", "tapsePreop")}
                    {th("CPB (min)", "cpbTime")}
                    {th("Cross-clamp (min)", "crossClampTime")}
                    {th("Procedure(s)", "procedures")}
                    {th("ICU LOS (days)", "icuLos")}
                    {th("Hospital LOS (days)", "hospitalLos")}
                    {th("NYHA (discharge)", "nyhaDischarge")}
                    {th("30-day Status", "vitalStatus30d")}
                    {th("30-day Readmit", "readmission30d")}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr key={row.clientId} className="hover:bg-[var(--focus-tint)] transition-colors">
                      <td className="px-3 py-2 font-medium">{row.patientName}</td>
                      <td className="px-3 py-2 font-mono">{row.surgeryDate ?? "—"}</td>
                      <td className="px-3 py-2">{row.urgency ?? "—"}</td>
                      <td className="px-3 py-2">{statusBadge(row.dischargeStatus)}</td>
                      <td className="px-3 py-2">{row.phSeverity ?? "—"}</td>
                      <td className="px-3 py-2">{row.sex ?? "—"}</td>
                      <td className="px-3 py-2">{row.residence ?? "—"}</td>
                      <td className="px-3 py-2">{statusBadge(row.completion)}</td>
                      <td className="px-3 py-2">{row.nyhaPreop ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.lvefPreop ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.paspPreop ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.tapsePreop ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.cpbTime ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.crossClampTime ?? "—"}</td>
                      <td className="px-3 py-2">{row.procedures ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.icuLos ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{row.hospitalLos ?? "—"}</td>
                      <td className="px-3 py-2">{row.nyhaDischarge ?? "—"}</td>
                      <td className="px-3 py-2">{statusBadge(row.vitalStatus30d)}</td>
                      <td className="px-3 py-2">{statusBadge(row.readmission30d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {counts.total > ROWS_PER_PAGE && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
                <div className="text-sm text-muted">
                  Showing {((page - 1) * ROWS_PER_PAGE) + 1}–{Math.min(page * ROWS_PER_PAGE, counts.total)} of {counts.total}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1 || loading}
                    className="min-h-[36px] min-w-[36px] rounded border border-border px-3 disabled:opacity-40 hover:border-accent hover:text-accent"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={page * ROWS_PER_PAGE >= counts.total || loading}
                    className="min-h-[36px] min-w-[36px] rounded border border-border px-3 disabled:opacity-40 hover:border-accent hover:text-accent"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}