import { neon } from "@neondatabase/serverless";
import {
  formatReport,
  migrateOldTables,
} from "../api/_lib/migrateOldTables.js";
import type { Sql } from "../api/_lib/neonRideFiles.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const apply = process.argv.includes("--apply");
const report = await migrateOldTables(neon(url) as unknown as Sql, { apply });
console.log(formatReport(report, apply));
