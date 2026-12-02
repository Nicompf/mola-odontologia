import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

interface BudgetItemInput {
  phase?: string;
  description: string;
  tooth?: string;
  quantity?: number;
  unit_price: number;
}

export async function GET() {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = getDb();

  const budgets = db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      ORDER BY b.id DESC
    `)
    .all();

  const items = db.prepare("SELECT * FROM budget_items ORDER BY id ASC").all() as {
    id: number;
    budget_id: number;
    phase: string;
    description: string;
    tooth: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }[];

  const byBudget = new Map<number, typeof items>();
  for (const item of items) {
    const list = byBudget.get(item.budget_id) ?? [];
    list.push(item);
    byBudget.set(item.budget_id, list);
  }

  const enriched = budgets.map((b) => ({
    ...b,
    items: byBudget.get(Number(b.id)) ?? [],
  }));

  return Response.json({ budgets: enriched });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const patientId = Number(body.patient_id);
  const title = String(body.title ?? "").trim();
  const itemsInput = Array.isArray(body.items) ? (body.items as BudgetItemInput[]) : [];

  if (!patientId || !title || itemsInput.length === 0) {
    return Response.json(
      { error: "Seleccioná un paciente, título y al menos un ítem." },
      { status: 400 }
    );
  }

  const discount = Math.max(0, Number(body.discount_amount ?? 0));
  const cleanItems = itemsInput
    .filter((it) => String(it.description ?? "").trim() !== "")
    .map((it) => {
      const qty = Math.max(1, Number(it.quantity ?? 1));
      const unitPrice = Math.max(0, Number(it.unit_price ?? 0));
      return {
        phase: String(it.phase ?? "").trim(),
        description: String(it.description).trim(),
        tooth: String(it.tooth ?? "").trim(),
        quantity: qty,
        unit_price: unitPrice,
        subtotal: qty * unitPrice,
      };
    });

  if (cleanItems.length === 0) {
    return Response.json({ error: "Agregá al menos una prestación válida." }, { status: 400 });
  }

  const gross = cleanItems.reduce((acc, it) => acc + it.subtotal, 0);
  const totalAmount = Math.max(0, gross - discount);

  const validityDays = Math.max(1, Number(body.validity_days ?? 20) || 20);
  const cashDiscountPercent = Math.max(0, Math.min(100, Number(body.cash_discount_percent ?? 10)));
  const cashPaymentNote = String(
    body.cash_payment_note ??
      "Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar."
  ).trim();
  const creditInstallments = Math.max(0, Number(body.credit_installments ?? 3));
  const perProcedureNote = String(
    body.per_procedure_note ??
      "Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad."
  ).trim();
  const estimatedDuration = String(body.estimated_duration ?? "40-60 días").trim();

  const db = getDb();
  const res = db
    .prepare(`
      INSERT INTO budgets (
        patient_id, professional_id, title, insurance_name, discount_amount,
        total_amount, paid_amount, status, notes, valid_until,
        validity_days, cash_discount_percent, cash_payment_note,
        credit_installments, per_procedure_note, estimated_duration
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      patientId,
      body.professional_id ? Number(body.professional_id) : null,
      title,
      String(body.insurance_name ?? "Particular").trim() || "Particular",
      discount,
      totalAmount,
      String(body.status ?? "Enviado"),
      String(body.notes ?? "").trim(),
      String(body.valid_until ?? "").trim(),
      validityDays,
      cashDiscountPercent,
      cashPaymentNote,
      creditInstallments,
      perProcedureNote,
      estimatedDuration
    );

  const budgetId = Number(res.lastInsertRowid);
  const insertItem = db.prepare(`
    INSERT INTO budget_items (budget_id, phase, description, tooth, quantity, unit_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const it of cleanItems) {
    insertItem.run(
      budgetId,
      it.phase,
      it.description,
      it.tooth,
      it.quantity,
      it.unit_price,
      it.subtotal
    );
  }

  const budget = db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      WHERE b.id = ?
    `)
    .get(budgetId);
  const savedItems = db.prepare("SELECT * FROM budget_items WHERE budget_id = ?").all(budgetId);

  return Response.json({ budget: { ...budget, items: savedItems } }, { status: 201 });
}
