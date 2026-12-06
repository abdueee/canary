# Canary

Data quality monitoring for recurring CSV datasets. ECE1724 course project.

## Team Information

| Name | Student Number | Email Address |
|---|---|---|
| Huzaifa Ali | 1005326764 | huzaifa.ali@mail.utoronto.ca |
| Abdul Mohammed | 1012858481 | abdulrahmanzahid.mohammed@mail.utoronto.ca |

## Motivation

Many teams depend on files that arrive on a schedule: a weekly claims export from an insurance system, a daily settlement file from a payment processor, a monthly vendor list from procurement. These files feed reports, dashboards and payments, so a bad file causes real problems. The trouble is that a bad file rarely looks bad. A column gets renamed, IDs start repeating, a third of the emails go missing, or amounts arrive as text like `$1,234.50`. The file still opens and still uploads, and the problem is only discovered weeks later when a report is wrong or a payment fails.

Large data platforms include data quality tooling, but it usually expects a data warehouse, a pipeline framework and an engineer to configure it. Small operations and analytics teams that work directly with CSV files have nothing between "open it in Excel and hope" and a full data engineering stack.

We built Canary to fill that gap. A user creates a dataset for each recurring file, describes what "good" looks like with a handful of checks (required columns, allowed values, ranges, missing values, uniqueness and row count), and uploads each new version as it arrives. Canary checks it immediately, shows exactly which rows broke which rule, raises an alert, and tracks how the data changes over time.

The project was also a way for us to apply the course material to a realistic workflow: a full-stack Next.js application with a relational database, cloud object storage for the files, role-based access, background processing and real-time updates.

## Objectives

Our objective was to build a working data quality monitor that a small team could use day to day, while meeting all core technical requirements of the course project. Specifically, we aimed to let users:

- sign in with an account, with two roles: **admins** who manage datasets, checks, alerts and users, and **viewers** who can see everything and upload files
- create a dataset for each recurring CSV feed and upload new versions of it, with the files stored in cloud storage
- define checks for a dataset through a form, without writing code or JSON
- have every upload profiled and checked automatically, without the upload request waiting for the checks
- see results as they arrive, including the exact rows that failed a check
- receive an alert when a run fails, and acknowledge or resolve it
- see the health of every dataset at a glance, and how row counts and missing values change across versions

On the technical side, we aimed to implement the project as a Next.js full-stack application in TypeScript, use PostgreSQL through Prisma for all application data, store the uploaded files in DigitalOcean Spaces, and implement three advanced features: authentication with role-based access control, background processing of check runs, and real-time updates with Server-Sent Events.

## Technical Stack and Architecture

### Architecture: Next.js full stack

Canary uses the **Next.js full-stack** approach (Next.js 16 with the App Router, React 19 and TypeScript). The frontend and the server logic live in one codebase.

```
Browser (React)                Next.js server                          Storage
─────────────────              ──────────────────────────              ─────────────────────
Server Components  ─────────▶  Prisma queries (read pages)   ───────▶  PostgreSQL
Forms / buttons    ─────────▶  Server Actions (mutations)    ───────▶  (records, profiles,
fetch (upload)     ─────────▶  Route Handler: upload         ───┬───▶   runs, alerts, users)
<a> (download)     ─────────▶  Route Handler: download       ───┼───▶  DigitalOcean Spaces
EventSource        ◀─────────  Route Handlers: SSE streams       │      (raw CSV files)
                               Check engine (after upload)  ─────┘
                               Postgres LISTEN/NOTIFY for events
```

- **Server Components** read data directly with Prisma (dashboard, dataset, checks, run and alerts pages), so most pages need no separate API.
- **Server Actions** handle form mutations: creating, editing and deleting datasets, adding, disabling and deleting checks, acknowledging and resolving alerts, and changing user roles.
- **Route Handlers** are used where raw HTTP is needed: the multipart file upload, the download redirect, the Better Auth endpoints and the two Server-Sent Events streams.

### Frontend

- **React 19 and TypeScript**, with Server and Client Components
- **Tailwind CSS 4** and **shadcn/ui** components (Base UI primitives) for buttons, cards, badges, tables and form fields
- **TanStack Table** for the sortable versions table and **Recharts** for the trend charts
- Responsive layouts: tables switch to stacked cards on phones, and the top bar collapses into a menu

