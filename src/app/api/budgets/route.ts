import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { generateBudgetSignToken } from "@/lib/budget-signature";
import { parseBudgetOptions, sanitizeBudgetItems } from "@/lib/budgets-shared";
import { getDb } from "@/lib/db";

export async function GET() {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();

  const budgets = await db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      ORDER BY b.id DESC
    `)
    .all();

  const items = await db.prepare("SELECT * FROM budget_items ORDER BY id ASC").all<{
    id: number;
    budget_id: number;
    phase: string;
    description: string;
    tooth: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>();

  const byBudget = new Map<number, typeof items>();
  for (const item of items) {
    const list = byBudget.get(item.budget_id) ?? [];
    list.push(item);
    byBudget.set(item.budget_id, list);
  }

  const payments = await db
    .prepare(`
      SELECT id, budget_id, date, amount, payment_method
      FROM cash_movements
      WHERE budget_id IS NOT NULL AND type = 'ingreso'
      ORDER BY id DESC
    `)
    .all<{
      id: number;
      budget_id: number;
      date: string;
      amount: number;
      payment_method: string;
    }>();

  const paymentsByBudget = new Map<number, typeof payments>();
  for (const p of payments) {
    const list = paymentsByBudget.get(p.budget_id) ?? [];
    list.push(p);
    paymentsByBudget.set(p.budget_id, list);
  }

  const enriched = await Promise.all(
    budgets.map(async (b) => {
      const idNum = Number(b.id);
      let signToken = String((b as Record<string, unknown>).sign_token ?? "").trim();
      if (!signToken) {
        signToken = generateBudgetSignToken();
        await db.prepare("UPDATE budgets SET sign_token = ? WHERE id = ?").run(signToken, idNum);
      }
      return {
        ...b,
        sign_token: signToken,
        items: byBudget.get(idNum) ?? [],
        payments: paymentsByBudget.get(idNum) ?? [],
      };
    })
  );

  return Response.json({ budgets: enriched });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const patientId = Number(body.patient_id);
  const title = String(body.title ?? "").trim();
  const cleanItems = sanitizeBudgetItems(body.items);

  if (!patientId || !title || cleanItems.length === 0) {
    return Response.json(
      { error: "Seleccioná un paciente, título y al menos una prestación válida." },
      { status: 400 }
    );
  }

  const opts = parseBudgetOptions(body);
  const gross = cleanItems.reduce((acc, it) => acc + it.subtotal, 0);
  const totalAmount = Math.max(0, gross - opts.discount);

  const db = await getDb();
  const signToken = generateBudgetSignToken();
  const budgetId = await db.transaction(async (tx) => {
    const res = await tx
      .prepare(`
        INSERT INTO budgets (
          patient_id, professional_id, title, insurance_name, discount_amount,
          total_amount, paid_amount, status, notes, valid_until,
          validity_days, cash_discount_percent, cash_payment_note,
          credit_installments, per_procedure_note, estimated_duration, sign_token
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        patientId,
        body.professional_id ? Number(body.professional_id) : null,
        title,
        String(body.insurance_name ?? "Particular").trim() || "Particular",
        opts.discount,
        totalAmount,
        String(body.status ?? "Enviado"),
        String(body.notes ?? "").trim(),
        String(body.valid_until ?? "").trim(),
        opts.validityDays,
        opts.cashDiscountPercent,
        opts.cashPaymentNote,
        opts.creditInstallments,
        opts.perProcedureNote,
        opts.estimatedDuration,
        signToken
      );

    const newId = Number(res.lastInsertRowid);
    const insertItem = tx.prepare(`
      INSERT INTO budget_items (budget_id, phase, description, tooth, quantity, unit_price, subtotal)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of cleanItems) {
      await insertItem.run(
        newId,
        it.phase,
        it.description,
        it.tooth,
        it.quantity,
        it.unit_price,
        it.subtotal
      );
    }
    return newId;
  });

  const budget = await db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      WHERE b.id = ?
    `)
    .get(budgetId);
  const savedItems = await db.prepare("SELECT * FROM budget_items WHERE budget_id = ?").all(budgetId);

  return Response.json({ budget: { ...budget, items: savedItems } }, { status: 201 });
}
