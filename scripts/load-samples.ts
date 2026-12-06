// Loads the sample datasets in fixtures/samples into the app, the same way a
// person would through the UI: create the dataset, upload the first file, add
// the checks, then upload the remaining files in order. Files go to Spaces and
// every upload is checked by the real check engine, so runs, results, alerts
// and trend charts all appear as they would after manual uploads.
//
// Usage: npm run samples:load              (skips datasets that already exist)
//        npm run samples:load -- --replace (deletes and reloads them)
// Needs Postgres running, Spaces credentials in .env and at least one admin.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { executeRun } from "@/lib/checks/run";
import { checkDefinitionSchema, profileSchema, type CheckDefinition } from "@/lib/checks/schemas";
import { datasetPrefix, deletePrefix, putObject } from "@/lib/storage";

const SAMPLES_DIR = path.join(process.cwd(), "fixtures", "samples");

const relativeRowCount: CheckDefinition = {
  type: "ROW_COUNT",
  column: null,
  config: { mode: "relative", tolerancePct: 20, lookback: 5 },
};

type Sample = {
  name: string;
  description: string;
  folder: string;
  files: string[];
  /** Added after the first upload, together with Required columns from its profile. */
  checks: CheckDefinition[];
};

const SAMPLES: Sample[] = [
  {
    name: "Store Inventory",
    description: "Weekly stock levels from all 8 stores.",
    folder: "inventory",
    files: ["inventory_week1.csv", "inventory_week2.csv", "inventory_week3_BAD.csv", "inventory_week4.csv"],
    checks: [
      relativeRowCount,
      {
        type: "ALLOWED_VALUES",
        column: "category",
        config: { values: ["Produce", "Dairy", "Bakery", "Frozen", "Pantry", "Household"], caseSensitive: true },
      },
      { type: "NUMERIC_RANGE", column: "quantity", config: { min: 0, max: 1000 } },
      { type: "NUMERIC_RANGE", column: "unit_price", config: { min: 0, max: 500 } },
      { type: "UNIQUE", column: "sku", config: {} },
    ],
  },
  {
    name: "Customer Signups",
    description: "New accounts created each day.",
    folder: "signups",
    files: ["signups_2026-11-20.csv", "signups_2026-11-21.csv", "signups_2026-11-22.csv", "signups_2026-11-23_DROP.csv"],
    checks: [
      relativeRowCount,
      { type: "UNIQUE", column: "user_id", config: {} },
      { type: "NULL_RATE", column: "email", config: { maxPct: 1 } },
      { type: "ALLOWED_VALUES", column: "plan", config: { values: ["free", "pro", "team"], caseSensitive: true } },
      { type: "NUMERIC_RANGE", column: "age", config: { min: 13, max: 100 } },
    ],
  },
  {
    name: "Delivery Orders",
    description: "Completed delivery orders from the driver app.",
    folder: "orders",
    files: [
      "orders_2026-11-21.csv",
      "orders_2026-11-22.csv",
      "orders_2026-11-23.csv",
      "orders_2026-11-24_SCHEMA_CHANGE.csv",
    ],
    checks: [
      relativeRowCount,
      { type: "NULL_RATE", column: "driver_id", config: { maxPct: 2 } },
      {
        type: "ALLOWED_VALUES",
        column: "status",
        config: { values: ["delivered", "late", "cancelled"], caseSensitive: true },
      },
      { type: "NUMERIC_RANGE", column: "distance_km", config: { min: 0, max: 50 } },
      { type: "UNIQUE", column: "order_id", config: {} },
    ],
  },
  {
    name: "Sensor Readings",
    description: "Hourly temperature and humidity from the warehouse sensors.",
    folder: "sensors",
    files: ["sensors_2026-11-21.csv", "sensors_2026-11-22.csv", "sensors_2026-11-23.csv", "sensors_2026-11-24.csv"],
    checks: [
      { type: "ROW_COUNT", column: null, config: { mode: "absolute", min: 900, max: 1100 } },
      { type: "NUMERIC_RANGE", column: "temperature_c", config: { min: -30, max: 60 } },
      { type: "NUMERIC_RANGE", column: "humidity_pct", config: { min: 0, max: 100 } },
      { type: "NULL_RATE", column: "temperature_c", config: { maxPct: 2 } },
      { type: "UNIQUE", column: "reading_id", config: {} },
    ],
  },
];

async function main() {
  const replace = process.argv.includes("--replace");

  // Uploads are attributed to an admin, as if they had loaded the files by hand.
  const admin = await db.user.findFirst({ where: { role: "admin" }, orderBy: { createdAt: "asc" } });
  if (!admin) {
    throw new Error("No admin account yet. Register, run `npm run db:seed`, then try again.");
  }
  console.log(`Loading samples as ${admin.email}`);

  for (const sample of SAMPLES) {
    const existing = await db.dataset.findFirst({ where: { name: sample.name }, select: { id: true } });
    if (existing && !replace) {
      console.log(`\n${sample.name}: already exists, skipped (use --replace to reload it)`);
      continue;
    }
    if (existing) {
      await db.dataset.delete({ where: { id: existing.id } });
      await deletePrefix(datasetPrefix(existing.id));
    }

    const dataset = await db.dataset.create({
      data: { name: sample.name, description: sample.description, createdById: admin.id },
    });
    console.log(`\n${sample.name}`);

    for (const [i, fileName] of sample.files.entries()) {
      const status = await upload(dataset.id, admin.id, i + 1, sample.folder, fileName);
      console.log(`  v${i + 1} ${fileName}: ${status}`);

      // After the first upload, add the checks (Required columns from its profile, like the form does).
      if (i === 0) {
        await addChecks(dataset.id, sample.checks);
      }
    }
  }
}

async function upload(datasetId: string, userId: string, versionNumber: number, folder: string, fileName: string) {
  const bytes = new Uint8Array(readFileSync(path.join(SAMPLES_DIR, folder, fileName)));
  const fileKey = `${datasetPrefix(datasetId)}${randomUUID()}.csv`;
  await putObject(fileKey, bytes, "text/csv");

  const version = await db.datasetVersion.create({
    data: {
      datasetId,
      versionNumber,
      fileKey,
      fileName,
      sizeBytes: bytes.byteLength,
      contentHash: createHash("sha256").update(bytes).digest("hex"),
      uploadedById: userId,
      runs: { create: {} },
    },
    select: { runs: { select: { id: true } } },
  });
  return executeRun(version.runs[0].id);
}

async function addChecks(datasetId: string, checks: CheckDefinition[]) {
  const first = await db.datasetVersion.findFirstOrThrow({
    where: { datasetId, versionNumber: 1 },
    select: { profile: true },
  });
  const profile = profileSchema.parse(first.profile);
  const required: CheckDefinition = {
    type: "REQUIRED_COLUMNS",
    column: null,
    config: { columns: profile.columns.map((c) => ({ name: c.name, type: c.inferredType })) },
  };
  await db.check.createMany({
    data: [required, ...checks].map((check) => ({ datasetId, ...checkDefinitionSchema.parse(check) })),
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