### Database: PostgreSQL with Prisma

PostgreSQL 16 runs in Docker for local development and is accessed through **Prisma 7** with the `@prisma/adapter-pg` driver adapter. Prisma also manages the schema and migrations. The main tables are:

| Table | Holds | Relationships |
|---|---|---|
| `Dataset` | Name, description | Has many versions, checks and alerts |
| `DatasetVersion` | Version number, Spaces file key, file name, size, SHA-256 hash, row count, profile (JSON) | Belongs to a dataset. Unique on (dataset, version number) |
| `Check` | Type, column, settings (JSON), enabled | Belongs to a dataset |
| `CheckRun` | Status (queued, running, passed, failed, error), start and finish times | One per uploaded version |
| `CheckResult` | Status, message, expected and actual values, failing row count, sample rows | One per run and check (unique) |
| `Alert` | Open, acknowledged or resolved, and by whom | One per failed run (unique) |
| `user`, `session`, `account`, `verification` | Better Auth tables, plus a `role` column on `user` | Uploader, acknowledger and resolver of records |

Check settings and file profiles are stored as JSON and validated with shared **Zod** schemas (`src/lib/checks/schemas.ts`), which both the check engine and the frontend forms use.

### Cloud storage: DigitalOcean Spaces

Uploaded CSV files are stored in a private DigitalOcean Spaces bucket through the AWS S3 SDK (`@aws-sdk/client-s3`). Each version row stores the object key (`datasets/<datasetId>/<uuid>.csv`). The check engine downloads the file from Spaces to profile and check it, and downloads in the browser go through a short-lived presigned URL (5 minutes), so the bucket itself is never public.

### Authentication: Better Auth

Authentication uses **Better Auth** with email and password and its Prisma adapter, so users, sessions and password hashes are stored in PostgreSQL. A `role` field (`admin` or `viewer`) is added to the user and cannot be set by the client.

### Other key technologies

- **Server-Sent Events** and **PostgreSQL LISTEN/NOTIFY** for real-time updates
- **Papa Parse** for CSV parsing
- **Vitest** for unit tests
- **Docker Compose** for the local PostgreSQL database
- **ESLint** and TypeScript type checking

## Features

### Core features

| Feature | What it does | Requirement it covers |
|---|---|---|
| **Dashboard** | One card per dataset with its health, last upload and active alerts, and filters to show only healthy, failing or other datasets. Health is derived from each dataset's latest run, never stored. | Frontend, PostgreSQL reads |
| **Datasets** | Admins create, edit and delete datasets. Deleting a dataset also removes its files from Spaces. | Server Actions, PostgreSQL CRUD |
| **Upload a new version** | Drag and drop or choose a CSV (up to 20 MB). The file is validated, duplicate files are rejected using a SHA-256 hash, the file is stored in Spaces, and the version and its queued run are saved in one transaction. | Cloud storage, Route Handler, transactions |
| **Profiling** | Each file is parsed and profiled: row count and, per column, inferred type, percentage empty, distinct values, min and max, and value counts for columns with few distinct values. | Server logic, JSON in PostgreSQL |
| **Checks** | Six check types: required columns (with types), row count (fixed range or relative to recent versions), missing values, allowed values, number range and unique values. Admins add them through a form with a column picker and hints from the latest file, and can disable or delete them. | Frontend forms, Server Actions |
| **Run results** | For each run: the status of every check, a plain message, failing row counts, expected and actual values, and up to 20 sample rows with the failing column highlighted. | Frontend and backend integration |
| **Alerts** | A failed run opens an alert. Admins acknowledge it while investigating and resolve it when fixed. Alerts can be filtered by status and dataset. | PostgreSQL updates, roles |
| **Trends and history** | Row count per version (coloured by run result), missing values per column across versions, and a sortable table of every version with its run status and a download link. | Frontend, PostgreSQL relationships |
| **Downloads** | Any version's original file can be downloaded through a presigned Spaces URL. | Cloud storage retrieval |

### Advanced features

**1. Authentication and role-based access control.** Users sign up and sign in with Better Auth, and every new account starts as a viewer. Admins promote users on the Users page. Every Server Component, Server Action and Route Handler checks the session and role on the server (`requireUser`, `requireRole` and `getCurrentUser` in `src/lib/authz.ts`), so hiding a button is only a convenience. A viewer who calls an admin action directly is refused. The last admin cannot be demoted, which is checked inside a serializable transaction so two admins demoting each other at the same moment cannot both succeed.

