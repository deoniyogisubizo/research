"use client";

// The record form. One section is shown at a time; every field change
// auto-saves to IndexedDB (debounced 300 ms) and queues a sync. Validation
// uses the same Zod schemas as the server. Keyboard: Enter/Shift+Enter move
// between fields, 1-9 pick a radio option, Ctrl+Enter saves and advances.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { getSection, sectionDataKey } from "@/config/fields";
import type { SectionId } from "@/config/types";
import { validateSectionData, sanitizeSectionData } from "@/schemas";
import {
  customOtherKey,
  questionsForSection,
  sanitizeCustomAnswers,
  validateCustomAnswers,
  type CustomQuestion,
} from "@/lib/custom-questions";
import { hiddenFieldValues, isConditionalAndVisible } from "@/lib/rules";
import { deriveSection, applyDerived } from "@/lib/derived";
import { isoDay, toDayInput } from "@/lib/dates";
import { computeSectionStatuses } from "@/lib/sections";
import {
  buildFollowupSection,
  currentFollowupDay,
  defaultFollowupDay,
  followupAnchor,
  followupDailyEntries,
  followupDayKey,
  followupEntryHasData,
  followupFieldsFromEntry,
  followupFormEntry,
  initialFollowupState,
  maxEditableFollowupDay,
  previousFollowupEntry,
} from "@/lib/s9-followup";
import type { PatientView } from "@/lib/server/patients";
import { SectionRail } from "./SectionRail";
import { FieldRenderer } from "./FieldRenderer";
import { CustomQuestionsForm, CustomQuestionField } from "./CustomQuestionsForm";
import { db } from "@/lib/dexie";
import { listConflicts, resolveConflict, saveSectionFields, upsertLocalPatient, startSyncEngine, getLocalPatient } from "@/lib/offline/sync-engine";
import type { ConflictInfo } from "@/lib/dexie";
import dynamic from "next/dynamic";

// Heavy components lazy-loaded on demand (they export default)
const S9FollowupCard = dynamic(() => import("./S9FollowupCard").then((mod) => mod.S9FollowupCard), { ssr: false });
const AddSectionQuestionDialog = dynamic(() => import("./AddSectionQuestionDialog").then((mod) => mod.AddSectionQuestionDialog), { ssr: false });
const ConflictDialog = dynamic(() => import("./ConflictDialog").then((mod) => mod.ConflictDialog), { ssr: false });

const ORDER: SectionId[] = [
  "identification",
  "s1",
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
  "s9",
  "custom",
];

const DEBOUNCE_MS = 300;

interface RecordFormProps {
  initialPatient: PatientView;
  initialSection: string;
  customQuestions: CustomQuestion[];
  /** Server calendar day, used to avoid an SSR/client date mismatch. */
  today: string;
}

