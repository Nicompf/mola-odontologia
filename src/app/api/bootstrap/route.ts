import { connection } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

export async function GET() {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();
  const today = todayISO();

  const settings = await db.prepare("SELECT * FROM settings WHERE id = 1").get();
  const professionals = await db
    .prepare("SELECT * FROM professionals WHERE active = 1 ORDER BY id ASC")
    .all();
  const insurances = await db
    .prepare("SELECT * FROM insurances WHERE active = 1 ORDER BY id ASC")
    .all();
  const templates = await db.prepare("SELECT * FROM whatsapp_templates ORDER BY id ASC").all();

  const apptsToday = (await db
    .prepare("SELECT COUNT(*) as cnt FROM appointments WHERE date = ? AND status != 'Cancelado'")
    .get<{ cnt: number }>(today)) ?? { cnt: 0 };
  const pendingOnline = (await db
    .prepare("SELECT COUNT(*) as cnt FROM appointments WHERE status = 'Pendiente'")
    .get<{ cnt: number }>()) ?? { cnt: 0 };
  const cashToday = (await db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements
      WHERE date = ?
    `)
    .get<{ ingresos: number; egresos: number }>(today)) ?? { ingresos: 0, egresos: 0 };
  const receivables = (await db
    .prepare(`
      SELECT
        COALESCE((
          SELECT SUM(MAX(total_amount - paid_amount, 0))
          FROM budgets
          WHERE status IN ('Aprobado', 'En curso', 'Enviado')
        ), 0)
        +
        COALESCE((
          SELECT SUM(MAX(amount - paid_amount, 0))
          FROM patient_charges
        ), 0) as pending
    `)
    .get<{ pending: number }>()) ?? { pending: 0 };
  const pendingClaims = (await db
    .prepare(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM insurance_claims
      WHERE status != 'Cobrada'
    `)
    .get<{ total: number }>()) ?? { total: 0 };
  const patientsCount = (await db.prepare("SELECT COUNT(*) as cnt FROM patients").get<{ cnt: number }>()) ?? { cnt: 0 };

  return Response.json({
    today,
    settings,
    professionals,
    insurances,
    templates,
    kpis: {
      appointmentsToday: apptsToday.cnt,
      pendingOnline: pendingOnline.cnt,
      cashTodayIn: cashToday.ingresos,
      cashTodayOut: cashToday.egresos,
      cashTodayNet: cashToday.ingresos - cashToday.egresos,
      pendingReceivables: receivables.pending,
      pendingClaimsAmount: pendingClaims.total,
      patientsCount: patientsCount.cnt,
    },
  });
}
