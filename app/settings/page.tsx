// Settings: theme choice, local data, and (for admins) the custom-question
// builder. Clearing local data is blocked while unsynced changes exist.

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import User, { type Role } from "@/models/User";
import { loadFormQuestions } from "@/lib/server/form-settings";
import { AppHeader } from "@/components/AppHeader";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login?callbackUrl=%2Fsettings");

  await connectDB();
  const user = (await User.findById(session.user.id)
    .select("username fullName role active")
    .lean()) as { username: string; fullName: string; role: Role; active: boolean } | null;
  if (!user || !user.active) redirect("/login?callbackUrl=%2Fsettings");
  const questions = user.role === "admin" ? await loadFormQuestions() : [];

  return (
    <>
      <AppHeader />
      <SettingsClient
        account={{
          username: user.username,
          fullName: user.fullName,
          role: user.role as Role,
        }}
        initialQuestions={questions}
      />
    </>
  );
}
