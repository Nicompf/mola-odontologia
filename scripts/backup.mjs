import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTableList, openBackupClient } from "./backup-env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const backupsDir = path.join(rootDir, "backups");
const allowLocal = process.argv.includes("--local");

function formatLocalStamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function writeStatusLog(message) {
  fs.mkdirSync(backupsDir, { recursive: true });
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(path.join(backupsDir, "backup.log"), line, "utf8");
}

async function main() {
  fs.mkdirSync(backupsDir, { recursive: true });
  const tablesList = loadTableList(rootDir);
  const db = await openBackupClient(rootDir, { allowLocal });

  try {
    const existingRows = await db.queryAll(
      "SELECT name FROM sqlite_master WHERE type = 'table'"
    );
    const existingTables = new Set(existingRows.map((r) => String(r.name)));

    const tables = {};
    const counts = {};
    let totalRows = 0;

    for (const table of tablesList) {
      const rows = existingTables.has(table)
        ? await db.queryAll(`SELECT * FROM "${table}"`)
        : [];
      tables[table] = rows;
      counts[table] = rows.length;
      totalRows += rows.length;
    }

    const now = new Date();
    const payload = {
      app: "Mola Odontología",
      version: 1,
      exportedAt: now.toISOString(),
      source: db.mode === "turso" ? "turso-local-script" : "sqlite-local-script",
      counts,
      tables,
    };

    const fileName = `mola-backup-${formatLocalStamp(now)}.json`;
    const outPath = path.join(backupsDir, fileName);
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");

    const summary = `OK (${db.mode}): ${fileName} — ${totalRows} registros totales`;
    writeStatusLog(summary);
    console.log(summary);
    console.log(`Guardado en: ${outPath}`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  try {
    writeStatusLog(`ERROR: ${msg}`);
  } catch {
    // ignorar si no se puede escribir el log
  }
  console.error(`Error al generar backup: ${msg}`);
  process.exit(1);
});