**2. Background processing of check runs.** Checking a large file should not keep the upload request waiting. The upload route saves the version and a run with status `QUEUED`, responds immediately, and then starts the run with Next.js `after()`. The run moves from `QUEUED` to `RUNNING` to `PASSED`, `FAILED` or `ERROR`. It downloads the file once, profiles it and evaluates every enabled check. Runs are safe to repeat (results are upserted and there is one alert per run), and when the server starts, `src/instrumentation.ts` resumes any run that was left queued or running, so a restart never leaves a run stuck.

**3. Real-time updates with Server-Sent Events.** When a run starts, a check finishes or an alert changes, the server publishes a small event with `pg_notify`. One shared `LISTEN` connection per server process receives it and forwards it to the open SSE streams (`/api/runs/[runId]/events` and `/api/events`). On the run page, each check's result appears as soon as it finishes. Everywhere else, the dashboard, dataset pages and the Alerts badge refresh without a page reload. The top bar also shows a red badge with the number of alerts raised since the user last opened the Alerts tab. Events carry IDs only, and the page re-reads the data from PostgreSQL, so it never shows anything that is not saved.

## User Guide

The screenshots below were taken with the sample datasets loaded.

### 1. Sign up and sign in

- Open the app and choose **Register** to create an account with your name, email and password. New accounts are **viewers**.
- Sign in with your email and password. Signing out returns you to the sign-in page.
- Viewers can see all datasets, runs and alerts, and can upload files. Admins can also create and delete datasets, manage checks, resolve alerts and manage users.

![Sign in](screenshots/01-sign-in.png)

### 2. Dashboard

- After signing in, choose **Go to dashboard**.
- Each dataset card shows its health (Healthy, Failing, Checking or No uploads), when it was last uploaded and how many alerts are active. The coloured edge of the card matches its health.
- Use the **Show** filters (All, Failing, Healthy and so on, each with a count) to see only datasets in that state.
- Click a card to open the dataset.

![Dashboard](screenshots/02-dashboard.png)

### 3. Create a dataset (admin)

- On the dashboard, choose **New dataset**, enter a name and an optional description, and choose **Create dataset**.
- To change or delete a dataset later, open it and choose **Edit dataset**.

![New dataset](screenshots/03-new-dataset.png)

### 4. Upload a new version

- Open a dataset and drag a CSV file into the upload area, or choose **Choose file**.
- You are taken to the run page while the checks run. Uploading the same file as the latest version is rejected.
- The first upload of a new dataset always passes, because it has no checks yet. It gives the check form the file's columns to work with.

![Dataset page](screenshots/04-dataset.png)

### 5. Add checks (admin)

- On a dataset page, choose **manage** next to the number of enabled checks (**add checks** when there are none).
- Pick a **Check type**, then fill in its settings. Column checks offer the columns of the latest upload, with hints such as the column type and how much of it is empty.
  - **Required columns:** tick the columns that must exist and choose the type each must keep.
  - **Row count:** relative (within a percentage of the average of recent versions) or fixed (between a minimum and maximum).
  - **Missing values:** the highest percentage of empty cells allowed.
  - **Allowed values:** type values and press Enter, or add the values seen in the latest file. Tick **Case-sensitive** to treat `cad` and `CAD` as different.
  - **Number range:** a minimum, a maximum or both.
  - **Unique values:** no settings.
- Choose **Add check**. Existing checks are listed above the form with a plain summary, and can be disabled or deleted.
- Checks run on the next upload, not on files already uploaded.

![Checks page](screenshots/05-checks.png)

### 6. Read the results of a run

- While a run is in progress, results appear one by one as each check finishes.
- When it finishes, each check shows **Passed**, **Failed** or **Skipped** with a message and the number of failing rows. A relative row count check is skipped until a dataset has two earlier versions.
- Open **Details** to see the expected and actual values and sample rows, with the failing column highlighted.
- Use **Download CSV** to get the original file.

![Run results](screenshots/06-run-results.png)

### 7. Handle alerts

- A red number on the **Alerts** tab shows alerts raised since you last opened it.
- The Alerts page lists alerts with their dataset, version, run result and status. Filter by status or dataset.
- Admins choose **Acknowledge** while investigating and **Resolve** once the data is fixed. Viewers see alerts but cannot change them.

