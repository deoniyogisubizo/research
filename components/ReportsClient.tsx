"use client";

// Reports client: filters, counts above the filters, export buttons.

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { SECTIONS } from "@/config/fields";
import type { ReportFilters } from "@/lib/server/report-filter";
import { CheckboxIcon } from "./CheckboxIcon";

const PH_OPTIONS = ["None", "Mild", "Moderate", "Severe"];
const RESIDENCE_OPTIONS = SECTIONS[1].fields[0].options ?? [];

export function ReportsClient({ role }: { role: "admin" | "viewer" }) {
  const [filters, setFilters] = useState<ReportFilters>({});
  const [counts, setCounts] = useState({ total: 0, complete: 0, incomplete: 0 });
  const [deidentified, setDeidentified] = useState(role === "viewer");
  const [loading, setLoading] = useState(false);

  const loadCounts = useCallback(async (active: ReportFilters) => {
    const params = new URLSearchParams();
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

  useEffect(() => {
    void loadCounts(filters);
  }, [filters, loadCounts]);

  const exportUrl = (format: "xlsx" | "csv") => {
    const params = new URLSearchParams({ format });
    if (deidentified) params.set("deidentified", "1");
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.ph) params.set("ph", filters.ph);
    if (filters.sex) params.set("sex", filters.sex);
    if (filters.dischargeStatus) params.set("dischargeStatus", filters.dischargeStatus);
    if (filters.completion) params.set("completion", filters.completion);
    if (filters.residence) params.set("residence", filters.residence);
    return `/api/reports/export?${params.toString()}`;
  };

  return (
    <main className="mx-auto max-w-6xl px-3 py-4">
      <div className="flex flex-wrap gap-4 border-b border-border pb-2">
        <div>
          <p className="text-muted">Records matching</p>
          <p className="font-mono text-lg">{counts.total}</p>
        </div>
        <div>
          <p className="text-muted">Complete</p>
          <p className="font-mono text-lg">{counts.complete}</p>
        </div>
        <div>
          <p className="text-muted">Incomplete</p>
          <p className="font-mono text-lg">{counts.incomplete}</p>
        </div>
      </div>

      <div className="mt-3 grid gap-2 rounded-card border border-border bg-surface p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-muted">Surgery date from</span>
          <input
            type="date"
            value={filters.from ?? ""}
            onChange={(event) => setFilters((prev) => ({ ...prev, from: event.target.value || undefined }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5 font-mono"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">Surgery date to</span>
          <input
            type="date"
            value={filters.to ?? ""}
            onChange={(event) => setFilters((prev) => ({ ...prev, to: event.target.value || undefined }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5 font-mono"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">PH severity</span>
          <select
            value={filters.ph ?? "all"}
            onChange={(event) => setFilters((prev) => ({ ...prev, ph: event.target.value }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5"
          >
            <option value="all">All</option>
            {PH_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">Sex</span>
          <select
            value={filters.sex ?? "all"}
            onChange={(event) => setFilters((prev) => ({ ...prev, sex: event.target.value }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5"
          >
            <option value="all">All</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">Discharge status</span>
          <select
            value={filters.dischargeStatus ?? "all"}
            onChange={(event) => setFilters((prev) => ({ ...prev, dischargeStatus: event.target.value }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5"
          >
            <option value="all">All</option>
            <option value="Alive">Alive</option>
            <option value="Died in hospital">Died in hospital</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">Completion</span>
          <select
            value={filters.completion ?? "all"}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, completion: event.target.value as ReportFilters["completion"] }))
            }
            className="w-full rounded border border-border bg-bg px-2 py-1.5"
          >
            <option value="all">All records</option>
            <option value="complete">Complete only</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">Residence</span>
          <select
            value={filters.residence ?? "all"}
            onChange={(event) => setFilters((prev) => ({ ...prev, residence: event.target.value }))}
            className="w-full rounded border border-border bg-bg px-2 py-1.5"
          >
            <option value="all">All</option>
            {RESIDENCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setFilters({});
              void loadCounts({});
            }}
            className="min-h-[40px] rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            Clear filters
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-card border border-[var(--border)] bg-[var(--surface)] p-3">
        <label className="relative flex min-h-[44px] cursor-pointer items-start gap-3 rounded border px-3 py-2 transition-colors hover:border-[var(--accent)]">
          <input
            type="checkbox"
            checked={deidentified}
            disabled={role === "viewer"}
            onChange={(event) => setDeidentified(event.target.checked)}
            className="peer sr-only"
          />
          <CheckboxIcon checked={deidentified} disabled={role === "viewer"} />
          <span className="mt-0.5">De-identify (drop name, phone and MRN; use the study ID)</span>
        </label>
        <a
          href={exportUrl("xlsx")}
          className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-3 text-bg"
          onClick={() => setLoading(true)}
        >
          <Download size={16} /> Export Excel (.xlsx)
        </a>
        <a
          href={exportUrl("csv")}
          className="flex min-h-[44px] items-center gap-1.5 rounded border border-border px-3 hover:border-accent"
        >
          <Download size={16} /> Export CSV
        </a>
        {loading && <span className="text-muted">Preparing the workbook, this can take a moment...</span>}
      </div>
    </main>
  );
}