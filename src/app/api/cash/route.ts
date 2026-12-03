import { connection, NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";
import { getClientIp, logAudit } from "@/lib/security";

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();
  const dateFilter = req.nextUrl.searchParams.get("date")?.trim();

  const where = dateFilter ? "WHERE c.date = ?" : "";
  const params = dateFilter ? [dateFilter] : [];

  const movements = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, i.name as insurance_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN insurances i ON i.id = c.insurance_id
      ${where}
      ORDER BY c.date DESC, c.id DESC
    `)
    .all(...params);

  const totals = (await db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements c
      ${where}
    `)
    .get<{ ingresos: number; egresos: number }>(...params)) ?? { ingresos: 0, egresos: 0 };

  const byMethod = await db
    .prepare(`
      SELECT payment_method,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE -amount END), 0) as net
      FROM cash_movements c
      ${where}
      GROUP BY payment_method
      ORDER BY net DESC
    `)
    .all(...params);

  return Response.json({
    movements,
    summary: {
      ingresos: totals.ingresos,
      egresos: totals.egresos,
      neto: totals.ingresos - totals.egresos,
      byMethod,
    },
  });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const type = body.type === "egreso" ? "egreso" : "ingreso";
  const category = String(body.category ?? "").trim();
  const description = String(body.description ?? "").trim();
  const amount = Number(body.amount ?? 0);
  const paymentMethod = String(body.payment_method ?? "Efectivo").trim();

  if (!category || !description || amount <= 0) {
    return Response.json(
      { error: "Completá categoría, descripción y un monto mayor a 0." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const res = await db
    .prepare(`
      INSERT INTO cash_movements (
        date, type, category, description, amount, payment_method, patient_id, budget_id, insurance_id, professional_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(body.date ?? todayISO()),
      type,
      category,
      description,
      amount,
      paymentMethod,
      body.patient_id ? Number(body.patient_id) : null,
      body.budget_id ? Number(body.budget_id) : null,
      body.insurance_id ? Number(body.insurance_id) : null,
      body.professional_id ? Number(body.professional_id) : null
    );

  const movement = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, i.name as insurance_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN insurances i ON i.id = c.insurance_id
      WHERE c.id = ?
    `)
    .get(Number(res.lastInsertRowid));

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "cash_movement_created",
    `${type} ${category} $${amount} (${description})`,
    getClientIp(req)
  );

  return Response.json({ movement }, { status: 201 });
}
