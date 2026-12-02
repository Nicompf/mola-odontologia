import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./auth-server";
import { addDaysISO, todayISO } from "./format";

declare global {
  var __consultorioDb: DatabaseSync | undefined;
}

let schemaInitializedInModule = false;

function createSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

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
      affiliate_number TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS clinical_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      professional_name TEXT NOT NULL DEFAULT '',
      tooth TEXT NOT NULL DEFAULT '',
      procedure_name TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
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
      insurance_id INTEGER REFERENCES insurances(id) ON DELETE SET NULL,
      professional_id INTEGER REFERENCES professionals(id) ON DELETE SET NULL,
      fixed_expense_id INTEGER REFERENCES fixed_expenses(id) ON DELETE SET NULL,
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
  `);
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateSchema(db: DatabaseSync) {
  ensureColumn(db, "professionals", "fee_percent", "REAL NOT NULL DEFAULT 45");
  ensureColumn(db, "budgets", "last_collection_notice_at", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "budgets", "validity_days", "INTEGER NOT NULL DEFAULT 20");
  ensureColumn(db, "budgets", "cash_discount_percent", "REAL NOT NULL DEFAULT 10");
  ensureColumn(
    db,
    "budgets",
    "cash_payment_note",
    "TEXT NOT NULL DEFAULT 'Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar.'"
  );
  ensureColumn(db, "budgets", "credit_installments", "INTEGER NOT NULL DEFAULT 3");
  ensureColumn(
    db,
    "budgets",
    "per_procedure_note",
    "TEXT NOT NULL DEFAULT 'Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad.'"
  );
  ensureColumn(db, "budgets", "estimated_duration", "TEXT NOT NULL DEFAULT '40-60 días'");
  ensureColumn(db, "budget_items", "phase", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(
    db,
    "cash_movements",
    "professional_id",
    "INTEGER REFERENCES professionals(id) ON DELETE SET NULL"
  );
  ensureColumn(
    db,
    "cash_movements",
    "fixed_expense_id",
    "INTEGER REFERENCES fixed_expenses(id) ON DELETE SET NULL"
  );
  ensureColumn(db, "insurance_claims", "observation_reason", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "insurance_claims", "presented_at", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "insurance_claims", "collected_at", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "appointments", "affiliate_number", "TEXT NOT NULL DEFAULT ''");

  // Usuario administrador por defecto para acceder al panel
  const adminCnt = db.prepare("SELECT COUNT(*) as cnt FROM admin_users").get() as { cnt: number };
  if (adminCnt.cnt === 0) {
    db.prepare(
      "INSERT INTO admin_users (username, password_hash, display_name) VALUES (?, ?, ?)"
    ).run("admin", hashPassword("mola2026"), "Dirección - Mola Odontología");
  }

  // Gastos fijos base para el módulo Gastos, Honorarios y Flujo
  const fixedCnt = db.prepare("SELECT COUNT(*) as cnt FROM fixed_expenses").get() as { cnt: number };
  if (fixedCnt.cnt === 0) {
    const insertFixed = db.prepare(
      "INSERT INTO fixed_expenses (name, category, default_amount, due_day, active) VALUES (?, ?, ?, ?, 1)"
    );
    insertFixed.run("Alquiler del lugar", "Alquiler del lugar", 0, 5);
    insertFixed.run("Luz", "Luz", 0, 10);
    insertFixed.run("Agua", "Agua", 0, 12);
    insertFixed.run("Gas", "Gas", 0, 15);
    insertFixed.run("Internet y telefonía", "Internet y telefonía", 0, 10);
    insertFixed.run("Expensas / Municipal", "Expensas / Municipal", 0, 15);
  }

  // Seed idempotente para las funciones financieras nuevas si aún no hay cargos en cuenta corriente
  const chargesCnt = db
    .prepare("SELECT COUNT(*) as cnt FROM patient_charges")
    .get() as { cnt: number };
  const patCount = db.prepare("SELECT COUNT(*) as cnt FROM patients").get() as { cnt: number };
  if (chargesCnt.cnt === 0 && patCount.cnt > 0) {
    const today = todayISO();
    const earlier = addDaysISO(today, -5);
    const pat4 = db
      .prepare("SELECT id FROM patients ORDER BY id DESC LIMIT 1")
      .get() as { id: number } | undefined;
    const pat1 = db
      .prepare("SELECT id FROM patients ORDER BY id ASC LIMIT 1")
      .get() as { id: number } | undefined;
    const p1 = db
      .prepare("SELECT id FROM professionals ORDER BY id ASC LIMIT 1")
      .get() as { id: number } | undefined;
    const p2 = db
      .prepare("SELECT id FROM professionals ORDER BY id ASC LIMIT 1 OFFSET 1")
      .get() as { id: number } | undefined;

    if (pat4) {
      db.prepare(`
        INSERT INTO patient_charges (patient_id, professional_id, date, description, amount, paid_amount)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(pat4.id, p1?.id ?? null, earlier, "Consulta de urgencia + Rx periapical", 25000, 0);
    }
    if (pat1) {
      db.prepare(`
        INSERT INTO patient_charges (patient_id, professional_id, date, description, amount, paid_amount)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(pat1.id, p1?.id ?? null, today, "Coseguro limpieza y control", 15000, 15000);
    }

    // Vincular movimiento existente de implante al Dr. Martín si está sin profesional
    if (p2) {
      db.prepare(
        "UPDATE cash_movements SET professional_id = ? WHERE professional_id IS NULL AND budget_id IS NOT NULL"
      ).run(p2.id);
    }

    // Agregar un ejemplo de egreso de honorarios y gasto operativo en el mes si hay pocos movimientos
    const movCnt = db.prepare("SELECT COUNT(*) as cnt FROM cash_movements").get() as { cnt: number };
    if (movCnt.cnt <= 3) {
      const insOther = db
        .prepare("SELECT id FROM insurances ORDER BY id ASC LIMIT 1 OFFSET 3")
        .get() as { id: number } | undefined;
      db.prepare(`
        INSERT INTO cash_movements (date, type, category, description, amount, payment_method, professional_id)
        VALUES (?, 'egreso', 'Honorarios profesionales', 'Anticipo honorarios Dra. Agustina Benvenuto', 110000, 'Transferencia', ?)
      `).run(today, p2?.id ?? null);
      db.prepare(`
        INSERT INTO cash_movements (date, type, category, description, amount, payment_method)
        VALUES (?, 'egreso', 'Alquiler y servicios', 'Expensas y servicio eléctrico consultorio', 65000, 'Transferencia')
      `).run(earlier);

      if (insOther) {
        db.prepare(`
          INSERT INTO insurance_claims (
            insurance_id, patient_name, procedure_code, procedure_name, amount, status, period, observation_reason, presented_at
          ) VALUES (?, ?, ?, ?, ?, 'Observada', ?, ?, ?)
        `).run(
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

function seedIfEmpty(db: DatabaseSync) {
  const existing = db.prepare("SELECT COUNT(*) as cnt FROM settings").get() as { cnt: number };
  if (existing.cnt > 0) return;

  db.exec("BEGIN TRANSACTION");
  try {

  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);

  db.prepare(`
    INSERT INTO settings (
      id, clinic_name, tagline, phone_whatsapp, email, address, city,
      hours_weekdays, hours_saturday, instagram_url, facebook_url, tiktok_url, maps_url,
      hero_title, hero_subtitle
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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

  const insertProf = db.prepare(
    "INSERT INTO professionals (name, specialty, license_number, bio, active) VALUES (?, ?, ?, ?, 1)"
  );
  const p1 = Number(
    insertProf.run(
      "Dra. Lucrecia Moyano Pfister",
      "General, Cirugía e Implantes · Obras Sociales",
      "Directora",
      ""
    ).lastInsertRowid
  );
  const p2 = Number(
    insertProf.run(
      "Dra. Agustina Benvenuto",
      "Ortodoncia, Ortopedia y Odontopediatría",
      "",
      ""
    ).lastInsertRowid
  );
  const p3 = Number(
    insertProf.run(
      "Dra. Barbara Luciana",
      "Endodoncia",
      "",
      ""
    ).lastInsertRowid
  );

  const insertIns = db.prepare(
    "INSERT INTO insurances (name, plan, coverage_note, copay_percent, billing_day, active) VALUES (?, ?, ?, ?, ?, 1)"
  );
  const osdeId = Number(
    insertIns.run("OSDE", "", "Cobertura 100% en consultas, limpiezas y caries simples", 0, 10).lastInsertRowid
  );
  const swissId = Number(
    insertIns.run("Swiss Medical", "", "Cobertura general y parcial en prótesis y ortodoncia", 15, 15).lastInsertRowid
  );
  const galenoId = Number(
    insertIns.run("Galeno", "", "Consultas y urgencias sin cargo, coseguro en endodoncia", 20, 12).lastInsertRowid
  );
  insertIns.run("Sancor Salud", "", "Cobertura según nomenclador odontológico vigente", 0, 10);
  insertIns.run("Otras Obras Sociales", "", "Consultá cobertura vigente para tu obra social o mutual", 0, 10);
  insertIns.run("Particular", "", "Aranceles directos para atención particular", 100, 1);

  const insertPatient = db.prepare(`
    INSERT INTO patients (full_name, dni, phone, email, birth_date, insurance_id, affiliate_number, allergies, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const pat1 = Number(
    insertPatient.run(
      "Camila Rodríguez",
      "34.812.450",
      "1155551122",
      "camila.rodriguez@mail.com",
      "1990-05-14",
      osdeId,
      "210-884321-01",
      "Ninguna",
      "Control semestral y blanqueamiento"
    ).lastInsertRowid
  );
  const pat2 = Number(
    insertPatient.run(
      "Joaquín Méndez",
      "29.401.988",
      "1155553344",
      "joaquin.m@mail.com",
      "1982-11-03",
      swissId,
      "SMG-449012",
      "Penicilina",
      "En tratamiento de implante pieza 36"
    ).lastInsertRowid
  );
  const pat3 = Number(
    insertPatient.run(
      "Sofía Pereyra",
      "38.920.114",
      "1155557788",
      "sofi.pereyra@mail.com",
      "1995-08-22",
      galenoId,
      "GAL-773109",
      "Látex (usar guantes de nitrilo)",
      "Ortodoncia con alineadores"
    ).lastInsertRowid
  );
  const pat4 = Number(
    insertPatient.run(
      "Mateo Giménez",
      "41.220.305",
      "1155559900",
      "",
      "2001-02-19",
      null,
      "",
      "Ninguna",
      "Paciente particular por urgencia"
    ).lastInsertRowid
  );

  const insertClinical = db.prepare(`
    INSERT INTO clinical_notes (patient_id, professional_name, tooth, procedure_name, notes)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertClinical.run(pat1, "Dra. Valentina Morales", "General", "Limpieza ultrasónica + fluoración", "Sin caries activas. Se indica control en 6 meses.");
  insertClinical.run(pat2, "Dr. Martín Echeverría", "36", "Colocación de implante titanio", "Buena estabilidad primaria. Control en 15 días.");
  insertClinical.run(pat3, "Dr. Martín Echeverría", "Arcada sup/inf", "Control alineadores etapa 4", "Buen ajuste, se entrega juego 5 y 6.");

  const insertAppt = db.prepare(`
    INSERT INTO appointments (
      patient_id, patient_name, patient_phone, professional_id, professional_name,
      date, time, duration_min, treatment, insurance_name, status, source, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAppt.run(pat1, "Camila Rodríguez", "1155551122", p1, "Dra. Valentina Morales", today, "09:30", 30, "Limpieza y control", "OSDE", "Atendido", "Panel", "Todo ok");
  insertAppt.run(pat2, "Joaquín Méndez", "1155553344", p2, "Dr. Martín Echeverría", today, "11:00", 45, "Control implante pieza 36", "Swiss Medical", "En sala", "Panel", "Trae radiografía");
  insertAppt.run(pat3, "Sofía Pereyra", "1155557788", p2, "Dr. Martín Echeverría", today, "15:30", 30, "Control ortodoncia", "Galeno", "Confirmado", "WhatsApp", "Confirmó asistencia");
  insertAppt.run(pat4, "Mateo Giménez", "1155559900", p3, "Dra. Lucía Ferreyra", today, "17:00", 45, "Dolor molar / evaluación conducto", "Particular", "Pendiente", "Web", "Solicitó turno desde el sitio web");
  insertAppt.run(pat1, "Camila Rodríguez", "1155551122", p1, "Dra. Valentina Morales", tomorrow, "10:30", 60, "Blanqueamiento LED sesión 1", "Particular", "Confirmado", "Panel", "");

  const insertBudget = db.prepare(`
    INSERT INTO budgets (
      patient_id, professional_id, title, insurance_name, discount_amount,
      total_amount, paid_amount, status, notes, valid_until
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const b1 = Number(
    insertBudget.run(
      pat2,
      p2,
      "Rehabilitación con Implante Pieza 36",
      "Swiss Medical",
      60000,
      540000,
      270000,
      "En curso",
      "50% al inicio y saldo al colocar corona definitiva.",
      addDaysISO(today, 30)
    ).lastInsertRowid
  );
  const b2 = Number(
    insertBudget.run(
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
    ).lastInsertRowid
  );

  const insertBudgetItem = db.prepare(`
    INSERT INTO budget_items (budget_id, phase, description, tooth, quantity, unit_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertBudgetItem.run(b1, "Fase Quirúrgica", "Implante dental de titanio + cirugía", "36", 1, 350000, 350000);
  insertBudgetItem.run(b1, "Fase Protética", "Corona de porcelana sobre implante", "36", 1, 250000, 250000);
  insertBudgetItem.run(b2, "Fase Estética", "Blanqueamiento LED en consultorio", "Arcadas", 1, 150000, 150000);
  insertBudgetItem.run(b2, "Fase Estética", "Carilla estética resina compuesta", "11", 1, 120000, 120000);

  const insertCash = db.prepare(`
    INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, budget_id, insurance_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertCash.run(today, "ingreso", "Cobro presupuesto", "Entrega inicial 50% - Joaquín Méndez", 270000, "Transferencia", pat2, b1, null);
  insertCash.run(today, "ingreso", "Consulta / Coseguro", "Coseguro limpieza - Camila Rodríguez", 15000, "Efectivo", pat1, null, osdeId);
  insertCash.run(today, "egreso", "Insumos dentales", "Compra de guantes nitrilo, anestesia y resinas", 48500, "Débito", null, null, null);

  const insertClaim = db.prepare(`
    INSERT INTO insurance_claims (insurance_id, patient_id, patient_name, procedure_code, procedure_name, amount, status, period, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const period = today.slice(0, 7);
  insertClaim.run(osdeId, pat1, "Camila Rodríguez", "01.01 / 05.01", "Consulta + Tartrectomía y cepillado", 38000, "Pendiente", period, "Orden firmada");
  insertClaim.run(swissId, pat2, "Joaquín Méndez", "09.01", "Radiografía periapical + control", 22000, "Presentada", period, "Lote noviembre");
  insertClaim.run(galenoId, pat3, "Sofía Pereyra", "01.01", "Consulta de control", 19500, "Cobrada", period, "Liquidado en cuenta");

  const insertTpl = db.prepare(
    "INSERT INTO whatsapp_templates (slug, name, message) VALUES (?, ?, ?)"
  );
  insertTpl.run(
    "recordatorio_turno",
    "Recordatorio de Turno",
    "Hola {paciente}! Te recordamos tu turno en {clinica} el día {fecha} a las {hora} hs con {profesional} ({tratamiento}). ¿Confirmás tu asistencia? ¡Te esperamos!"
  );
  insertTpl.run(
    "confirmacion_web",
    "Confirmación Turno Online",
    "Hola {paciente}! Recibimos tu solicitud de turno en {clinica} para el {fecha} a las {hora} hs ({tratamiento}). En breve te confirmamos disponibilidad definitiva."
  );
  insertTpl.run(
    "envio_presupuesto",
    "Envío de Presupuesto",
    "Hola {paciente}, te compartimos tu presupuesto de {clinica} por *{tratamiento}* por un total de {monto}. Cualquier consulta sobre formas de pago o cobertura podés responder por acá."
  );
  insertTpl.run(
    "recordatorio_saldo",
    "Recordatorio de Saldo / Cuota",
    "Hola {paciente}! Te escribimos de {clinica} para recordarte el saldo pendiente de {monto} correspondiente a tu tratamiento. Podés abonar por transferencia o en el consultorio."
  );
  insertTpl.run(
    "seguimiento_post",
    "Seguimiento Post-Tratamiento",
    "Hola {paciente}, ¿cómo te sentiste después de tu atención de {tratamiento} con {profesional}? Ante cualquier molestia o duda escribinos por este medio."
  );
  db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function resolveDbPath(): string {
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

export function getDb(): DatabaseSync {
  if (!globalThis.__consultorioDb) {
    const dbPath = resolveDbPath();
    const db = new DatabaseSync(dbPath);
    createSchema(db);
    seedIfEmpty(db);
    migrateSchema(db);
    globalThis.__consultorioDb = db;
    schemaInitializedInModule = true;
  } else if (!schemaInitializedInModule) {
    createSchema(globalThis.__consultorioDb);
    migrateSchema(globalThis.__consultorioDb);
    schemaInitializedInModule = true;
  }
  return globalThis.__consultorioDb;
}