export function RecordForm({ initialPatient, initialSection, customQuestions, today }: RecordFormProps) {
  const router = useRouter();
  const [patient, setPatient] = useState<PatientView>(initialPatient);
  const [sectionId, setSectionId] = useState<SectionId>(ORDER.includes(initialSection as SectionId) ? (initialSection as SectionId) : "identification");
  const [s9Initial] = useState(() =>
    initialSection === "s9"
      ? initialFollowupState(initialPatient.data, today)
      : null,
  );
  const [legacyS9Flat] = useState<Record<string, any>>(() => {
    const entries = followupDailyEntries(initialPatient.data);
    if (Object.keys(entries).length > 0) return {};
    const flat = followupFieldsFromEntry(initialPatient.data?.s9_followup ?? {});
    return followupEntryHasData(flat) ? flat : {};
  });
  const [todayKey, setTodayKey] = useState(today);
  const [s9Day, setS9Day] = useState(() => s9Initial?.day ?? 1);
  const [s9Daily, setS9Daily] = useState<Record<string, Record<string, any>>>(
    () => s9Initial?.daily ?? {},
  );
  const [sectionData, setSectionData] = useState<Record<string, any>>(() =>
    s9Initial ? s9Initial.sectionData : normalizeSection(initialSection, initialPatient.data),
  );
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const pendingSave = useRef<Record<string, any>>({});
  const s9DailyRef = useRef(s9Daily);
  const s9TimerRef = useRef<number | undefined>(undefined);
  const s9PendingRef = useRef<Record<string, any> | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const s9Anchor = useMemo(() => followupAnchor(patient.data), [patient.data]);
  const s9CurrentDay = useMemo(
    () => (s9Anchor ? currentFollowupDay(s9Anchor, todayKey) : null),
    [s9Anchor, todayKey],
  );
  const s9MaxDay = useMemo(() => maxEditableFollowupDay(s9CurrentDay), [s9CurrentDay]);

  useEffect(() => {
    s9DailyRef.current = s9Daily;
  }, [s9Daily]);

  // Keep the "today" boundary fresh when the app stays open across midnight.
  useEffect(() => {
    const update = () => setTodayKey(isoDay(new Date()) ?? today);
    update();
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [today]);

  const pending = useLiveQuery(
    () =>
      db.isOpen()
        ? db.syncQueue.where("state").equals("queued").and((op) => op.clientId === initialPatient.clientId).count()
        : Promise.resolve(0),
    [initialPatient.clientId],
    0,
  );
  const conflicts = useLiveQuery<ConflictInfo[]>(() => listConflicts(), []);

  useEffect(() => {
    startSyncEngine();
    void db.meta.put({
      key: "lastRecord",
      value: { clientId: initialPatient.clientId, sectionId: initialSection },
    });
    void (async () => {
      const local = await db.patients.get(initialPatient.clientId).catch(() => undefined);
      if (!local || new Date(initialPatient.updatedAt) >= new Date(local.updatedAt ?? 0)) {
        await upsertLocalPatient({
          clientId: initialPatient.clientId,
          _id: initialPatient._id,
          archivedAt: initialPatient.archivedAt ?? null,
          deletedAt: initialPatient.deletedAt ?? null,
          mrn: initialPatient.mrn ?? "",
          studyId: initialPatient.studyId,
          names: initialPatient.names,
          phone: initialPatient.phone,
          status: initialPatient.status,
          sectionStatus: initialPatient.sectionStatus,
          sectionUpdatedAt: initialPatient.sectionUpdatedAt,
          data: initialPatient.data,
          version: initialPatient.version,
          schemaVersion: initialPatient.schemaVersion,
          createdAt: initialPatient.createdAt,
          updatedAt: initialPatient.updatedAt,
        });
      }
    })();
  }, [initialPatient, initialSection]);

  useEffect(() => {
    if (conflicts && conflicts.length > 0 && !conflict) setConflict(conflicts[0]);
  }, [conflicts, conflict]);

  // After validation errors are set (e.g. Save and Next found problems), move
  // focus to the first invalid field so the clinician doesn't have to hunt for
  // it. Runs post-render so the aria-invalid elements exist first.
  useEffect(() => {
    if (Object.keys(issues).length === 0) return;
    const firstError = document.querySelector("[aria-invalid='true']") as HTMLElement | null;
    if (!firstError) return;
    firstError.scrollIntoView({ block: "center" });
    firstError.focus();
  }, [issues]);

  // Merge local (IndexedDB) data with server data for a section, giving priority to local changes.
  const mergeSectionData = useCallback(async (sectionId: string, serverData: Record<string, any>): Promise<Record<string, any>> => {
    const localPatient = await getLocalPatient(patient.clientId);
    if (!localPatient) return normalizeSection(sectionId, serverData);
    // Normalise the local snapshot too: older IndexedDB copies hold Date
    // objects / ISO datetimes that would otherwise override the server value
    // with something <input type="date"> cannot display.
    const localSectionData = normalizeSection(sectionId, localPatient.data ?? {});
    return { ...normalizeSection(sectionId, serverData), ...localSectionData };
  }, [patient.clientId]);

  // Reload the section when navigating between sections. For s9, open today's
  // day (or the latest saved day after the 35-day window).
  useEffect(() => {
    let cancelled = false;
    const loadSection = async () => {
      if (sectionId === "s9") {
        const entries = followupDailyEntries(patient.data);
        s9DailyRef.current = entries;
        setS9Daily(entries);
        if (s9Anchor) {
          const day = Math.min(
            defaultFollowupDay(entries, s9Anchor, s9CurrentDay, legacyS9Flat),
            s9MaxDay,
          );
          setS9Day(day);
          if (!cancelled) setSectionData(followupFormEntry(entries, s9Anchor, day, legacyS9Flat));
        } else {
          setS9Day(0);
          if (!cancelled) setSectionData(followupFieldsFromEntry(patient.data?.s9_followup ?? {}));
        }
      } else {
        const merged = await mergeSectionData(sectionId, patient.data);
        if (!cancelled) setSectionData(merged);
      }
      if (!cancelled) {
        setIssues({});
        setDirtyKeys(new Set());
        pendingSave.current = {};
      }
    };
    void loadSection();
    return () => { cancelled = true; };
    // Only re-run when the section changes; s9 edits update patient.data on
    // purpose and must not reset the open day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId]);

  // Never lose the last s9 keystrokes when leaving the page.
  useEffect(() => {
    return () => {
      if (s9TimerRef.current) window.clearTimeout(s9TimerRef.current);
      const batch = s9PendingRef.current;
      s9PendingRef.current = null;
      if (batch) void saveSectionFields(patient.clientId, "s9", batch);
    };
  }, [patient.clientId]);

  const section = getSection(sectionId)!;
  // Questions added to this section, and the ones owned by the "Additional
  // questions" section (which drive the rail entry and record completion).
  const sectionQuestions = useMemo(
    () => (sectionId === "custom" ? [] : questionsForSection(customQuestions, sectionId)),
    [customQuestions, sectionId],
  );
  const additionalQuestions = useMemo(
    () => questionsForSection(customQuestions, "custom"),
    [customQuestions],
  );
  const [addQuestionOpen, setAddQuestionOpen] = useState(false);
  const order = useMemo(
    () => (additionalQuestions.length > 0 ? ORDER : ORDER.filter((id) => id !== "custom")),
    [additionalQuestions.length],
  );
  const dataKey = sectionDataKey(sectionId);
  const statuses = useMemo(() => {
    // Use live data (patient.data + current sectionData) so the rail updates
    // immediately when a section is completed, without waiting for server response.
    const liveData = { ...patient.data, [dataKey]: sectionData };
    return computeSectionStatuses(liveData, customQuestions);
  }, [patient.data, sectionData, dataKey, customQuestions]);

  const conditionalVisible = useMemo(
    () => {
      const rootData = { ...patient.data, [dataKey]: sectionData };
      const result = new Set<string>();
      for (const field of section.fields) {
        if (isConditionalAndVisible(sectionId, field.key, rootData)) {
          result.add(field.key);
        }
      }
      return result;
    },
    [sectionId, section.fields, sectionData, patient.data, dataKey],
  );

  const buildS9Section = useCallback(
    (entries: Record<string, Record<string, any>>) => {
      if (!s9Anchor) return null;
      const section = buildFollowupSection(entries, s9Anchor, legacyS9Flat);
      return sanitizeSectionData("s9", section, { ...patient.data, s9_followup: section });
    },
    [s9Anchor, legacyS9Flat, patient.data],
  );

  const flushS9Save = useCallback(async () => {
    if (s9TimerRef.current) {
      window.clearTimeout(s9TimerRef.current);
      s9TimerRef.current = undefined;
    }
    const fields = s9PendingRef.current;
    s9PendingRef.current = null;
    if (!fields) return;
    setSaving(false);
    await saveSectionFields(patient.clientId, "s9", fields);
  }, [patient.clientId]);

  const queueS9Save = useCallback(
    (entries: Record<string, Record<string, any>>) => {
      const fields = buildS9Section(entries);
      if (!fields) return;
      s9PendingRef.current = fields;
      setSaving(true);
      if (s9TimerRef.current) window.clearTimeout(s9TimerRef.current);
      s9TimerRef.current = window.setTimeout(async () => {
        const batch = s9PendingRef.current;
        s9PendingRef.current = null;
        s9TimerRef.current = undefined;
        setSaving(false);
        if (batch) await saveSectionFields(patient.clientId, "s9", batch);
      }, DEBOUNCE_MS);
    },
    [buildS9Section, patient.clientId],
  );

  const handleS9Change = useCallback(
    (key: string, value: unknown) => {
      if (!s9Anchor) return;
      const entry = { ...sectionData, [key]: value };
      const dateKey = followupDayKey(s9Anchor, s9Day);
      const entries = { ...s9DailyRef.current };
      if (followupEntryHasData(entry)) entries[dateKey] = entry;
      else delete entries[dateKey];
      s9DailyRef.current = entries;
      setS9Daily(entries);
      setSectionData(entry);
      // Keep the flat s9 fields (used by reports/exports) in step with the
      // latest saved day.
      const section = buildFollowupSection(entries, s9Anchor, legacyS9Flat);
      setPatient((prev) => ({ ...prev, data: { ...prev.data, s9_followup: section } }));
      queueS9Save(entries);
    },
    [s9Anchor, s9Day, sectionData, legacyS9Flat, queueS9Save],
  );

  const selectS9Day = useCallback(
    async (nextDay: number) => {
      const day = Math.min(Math.max(nextDay, 0), s9MaxDay);
      if (day === s9Day) return;
      await flushS9Save();
      if (!s9Anchor) return;
      setS9Day(day);
      setSectionData(followupFormEntry(s9DailyRef.current, s9Anchor, day, legacyS9Flat));
      setIssues({});
      setDirtyKeys(new Set());
    },
    [s9Day, s9MaxDay, flushS9Save, s9Anchor, legacyS9Flat],
  );

  const copyPreviousS9 = useCallback(() => {
    if (!s9Anchor) return;
    const previous = previousFollowupEntry(s9DailyRef.current, s9Anchor, s9Day);
    if (!previous) return;
    const dateKey = followupDayKey(s9Anchor, s9Day);
    const entries = { ...s9DailyRef.current, [dateKey]: previous.entry };
    s9DailyRef.current = entries;
    setS9Daily(entries);
    setSectionData(previous.entry);
    const section = buildFollowupSection(entries, s9Anchor, legacyS9Flat);
    setPatient((prev) => ({ ...prev, data: { ...prev.data, s9_followup: section } }));
    queueS9Save(entries);
  }, [s9Anchor, s9Day, legacyS9Flat, queueS9Save]);

  const queueSave = useCallback(
    (fields: Record<string, any>) => {
      pendingSave.current = { ...pendingSave.current, ...fields };
      setDirtyKeys((prev) => {
        const next = new Set(prev);
        for (const key of Object.keys(fields)) next.add(key);
        return next;
      });
      setSaving(true);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(async () => {
        const batch = pendingSave.current;
        pendingSave.current = {};
        setSaving(false);
        if (Object.keys(batch).length === 0) return;
        // Derive and strip hidden fields before storing.
        const derived = applyDerived(sectionId, { ...sectionData, ...batch }, patient.data);
        const cleaned = sanitizeSectionData(sectionId, derived.data, { ...patient.data, [dataKey]: derived.data });
        setSectionData(cleaned);
        await saveSectionFields(patient.clientId, sectionId, cleaned);
      }, DEBOUNCE_MS);
    },
    [sectionId, sectionData, patient, dataKey],
  );

  const handleChange = useCallback(
    (key: string, value: unknown) => {
      if (sectionId === "s9" && s9Anchor) {
        handleS9Change(key, value);
        setDirtyKeys((prev) => new Set(prev).add(key));
        return;
      }
      const nextData = { ...sectionData, [key]: value };
      // Derived suggestions fill read-only fields and prefill auto fields.
      const suggestions = deriveSection(sectionId, nextData, patient.data);
      for (const suggestion of Object.values(suggestions)) {
        const existing = nextData[suggestion.key];
        const userSet = existing !== null && existing !== undefined;
        if (suggestion.editable && userSet) continue;
        nextData[suggestion.key] = suggestion.value;
      }
      // Hidden conditional fields are cleared.
      const rootData = { ...patient.data, [dataKey]: nextData };
      for (const hiddenKey of Object.keys(hiddenFieldValues(sectionId, rootData))) {
        if (hiddenKey === key) continue;
        nextData[hiddenKey] = null;
      }
      setSectionData(nextData);
      queueSave({ [key]: value });
    },
    [sectionId, s9Anchor, handleS9Change, sectionData, patient.data, dataKey, queueSave],
  );

  const handleOtherChange = useCallback(
    (key: string, value: string) => {
      if (sectionId === "s9" && s9Anchor) {
        handleS9Change(key, value);
        setDirtyKeys((prev) => new Set(prev).add(key));
        return;
      }
      setSectionData((prev) => ({ ...prev, [key]: value }));
      queueSave({ [key]: value });
    },
    [sectionId, s9Anchor, handleS9Change, queueSave],
  );

  // Questions added to this section keep their answers with the other custom
  // answers (data.custom), reusing the same storage and validation layer.
  const handleCustomChange = useCallback(
    (key: string, value: unknown) => {
      setSaving(true);
      setPatient((prev) => {
        const nextCustom = sanitizeCustomAnswers({ ...(prev.data?.custom ?? {}), [key]: value });
        const data = { ...prev.data, custom: nextCustom };
        void saveSectionFields(prev.clientId, "custom", nextCustom).finally(() => setSaving(false));
        return { ...prev, data };
      });
    },
    [],
  );

  const saveAndNext = useCallback(async () => {
    const isDailyS9 = sectionId === "s9" && Boolean(s9Anchor);
    const s9Section = isDailyS9 ? buildS9Section(s9DailyRef.current) : null;
    const rootForValidation = isDailyS9
      ? { ...patient.data, s9_followup: s9Section ?? {} }
      : { ...patient.data, [dataKey]: sectionData };
    const result =
      sectionId === "custom"
        ? validateCustomAnswers(additionalQuestions, sectionData)
        : validateSectionData(sectionId, rootForValidation);
    const customResult =
      sectionId === "custom"
        ? { success: true, issues: {} }
        : validateCustomAnswers(sectionQuestions, patient.data?.custom ?? {});
    if (!result.success || !customResult.success) {
      setIssues({ ...result.issues, ...customResult.issues });
      return;
    }
    // Flush queued writes for this section before moving on, marking it so the
    // server also runs the shared validation.
    if (isDailyS9 && s9Section) {
      if (s9TimerRef.current) {
        window.clearTimeout(s9TimerRef.current);
        s9TimerRef.current = undefined;
      }
      s9PendingRef.current = null;
      setSaving(false);
      await saveSectionFields(patient.clientId, "s9", s9Section, true);
    } else {
      await saveSectionFields(patient.clientId, sectionId, sectionData, true);
    }
    const index = order.indexOf(sectionId);
    const next = index >= 0 ? order[index + 1] : undefined;
    if (next) {
      router.push(`/patients/${patient.clientId}/${next}`);
    } else {
      router.push(`/patients/${patient.clientId}/summary`);
    }
  }, [
    sectionId,
    patient,
    sectionData,
    dataKey,
    additionalQuestions,
    sectionQuestions,
    order,
    router,
    s9Anchor,
    buildS9Section,
  ]);

  const moveFocus = useCallback((shift: boolean) => {
    const container = mainRef.current;
    if (!container) return;
    const elements = Array.from(
      container.querySelectorAll<HTMLElement>(
        "input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role='radiogroup'] button",
      ),
    );
    const activeIndex = elements.indexOf(document.activeElement as HTMLElement);
    const nextIndex = shift ? activeIndex - 1 : activeIndex + 1;
    if (nextIndex >= 0 && nextIndex < elements.length) {
      elements[nextIndex].focus();
      if (elements[nextIndex].tagName === "BUTTON") elements[nextIndex].click();
    }
  }, []);

  const onSectionKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && event.ctrlKey) {
      event.preventDefault();
      void saveAndNext();
      return;
    }
    if (event.key === "Enter" && event.shiftKey) {
      const target = event.target as HTMLElement;
      if (target.tagName === "BUTTON" || target.getAttribute("role") === "radio") {
        event.preventDefault();
        moveFocus(true);
      }
    }
  };

  const statusText = saving
    ? "Saving..."
    : typeof window !== "undefined" && !window.navigator.onLine
      ? "Saved on device, waiting to sync"
      : pending && pending > 0
        ? "Saved on device, waiting to sync"
        : "Saved";

  const isSummary = sectionId === ("summary" as SectionId);
  const previousS9 = s9Anchor
    ? previousFollowupEntry(s9DailyRef.current, s9Anchor, s9Day)
    : null;

  return (
    // Same page margin as every other screen in the app (max-w-6xl + padding),
// so nothing reaches the browser edge; the form column is centered inside it.
    <div className="mx-auto w-full max-w-6xl px-4 py-4">
      {/* Fixed top bar for the record form (replaces the app navbar here):
          back to landing page on the left, add-question on the right. */}
      <div className="sticky top-0 z-40 -mx-4 mb-2 flex items-center justify-between gap-2 border-b border-border bg-bg/95 px-4 py-2 backdrop-blur">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="flex min-h-[44px] items-center gap-1 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
        >
          <ChevronLeft size={18} /> Back to Home
        </button>
        {sectionId !== "custom" && (
          <button
            type="button"
            onClick={() => setAddQuestionOpen(true)}
            className="flex min-h-[44px] items-center gap-1.5 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            <Plus size={16} /> Add question in this section
          </button>
        )}
      </div>
      <AddSectionQuestionDialog
        open={addQuestionOpen}
        sectionId={sectionId}
        existingQuestions={customQuestions}
        onClose={() => setAddQuestionOpen(false)}
        onSaved={() => router.refresh()}
      />
      {conflict && (
        <ConflictDialog
          conflict={conflict}
          onResolve={async (choices) => {
            await resolveConflict(conflict.operationId, choices);
            setConflict(null);
            router.refresh();
          }}
        />
      )}
      {/* Big deliberate channel between the fixed section column and the form. */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-16">
        <SectionRail
          patientId={patient.clientId}
          activeSection={isSummary ? "summary" : sectionId}
          statuses={statuses}
          hiddenSections={additionalQuestions.length === 0 ? ["custom"] : []}
        />

        <div className="min-w-0 flex-1">
          {/* Section title stays at the left edge of the form area; the form
              itself is centered inside that area (see the wrapper below). */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <div>
              <h1 className="text-[24px] font-semibold text-[var(--text)]">
                {section.num ? `Section ${section.num}. ` : ""}
                {section.title}
              </h1>
              {(() => {
                // Section subtitles exactly as printed in the questionnaire PDF.
                const desc: Record<string, string> = {
                  s5: "(≤30 days pre-op)",
                  s7: "ICU and ward course",
                };
                return desc[sectionId] ? (
                  <p className="mt-0.5 text-[16px] text-[var(--text-muted)]">{desc[sectionId]}</p>
                ) : null;
              })()}
              <p className="mt-1 text-[16px] text-[var(--text-muted)]">
                MRN {patient.mrn} · {patient.names ?? "name not loaded"} · v{patient.version}
              </p>
            </div>
            <span
              aria-live="polite"
              className={`rounded border border-[var(--border)] px-2 py-1 ${
                statusText === "Saved" ? "text-[var(--success)]" : "text-[var(--text-muted)]"
              }`}
            >
              {statusText}
            </span>
          </div>

          {sectionId === "custom" && (
            <p className="mb-2 text-muted">
              These questions are managed by an administrator under Settings → Form settings.
            </p>
          )}

          {/* The form is centered in the form area with a wide left inset, so there
              is a clear channel of whitespace between the fixed section column
              and the questions, like the centered page of the printed PDF. */}
          <div className="mx-auto w-full max-w-[660px] lg:pl-6">
          {sectionId === "s9" && (
            <S9FollowupCard
              anchor={s9Anchor}
              currentDay={s9CurrentDay}
              day={s9Day}
              maxDay={s9MaxDay}
              hasCurrentData={followupEntryHasData(sectionData)}
              canCopyPrevious={Boolean(previousS9)}
              onSelectDay={(day) => void selectS9Day(day)}
              onCopyPrevious={copyPreviousS9}
            />
          )}
          <div
            ref={mainRef}
            onKeyDown={onSectionKeyDown}
            className="grid gap-1"
          >
            {sectionId === "custom" ? (
              <div className="lg:col-span-2">
                {additionalQuestions.length === 0 ? (
                  <p className="rounded border border-dashed border-border px-3 py-4 text-muted">
                    No additional questions have been configured yet. An administrator can add them
                    in Settings → Form settings.
                  </p>
                ) : (
                  <CustomQuestionsForm
                    questions={additionalQuestions}
                    answers={sectionData}
                    errors={issues}
                    onChange={handleChange}
                  />
                )}
              </div>
            ) : (
              (isSummary ? [] : section.fields).map((field) => {
                const rootData = { ...patient.data, [dataKey]: sectionData };
                const hidden = Object.keys(hiddenFieldValues(sectionId, rootData)).includes(field.key);
                if (hidden) return null;
                const suggestions = deriveSection(sectionId, sectionData, patient.data);
                const isDerived = suggestions[field.key] !== undefined;
                const isConditional = conditionalVisible.has(field.key);
                return (
                  <FieldRenderer
                    key={field.key}
                    field={field}
                    value={sectionData[field.key] ?? null}
                    otherValue={field.other ? (sectionData[`${field.key}Other`] ?? null) : undefined}
                    error={issues[field.key]}
                    derivedTag={isDerived}
                    onChange={handleChange}
                    onOtherChange={handleOtherChange}
                    onEnter={moveFocus}
                    onGroupChange={(key, value) => handleChange(key, value)}
                    conditional={isConditional}
                  />
                );
              })
            )}
          </div>

          {/* Questions added to this section render after the printed ones,
              numbered continuously from the last registry question. */}
          {sectionQuestions.length > 0 && (
            <div className="mt-4 border-t border-border pt-2">
              <p className="mb-1 px-1 text-[14px] font-medium uppercase tracking-wide text-muted">
                Added to this section
              </p>
              {sectionQuestions.map((question) => (
                <CustomQuestionField
                  key={question.id}
                  question={question}
                  value={patient.data?.custom?.[question.id] ?? null}
                  otherValue={patient.data?.custom?.[customOtherKey(question.id)] ?? null}
                  error={issues[question.id]}
                  disabled={false}
                  onChange={handleCustomChange}
                />
              ))}
            </div>
          )}

          {isSummary && <p className="text-muted">Use the rail to open the summary.</p>}

          {/* Back / Save and Next sit at the bottom end of the form, after the last
              question, instead of floating over the page. */}
          <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => {
                const index = order.indexOf(sectionId);
                const previous = index >= 0 ? order[index - 1] : undefined;
                if (previous) router.push(`/patients/${patient.clientId}/${previous}`);
              }}
              disabled={sectionId === "identification"}
              className="flex min-h-[44px] items-center gap-1 rounded border border-border px-3 disabled:opacity-40"
            >
              <ChevronLeft size={16} /> Back
            </button>
            <div className="flex items-center gap-2">
              {issues._section && (
                <span className="flex items-center gap-1 text-error">
                  <TriangleAlert size={14} /> {issues._section}
                </span>
              )}
              <button
                type="button"
                onClick={() => void saveAndNext()}
                className="flex min-h-[44px] items-center gap-1 rounded bg-accent px-4 text-bg"
              >
                Save and Next <ChevronRight size={16} />
              </button>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function normalizeSection(sectionId: string, data: Record<string, any>): Record<string, any> {
  if (sectionId === "custom") {
    return { ...(data?.custom ?? {}) };
  }
  const section = getSection(sectionId);
  if (!section) return {};
  const source = data?.[section.dataKey] ?? {};
  const result: Record<string, any> = {};
  for (const field of section.fields) {
    let value = source[field.key] ?? null;
    if (field.kind === "date") {
      // Every stored shape (BSON Date, ISO datetime, YYYY-MM-DD) collapses to
      // the day string <input type="date"> needs, so saved dates stay visible.
      value = toDayInput(value);
    }
    result[field.key] = value;
    if (field.other) {
      const other = source[`${field.key}Other`];
      result[`${field.key}Other`] = other ?? null;
    }
  }
  return result;
}
