// Admin: passcode change panel.

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { UsersClient } from "@/components/UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login?callbackUrl=%2Fadmin%2Fusers");
  if (session.user.role !== "admin") redirect("/");
  return (
    <>
      <AppHeader />
      <UsersClient />
    </>
  );
}