![Alerts](screenshots/07-alerts.png)

### 8. Trends and version history

- On a dataset page, **Trends** shows the row count of each version (coloured by its run result) and the percentage of missing values per column across versions.
- **Versions** lists every upload. Sort by any column, open a version's run from its status badge, or download its file.

![Trends and versions](screenshots/08-trends.png)

### 9. Manage users (admin)

- Choose **Users** in the top bar to see every account and change its role between viewer and admin.
- The last admin cannot be demoted.

![Users](screenshots/09-users.png)

## Development Guide

These steps set up, run and verify Canary locally.

### Environment setup and configuration

Requires Node 20+ and Docker Desktop.

```bash
cp .env.example .env     # local defaults work for the database
docker compose up -d     # Postgres 16 on localhost:5433
npm install              # also generates the Prisma client
npm run db:migrate       # create/update tables
npm run dev              # http://localhost:3000
```

`.env` holds all configuration. Never commit it.

| Variable | Value |
|---|---|
| `DATABASE_URL` | `postgresql://canary:canary@localhost:5433/canary` (matches `docker-compose.yml`) |
| `BETTER_AUTH_SECRET` | 32 or more random characters (see below) |
| `BETTER_AUTH_URL` | `http://localhost:3000` |
| `SPACES_ENDPOINT`, `SPACES_REGION` | `https://tor1.digitaloceanspaces.com`, `tor1` |
| `SPACES_BUCKET`, `SPACES_KEY`, `SPACES_SECRET` | Your Spaces bucket and access key (see Cloud storage configuration) |
| `SEED_ADMIN_EMAIL` | The email to promote to the first admin |

### Database initialization

PostgreSQL 16 runs in Docker. `docker compose up -d` starts it on port 5433, and `npm run db:migrate` applies the Prisma migrations to create every table. To check the result, `npm run db:studio` opens Prisma Studio in the browser. The first admin account is created with the seed script, as described next.

### Authentication and the first admin

