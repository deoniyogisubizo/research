// Reports: filters, matching counts, Excel/CSV export with a de-identified
// toggle.

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { ReportsClient } from "@/components/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role === "clerk") redirect("/");
  return (
    <>
      <AppHeader />
      <ReportsClient role={session.user.role} />
    </>
  );
}