import backupTables from "./backup-tables.json";
import type { AsyncDb } from "./db";

export const BACKUP_TABLES: readonly string[] = backupTables;

export interface BackupPayload {
  app: string;
  version: number;
  exportedAt: string;
  source: string;
  counts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}

/** Exporta todas las tablas de la base de datos en orden referencial seguro. */
export async function buildBackupPayload(
  db: AsyncDb,
  source: string
): Promise<BackupPayload> {
  const existingRows = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all<{ name: string }>();
  const existingTables = new Set(existingRows.map((r) => String(r.name)));

  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};

  for (const table of BACKUP_TABLES) {
    const rows = existingTables.has(table)
      ? await db.prepare(`SELECT * FROM "${table}"`).all()
      : [];
    tables[table] = rows;
    counts[table] = rows.length;
  }

  return {
    app: "Mola Odontología",
    version: 1,
    exportedAt: new Date().toISOString(),
    source,
    counts,
    tables,
  };
}
