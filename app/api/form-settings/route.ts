// GET  /api/form-settings - custom questions for the data-entry form.
// PUT  /api/form-settings - replace the question list (admin only).

import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB, warmDB } from "@/lib/db";
import FormSettings from "@/models/FormSettings";
import { getActor, hasRole } from "@/lib/server/session";
import { loadFormQuestions } from "@/lib/server/form-settings";
import { CUSTOM_QUESTION_TYPES, normalizeCustomQuestions } from "@/lib/custom-questions";
import { SECTION_IDS } from "@/config/types";

export const dynamic = "force-dynamic";

const optionSchema = z.string().trim().min(1, "Option text cannot be empty.").max(200);

const questionSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_-]+$/, "Question identifiers may only contain letters, numbers, hyphens and underscores.")
      .refine((id) => !id.endsWith("__other"), {
        message: "Question identifiers cannot end with __other.",
      }),
    label: z.string().trim().min(1, "Question title is required.").max(500),
    helpText: z.string().trim().max(500).optional().default(""),
    type: z.enum(CUSTOM_QUESTION_TYPES),
    required: z.boolean().optional().default(false),
    order: z.number().int().optional(),
    options: z.array(optionSchema).max(50).optional().default([]),
    allowOther: z.boolean().optional().default(false),
    section: z.enum(SECTION_IDS as [string, ...string[]]).optional().default("custom"),
  })
  .superRefine((question, ctx) => {
    if (question.type === "radio" || question.type === "checkbox" || question.type === "dropdown") {
      if (question.options.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["options"], message: `${question.label}: add at least one option.` });
      }
      const duplicate = question.options.find(
        (option, index) => question.options.findIndex((other) => other.toLowerCase() === option.toLowerCase()) !== index,
      );
      if (duplicate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["options"], message: `${question.label}: option "${duplicate}" is duplicated.` });
      }
    }
    if (question.allowOther && question.type !== "radio" && question.type !== "checkbox") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["allowOther"], message: `${question.label}: "Other" is only available for radio and checkbox questions.` });
    }
  });

const payloadSchema = z.object({ questions: z.array(questionSchema).max(200) }).superRefine((payload, ctx) => {
  const ids = payload.questions.map((question) => question.id);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Question identifiers must be unique." });
  }
});

export async function GET() {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  return NextResponse.json({ questions: await loadFormQuestions() });
}

export async function PUT(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin"])) {
    return NextResponse.json({ error: "Only admins can change form settings" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid form settings." },
      { status: 400 },
    );
  }

  const questions = parsed.data.questions.map((question, index) => ({
    id: question.id,
    label: question.label.trim(),
    helpText: question.helpText.trim(),
    type: question.type,
    required: Boolean(question.required),
    order: index,
    options:
      question.type === "radio" || question.type === "checkbox" || question.type === "dropdown"
        ? question.options.map((option) => option.trim())
        : [],
    allowOther: Boolean(question.allowOther) && (question.type === "radio" || question.type === "checkbox"),
    section: SECTION_IDS.includes(question.section as any) ? question.section : "custom",
  }));

  await connectDB();
  await FormSettings.findOneAndUpdate(
    { key: "default" },
    { $set: { questions, updatedBy: actor.userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  return NextResponse.json({ questions: normalizeCustomQuestions(questions) });
}
