import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import {
  buildDuplicateErrorMessage,
  findDuplicateConsumption,
  resolveAffiliateAndPatient,
} from "@/lib/cash-duplicate";
import { AsyncDb, getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

const MONTH_LABELS = [
  { num: "01", short: "Ene", full: "Enero" },
  { num: "02", short: "Feb", full: "Febrero" },
  { num: "03", short: "Mar", full: "Marzo" },
  { num: "04", short: "Abr", full: "Abril" },
  { num: "05", short: "May", full: "Mayo" },
  { num: "06", short: "Jun", full: "Junio" },
  { num: "07", short: "Jul", full: "Julio" },
  { num: "08", short: "Ago", full: "Agosto" },
  { num: "09", short: "Sep", full: "Septiembre" },
  { num: "10", short: "Oct", full: "Octubre" },
  { num: "11", short: "Nov", full: "Noviembre" },
  { num: "12", short: "Dic", full: "Diciembre" },
];

interface ProfessionalRow {
  id: number;
  name: string;
  specialty: string;
  fee_percent: number;
}

/** Calcula ingresos, egresos, honorarios, gastos fijos y detalle de egresos para un prefijo de fecha (`YYYY-MM%` o `YYYY%`). */
async function computePeriodSummary(
  db: AsyncDb,
  periodLike: string,
  professionals: ProfessionalRow[]
) {
  const totals = (await db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category = 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as honorarios,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category != 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as gastos_operativos
      FROM cash_movements
      WHERE date LIKE ?
    `)
    .get<{
      ingresos: number;
      egresos: number;
      honorarios: number;
      gastos_operativos: number;
    }>(periodLike)) ?? { ingresos: 0, egresos: 0, honorarios: 0, gastos_operativos: 0 };

  const expensesByCategory = await db
    .prepare(`
      SELECT category, COALESCE(SUM(amount), 0) as total
      FROM cash_movements
      WHERE date LIKE ? AND type = 'egreso'
      GROUP BY category
      ORDER BY total DESC
    `)
    .all(periodLike);

  const expenses = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, pr.name as professional_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN professionals pr ON pr.id = c.professional_id
      WHERE c.date LIKE ? AND c.type = 'egreso'
      ORDER BY c.date DESC, c.id DESC
    `)
    .all(periodLike);

  const fixedTotals = (await db
    .prepare(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM cash_movements
      WHERE date LIKE ?
        AND type = 'egreso'
        AND (
          fixed_expense_id IS NOT NULL
          OR category IN (
            'Alquiler del lugar',
            'Luz',
            'Agua',
            'Gas',
            'Internet y telefonía',
            'Expensas / Municipal',
            'Impuestos y tasas',
            'Alquiler y servicios'
          )
        )
    `)
    .get<{ total: number }>(periodLike)) ?? { total: 0 };

  const professionalFees = await Promise.all(
    professionals.map(async (prof) => {
      const prod = (await db
        .prepare(`
          SELECT COALESCE(SUM(amount), 0) as total
          FROM cash_movements
          WHERE date LIKE ? AND type = 'ingreso' AND professional_id = ?
        `)
        .get<{ total: number }>(periodLike, prof.id)) ?? { total: 0 };
      const paid = (await db
        .prepare(`
          SELECT COALESCE(SUM(amount), 0) as total
          FROM cash_movements
          WHERE date LIKE ? AND type = 'egreso' AND category = 'Honorarios profesionales' AND professional_id = ?
        `)
        .get<{ total: number }>(periodLike, prof.id)) ?? { total: 0 };

      const pct = Number(prof.fee_percent ?? 45);
      const calculated = Math.round((prod.total * pct) / 100);
      return {
        id: prof.id,
        name: prof.name,
        specialty: prof.specialty,
        fee_percent: pct,
        produccion_mes: prod.total,
        honorario_calculado: calculated,
        honorario_pagado: paid.total,
        pendiente_liquidar: Math.max(0, calculated - paid.total),
      };
    })
  );

  const insuranceIncomes = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, i.name as insurance_name, pr.name as professional_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN insurances i ON i.id = c.insurance_id
      LEFT JOIN professionals pr ON pr.id = c.professional_id
      WHERE c.date LIKE ?
        AND c.type = 'ingreso'
        AND (c.insurance_id IS NOT NULL OR c.category = 'Liquidación Obra Social')
      ORDER BY c.date DESC, c.id DESC
    `)
    .all<{
      id: number;
      date: string;
      type: "ingreso" | "egreso";
      category: string;
      description: string;
      amount: number;
      payment_method: string;
      patient_id: number | null;
      insurance_id: number | null;
      insurance_name: string | null;
      patient_name: string | null;
      professional_id: number | null;
      professional_name: string | null;
    }>(periodLike);

  let insuranceIncomeTotal = 0;
  const insurerMap = new Map<string, number>();
  for (const row of insuranceIncomes) {
    const amt = Number(row.amount ?? 0);
    insuranceIncomeTotal += amt;
    const insurerLabel =
      row.insurance_name?.trim() ||
      row.description.split(" - ")[0]?.trim() ||
      "Obra Social";
    insurerMap.set(insurerLabel, (insurerMap.get(insurerLabel) ?? 0) + amt);
  }
  const insuranceIncomesByInsurer = Array.from(insurerMap.entries())
    .map(([insurance_name, total]) => ({ insurance_name, total }))
    .sort((a, b) => b.total - a.total);

  const resultado = totals.ingresos - totals.egresos;
  const margenPercent =
    totals.ingresos > 0 ? Math.round((resultado / totals.ingresos) * 100) : 0;

  return {
    ingresos: totals.ingresos,
    egresos: totals.egresos,
    honorarios: totals.honorarios,
    gastosOperativos: totals.gastos_operativos,
    gastosFijos: fixedTotals.total,
    insuranceIncomeTotal,
    resultado,
    margenPercent,
    expensesByCategory,
    insuranceIncomesByInsurer,
    professionalFees,
    expenses,
    insuranceIncomes,
  };
}

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();

  const today = todayISO();
  const date = req.nextUrl.searchParams.get("date")?.trim() || today;
  const month = req.nextUrl.searchParams.get("month")?.trim() || today.slice(0, 7);
  const year = req.nextUrl.searchParams.get("year")?.trim() || month.slice(0, 4);
  const patientIdParam = req.nextUrl.searchParams.get("patient_id")?.trim();
  const historyQ = req.nextUrl.searchParams.get("history_q")?.trim();
  const historyType = req.nextUrl.searchParams.get("history_type")?.trim();

  if (historyQ) {
    const likeText = `%${historyQ.toLowerCase()}%`;
    const digitsOnly = historyQ.replace(/[^\d]/g, "");
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (historyType === "ingreso" || historyType === "egreso") {
      conditions.push("c.type = ?");
      params.push(historyType);
    }

    const matchClauses = [
      "LOWER(COALESCE(c.affiliate_name, '')) LIKE ?",
      "LOWER(COALESCE(p.full_name, '')) LIKE ?",
      "LOWER(COALESCE(c.description, '')) LIKE ?",
      "LOWER(COALESCE(c.category, '')) LIKE ?",
      "LOWER(COALESCE(i.name, '')) LIKE ?",
      "LOWER(COALESCE(pi.name, '')) LIKE ?",
      "LOWER(CASE WHEN c.insurance_id IS NULL AND p.insurance_id IS NULL THEN 'particular' ELSE '' END) LIKE ?",
    ];
    params.push(likeText, likeText, likeText, likeText, likeText, likeText, likeText);

    if (digitsOnly) {
      matchClauses.push("CAST(CAST(c.amount AS INTEGER) AS TEXT) LIKE ?");
      params.push(`%${digitsOnly}%`);
    }

    conditions.push(`(${matchClauses.join(" OR ")})`);
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const results = await db
      .prepare(`
        SELECT c.*, p.full_name as patient_name, i.name as insurance_name, pr.name as professional_name
        FROM cash_movements c
        LEFT JOIN patients p ON p.id = c.patient_id
        LEFT JOIN insurances i ON i.id = c.insurance_id
        LEFT JOIN insurances pi ON pi.id = p.insurance_id
        LEFT JOIN professionals pr ON pr.id = c.professional_id
        ${whereSql}
        ORDER BY c.date DESC, c.id DESC
        LIMIT 200
      `)
      .all(...params);

    return Response.json(
      { results },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" } }
    );
  }

  // 1. Caja Diaria
  const dailyMovements = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, i.name as insurance_name, pr.name as professional_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN insurances i ON i.id = c.insurance_id
      LEFT JOIN professionals pr ON pr.id = c.professional_id
      WHERE c.date = ?
      ORDER BY c.id DESC
    `)
    .all(date);

  const dailyTotals = (await db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements
      WHERE date = ?
    `)
    .get<{ ingresos: number; egresos: number }>(date)) ?? { ingresos: 0, egresos: 0 };

  const dailyByMethod = await db
    .prepare(`
      SELECT payment_method,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE -amount END), 0) as net
      FROM cash_movements
      WHERE date = ?
      GROUP BY payment_method
      ORDER BY ingresos DESC, net DESC
    `)
    .all(date);

  // 2. Resultado del Mes, Flujo de Caja & Resumen Anual
  const professionals = await db
    .prepare("SELECT id, name, specialty, fee_percent FROM professionals WHERE active = 1 ORDER BY id ASC")
    .all<ProfessionalRow>();

  const monthLike = `${month}%`;
  const monthSummary = await computePeriodSummary(db, monthLike, professionals);

  const monthByMethod = await db
    .prepare(`
      SELECT payment_method,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE -amount END), 0) as net
      FROM cash_movements
      WHERE date LIKE ?
      GROUP BY payment_method
      ORDER BY ingresos DESC
    `)
    .all(monthLike);

  const dailyFlowRaw = await db
    .prepare(`
      SELECT date,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements
      WHERE date LIKE ?
      GROUP BY date
      ORDER BY date ASC
    `)
    .all<{ date: string; ingresos: number; egresos: number }>(monthLike);

  let running = 0;
  const cashFlow = dailyFlowRaw.map((row) => {
    const neto = row.ingresos - row.egresos;
    running += neto;
    return {
      date: row.date,
      ingresos: row.ingresos,
      egresos: row.egresos,
      neto,
      acumulado: running,
    };
  });

  // Resumen Anual (por año calendario YYYY)
  const yearLike = `${year}%`;
  const annualSummary = await computePeriodSummary(db, yearLike, professionals);

  const monthlyFlowRaw = await db
    .prepare(`
      SELECT
        substr(date, 1, 7) as month,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category = 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as honorarios,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category != 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as gastos_operativos
      FROM cash_movements
      WHERE date LIKE ?
      GROUP BY substr(date, 1, 7)
      ORDER BY month ASC
    `)
    .all<{
      month: string;
      ingresos: number;
      egresos: number;
      honorarios: number;
      gastos_operativos: number;
    }>(yearLike);

  const flowByMonth = new Map(monthlyFlowRaw.map((r) => [r.month, r]));
  let annualRunning = 0;
  const annualMonths = MONTH_LABELS.map((ml) => {
    const ym = `${year}-${ml.num}`;
    const row = flowByMonth.get(ym);
    const ingresos = row?.ingresos ?? 0;
    const egresos = row?.egresos ?? 0;
    const honorarios = row?.honorarios ?? 0;
    const gastosOperativos = row?.gastos_operativos ?? 0;
    const neto = ingresos - egresos;
    annualRunning += neto;
    return {
      month: ym,
      label: ml.short,
      fullLabel: ml.full,
      ingresos,
      egresos,
      gastosOperativos,
      honorarios,
      neto,
      acumulado: annualRunning,
    };
  });

  const yearRows = await db
    .prepare("SELECT DISTINCT substr(date, 1, 4) as y FROM cash_movements WHERE length(date) >= 4 ORDER BY y DESC")
    .all<{ y: string }>();
  const availableYears = Array.from(
    new Set([today.slice(0, 4), year, ...yearRows.map((r) => r.y).filter(Boolean)])
  ).sort((a, b) => b.localeCompare(a));

  // 3. Seguimiento de Saldos Pendientes (Presupuestos + Cargos en Cta Cte)
  const openBudgets = await db
    .prepare(`
      SELECT b.id, b.patient_id, p.full_name as patient_name, p.phone as patient_phone,
             b.title, b.created_at as date, b.total_amount as total, b.paid_amount as paid,
             b.status, b.last_collection_notice_at as last_notice_at
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      WHERE b.status IN ('Aprobado', 'En curso', 'Enviado')
        AND (b.total_amount - b.paid_amount) > 0
      ORDER BY b.id DESC
    `)
    .all<Record<string, unknown>>();

  const openCharges = await db
    .prepare(`
      SELECT pc.id, pc.patient_id, p.full_name as patient_name, p.phone as patient_phone,
             pc.description as title, pc.date, pc.amount as total, pc.paid_amount as paid,
             'Cuenta Corriente' as status, pc.last_notice_at
      FROM patient_charges pc
      JOIN patients p ON p.id = pc.patient_id
      WHERE (pc.amount - pc.paid_amount) > 0
      ORDER BY pc.id DESC
    `)
    .all<Record<string, unknown>>();

  const receivables = [
    ...openBudgets.map((b) => ({
      ...b,
      kind: "budget",
      balance: Number(b.total) - Number(b.paid),
    })),
    ...openCharges.map((c) => ({
      ...c,
      kind: "charge",
      balance: Number(c.total) - Number(c.paid),
    })),
  ];

  // 4. Cuenta Corriente por Paciente
  const patients = await db
    .prepare(`
      SELECT p.id, p.full_name, p.phone, p.dni, i.name as insurance_name
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      ORDER BY p.full_name ASC
    `)
    .all<{ id: number; full_name: string; phone: string; dni: string; insurance_name: string | null }>();

  const selectedPatientId = patientIdParam
    ? Number(patientIdParam)
    : (patients[0]?.id ?? 0);

  let ledger = null;
  if (selectedPatientId) {
    const pBudgets = await db
      .prepare(`
        SELECT id, title as description, substr(created_at, 1, 10) as date,
               total_amount as amount, paid_amount, status
        FROM budgets
        WHERE patient_id = ? AND status IN ('Aprobado', 'En curso', 'Finalizado')
      `)
      .all<{
        id: number;
        description: string;
        date: string;
        amount: number;
        paid_amount: number;
        status: string;
      }>(selectedPatientId);

    const pCharges = await db
      .prepare(`
        SELECT pc.id, pc.description, pc.date, pc.amount, pc.paid_amount, pr.name as professional_name
        FROM patient_charges pc
        LEFT JOIN professionals pr ON pr.id = pc.professional_id
        WHERE pc.patient_id = ?
      `)
      .all<{
        id: number;
        description: string;
        date: string;
        amount: number;
        paid_amount: number;
        professional_name: string | null;
      }>(selectedPatientId);

    const pPayments = await db
      .prepare(`
        SELECT id, date, description, amount, payment_method, category
        FROM cash_movements
        WHERE patient_id = ? AND type = 'ingreso'
      `)
      .all<{
        id: number;
        date: string;
        description: string;
        amount: number;
        payment_method: string;
        category: string;
      }>(selectedPatientId);

    const entries = [
      ...pBudgets.map((b) => ({
        uid: `budget-${b.id}`,
        date: b.date,
        kind: "Presupuesto",
        description: `${b.description} (${b.status})`,
        debe: b.amount,
        haber: 0,
        method: "-",
      })),
      ...pCharges.map((c) => ({
        uid: `charge-${c.id}`,
        date: c.date,
        kind: "Cargo directo",
        description: c.professional_name ? `${c.description} · ${c.professional_name}` : c.description,
        debe: c.amount,
        haber: 0,
        method: "-",
      })),
      ...pPayments.map((pay) => ({
        uid: `pay-${pay.id}`,
        date: pay.date,
        kind: "Pago recibido",
        description: pay.description,
        debe: 0,
        haber: pay.amount,
        method: pay.payment_method,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const totalDebe = entries.reduce((acc, e) => acc + e.debe, 0);
    const totalHaber = entries.reduce((acc, e) => acc + e.haber, 0);

    ledger = {
      patient: patients.find((p) => p.id === selectedPatientId) ?? null,
      entries,
      openCharges: pCharges.filter((c) => c.amount - c.paid_amount > 0),
      openBudgets: pBudgets.filter((b) => b.amount - b.paid_amount > 0),
      totalDebe,
      totalHaber,
      saldo: totalDebe - totalHaber,
    };
  }

  // Gastos fijos configurados y su estado de pago en el mes
  const fixedExpenses = await db
    .prepare(`
      SELECT
        fe.id,
        fe.name,
        fe.category,
        fe.default_amount,
        fe.due_day,
        COALESCE(SUM(CASE WHEN cm.id IS NOT NULL THEN cm.amount ELSE 0 END), 0) as paid_this_month,
        COALESCE(MAX(cm.date), '') as last_paid_date
      FROM fixed_expenses fe
      LEFT JOIN cash_movements cm
        ON cm.fixed_expense_id = fe.id
        AND cm.date LIKE ?
        AND cm.type = 'egreso'
      WHERE fe.active = 1
      GROUP BY fe.id, fe.name, fe.category, fe.default_amount, fe.due_day
      ORDER BY fe.due_day ASC, fe.id ASC
    `)
    .all(monthLike);

  const insurances = await db
    .prepare("SELECT id, name FROM insurances WHERE active = 1 ORDER BY id ASC")
    .all<{ id: number; name: string }>();

  return Response.json(
    {
      today,
      daily: {
        date,
        movements: dailyMovements,
        summary: {
          ingresos: dailyTotals.ingresos,
          egresos: dailyTotals.egresos,
          neto: dailyTotals.ingresos - dailyTotals.egresos,
          byMethod: dailyByMethod,
        },
      },
      monthly: {
        month,
        ...monthSummary,
        byMethod: monthByMethod,
        cashFlow,
        fixedExpenses,
      },
      annual: {
        year,
        availableYears,
        ...annualSummary,
        months: annualMonths,
      },
      receivables,
      patients,
      insurances,
      ledger,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const db = await getDb();
  const action = String(body.action ?? "");

  if (action === "add_charge") {
    const patientId = Number(body.patient_id);
    const description = String(body.description ?? "").trim();
    const amount = Number(body.amount ?? 0);
    if (!patientId || !description || amount <= 0) {
      return Response.json(
        { error: "Seleccioná paciente, descripción y monto válido." },
        { status: 400 }
      );
    }
    const res = await db
      .prepare(`
        INSERT INTO patient_charges (patient_id, professional_id, date, description, amount, paid_amount)
        VALUES (?, ?, ?, ?, ?, 0)
      `)
      .run(
        patientId,
        body.professional_id ? Number(body.professional_id) : null,
        String(body.date ?? todayISO()),
        description,
        amount
      );
    return Response.json({ id: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (action === "pay_charge") {
    const chargeId = Number(body.charge_id);
    const payAmount = Number(body.amount ?? 0);
    const method = String(body.payment_method ?? "Efectivo");
    const charge = await db
      .prepare(`
        SELECT pc.*, p.full_name as patient_name
        FROM patient_charges pc
        JOIN patients p ON p.id = pc.patient_id
        WHERE pc.id = ?
      `)
      .get<{
        id: number;
        patient_id: number;
        patient_name: string;
        professional_id: number | null;
        description: string;
        amount: number;
        paid_amount: number;
      }>(chargeId);

    if (!charge || payAmount <= 0) {
      return Response.json({ error: "Cargo o monto inválido." }, { status: 400 });
    }

    await db.transaction(async (tx) => {
      await tx
        .prepare("UPDATE patient_charges SET paid_amount = paid_amount + ? WHERE id = ?")
        .run(payAmount, chargeId);
      await tx
        .prepare(`
          INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, charge_id, professional_id)
          VALUES (?, 'ingreso', 'Cobro cuenta corriente', ?, ?, ?, ?, ?, ?)
        `)
        .run(
          String(body.date ?? todayISO()),
          `${charge.description} - ${charge.patient_name}`,
          payAmount,
          method,
          charge.patient_id,
          chargeId,
          charge.professional_id
        );
    });
    return Response.json({ ok: true });
  }

  if (action === "pay_fee") {
    const professionalId = Number(body.professional_id);
    const amount = Number(body.amount ?? 0);
    const method = String(body.payment_method ?? "Transferencia");
    const prof = await db
      .prepare("SELECT id, name FROM professionals WHERE id = ?")
      .get<{ id: number; name: string }>(professionalId);

    if (!prof || amount <= 0) {
      return Response.json({ error: "Profesional o monto inválido." }, { status: 400 });
    }

    await db
      .prepare(`
        INSERT INTO cash_movements (date, type, category, description, amount, payment_method, professional_id)
        VALUES (?, 'egreso', 'Honorarios profesionales', ?, ?, ?, ?)
      `)
      .run(
        String(body.date ?? todayISO()),
        String(body.description ?? `Liquidación honorarios - ${prof.name}`).trim(),
        amount,
        method,
        prof.id
      );
    return Response.json({ ok: true }, { status: 201 });
  }

  if (action === "update_professional_fee") {
    const professionalId = Number(body.professional_id);
    const rawPct = Number(body.fee_percent);
    if (!professionalId || !Number.isFinite(rawPct)) {
      return Response.json({ error: "Profesional o porcentaje inválido." }, { status: 400 });
    }
    const feePercent = Math.max(0, Math.min(100, rawPct));
    await db
      .prepare("UPDATE professionals SET fee_percent = ? WHERE id = ? AND active = 1")
      .run(feePercent, professionalId);
    return Response.json({ ok: true, fee_percent: feePercent });
  }

  if (action === "add_fixed_expense") {
    const name = String(body.name ?? "").trim();
    const category = String(body.category ?? "").trim() || name;
    const defaultAmount = Math.max(0, Number(body.default_amount ?? 0));
    const dueDay = Math.min(31, Math.max(1, Number(body.due_day ?? 10) || 10));
    if (!name) {
      return Response.json({ error: "Ingresá el nombre del gasto fijo." }, { status: 400 });
    }
    const res = await db
      .prepare(
        "INSERT INTO fixed_expenses (name, category, default_amount, due_day, active) VALUES (?, ?, ?, ?, 1)"
      )
      .run(name, category, defaultAmount, dueDay);
    return Response.json({ id: Number(res.lastInsertRowid) }, { status: 201 });
  }

  if (action === "update_fixed_expense") {
    const fixedExpenseId = Number(body.fixed_expense_id);
    const defaultAmount = Math.max(0, Number(body.default_amount ?? 0));
    if (!fixedExpenseId || !Number.isFinite(defaultAmount)) {
      return Response.json({ error: "Gasto fijo o monto inválido." }, { status: 400 });
    }
    await db
      .prepare("UPDATE fixed_expenses SET default_amount = ? WHERE id = ? AND active = 1")
      .run(defaultAmount, fixedExpenseId);
    return Response.json({ ok: true });
  }

  if (action === "pay_fixed_expense") {
    const fixedExpenseId = Number(body.fixed_expense_id);
    const amount = Number(body.amount ?? 0);
    const method = String(body.payment_method ?? "Transferencia").trim();
    const fixed = await db
      .prepare("SELECT id, name, category, default_amount FROM fixed_expenses WHERE id = ? AND active = 1")
      .get<{ id: number; name: string; category: string; default_amount: number }>(fixedExpenseId);

    if (!fixed || amount <= 0) {
      return Response.json({ error: "Gasto fijo o monto inválido." }, { status: 400 });
    }

    const payDate = String(body.date ?? todayISO());
    const description = String(body.description ?? `${fixed.name} (${payDate.slice(0, 7)})`).trim();

    await db
      .prepare(`
        INSERT INTO cash_movements (date, type, category, description, amount, payment_method, fixed_expense_id)
        VALUES (?, 'egreso', ?, ?, ?, ?, ?)
      `)
      .run(payDate, fixed.category || fixed.name, description, amount, method, fixed.id);

    if (fixed.default_amount === 0 || body.update_default) {
      await db.prepare("UPDATE fixed_expenses SET default_amount = ? WHERE id = ?").run(amount, fixed.id);
    }
    return Response.json({ ok: true }, { status: 201 });
  }

  if (action === "delete_fixed_expense") {
    const fixedExpenseId = Number(body.fixed_expense_id);
    if (!fixedExpenseId) {
      return Response.json({ error: "Gasto fijo inválido." }, { status: 400 });
    }
    await db.prepare("UPDATE fixed_expenses SET active = 0 WHERE id = ?").run(fixedExpenseId);
    return Response.json({ ok: true });
  }

  if (action === "mark_notice") {
    const kind = String(body.kind ?? "budget");
    const itemId = Number(body.id);
    const nowSql = new Date().toISOString().slice(0, 16).replace("T", " ");
    if (kind === "charge") {
      await db.prepare("UPDATE patient_charges SET last_notice_at = ? WHERE id = ?").run(nowSql, itemId);
    } else {
      await db
        .prepare("UPDATE budgets SET last_collection_notice_at = ? WHERE id = ?")
        .run(nowSql, itemId);
    }

    if (body.patient_name && body.phone && body.message) {
      await db
        .prepare(`
          INSERT INTO whatsapp_logs (patient_name, phone, template_name, message)
          VALUES (?, ?, 'Aviso de Cobranza', ?)
        `)
        .run(String(body.patient_name), String(body.phone), String(body.message));
    }
    return Response.json({ ok: true });
  }

  if (action === "add_insurance_income") {
    const rawInsId = body.insurance_id ? Number(body.insurance_id) : null;
    const customName = String(body.custom_insurance_name ?? "").trim();
    const detail = String(body.description ?? "").trim();
    const amount = Number(body.amount ?? 0);
    const payDate = String(body.date ?? todayISO()).trim() || todayISO();
    const method = String(body.payment_method ?? "Transferencia").trim() || "Transferencia";

    if (amount <= 0 || !Number.isFinite(amount)) {
      return Response.json({ error: "Ingresá un importe mayor a $ 0." }, { status: 400 });
    }

    let resolvedInsuranceId: number | null = null;
    let insurerName = customName;
    if (rawInsId) {
      const ins = await db
        .prepare("SELECT id, name FROM insurances WHERE id = ?")
        .get<{ id: number; name: string }>(rawInsId);
      if (ins) {
        resolvedInsuranceId = ins.id;
        insurerName = ins.name;
      }
    }

    if (!insurerName) {
      return Response.json(
        { error: "Seleccioná o escribí el nombre de la obra social." },
        { status: 400 }
      );
    }

    const fullDesc = detail ? `${insurerName} - ${detail}` : insurerName;
    const { affiliateName, patientId } = await resolveAffiliateAndPatient(
      db,
      body.affiliate_name,
      body.patient_id
    );

    const dup = await findDuplicateConsumption(db, {
      type: "ingreso",
      amount,
      affiliateName,
      description: fullDesc,
      category: "Liquidación Obra Social",
    });
    if (dup) {
      return Response.json(
        {
          error: buildDuplicateErrorMessage(dup),
          duplicateMonth: dup.monthLabel,
          duplicateDate: dup.date,
        },
        { status: 409 }
      );
    }

    const res = await db
      .prepare(`
        INSERT INTO cash_movements (date, type, category, description, amount, payment_method, insurance_id, patient_id, affiliate_name)
        VALUES (?, 'ingreso', 'Liquidación Obra Social', ?, ?, ?, ?, ?, ?)
      `)
      .run(payDate, fullDesc, amount, method, resolvedInsuranceId, patientId, affiliateName);

    return Response.json({ id: Number(res.lastInsertRowid) }, { status: 201 });
  }

  return Response.json({ error: "Acción no soportada." }, { status: 400 });
}
