import { readFileSync } from "node:fs";
import { importWorkbook } from "../src/lib/importer";
import { pool } from "../src/db";

const file = process.argv[2] ?? "data/yakor-sk.xlsx";
importWorkbook(readFileSync(file))
  .then((r) => { console.log(JSON.stringify(r, null, 2)); })
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => pool.end());
