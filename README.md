# RHD Surgery Data Entry

Clinical data entry system for the study **"Preoperative Pulmonary Hypertension and Early Outcomes
After RHD Surgery in Rwanda"** (King Faisal Hospital). Next.js 14 (App Router) + TypeScript strict +
MongoDB Atlas (Mongoose) + a PWA that keeps working with no network.

## Stack

- Next.js 14 App Router, TypeScript strict, Node 20+
- MongoDB Atlas with Mongoose (cached connection, pooled)
- Auth: NextAuth credentials, bcrypt (cost 12), JWT in an httpOnly cookie, 8 h session, 30 min idle logout
- Forms: react-hook-form + Zod; one shared schema generated from the field registry (`config/fields.ts`)
- Offline: PWA (Serwist service worker) + Dexie (IndexedDB) with a sync queue and backoff
- Export: ExcelJS (server-side, streamed) + CSV
- Fonts: IBM Plex Sans (UI) and IBM Plex Mono (numeric values), self-hosted through next/font
- Icons: lucide-react, functional only (save state, sync state, back/next)

## One field registry

`config/fields.ts` (with `config/sections/*`) is the single source of truth for all 156 built-in
questions.
The form renderer, Zod validation, Mongoose section schemas, Excel columns and the codebook sheet are
all generated from it. To add or change a question, edit the matching file in `config/sections/`;
nothing else has to change.

## Custom questions

Admins can add extra questions without editing code: **Settings → Form settings / Manage questions**.
The builder supports short answer, paragraph, multiple choice, checkboxes and dropdown, with help
text and an optional "Other" field. Questions are saved in the `formsettings` collection and rendered
under **Additional questions** in every patient record, where they follow the same offline save/sync
path as the built-in sections. No field blocks a save; a section shows its completion checkmark only
when every field (or every custom question) has an answer.

## Setup

```bash
npm install
cp .env.example .env.local
# fill in .env.local:
#   MONGODB_URI, MONGODB_DB, FIELD_ENCRYPTION_KEY, NEXTAUTH_SECRET,
#   SEED_ADMIN_USER, SEED_ADMIN_PASSCODE
openssl rand -base64 32   # generate FIELD_ENCRYPTION_KEY
openssl rand -base64 32   # generate NEXTAUTH_SECRET
```

Sign-in uses a shared, digit-only passcode, not a username. Passcodes must be at
least 4 digits long, with no maximum length. Enter the passcode and select
**Unlock**. Set the passcode with
`PASSCODE=1234 npm run db:set-passcode` (or set it when creating the admin with
`npm run db:seed`). Change it later in **Settings → My account → Change
passcode**, on the **Users** page, or with the same script.

## Run

```bash
npm run db:check      # connect, ping, list collections
npm run db:indexes    # create/verify every index (run once in production)
npm run db:seed       # create the first admin user (env credentials, no defaults)
npm run dev           # http://localhost:3000
```

## Demo data

```bash
npm run db:seed:demo    # 30 realistic patients flagged isDemo
npm run db:clear-demo   # remove them again
```

## Tests

```bash
npm test               # calc, crypto, sync conflict logic, section status, date integrity, registry
npm run db:verify      # acceptance checks against the real database
npm run verify:export  # builds a workbook and checks all 156 questions in Data + Codebook
E2E_PASSCODE=<admin passcode> npm run e2e   # login, create, section update, sync, export, pages (needs npm start)
```

## Deploy

Vercel:

1. Import the repository, set the environment variables from `.env.example` in the project settings
   (never commit `.env.local`). `NEXTAUTH_URL` must be the **public deployment origin**
   (e.g. `https://research-mu-sand.vercel.app`, no trailing slash) and **not** the
   `http://localhost:3000` development default: NextAuth prefers it over the request host, so a
   localhost value sends every post-login/sign-out redirect to `http://localhost:3000` and drops
   the secure session cookie on the live site. If the variable is left unset on Vercel, the
   forwarded request host is used instead, which also works.
2. Build command `npm run build`, output default. The Serwist service worker is built by the
   production build and served from `/sw.js`.
3. Run the one-off commands against the production database: `npm run db:indexes` and
   `npm run db:seed` (use a passcode of at least 4 digits), then `npm run migrate`.

Node server:

```bash
npm run build && npm run start
```

Behind a reverse proxy (HTTPS only), set `NEXTAUTH_URL` to the public URL. The service worker and
the httpOnly session cookie require HTTPS in production.

## MongoDB Atlas checklist

- Database user with `readWrite` on `rhd_study` only.
- Network access list restricted to the deployment host.
- Continuous backups enabled.
- `FIELD_ENCRYPTION_KEY` rotated independently of Atlas credentials.

See `DATABASE.md` for collections, indexes and how the schema is organised.

## Roles

| Role   | Can do                                                        |
|--------|---------------------------------------------------------------|
| admin  | everything: users, export, delete, restore                    |
| clerk  | create and edit records                                       |
| viewer | read records, export the de-identified workbook only          |

## Keyboard shortcuts in the record form

- `Enter` next field, `Shift+Enter` previous field
- `1`-`9` select an option while a radio group is focused
- `Ctrl+Enter` save and next section# research
