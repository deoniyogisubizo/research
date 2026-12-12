// Home: welcome banner, MRN search (focused on load), New patient, Continue
// last record, and the recent records table.

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { listRecentPatients } from "@/lib/server/patients";
import { AppHeader } from "@/components/AppHeader";
import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login?callbackUrl=%2F");
  await connectDB();
  const patients = await listRecentPatients(20);
  return (
    <>
      <AppHeader />
      <section aria-labelledby="home-welcome">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-20 text-center sm:pt-28">
          <h1
            id="home-welcome"
            className="mx-auto max-w-6xl text-[2.25rem] font-semibold leading-tight tracking-tight sm:text-[2.75rem]"
          >
            Welcome To Your RHD Surgery Data Entry System
          </h1>
          <p className="mx-auto mt-4 max-w-5xl text-center text-lg text-muted sm:text-[1.5rem]">
            Patient Follow-Up Data Record From Research Entry. Welcome Doctor.
          </p>
        </div>
      </section>
      <HomeClient
        role={session.user.role}
        initialPatients={patients.map((patient) =>
          session.user.role === "viewer" ? { ...patient, names: null, phone: null } : patient,
        )}
      />
    </>
  );
}