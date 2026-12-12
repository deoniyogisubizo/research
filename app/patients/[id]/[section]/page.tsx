// Record page: server-rendered shell with the section form hydrated from the
// server record; IndexedDB takes over once the client is up.

import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import Patient from "@/models/Patient";
import { Types } from "mongoose";
import { toPatientView } from "@/lib/server/patients";
import { loadFormQuestions } from "@/lib/server/form-settings";
import { SECTIONS } from "@/config/fields";
import { isoDay } from "@/lib/dates";
import { RecordForm } from "@/components/RecordForm";
import { SummaryView } from "@/components/SummaryView";
import { AppHeader } from "@/components/AppHeader";

export const dynamic = "force-dynamic";

export default async function RecordPage({
  params,
}: {
  params: { id: string; section: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(`/patients/${params.id}/${params.section}`)}`);
  if (session.user.role === "viewer") redirect("/");

  await connectDB();
  const isObjectId = Types.ObjectId.isValid(params.id);
  const doc = await Patient.findOne({
    $or: [{ clientId: params.id }, ...(isObjectId ? [{ _id: new Types.ObjectId(params.id) }] : [])],
    deletedAt: null,
  });
  if (!doc) notFound();

  const patient = toPatientView(doc);
  const customQuestions = await loadFormQuestions();

  if (params.section === "summary") {
    return (
      <>
        <AppHeader />
        <SummaryView patient={patient} customQuestions={customQuestions} />
      </>
    );
  }

  const section = SECTIONS.find((s) => s.id === params.section);
  if (!section) notFound();

  // The record form provides its own fixed top bar (back + add question), so
  // the app navbar is intentionally not rendered on this page.
  return (
    <>
      <RecordForm
        initialPatient={patient}
        initialSection={params.section}
        customQuestions={customQuestions}
        today={isoDay(new Date()) ?? ""}
      />
    </>
  );
}