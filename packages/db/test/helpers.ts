import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTestDb } from "./sqlite-d1.ts";

export function seededDb() {
  const db = createTestDb();
  db.raw.exec(readFileSync(join(import.meta.dirname, "..", "seed", "dev.sql"), "utf8"));
  return db;
}
export const OWNER = "DEVOWNER00000000000000000A";
