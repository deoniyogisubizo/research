// Reports: preset period filters, results table, export buttons.

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ReportsClient } from "@/components/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login?callbackUrl=%2Freports");
  if (session.user.role === "clerk") redirect("/");
  return <ReportsClient role={session.user.role} />;
}