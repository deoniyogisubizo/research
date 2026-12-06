// npm run e2e - exercises the running app over HTTP: login, record creation,
// section updates, sync idempotency, CSV/XLSX export and the page routes.
// Run against `npm start` (or `npm run dev`).

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const PASSCODE = process.env.E2E_PASSCODE ?? process.env.E2E_PASSWORD;

let cookies = "";
let passed = 0;
let failed = 0;

function report(label: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${label}${detail ? ` - ${detail}` : ""}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail ? ` - ${detail}` : ""}`);
  }
}

function absorbCookies(response: Response) {
  const raw = response.headers.get("set-cookie");
  if (raw) {
    const next = raw.split(",").map((part) => part.split(";")[0].trim()).filter(Boolean).join("; ");
    cookies = cookies ? `${cookies}; ${next}` : next;
  }
}

async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(cookies ? { Cookie: cookies } : {}),
      ...(init.headers ?? {}),
    },
  });
  absorbCookies(response);
  return response;
}

async function main() {
  if (!PASSCODE) {
    console.error("E2E_PASSCODE is required (admin passcode used by db:seed).");
    process.exit(1);
  }

  // 1. CSRF + passcode login (no username)
  const csrfResponse = await api("/api/auth/csrf");
  const { csrfToken } = await csrfResponse.json();
  const loginResponse = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookies },
    body: new URLSearchParams({
      csrfToken,
      passcode: PASSCODE,
      callbackUrl: "/",
    }).toString(),
    redirect: "manual",
  });
  absorbCookies(loginResponse);
  report("login", loginResponse.status === 302 || loginResponse.status === 200, `status ${loginResponse.status}`);

  const sessionResponse = await api("/api/auth/session");
  const session = await sessionResponse.json();
  report("session established", Boolean(session?.user?.username), session?.user?.role ?? "no role");

  // 2. create a record with identification only
  const clientId = `e2e-${Date.now()}`;
  const mrn = `E2E${Math.floor(Math.random() * 900 + 100)}`;
  const createResponse = await api("/api/patients", {
    method: "POST",
    body: JSON.stringify({
      clientId,
      mrn,
      data: { identification: { names: "UWERA Aline", phone: "0788123456", age: 41, sex: "Female" } },
    }),
  });
  const created = await createResponse.json().catch(() => ({}));
  report(
    "create record",
    createResponse.status === 201 && created.patient?.sectionStatus?.identification === "in_progress",
    `${createResponse.status} ${JSON.stringify(created).slice(0, 120)}`,
  );
  const recordId = created.patient?.clientId ?? clientId;

  // 3. duplicate MRN rejected
  const duplicateResponse = await api("/api/patients", {
    method: "POST",
    body: JSON.stringify({ clientId: `e2e-dup-${Date.now()}`, mrn, data: {} }),
  });
  report("duplicate MRN rejected", duplicateResponse.status === 409, `status ${duplicateResponse.status}`);

  // 4. section update: values are stored exactly as entered (no auto-derivation)
  const patchResponse = await api(`/api/patients/${recordId}`, {
    method: "PATCH",
    body: JSON.stringify({
      sectionId: "s4",
      fields: { weightKg: 64, heightCm: 160, bmi: 25, hb: { value: 10.5, category: "mild" } },
      version: created.patient.version,
      sectionUpdatedAt: created.patient.sectionUpdatedAt.s4,
    }),
  });
  const patched = await patchResponse.json().catch(() => ({}));
  const s4 = patched.patient?.data?.s4_preop ?? {};
  report(
    "section update stores BMI and Hb as entered",
    patchResponse.status === 200 && s4.bmi === 25 && s4.hb?.value === 10.5 && s4.hb?.category === "mild",
    `bmi=${s4.bmi} hb=${JSON.stringify(s4.hb)}`,
  );

  const echoResponse = await api(`/api/patients/${recordId}`, {
    method: "PATCH",
    body: JSON.stringify({
      sectionId: "s5",
      fields: { trv: "Severe", pasp: 69, phSeverity: "Severe" },
      version: patched.patient?.version,
      sectionUpdatedAt: patched.patient?.sectionUpdatedAt?.s5,
    }),
  });
  const echoed = await echoResponse.json().catch(() => ({}));
  const s5 = echoed.patient?.data?.s5_echo ?? {};
  report(
    "echo section stores PASP and PH severity",
    echoResponse.status === 200 && s5.pasp === 69 && s5.phSeverity === "Severe",
    `pasp=${s5.pasp} trv=${s5.trv} phSeverity=${s5.phSeverity}`,
  );

  // 5. sync batch: create + section update, and idempotent replay
  const operationId = `e2e-op-${Date.now()}`;
  const syncBody = {
    operations: [
      {
        operationId,
        type: "section-update",
        clientId: recordId,
        sectionId: "s1",
        fields: { residence: "Kigali", residenceType: "Urban" },
        base: echoed.patient?.data?.s1_sociodemographic ?? {},
        sectionUpdatedAt: echoed.patient?.sectionUpdatedAt?.s1 ?? null,
      },
    ],
  };
  const syncResponse = await api("/api/sync", { method: "POST", body: JSON.stringify(syncBody) });
  const syncResult = await syncResponse.json().catch(() => ({}));
  report(
    "sync applies the batch",
    syncResponse.status === 200 && syncResult.results?.[0]?.ok === true,
    JSON.stringify(syncResult.results?.[0]?.error ?? "ok"),
  );
  const replayResponse = await api("/api/sync", { method: "POST", body: JSON.stringify(syncBody) });
  const replay = await replayResponse.json().catch(() => ({}));
  const residenceAfter = replay.results?.[0]?.patient?.data?.s1_sociodemographic?.residence;
  report(
    "sync replay is idempotent",
    replayResponse.status === 200 && replay.results?.[0]?.operationId === operationId && residenceAfter === "Kigali",
    `residence=${residenceAfter}`,
  );

  // 6. reports counts and CSV export
  const countsResponse = await api("/api/reports/counts");
  const counts = await countsResponse.json().catch(() => ({}));
  report("report counts", countsResponse.status === 200 && typeof counts.total === "number", `total=${counts.total}`);

  const csvResponse = await api("/api/reports/export?format=csv");
  const csv = await csvResponse.text();
  report("CSV export", csvResponse.status === 200 && csv.includes("phSeverity") && csv.includes("currentSymptoms__Syncope"), `${csv.length} bytes`);

  const xlsxResponse = await api("/api/reports/export?format=xlsx&deidentified=1");
  const xlsxBuffer = Buffer.from(await xlsxResponse.arrayBuffer());
  const isZip = xlsxBuffer.subarray(0, 2).toString() === "PK";
  report("XLSX export streams a workbook", xlsxResponse.status === 200 && isZip && xlsxBuffer.length > 20_000, `${xlsxBuffer.length} bytes`);

  // 7. pages render
  for (const path of ["/", "/login", "/reports", "/admin/users", `/patients/${recordId}/identification`, `/patients/${recordId}/s5`]) {
    const pageResponse = await api(path);
    const html = await pageResponse.text();
    report(`page ${path}`, pageResponse.status === 200 && html.length > 500, `status ${pageResponse.status}, ${html.length} bytes`);
  }

  // 8. unauthorized access is rejected (middleware redirects to the login page)
  const anonymous = await fetch(`${BASE}/api/patients`, { redirect: "manual" });
  report(
    "unauthenticated API is rejected",
    anonymous.status === 307 || anonymous.status === 401,
    `status ${anonymous.status}`,
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("e2e failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});