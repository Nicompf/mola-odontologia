import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTableList, openBackupClient } from "./backup-env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const confirmed = args.includes("--confirm");
const allowLocal = args.includes("--local");
const fileArg = args.find((a) => !a.startsWith("--"));

async function main() {
  if (!fileArg) {
    console.error("Uso: npm run restore -- backups/<archivo.json> --confirm");
    process.exit(1);
  }

  const backupPath = path.isAbsolute(fileArg) ? fileArg : path.resolve(rootDir, fileArg);
  if (!fs.existsSync(backupPath)) {
    console.error(`No se encontró el archivo de backup: ${backupPath}`);
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  if (!payload || !payload.tables || typeof payload.tables !== "object") {
    console.error("El archivo seleccionado no tiene un formato de backup válido.");
    process.exit(1);
  }

  const tablesOrder = loadTableList(rootDir);
  const totalRows = tablesOrder.reduce(
    (sum, table) => sum + (Array.isArray(payload.tables[table]) ? payload.tables[table].length : 0),
    0
  );

  console.log(`Backup: ${path.basename(backupPath)} (exportado ${payload.exportedAt ?? "sin fecha"})`);
  console.log(`Tablas incluidas: ${tablesOrder.length} · Registros totales: ${totalRows}`);

  if (!confirmed) {
    console.log("\nSimulación segura: para aplicar la restauración real y reemplazar los datos actuales, agregá --confirm:");
    console.log(`npm run restore -- "${fileArg}" --confirm`);
    process.exit(0);
  }

  const db = await openBackupClient(rootDir, { allowLocal });
  try {
    await db.inTransaction(async (tx) => {
      const existingRows = await tx.queryAll(
        "SELECT name FROM sqlite_master WHERE type = 'table'"
      );
      const existingTables = new Set(existingRows.map((r) => String(r.name)));

      for (const table of [...tablesOrder].reverse()) {
        if (existingTables.has(table)) {
          await tx.execute(`DELETE FROM "${table}"`);
        }
      }

      try {
        await tx.execute("DELETE FROM sqlite_sequence");
      } catch {
        // sqlite_sequence puede no existir si nunca se usó AUTOINCREMENT aún
      }

      for (const table of tablesOrder) {
        if (!existingTables.has(table)) continue;
        const rows = payload.tables[table];
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const schemaCols = (await tx.queryAll(`PRAGMA table_info("${table}")`)).map(
          (c) => String(c.name)
        );
        const schemaSet = new Set(schemaCols);

        for (const row of rows) {
          const cols = Object.keys(row).filter((col) => schemaSet.has(col));
          if (cols.length === 0) continue;
          const colSql = cols.map((c) => `"${c}"`).join(", ");
          const placeholders = cols.map(() => "?").join(", ");
          const values = cols.map((c) => (row[c] === undefined ? null : row[c]));
          await tx.execute(
            `INSERT INTO "${table}" (${colSql}) VALUES (${placeholders})`,
            values
          );
        }
      }
    });

    console.log(`Restauración completada correctamente en modo ${db.mode}.`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`Error al restaurar backup: ${msg}`);
  process.exit(1);
});