Auth uses [Better Auth](https://www.better-auth.com) with email and password. Users,
sessions and password hashes are stored in Postgres (`user`, `session`, `account`,
`verification` tables).

1. In `.env`, set `BETTER_AUTH_SECRET` to 32+ random characters:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   and set `SEED_ADMIN_EMAIL` to the email you'll register with (separate several with commas).
2. Start the app and register that email at http://localhost:3000/register.
   Everyone who registers starts as a **viewer**.
3. Promote it to admin:
   ```bash
   npm run db:seed
   ```
4. Sign out and back in (or refresh). The **Users** link appears; other admins can be
   promoted from `/admin/users`.

**Roles:** admins create datasets, manage checks and resolve alerts. Viewers can view
everything and upload files. The app always keeps at least one admin: demoting the
last one is refused.

**Where permissions are enforced:** in server code, not the UI. Server Components and
Server Actions call `requireUser()` / `requireRole("admin")` from `src/lib/authz.ts`.
Route Handlers call `getCurrentUser()` and return 401/403. `src/proxy.ts` only redirects
visitors without a session cookie to `/login`; it does not validate the cookie.

Other scripts:

```bash
npm run db:studio   # browse the database in the browser
npm run db:seed     # promote SEED_ADMIN_EMAIL to admin
npm run lint
npm run typecheck
npm test                                   # unit tests
npm run profile:csv -- path/to/file.csv    # show how Canary reads and profiles a CSV
npm run demo:checks                        # run the check engine end to end on a throwaway dataset
```

Postgres runs on port **5433** so it doesn't clash with a locally installed Postgres on 5432.

### Cloud storage configuration

Cloud storage uses DigitalOcean Spaces.

Uploaded CSVs are stored in a Spaces bucket. Uploading and downloading need these values in `.env`; the rest of the app runs without them.

1. In DigitalOcean, create a Spaces bucket in `tor1` with file listing kept **private**.
2. Create an access key under Spaces Object Storage → Access Keys (read/write on that bucket).
3. Fill in `SPACES_ENDPOINT`, `SPACES_REGION`, `SPACES_BUCKET`, `SPACES_KEY` (the `DO…` access key ID) and `SPACES_SECRET`.

### Local development and testing

With the steps above done, `npm run dev` serves the app at http://localhost:3000. The sample data below gives every page something to show, and the checks that follow verify the key features and workflows.

#### Sample data

`fixtures/samples/` contains four datasets with four files each. Load them all at once:

```bash
npm run samples:load                # skips datasets that already exist
npm run samples:load -- --replace   # deletes and reloads them
```

The loader creates each dataset, uploads the first file to Spaces, adds the checks listed in `fixtures/samples/README.md`, then uploads the remaining files in order, running the real check engine on each. The dashboard ends with two healthy datasets (Store Inventory, Sensor Readings) and two failing ones (Customer Signups, Delivery Orders). `fixtures/samples/sensors/sensors_2026-11-25_BAD.csv` is an extra file for showing a healthy dataset turn into a failing one. More test files are in `fixtures/claims`, `fixtures/payments`, `fixtures/contacts` and `fixtures/edge-cases` (empty files, duplicate headers, wrong encoding and other unreadable files).

#### Testing and verification

**Automated checks:**

```bash
npm test                    # Vitest unit tests: CSV parsing, profiling, type inference, every check type
npm run lint
npm run typecheck
npm run build
npm run demo:checks         # runs the check engine end to end on a throwaway dataset, then deletes it
npm run profile:csv -- path/to/file.csv   # prints how Canary reads and profiles a CSV
```

**Manual verification of the key workflows:**

1. **Auth and roles:** register a second account in a private window. It is a viewer: it sees no Users link, no New dataset button and no Resolve buttons. Promote it from Users as the admin and confirm the options appear.
2. **Upload and storage:** upload a file and confirm a new object appears in the Spaces bucket and a new row in Versions. Upload the same file again and confirm it is rejected. Use **Download** and confirm you receive the original file.
3. **Checks and background processing:** with the samples loaded, upload `fixtures/samples/sensors/sensors_2026-11-25_BAD.csv` to Sensor Readings. The page opens immediately and the run moves from queued to running to failed, failing four checks: 12 temperatures above 60, 9 humidity values above 100, 5.04% of temperatures missing and 3 duplicate reading IDs.
4. **Real-time updates:** keep the viewer window on the dashboard during step 3. Its Alerts badge and the Sensor Readings card update without a reload.
5. **Alerts:** as the viewer, confirm the alert has no Resolve button. As the admin, acknowledge and resolve it and confirm the badge clears in both windows.
6. **Restart recovery:** stop the dev server while a run is in progress, start it again, and confirm the run completes.

## Deployment Information

Canary is not deployed to a public URL. It runs locally as described in the Development Guide, with PostgreSQL in Docker and uploaded files stored in a DigitalOcean Spaces bucket in the `tor1` region.

## AI Assistance & Verification (Summary)

AI was used selectively throughout the project, mainly as a supporting tool for troubleshooting, understanding unfamiliar technologies, exploring implementation approaches and speeding up certain development tasks. Concrete examples, including the prompts and what we changed, are in [`ai-session.md`](ai-session.md).

**Where AI meaningfully contributed**

The primary use was debugging and troubleshooting. As we developed the application, we encountered issues involving Next.js page caching, authentication, database transactions and navigation state. We used AI to help trace potential causes and understand why certain behaviours were occurring. For example, it helped us investigate why the sign-out button remained stuck on "Signing out…" after navigation and why the last-admin transaction was returning an unexpected Prisma error code. We used these explanations to identify the underlying issues, implement fixes and test the results within the application.

The second use was understanding technologies and exploring implementation approaches. We used AI to clarify how Better Auth, Prisma, Server Actions, Route Handlers and Next.js caching work, particularly when connecting different parts of the application. We also used it to compare approaches for handling file uploads and authentication, which helped us make more informed implementation decisions. Rather than relying on AI to determine the architecture, we used its explanations as a reference while deciding how the different components should work together.

The third use involved creating sample CSV files containing specific data quality issues, such as missing values, duplicate IDs, and invalid column values. We reviewed and modified the generated files before integrating them into the project.

**A representative mistake**

AI suggestions were not always suitable for our application's requirements. For example, when exploring how to handle user permissions, AI suggested simplifying the role-based access control system by applying the same permissions to all authenticated users. However, this approach would not have met our requirements because administrators and regular users needed different levels of access. We compared the suggestion against our RBAC requirements and decided to maintain separate permissions for each role. This helped us recognize that AI recommendations needed to be evaluated against the application's actual functionality before being used. A more detailed example is documented in ai-session.md.

**How we verified correctness**

- Unit tests (Vitest) for CSV parsing, profiling, type inference and every check type.
- `npm run typecheck` and `npm run lint` on our changes, and `npm run build` to catch errors that only appear in a production build.
- Manual testing of the user flows in the browser as both an admin and a viewer, including replaying an admin's request from a viewer session to confirm the server refuses it.
- Fixture files with known problems, run through the real parser and check engine and compared with the expected results (for example, the sample loader must leave exactly two healthy and two failing datasets).
- Repeated sign-in and sign-out cycles to confirm the sign-out fix held.

## Individual Contributions

### Huzaifa Ali (@huzaifa154)

Huzaifa's work focused on authentication and roles, and on the user-facing side of the application: the dashboard, alerts, the checks page and the overall interface.

- **Authentication and role-based access:** integrated Better Auth with Prisma and PostgreSQL, built the sign-in and registration pages, the session helpers (`requireUser`, `requireRole`, `getCurrentUser`), the `proxy.ts` redirect for signed-out users, the admin Users page with role changes, the last-admin guard, and the seed script that creates the first admin.
- **App layout:** the top bar, navigation and sign-out, including the fix for stale sign-in and sign-out states caused by Next.js page caching.
- **Dashboard, trends and alerts:** the first dashboard with dataset health and filters, the trend charts and sortable versions table, the Alerts page with filters, the acknowledge and resolve actions, and the new-alerts badge on the Alerts tab.
- **Checks page and interface:** the form for each check type (replacing the original JSON input), the styling of the dataset, run, upload and new dataset pages, and a later pass to simplify the interface.
- **Test data:** the CSV fixtures for claims, payments, contacts and upload edge cases, the four sample datasets, and the `samples:load` script.

### Abdul Mohammed (@abdueee)

Abdul's work focused on the data model, storage and the check engine that powers every upload.

- **Project setup and database:** the initial Next.js scaffolding, the Prisma schema and migrations, and the Docker Compose PostgreSQL setup.
- **Datasets and app shell:** the dataset pages and the Server Actions to create, edit and delete datasets.
- **Cloud storage and uploads:** the DigitalOcean Spaces integration, the upload Route Handler (validation, duplicate detection, transactional version creation, cleanup on failure) and presigned downloads.
- **Parsing and profiling:** the CSV parser, type inference and per-column profiles, with unit tests.
- **Check engine and background processing:** the six check evaluators, the shared Zod schemas, the run lifecycle with `after()`, safe re-runs and resuming unfinished runs on startup, with unit tests.
- **Real-time updates:** the PostgreSQL LISTEN/NOTIFY event hub and the two Server-Sent Events streams, including live run results and live alert updates.
- **Theme, landing page and dashboard:** the Canary theme, logo and landing page, the final layout of the dashboard, and build fixes.

## Lessons Learned and Concluding Remarks

**Shared contracts let us work in parallel.** Early on, we put the shapes of check settings and file profiles into shared Zod schemas. Abdul could build the check engine and Huzaifa could build the forms, charts and results pages against the same definitions without waiting for each other, and when the engine changed, type checking showed us which parts of the frontend had to follow.

**Security belongs on the server.** It is easy to hide a button and feel done. Writing the role checks into every Server Action and Route Handler, and testing them by calling actions directly as a viewer, taught us the difference between a UI that looks restricted and an application that actually is.

**Framework behaviour matters as much as our own code.** Several of our harder bugs came from Next.js rather than our logic: pages keeping their state after navigation, caching, and where request-time data is allowed to load. Reading how the framework works, instead of only patching symptoms, fixed them for good.

**Realistic test data is worth the effort.** Files built to fail in specific, explainable ways (an overheating sensor, a renamed column, a sudden drop in rows) were far more useful than random data. They let us verify each check, find bugs in the interface, and give a clear demo.

**Simpler is often better.** Our first styled interface had many extra visual elements. Removing most of them made the pages easier to read and use, and the features did not need the decoration.

Overall, Canary does what we set out to build: it turns a recurring CSV upload into a checked, versioned and monitored dataset, and tells the team as soon as the data goes wrong. Building it gave us practical experience with the full path of a web application, from the database schema and object storage through background processing and real-time updates to the interface people actually use.
