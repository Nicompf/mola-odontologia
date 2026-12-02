import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = getDb();

  const today = todayISO();
  const date = req.nextUrl.searchParams.get("date")?.trim() || today;
  const month = req.nextUrl.searchParams.get("month")?.trim() || today.slice(0, 7);
  const patientIdParam = req.nextUrl.searchParams.get("patient_id")?.trim();

  // 1. Caja Diaria
  const dailyMovements = db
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

  const dailyTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements
      WHERE date = ?
    `)
    .get(date) as { ingresos: number; egresos: number };

  const dailyByMethod = db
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

  // 2. Resultado del Mes & Flujo de Caja
  const monthLike = `${month}%`;
  const monthTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category = 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as honorarios,
        COALESCE(SUM(CASE WHEN type = 'egreso' AND category != 'Honorarios profesionales' THEN amount ELSE 0 END), 0) as gastos_operativos
      FROM cash_movements
      WHERE date LIKE ?
    `)
    .get(monthLike) as {
    ingresos: number;
    egresos: number;
    honorarios: number;
    gastos_operativos: number;
  };

  const monthByMethod = db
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

  const expensesByCategory = db
    .prepare(`
      SELECT category, COALESCE(SUM(amount), 0) as total
      FROM cash_movements
      WHERE date LIKE ? AND type = 'egreso'
      GROUP BY category
      ORDER BY total DESC
    `)
    .all(monthLike);

  const dailyFlowRaw = db
    .prepare(`
      SELECT date,
        COALESCE(SUM(CASE WHEN type = 'ingreso' THEN amount ELSE 0 END), 0) as ingresos,
        COALESCE(SUM(CASE WHEN type = 'egreso' THEN amount ELSE 0 END), 0) as egresos
      FROM cash_movements
      WHERE date LIKE ?
      GROUP BY date
      ORDER BY date ASC
    `)
    .all(monthLike) as { date: string; ingresos: number; egresos: number }[];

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

  // Honorarios por profesional en el mes
  const professionals = db
    .prepare("SELECT id, name, specialty, fee_percent FROM professionals WHERE active = 1 ORDER BY id ASC")
    .all() as { id: number; name: string; specialty: string; fee_percent: number }[];

  const professionalFees = professionals.map((prof) => {
    const prod = db
      .prepare(`
        SELECT COALESCE(SUM(amount), 0) as total
        FROM cash_movements
        WHERE date LIKE ? AND type = 'ingreso' AND professional_id = ?
      `)
      .get(monthLike, prof.id) as { total: number };
    const paid = db
      .prepare(`
        SELECT COALESCE(SUM(amount), 0) as total
        FROM cash_movements
        WHERE date LIKE ? AND type = 'egreso' AND category = 'Honorarios profesionales' AND professional_id = ?
      `)
      .get(monthLike, prof.id) as { total: number };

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
  });

  // 3. Seguimiento de Saldos Pendientes (Presupuestos + Cargos en Cta Cte)
  const openBudgets = db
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
    .all() as Record<string, unknown>[];

  const openCharges = db
    .prepare(`
      SELECT pc.id, pc.patient_id, p.full_name as patient_name, p.phone as patient_phone,
             pc.description as title, pc.date, pc.amount as total, pc.paid_amount as paid,
             'Cuenta Corriente' as status, pc.last_notice_at
      FROM patient_charges pc
      JOIN patients p ON p.id = pc.patient_id
      WHERE (pc.amount - pc.paid_amount) > 0
      ORDER BY pc.id DESC
    `)
    .all() as Record<string, unknown>[];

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
  const patients = db
    .prepare(`
      SELECT p.id, p.full_name, p.phone, p.dni, i.name as insurance_name
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      ORDER BY p.full_name ASC
    `)
    .all() as { id: number; full_name: string; phone: string; dni: string; insurance_name: string | null }[];

  const selectedPatientId = patientIdParam
    ? Number(patientIdParam)
    : (patients[0]?.id ?? 0);

  let ledger = null;
  if (selectedPatientId) {
    const pBudgets = db
      .prepare(`
        SELECT id, title as description, substr(created_at, 1, 10) as date,
               total_amount as amount, paid_amount, status
        FROM budgets
        WHERE patient_id = ? AND status IN ('Aprobado', 'En curso', 'Finalizado')
      `)
      .all(selectedPatientId) as {
      id: number;
      description: string;
      date: string;
      amount: number;
      paid_amount: number;
      status: string;
    }[];

    const pCharges = db
      .prepare(`
        SELECT pc.id, pc.description, pc.date, pc.amount, pc.paid_amount, pr.name as professional_name
        FROM patient_charges pc
        LEFT JOIN professionals pr ON pr.id = pc.professional_id
        WHERE pc.patient_id = ?
      `)
      .all(selectedPatientId) as {
      id: number;
      description: string;
      date: string;
      amount: number;
      paid_amount: number;
      professional_name: string | null;
    }[];

    const pPayments = db
      .prepare(`
        SELECT id, date, description, amount, payment_method, category
        FROM cash_movements
        WHERE patient_id = ? AND type = 'ingreso'
      `)
      .all(selectedPatientId) as {
      id: number;
      date: string;
      description: string;
      amount: number;
      payment_method: string;
      category: string;
    }[];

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

  // Todos los movimientos del mes para historial de gastos
  const monthExpenses = db
    .prepare(`
      SELECT c.*, pr.name as professional_name
      FROM cash_movements c
      LEFT JOIN professionals pr ON pr.id = c.professional_id
      WHERE c.date LIKE ? AND c.type = 'egreso'
      ORDER BY c.date DESC, c.id DESC
    `)
    .all(monthLike);

  // Gastos fijos configurados y su estado de pago en el mes
  const fixedExpenses = db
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

  const fixedTotals = db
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
    .get(monthLike) as { total: number };

  return Response.json({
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
      ingresos: monthTotals.ingresos,
      egresos: monthTotals.egresos,
      honorarios: monthTotals.honorarios,
      gastosOperativos: monthTotals.gastos_operativos,
      gastosFijos: fixedTotals.total,
      resultado: monthTotals.ingresos - monthTotals.egresos,
      margenPercent:
        monthTotals.ingresos > 0
          ? Math.round(((monthTotals.ingresos - monthTotals.egresos) / monthTotals.ingresos) * 100)
          : 0,
      byMethod: monthByMethod,
      expensesByCategory,
      cashFlow,
      professionalFees,
      fixedExpenses,
      expenses: monthExpenses,
    },
    receivables,
    patients,
    ledger,
  });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const db = getDb();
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
    const res = db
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
    const charge = db
      .prepare(`
        SELECT pc.*, p.full_name as patient_name
        FROM patient_charges pc
        JOIN patients p ON p.id = pc.patient_id
        WHERE pc.id = ?
      `)
      .get(chargeId) as
      | {
          id: number;
          patient_id: number;
          patient_name: string;
          professional_id: number | null;
          description: string;
          amount: number;
          paid_amount: number;
        }
      | undefined;

    if (!charge || payAmount <= 0) {
      return Response.json({ error: "Cargo o monto inválido." }, { status: 400 });
    }

    db.prepare("UPDATE patient_charges SET paid_amount = paid_amount + ? WHERE id = ?").run(
      payAmount,
      chargeId
    );
    db.prepare(`
      INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, professional_id)
      VALUES (?, 'ingreso', 'Cobro cuenta corriente', ?, ?, ?, ?, ?)
    `).run(
      String(body.date ?? todayISO()),
      `${charge.description} - ${charge.patient_name}`,
      payAmount,
      method,
      charge.patient_id,
      charge.professional_id
    );
    return Response.json({ ok: true });
  }

  if (action === "pay_fee") {
    const professionalId = Number(body.professional_id);
    const amount = Number(body.amount ?? 0);
    const method = String(body.payment_method ?? "Transferencia");
    const prof = db
      .prepare("SELECT id, name FROM professionals WHERE id = ?")
      .get(professionalId) as { id: number; name: string } | undefined;

    if (!prof || amount <= 0) {
      return Response.json({ error: "Profesional o monto inválido." }, { status: 400 });
    }

    db.prepare(`
      INSERT INTO cash_movements (date, type, category, description, amount, payment_method, professional_id)
      VALUES (?, 'egreso', 'Honorarios profesionales', ?, ?, ?, ?)
    `).run(
      String(body.date ?? todayISO()),
      String(body.description ?? `Liquidación honorarios - ${prof.name}`).trim(),
      amount,
      method,
      prof.id
    );
    return Response.json({ ok: true }, { status: 201 });
  }

  if (action === "add_fixed_expense") {
    const name = String(body.name ?? "").trim();
    const category = String(body.category ?? "").trim() || name;
    const defaultAmount = Math.max(0, Number(body.default_amount ?? 0));
    const dueDay = Math.min(31, Math.max(1, Number(body.due_day ?? 10) || 10));
    if (!name) {
      return Response.json({ error: "Ingresá el nombre del gasto fijo." }, { status: 400 });
    }
    const res = db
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
    db.prepare("UPDATE fixed_expenses SET default_amount = ? WHERE id = ? AND active = 1").run(
      defaultAmount,
      fixedExpenseId
    );
    return Response.json({ ok: true });
  }

  if (action === "pay_fixed_expense") {
    const fixedExpenseId = Number(body.fixed_expense_id);
    const amount = Number(body.amount ?? 0);
    const method = String(body.payment_method ?? "Transferencia").trim();
    const fixed = db
      .prepare("SELECT id, name, category, default_amount FROM fixed_expenses WHERE id = ? AND active = 1")
      .get(fixedExpenseId) as
      | { id: number; name: string; category: string; default_amount: number }
      | undefined;

    if (!fixed || amount <= 0) {
      return Response.json({ error: "Gasto fijo o monto inválido." }, { status: 400 });
    }

    const payDate = String(body.date ?? todayISO());
    const description = String(body.description ?? `${fixed.name} (${payDate.slice(0, 7)})`).trim();

    db.prepare(`
      INSERT INTO cash_movements (date, type, category, description, amount, payment_method, fixed_expense_id)
      VALUES (?, 'egreso', ?, ?, ?, ?, ?)
    `).run(payDate, fixed.category || fixed.name, description, amount, method, fixed.id);

    if (fixed.default_amount === 0 || body.update_default) {
      db.prepare("UPDATE fixed_expenses SET default_amount = ? WHERE id = ?").run(amount, fixed.id);
    }
    return Response.json({ ok: true }, { status: 201 });
  }

  if (action === "delete_fixed_expense") {
    const fixedExpenseId = Number(body.fixed_expense_id);
    if (!fixedExpenseId) {
      return Response.json({ error: "Gasto fijo inválido." }, { status: 400 });
    }
    db.prepare("UPDATE fixed_expenses SET active = 0 WHERE id = ?").run(fixedExpenseId);
    return Response.json({ ok: true });
  }

  if (action === "mark_notice") {
    const kind = String(body.kind ?? "budget");
    const itemId = Number(body.id);
    const nowSql = new Date().toISOString().slice(0, 16).replace("T", " ");
    if (kind === "charge") {
      db.prepare("UPDATE patient_charges SET last_notice_at = ? WHERE id = ?").run(nowSql, itemId);
    } else {
      db.prepare("UPDATE budgets SET last_collection_notice_at = ? WHERE id = ?").run(
        nowSql,
        itemId
      );
    }

    if (body.patient_name && body.phone && body.message) {
      db.prepare(`
        INSERT INTO whatsapp_logs (patient_name, phone, template_name, message)
        VALUES (?, ?, 'Aviso de Cobranza', ?)
      `).run(String(body.patient_name), String(body.phone), String(body.message));
    }
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Acción no soportada." }, { status: 400 });
}
