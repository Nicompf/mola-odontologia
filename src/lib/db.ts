import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Client, InArgs, Transaction } from "@libsql/client/web";
import { hashPassword } from "./auth-server";
import { addDaysISO, todayISO } from "./format";

export type SqlArg = string | number | null | bigint | Uint8Array;

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface AsyncStatement {
  get<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T[]>;
  run(...params: SqlArg[]): Promise<RunResult>;
}

export interface AsyncDb {
  prepare(sql: string): AsyncStatement;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T>;
}

declare global {
  var __consultorioAsyncDb: AsyncDb | undefined;
  var __consultorioInitPromise: Promise<AsyncDb> | undefined;
}

const SCHEMA_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    clinic_name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    phone_whatsapp TEXT NOT NULL,
    email TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    hours_weekdays TEXT NOT NULL,
    hours_saturday TEXT NOT NULL,
    instagram_url TEXT NOT NULL DEFAULT '',
    facebook_url TEXT NOT NULL DEFAULT '',
    tiktok_url TEXT NOT NULL DEFAULT '',
    maps_url TEXT NOT NULL DEFAULT '',
    hero_title TEXT NOT NULL,
    hero_subtitle TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS professionals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    license_number TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    fee_percent REAL NOT NULL DEFAULT 45,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS insurances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT '',
    coverage_note TEXT NOT NULL DEFAULT '',
    copay_percent INTEGER NOT NULL DEFAULT 0,
    billing_day INTEGER NOT NULL DEFAULT 10,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    dni TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    birth_date TEXT NOT NULL DEFAULT '',
    insurance_id INTEGER REFERENCES insurances(id) ON DELETE SET NULL,
    insurance_plan TEXT NOT NULL DEFAULT '',
    affiliate_number TEXT NOT NULL DEFAULT '',
    allergies TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    odontogram_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'Panel',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS clinical_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_name TEXT NOT NULL DEFAULT '',
    procedure_code TEXT NOT NULL DEFAULT '',
    tooth TEXT NOT NULL DEFAULT '',
    surface TEXT NOT NULL DEFAULT '',
    procedure_name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    billed_date TEXT NOT NULL DEFAULT '',
    billed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS patient_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    data_base64 TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
    patient_name TEXT NOT NULL,
    patient_phone TEXT NOT NULL,
    professional_id INTEGER REFERENCES professionals(id) ON DELETE SET NULL,
    professional_name TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    duration_min INTEGER NOT NULL DEFAULT 30,
    treatment TEXT NOT NULL,
    insurance_name TEXT NOT NULL DEFAULT 'Particular',
    affiliate_number TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pendiente',
    source TEXT NOT NULL DEFAULT 'Panel',
    notes TEXT NOT NULL DEFAULT '',
    reminder_sent_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id INTEGER REFERENCES professionals(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    insurance_name TEXT NOT NULL DEFAULT 'Particular',
    discount_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Enviado',
    notes TEXT NOT NULL DEFAULT '',
    valid_until TEXT NOT NULL DEFAULT '',
    validity_days INTEGER NOT NULL DEFAULT 20,
    cash_discount_percent REAL NOT NULL DEFAULT 10,
    cash_payment_note TEXT NOT NULL DEFAULT 'Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar.',
    credit_installments INTEGER NOT NULL DEFAULT 3,
    per_procedure_note TEXT NOT NULL DEFAULT 'Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad.',
    estimated_duration TEXT NOT NULL DEFAULT '40-60 días',
    last_collection_notice_at TEXT NOT NULL DEFAULT '',
    sign_token TEXT NOT NULL DEFAULT '',
    signed_at TEXT NOT NULL DEFAULT '',
    signer_name TEXT NOT NULL DEFAULT '',
    signer_dni TEXT NOT NULL DEFAULT '',
    signature_data_url TEXT NOT NULL DEFAULT '',
    signer_ip TEXT NOT NULL DEFAULT '',
    signer_user_agent TEXT NOT NULL DEFAULT '',
    signature_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS budget_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    phase TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    tooth TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS fixed_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    default_amount REAL NOT NULL DEFAULT 0,
    due_day INTEGER NOT NULL DEFAULT 10,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS cash_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('ingreso', 'egreso')),
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_method TEXT NOT NULL,
    patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
    budget_id INTEGER REFERENCES budgets(id) ON DELETE SET NULL,
    charge_id INTEGER REFERENCES patient_charges(id) ON DELETE SET NULL,
    claim_id INTEGER REFERENCES insurance_claims(id) ON DELETE SET NULL,
    insurance_id INTEGER REFERENCES insurances(id) ON DELETE SET NULL,
    professional_id INTEGER REFERENCES professionals(id) ON DELETE SET NULL,
    fixed_expense_id INTEGER REFERENCES fixed_expenses(id) ON DELETE SET NULL,
    affiliate_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS patient_charges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id INTEGER REFERENCES professionals(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    paid_amount REAL NOT NULL DEFAULT 0,
    last_notice_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS insurance_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    insurance_id INTEGER NOT NULL REFERENCES insurances(id) ON DELETE CASCADE,
    patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
    patient_name TEXT NOT NULL,
    procedure_code TEXT NOT NULL DEFAULT '',
    procedure_name TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pendiente',
    period TEXT NOT NULL DEFAULT '',
    expected_payment_month TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    observation_reason TEXT NOT NULL DEFAULT '',
    presented_at TEXT NOT NULL DEFAULT '',
    collected_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    message TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS whatsapp_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    template_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT 'Dirección Odontológica',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
`;

function normalizeLibsqlRow<T>(row: Record<string, unknown>, columns: string[]): T {
  const out: Record<string, unknown> = {};
  for (const col of columns) {
    out[col] = row[col];
  }
  return out as T;
}

function wrapLibsqlExecutor(executor: Client | Transaction, rootClient?: Client): AsyncDb {
  return {
    prepare(sql: string): AsyncStatement {
      return {
        async get<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T | undefined> {
          const res = await executor.execute({ sql, args: params as InArgs });
          const first = res.rows[0];
          if (!first) return undefined;
          return normalizeLibsqlRow<T>(first as unknown as Record<string, unknown>, res.columns);
        },
        async all<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T[]> {
          const res = await executor.execute({ sql, args: params as InArgs });
          return res.rows.map((r) =>
            normalizeLibsqlRow<T>(r as unknown as Record<string, unknown>, res.columns)
          );
        },
        async run(...params: SqlArg[]): Promise<RunResult> {
          const res = await executor.execute({ sql, args: params as InArgs });
          return {
            lastInsertRowid: Number(res.lastInsertRowid ?? 0),
            changes: Number(res.rowsAffected ?? 0),
          };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      await executor.executeMultiple(sql);
    },
    async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
      const client = rootClient ?? (executor as Client);
      const tx = await client.transaction("write");
      const txDb = wrapLibsqlExecutor(tx, client);
      try {
        const result = await fn(txDb);
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // rollback ignored if already closed
        }
        throw err;
      }
    },
  };
}

function resolveLocalDbPath(): string {
  const preferredDir = process.env.VERCEL
    ? path.join(os.tmpdir(), "mola-odontologia-data")
    : path.join(process.cwd(), "data");
  try {
    if (!fs.existsSync(preferredDir)) {
      fs.mkdirSync(preferredDir, { recursive: true });
    }
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, "consultorio.db");
  } catch {
    const fallbackDir = path.join(os.tmpdir(), "mola-odontologia-data");
    if (!fs.existsSync(fallbackDir)) {
      fs.mkdirSync(fallbackDir, { recursive: true });
    }
    return path.join(fallbackDir, "consultorio.db");
  }
}

function wrapLocalSqlite(
  sqliteDb: import("node:sqlite").DatabaseSync
): AsyncDb {
  const adapter: AsyncDb = {
    prepare(sql: string): AsyncStatement {
      const stmt = sqliteDb.prepare(sql);
      return {
        async get<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T | undefined> {
          const row = stmt.get(...params) as Record<string, unknown> | undefined;
          return row ? ({ ...row } as T) : undefined;
        },
        async all<T = Record<string, unknown>>(...params: SqlArg[]): Promise<T[]> {
          const rows = stmt.all(...params) as Record<string, unknown>[];
          return rows.map((r) => ({ ...r }) as T);
        },
        async run(...params: SqlArg[]): Promise<RunResult> {
          const res = stmt.run(...params);
          return {
            lastInsertRowid: Number(res.lastInsertRowid ?? 0),
            changes: Number(res.changes ?? 0),
          };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      sqliteDb.exec(sql);
    },
    async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
      sqliteDb.exec("BEGIN TRANSACTION");
      try {
        const result = await fn(adapter);
        sqliteDb.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          sqliteDb.exec("ROLLBACK");
        } catch {
          // rollback ignored if already rolled back
        }
        throw err;
      }
    },
  };
  return adapter;
}

async function ensureColumn(db: AsyncDb, table: string, column: string, definition: string) {
  const cols = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!cols.some((c) => c.name === column)) {
    try {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (!msg.includes("duplicate column")) throw err;
    }
  }
}

async function seedIfEmpty(db: AsyncDb) {
  const existing = await db.prepare("SELECT COUNT(*) as cnt FROM settings").get<{ cnt: number }>();
  if (Number(existing?.cnt ?? 0) > 0) return;

  await db.transaction(async (tx) => {
    const check = await tx.prepare("SELECT COUNT(*) as cnt FROM settings").get<{ cnt: number }>();
    if (Number(check?.cnt ?? 0) > 0) return;

    const today = todayISO();
    const tomorrow = addDaysISO(today, 1);

    await tx
      .prepare(`
        INSERT OR IGNORE INTO settings (
          id, clinic_name, tagline, phone_whatsapp, email, address, city,
          hours_weekdays, hours_saturday, instagram_url, facebook_url, tiktok_url, maps_url,
          hero_title, hero_subtitle
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        1,
        "Mola Odontología",
        "Odontología Integral",
        "5493512145309",
        "mola.odonto@gmail.com",
        "Mendoza 1889",
        "Villa Allende, Córdoba",
        "Lunes a Viernes de 8:00 a 20:00 hs",
        "Sábados y Domingos: Urgencias",
        "https://www.instagram.com/od.mola/",
        "",
        "",
        "https://maps.app.goo.gl/7SUpQbBFSvmEyqjg7?g_st=aw",
        "Detrás de cada sonrisa hay un equipo comprometido.",
        "Somos un grupo de profesionales que comparten las mismas ganas de cuidar y acompañar a cada paciente. Cada una desde su especialidad, pero todas con un mismo objetivo: brindar una atención profesional y personalizada."
      );

    const insertProf = tx.prepare(
      "INSERT INTO professionals (name, specialty, license_number, bio, active) VALUES (?, ?, ?, ?, 1)"
    );
    const p1 = (
      await insertProf.run(
        "Dra. Lucrecia Moyano Pfister",
        "General, Cirugía e Implantes",
        "Directora",
        ""
      )
    ).lastInsertRowid;
    const p2 = (
      await insertProf.run(
        "Dra. Agustina Benvenuto",
        "Ortodoncia, Ortopedia y Odontopediatría",
        "",
        ""
      )
    ).lastInsertRowid;
    const p3 = (
      await insertProf.run("Dra. Barbara Luciano", "Endodoncia", "", "")
    ).lastInsertRowid;

    const insertIns = tx.prepare(
      "INSERT INTO insurances (name, plan, coverage_note, copay_percent, billing_day, active) VALUES (?, ?, ?, ?, ?, 1)"
    );
    const osdeId = (
      await insertIns.run("OSDE", "", "Cobertura 100% en consultas, limpiezas y caries simples", 0, 10)
    ).lastInsertRowid;
    const swissId = (
      await insertIns.run(
        "Swiss Medical",
        "",
        "Cobertura general y parcial en prótesis y ortodoncia",
        15,
        15
      )
    ).lastInsertRowid;
    const galenoId = (
      await insertIns.run(
        "Galeno",
        "",
        "Consultas y urgencias sin cargo, coseguro en endodoncia",
        20,
        12
      )
    ).lastInsertRowid;
    await insertIns.run("Sancor Salud", "", "Cobertura según nomenclador odontológico vigente", 0, 10);
    await insertIns.run(
      "Otras Obras Sociales",
      "",
      "Consultá cobertura vigente para tu obra social o mutual",
      0,
      10
    );
    await insertIns.run("Particular", "", "Aranceles detallados y personalizados", 100, 1);

    const insertPatient = tx.prepare(`
      INSERT INTO patients (full_name, dni, phone, email, birth_date, insurance_id, affiliate_number, allergies, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const pat1 = (
      await insertPatient.run(
        "Camila Rodríguez",
        "34.812.450",
        "1155551122",
        "camila.rodriguez@mail.com",
        "1990-05-14",
        osdeId,
        "210-884321-01",
        "Ninguna",
        "Control semestral y blanqueamiento"
      )
    ).lastInsertRowid;
    const pat2 = (
      await insertPatient.run(
        "Joaquín Méndez",
        "29.401.988",
        "1155553344",
        "joaquin.m@mail.com",
        "1982-11-03",
        swissId,
        "SMG-449012",
        "Penicilina",
        "En tratamiento de implante pieza 36"
      )
    ).lastInsertRowid;
    const pat3 = (
      await insertPatient.run(
        "Sofía Pereyra",
        "38.920.114",
        "1155557788",
        "sofi.pereyra@mail.com",
        "1995-08-22",
        galenoId,
        "GAL-773109",
        "Látex (usar guantes de nitrilo)",
        "Ortodoncia con alineadores"
      )
    ).lastInsertRowid;
    const pat4 = (
      await insertPatient.run(
        "Mateo Giménez",
        "41.220.305",
        "1155559900",
        "",
        "2001-02-19",
        null,
        "",
        "Ninguna",
        "Paciente particular por urgencia"
      )
    ).lastInsertRowid;

    const insertClinical = tx.prepare(`
      INSERT INTO clinical_notes (patient_id, professional_name, tooth, procedure_name, notes)
      VALUES (?, ?, ?, ?, ?)
    `);
    await insertClinical.run(
      pat1,
      "Dra. Lucrecia Moyano Pfister",
      "General",
      "Limpieza ultrasónica + fluoración",
      "Sin caries activas. Se indica control en 6 meses."
    );
    await insertClinical.run(
      pat2,
      "Dra. Lucrecia Moyano Pfister",
      "36",
      "Colocación de implante titanio",
      "Buena estabilidad primaria. Control en 15 días."
    );
    await insertClinical.run(
      pat3,
      "Dra. Agustina Benvenuto",
      "Arcada sup/inf",
      "Control alineadores etapa 4",
      "Buen ajuste, se entrega juego 5 y 6."
    );

    const insertAppt = tx.prepare(`
      INSERT INTO appointments (
        patient_id, patient_name, patient_phone, professional_id, professional_name,
        date, time, duration_min, treatment, insurance_name, status, source, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    await insertAppt.run(pat1, "Camila Rodríguez", "1155551122", p1, "Dra. Lucrecia Moyano Pfister", today, "09:30", 30, "Limpieza y control", "OSDE", "Atendido", "Panel", "Todo ok");
    await insertAppt.run(pat2, "Joaquín Méndez", "1155553344", p1, "Dra. Lucrecia Moyano Pfister", today, "11:00", 45, "Control implante pieza 36", "Swiss Medical", "En sala", "Panel", "Trae radiografía");
    await insertAppt.run(pat3, "Sofía Pereyra", "1155557788", p2, "Dra. Agustina Benvenuto", today, "15:30", 30, "Control ortodoncia", "Galeno", "Confirmado", "WhatsApp", "Confirmó asistencia");
    await insertAppt.run(pat4, "Mateo Giménez", "1155559900", p3, "Dra. Barbara Luciano", today, "17:00", 45, "Dolor molar / evaluación conducto", "Particular", "Pendiente", "Web", "Solicitó turno desde el sitio web");
    await insertAppt.run(pat1, "Camila Rodríguez", "1155551122", p1, "Dra. Lucrecia Moyano Pfister", tomorrow, "10:30", 60, "Blanqueamiento LED sesión 1", "Particular", "Confirmado", "Panel", "");

    const insertBudget = tx.prepare(`
      INSERT INTO budgets (
        patient_id, professional_id, title, insurance_name, discount_amount,
        total_amount, paid_amount, status, notes, valid_until
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const b1 = (
      await insertBudget.run(
        pat2,
        p1,
        "Rehabilitación con Implante Pieza 36",
        "Swiss Medical",
        60000,
        540000,
        270000,
        "En curso",
        "50% al inicio y saldo al colocar corona definitiva.",
        addDaysISO(today, 30)
      )
    ).lastInsertRowid;
    const b2 = (
      await insertBudget.run(
        pat1,
        p1,
        "Plan Estético Blanqueamiento + Carilla",
        "OSDE",
        25000,
        245000,
        0,
        "Enviado",
        "Validez 15 días. Incluye cubetas domiciliarias.",
        addDaysISO(today, 15)
      )
    ).lastInsertRowid;

    const insertBudgetItem = tx.prepare(`
      INSERT INTO budget_items (budget_id, phase, description, tooth, quantity, unit_price, subtotal)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    await insertBudgetItem.run(b1, "Fase Quirúrgica", "Implante dental de titanio + cirugía", "36", 1, 350000, 350000);
    await insertBudgetItem.run(b1, "Fase Protética", "Corona de porcelana sobre implante", "36", 1, 250000, 250000);
    await insertBudgetItem.run(b2, "Fase Estética", "Blanqueamiento LED en consultorio", "Arcadas", 1, 150000, 150000);
    await insertBudgetItem.run(b2, "Fase Estética", "Carilla estética resina compuesta", "11", 1, 120000, 120000);

    const insertCash = tx.prepare(`
      INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, budget_id, insurance_id, professional_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    await insertCash.run(today, "ingreso", "Cobro presupuesto", "Entrega inicial 50% - Joaquín Méndez", 270000, "Transferencia", pat2, b1, null, p1);
    await insertCash.run(today, "ingreso", "Consulta / Coseguro", "Coseguro limpieza - Camila Rodríguez", 15000, "Efectivo", pat1, null, osdeId, p1);
    await insertCash.run(today, "egreso", "Insumos dentales", "Compra de guantes nitrilo, anestesia y resinas", 48500, "Débito", null, null, null, null);

    const insertClaim = tx.prepare(`
      INSERT INTO insurance_claims (insurance_id, patient_id, patient_name, procedure_code, procedure_name, amount, status, period, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const period = today.slice(0, 7);
    await insertClaim.run(osdeId, pat1, "Camila Rodríguez", "01.01 / 05.01", "Consulta + Tartrectomía y cepillado", 38000, "Pendiente", period, "Orden firmada");
    await insertClaim.run(swissId, pat2, "Joaquín Méndez", "09.01", "Radiografía periapical + control", 22000, "Presentada", period, "Lote noviembre");
    await insertClaim.run(galenoId, pat3, "Sofía Pereyra", "01.01", "Consulta de control", 19500, "Cobrada", period, "Liquidado en cuenta");

    const insertTpl = tx.prepare(
      "INSERT OR IGNORE INTO whatsapp_templates (slug, name, message) VALUES (?, ?, ?)"
    );
    await insertTpl.run(
      "recordatorio_turno",
      "Recordatorio de Turno",
      "Hola {paciente}! Te recordamos tu turno en {clinica} el día {fecha} a las {hora} hs con {profesional} ({tratamiento}). ¿Confirmás tu asistencia? ¡Te esperamos!"
    );
    await insertTpl.run(
      "confirmacion_web",
      "Confirmación Turno Online",
      "Hola {paciente}! Recibimos tu solicitud de turno en {clinica} para el {fecha} a las {hora} hs ({tratamiento}). En breve te confirmamos disponibilidad definitiva."
    );
    await insertTpl.run(
      "envio_presupuesto",
      "Envío de Presupuesto",
      "Hola {paciente}, te compartimos tu presupuesto de {clinica} por *{tratamiento}* por un total de {monto}. Cualquier consulta sobre formas de pago o cobertura podés responder por acá."
    );
    await insertTpl.run(
      "recordatorio_saldo",
      "Recordatorio de Saldo / Cuota",
      "Hola {paciente}! Te escribimos de {clinica} para recordarte el saldo pendiente de {monto} correspondiente a tu tratamiento. Podés abonar por transferencia o en el consultorio."
    );
    await insertTpl.run(
      "seguimiento_post",
      "Seguimiento Post-Tratamiento",
      "Hola {paciente}, ¿cómo te sentiste después de tu atención de {tratamiento} con {profesional}? Ante cualquier molestia o duda escribinos por este medio."
    );
  });
}

async function migrateSchema(db: AsyncDb) {
  await ensureColumn(db, "professionals", "fee_percent", "REAL NOT NULL DEFAULT 45");
  await ensureColumn(db, "budgets", "last_collection_notice_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "validity_days", "INTEGER NOT NULL DEFAULT 20");
  await ensureColumn(db, "budgets", "cash_discount_percent", "REAL NOT NULL DEFAULT 10");
  await ensureColumn(
    db,
    "budgets",
    "cash_payment_note",
    "TEXT NOT NULL DEFAULT 'Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar.'"
  );
  await ensureColumn(db, "budgets", "credit_installments", "INTEGER NOT NULL DEFAULT 3");
  await ensureColumn(
    db,
    "budgets",
    "per_procedure_note",
    "TEXT NOT NULL DEFAULT 'Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad.'"
  );
  await ensureColumn(db, "budgets", "estimated_duration", "TEXT NOT NULL DEFAULT '40-60 días'");
  await ensureColumn(db, "budgets", "sign_token", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signed_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signer_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signer_dni", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signature_data_url", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signer_ip", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signer_user_agent", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budgets", "signature_hash", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "budget_items", "phase", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(
    db,
    "cash_movements",
    "professional_id",
    "INTEGER REFERENCES professionals(id) ON DELETE SET NULL"
  );
  await ensureColumn(
    db,
    "cash_movements",
    "fixed_expense_id",
    "INTEGER REFERENCES fixed_expenses(id) ON DELETE SET NULL"
  );
  await ensureColumn(
    db,
    "cash_movements",
    "charge_id",
    "INTEGER REFERENCES patient_charges(id) ON DELETE SET NULL"
  );
  await ensureColumn(
    db,
    "cash_movements",
    "claim_id",
    "INTEGER REFERENCES insurance_claims(id) ON DELETE SET NULL"
  );
  await ensureColumn(db, "insurance_claims", "observation_reason", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "insurance_claims", "presented_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "insurance_claims", "collected_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "insurance_claims", "expected_payment_month", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "appointments", "affiliate_number", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "patients", "source", "TEXT NOT NULL DEFAULT 'Panel'");
  await ensureColumn(db, "patients", "insurance_plan", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "patients", "odontogram_json", "TEXT NOT NULL DEFAULT '{}'");
  await ensureColumn(db, "cash_movements", "affiliate_name", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "clinical_notes", "procedure_code", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "clinical_notes", "surface", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "clinical_notes", "billed_date", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "clinical_notes", "billed", "INTEGER NOT NULL DEFAULT 0");
  await db.exec(
    "UPDATE patients SET source = 'Web' WHERE source = 'Panel' AND notes = 'Registrado desde turno online';"
  );
  await db.exec(
    "UPDATE professionals SET specialty = 'General, Cirugía e Implantes' WHERE specialty = 'General, Cirugía e Implantes · Obras Sociales';"
  );
  await db.exec(
    "UPDATE professionals SET name = 'Dra. Barbara Luciano' WHERE name = 'Dra. Barbara Luciana';"
  );
  await db.exec(
    "UPDATE appointments SET professional_name = 'Dra. Barbara Luciano' WHERE professional_name = 'Dra. Barbara Luciana';"
  );
  await db.exec(
    "UPDATE budgets SET status = 'Enviado' WHERE status = 'Borrador';"
  );
  await db.exec(
    "UPDATE budgets SET status = CASE WHEN paid_amount >= total_amount AND total_amount > 0 THEN 'Finalizado' ELSE 'En curso' END WHERE status = 'Aprobado';"
  );

  const adminCnt = await db.prepare("SELECT COUNT(*) as cnt FROM admin_users").get<{ cnt: number }>();
  if (Number(adminCnt?.cnt ?? 0) === 0) {
    await db
      .prepare("INSERT OR IGNORE INTO admin_users (username, password_hash, display_name) VALUES (?, ?, ?)")
      .run("admin", hashPassword("mola2026"), "Dirección - Mola Odontología");
  }

  const fixedCnt = await db.prepare("SELECT COUNT(*) as cnt FROM fixed_expenses").get<{ cnt: number }>();
  if (Number(fixedCnt?.cnt ?? 0) === 0) {
    const insertFixed = txFixedHelper(db);
    await insertFixed("Alquiler del lugar", "Alquiler del lugar", 0, 5);
    await insertFixed("Luz", "Luz", 0, 10);
    await insertFixed("Agua", "Agua", 0, 12);
    await insertFixed("Gas", "Gas", 0, 15);
    await insertFixed("Internet y telefonía", "Internet y telefonía", 0, 10);
    await insertFixed("Expensas / Municipal", "Expensas / Municipal", 0, 15);
  }

  const chargesCnt = await db.prepare("SELECT COUNT(*) as cnt FROM patient_charges").get<{ cnt: number }>();
  const patCount = await db.prepare("SELECT COUNT(*) as cnt FROM patients").get<{ cnt: number }>();
  if (Number(chargesCnt?.cnt ?? 0) === 0 && Number(patCount?.cnt ?? 0) > 0) {
    const today = todayISO();
    const earlier = addDaysISO(today, -5);
    const pat4 = await db.prepare("SELECT id FROM patients ORDER BY id DESC LIMIT 1").get<{ id: number }>();
    const pat1 = await db.prepare("SELECT id FROM patients ORDER BY id ASC LIMIT 1").get<{ id: number }>();
    const p1 = await db.prepare("SELECT id FROM professionals ORDER BY id ASC LIMIT 1").get<{ id: number }>();
    const p2 = await db
      .prepare("SELECT id FROM professionals ORDER BY id ASC LIMIT 1 OFFSET 1")
      .get<{ id: number }>();

    if (pat4) {
      await db
        .prepare(`
          INSERT INTO patient_charges (patient_id, professional_id, date, description, amount, paid_amount)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(pat4.id, p1?.id ?? null, earlier, "Consulta de urgencia + Rx periapical", 25000, 0);
    }
    if (pat1) {
      await db
        .prepare(`
          INSERT INTO patient_charges (patient_id, professional_id, date, description, amount, paid_amount)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(pat1.id, p1?.id ?? null, today, "Coseguro limpieza y control", 15000, 15000);
    }

    if (p2) {
      await db
        .prepare(
          "UPDATE cash_movements SET professional_id = ? WHERE professional_id IS NULL AND budget_id IS NOT NULL"
        )
        .run(p2.id);
    }

    const movCnt = await db.prepare("SELECT COUNT(*) as cnt FROM cash_movements").get<{ cnt: number }>();
    if (Number(movCnt?.cnt ?? 0) <= 3) {
      const insOther = await db
        .prepare("SELECT id FROM insurances ORDER BY id ASC LIMIT 1 OFFSET 3")
        .get<{ id: number }>();
      await db
        .prepare(`
          INSERT INTO cash_movements (date, type, category, description, amount, payment_method, professional_id)
          VALUES (?, 'egreso', 'Honorarios profesionales', 'Anticipo honorarios Dra. Agustina Benvenuto', 110000, 'Transferencia', ?)
        `)
        .run(today, p2?.id ?? null);
      await db
        .prepare(`
          INSERT INTO cash_movements (date, type, category, description, amount, payment_method)
          VALUES (?, 'egreso', 'Alquiler y servicios', 'Expensas y servicio eléctrico consultorio', 65000, 'Transferencia')
        `)
        .run(earlier);

      if (insOther) {
        await db
          .prepare(`
            INSERT INTO insurance_claims (
              insurance_id, patient_name, procedure_code, procedure_name, amount, status, period, observation_reason, presented_at
            ) VALUES (?, ?, ?, ?, ?, 'Observada', ?, ?, ?)
          `)
          .run(
            insOther.id,
            "Luciana Navarro",
            "02.01",
            "Obturación resina compuesta",
            31000,
            today.slice(0, 7),
            "Falta firma del afiliado en el bono asistencial",
            earlier
          );
      }
    }
  }
}

function txFixedHelper(db: AsyncDb) {
  return async (name: string, category: string, defaultAmount: number, dueDay: number) => {
    await db
      .prepare(
        "INSERT INTO fixed_expenses (name, category, default_amount, due_day, active) VALUES (?, ?, ?, ?, 1)"
      )
      .run(name, category, defaultAmount, dueDay);
  };
}

function resolveTursoConfig(): { url?: string; authToken?: string } {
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

export function isUsingTurso(): boolean {
  return Boolean(resolveTursoConfig().url);
}

async function initDb(): Promise<AsyncDb> {
  const { url: tursoUrl, authToken: tursoToken } = resolveTursoConfig();

  let db: AsyncDb;
  if (tursoUrl) {
    const { createClient } = await import("@libsql/client/web");
    const client = createClient({
      url: tursoUrl,
      authToken: tursoToken,
    });
    db = wrapLibsqlExecutor(client, client);
    await db.exec(SCHEMA_TABLES_SQL);
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    const dbPath = resolveLocalDbPath();
    const sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      ${SCHEMA_TABLES_SQL}
    `);
    db = wrapLocalSqlite(sqliteDb);
  }

  await seedIfEmpty(db);
  await migrateSchema(db);
  globalThis.__consultorioAsyncDb = db;
  return db;
}

export async function getDb(): Promise<AsyncDb> {
  if (globalThis.__consultorioAsyncDb) {
    return globalThis.__consultorioAsyncDb;
  }
  if (!globalThis.__consultorioInitPromise) {
    globalThis.__consultorioInitPromise = initDb().catch((err) => {
      globalThis.__consultorioInitPromise = undefined;
      throw err;
    });
  }
  return globalThis.__consultorioInitPromise;
}
