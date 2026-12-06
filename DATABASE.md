# Database reference

MongoDB database `rhd_study` on Atlas. The connection string lives in `.env.local`
(`MONGODB_URI`); it is never printed by scripts, logs or API responses. `scripts/db-check.ts`
prints only `Connected to <db name>` plus the collection list.

## Collections

| Collection | Purpose |
|---|---|
| `users` | staff accounts, roles, lockout state |
| `patients` | one document per patient record (all 156 built-in questions plus custom answers in `data`) |
| `auditlogs` | append-only audit trail (create, update, delete, restore, export, login, user_change) |
| `exports` | every generated export (filters, de-identified flag, record count, format) |
| `counters` | atomic counters (`studyId`) for `RHD-0001` style study IDs |
| `formsettings` | global custom-question configuration (one `default` document) |
| `synclog` | sync operations, keyed by `operationId`, making `/api/sync` idempotent (30 day TTL) |
| `migrations` | applied migration ids (runner: `npm run migrate`) |

### patients

Top level: `clientId` (UUID v4, unique, generated on the device), `studyId` (`RHD-0001`, unique),
`mrn` (unique among non-deleted records), `createdBy`, `updatedBy`, `version` (incremented on every
server write), `schemaVersion`, `status` (`draft`/`complete`), `sectionStatus`
(`identification, s1..s9, custom` each `not_started|in_progress|complete`), `sectionUpdatedAt` (per-section
timestamps used for sync conflicts), `deletedAt`/`deletedBy` (soft delete only), `isDemo`, and
`data` with one sub-document per section.

Section data keys: `identification`, `s1_sociodemographic`, `s2_rhdHistory`, `s3_comorbidities`,
`s4_preop`, `s5_echo`, `s6_intraop`, `s7_postop`, `s8_discharge`, `s9_followup`, and `custom`
(admin-defined questions; one free-form key per question id, plus `<questionId>__other` for "Other"
answers). Built-in field keys are camelCase and match the questionnaire tables exactly; every field is
optional so clerks can save partial records (required rules are enforced by the Zod layer at section
completion, not by Mongoose).

## Indexes

Created by `npm run db:indexes` (and by `syncIndexes` in development):

- `users`: `{ username: 1 }` unique
- `patients`: `{ clientId: 1 }` unique; `{ mrn: 1 }` unique **partial** where `deletedAt` is null,
  with a case-insensitive collation (`en`, strength 2); `{ studyId: 1 }` unique; `{ status: 1,
  updatedAt: -1 }`; `{ deletedAt: 1 }`; `{ "data.s6_intraop.surgeryDate": -1 }`;
  `{ "data.s5_echo.phSeverity": 1 }`; `{ "data.identification.sex": 1 }`;
  `{ "data.s8_discharge.dischargeStatus": 1 }`; `{ "data.s1_sociodemographic.residence": 1 }`
- `auditlogs`: `{ createdAt: -1 }`; `{ patientId: 1, createdAt: -1 }`; `{ userId: 1, createdAt: -1 }`
- `synclog`: `{ operationId: 1 }` unique; TTL on `createdAt` (30 days)
- `formsettings`: `{ key: 1 }` unique

## Concurrency

- Section-level writes always use `$set` on `data.<section>.<field>` paths, never a whole-object
  replace, so two clerks editing different sections never overwrite each other.
- Each update carries the section timestamp the client last saw. The server applies the write only
  if `sectionUpdatedAt.<section>` has not moved past that value, and increments `version` with
  `$inc`. Two simultaneous writes to *different* sections both succeed; a stale write to the *same*
  section returns `version_conflict` with the server's section so the client can merge.
- Offline sync (`/api/sync`) merges per field with a three-way merge (local copy, server copy, last
  synced baseline). A field changed on both sides to different values is a conflict: the clerk
  chooses which value to keep in a dialog. Nothing is silently lost.

## Privacy

- `names` and `phone` are encrypted at rest with AES-256-GCM (`FIELD_ENCRYPTION_KEY`, format
  `iv:tag:ciphertext`, base64). They cannot be searched; lookup is by MRN.
- Audit entries mask names and phone in the `changes` array.
- The de-identified export drops `names`, `phone` and `mrn` and uses `studyId` instead.
- Passcodes are bcrypt hashes with cost 12; 5 failed logins lock the account for 15 minutes.

## Adding a new field

1. Add the field to the matching file in `config/sections/` (key, label, kind, options, unit,
   rules). This one edit updates the form UI, validation, the Excel columns and the codebook.
2. The Mongoose section schema is generated from the registry in `models/sections.ts`, so no model
   change is needed for a standard field type.
3. If a backfill is required for existing records, add a numbered migration in
   `scripts/migrations/` and run `npm run migrate`.

## Scripts

| Command | What it does |
|---|---|
| `npm run db:check` | connect, ping, list collections |
| `npm run db:indexes` | create/verify indexes, list them |
| `npm run db:seed` | create the first admin (env credentials, stops if missing) |
| `npm run db:seed:demo` | 30 demo patients (blocked in production) |
| `npm run db:clear-demo` | delete demo patients |
| `npm run db:verify` | acceptance checks against the real database |
| `npm run migrate` | apply pending migrations |