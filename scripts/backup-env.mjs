import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client/web";

function parseEnvLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const normalized = trimmed.startsWith("export ") ? trimmed.slice(7).trim() : trimmed;
  const eqIndex = normalized.indexOf("=");
  if (eqIndex <= 0) return null;
  const key = normalized.slice(0, eqIndex).trim();
  let val = normalized.slice(eqIndex + 1).trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1);
  }
  return { key, val };
}

/** Carga .env y .env.local si existen sin pisar variables ya definidas en el entorno. */
export function loadEnvFiles(rootDir) {
  const merged = {};
  for (const fileName of [".env", ".env.local"]) {
    const filePath = path.join(rootDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const parsed = parseEnvLine(line);
      if (parsed) merged[parsed.key] = parsed.val;
    }
  }
  for (const [k, v] of Object.entries(merged)) {
    if (!process.env[k]) {
      process.env[k] = v;
    }
  }
}

export function loadTableList(rootDir) {
  const raw = fs.readFileSync(
    path.join(rootDir, "src", "lib", "backup-tables.json"),
    "utf8"
  );
  return JSON.parse(raw);
}

export function resolveTursoConfig() {
  const directUrl =
    process.env.TURSO_DATABASE_URL?.trim() ||
    process.env.TURSO_URL?.trim() ||
    process.env.LIBSQL_URL?.trim() ||
    process.env.TURSO_DB_URL?.trim();
  const dbUrlFallback = process.env.DATABASE_URL?.trim();

  let url = directUrl;
  if (!url && dbUrlFallback && (dbUrlFallback.startsWith("libsql://") || dbUrlFallback.includes(".turso.io"))) {
    url = dbUrlFallback;
  }
  if (!url) {
    for (const [k, v] of Object.entries(process.env)) {
      const val = v?.trim();
      if (
        val &&
        (k.endsWith("_TURSO_DATABASE_URL") || k.endsWith("_LIBSQL_URL") || k.endsWith("_DATABASE_URL")) &&
        (val.startsWith("libsql://") || val.includes(".turso.io"))
      ) {
        url = val;
        break;
      }
    }
  }

  let authToken =
    process.env.TURSO_AUTH_TOKEN?.trim() ||
    process.env.TURSO_TOKEN?.trim() ||
    process.env.LIBSQL_AUTH_TOKEN?.trim();
  if (!authToken) {
    for (const [k, v] of Object.entries(process.env)) {
      const val = v?.trim();
      if (val && (k.endsWith("_TURSO_AUTH_TOKEN") || k.endsWith("_LIBSQL_AUTH_TOKEN"))) {
        authToken = val;
        break;
      }
    }
  }

  return { url, authToken };
}

function normalizeRows(columns, rows) {
  return rows.map((row) => {
    const out = {};
    for (const col of columns) {
      out[col] = row[col];
    }
    return out;
  });
}

/** Abre conexión de backup/restauración hacia Turso o SQLite local (--local). */
export async function openBackupClient(rootDir, { allowLocal = false } = {}) {
  loadEnvFiles(rootDir);
  const { url, authToken } = resolveTursoConfig();

  if (url) {
    const client = createClient({ url, authToken });
    return {
      mode: "turso",
      async queryAll(sql, args = []) {
        const res = await client.execute({ sql, args });
        return normalizeRows(res.columns, res.rows);
      },
      async inTransaction(fn) {
        const tx = await client.transaction("write");
        try {
          await fn({
            async queryAll(sql, args = []) {
              const res = await tx.execute({ sql, args });
              return normalizeRows(res.columns, res.rows);
            },
            async execute(sql, args = []) {
              await tx.execute({ sql, args });
            },
          });
          await tx.commit();
        } catch (err) {
          try {
            await tx.rollback();
          } catch {
            // ignorar si la transacción ya fue cerrada
          }
          throw err;
        }
      },
      async close() {
        client.close();
      },
    };
  }

  if (!allowLocal) {
    throw new Error(
      "Faltan TURSO_DATABASE_URL / TURSO_AUTH_TOKEN en .env.local. Copialas desde Vercel -> Environment Variables (o pasá --local para usar data/consultorio.db)."
    );
  }

  const { DatabaseSync } = await import("node:sqlite");
  const localPath = path.join(rootDir, "data", "consultorio.db");
  if (!fs.existsSync(localPath)) {
    throw new Error(`No existe la base local en ${localPath}`);
  }
  const sqliteDb = new DatabaseSync(localPath);
  return {
    mode: "local-sqlite",
    async queryAll(sql, args = []) {
      const stmt = sqliteDb.prepare(sql);
      return stmt.all(...args).map((r) => ({ ...r }));
    },
    async inTransaction(fn) {
      sqliteDb.exec("PRAGMA foreign_keys = OFF; BEGIN TRANSACTION;");
      try {
        await fn({
          async queryAll(sql, args = []) {
            const stmt = sqliteDb.prepare(sql);
            return stmt.all(...args).map((r) => ({ ...r }));
          },
          async execute(sql, args = []) {
            const stmt = sqliteDb.prepare(sql);
            stmt.run(...args);
          },
        });
        sqliteDb.exec("COMMIT; PRAGMA foreign_keys = ON;");
      } catch (err) {
        try {
          sqliteDb.exec("ROLLBACK; PRAGMA foreign_keys = ON;");
        } catch {
          // ignorar
        }
        throw err;
      }
    },
    async close() {
      sqliteDb.close();
    },
  };
}
