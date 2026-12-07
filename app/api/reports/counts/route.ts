// Record counts above the report filters.

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getActor, hasRole } from "@/lib/server/session";
import { countByFilters, type ReportFilters } from "@/lib/server/report-filter";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin", "viewer"])) {
    return NextResponse.json({ error: "Not authorised" }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const filters: ReportFilters = {
    period: (params.get("period") as ReportFilters["period"]) ?? undefined,
    ph: params.get("ph") ?? undefined,
    sex: params.get("sex") ?? undefined,
    dischargeStatus: params.get("dischargeStatus") ?? undefined,
    completion: (params.get("completion") as ReportFilters["completion"]) ?? undefined,
    residence: params.get("residence") ?? undefined,
  };
  await connectDB();
  const counts = await countByFilters(filters);
  return NextResponse.json(counts);
}