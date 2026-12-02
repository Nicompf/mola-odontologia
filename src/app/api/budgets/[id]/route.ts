import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { parseBudgetOptions, sanitizeBudgetItems } from "@/lib/budgets-shared";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const budgetId = Number(id);
  const body = await req.json();
  const db = getDb();

  const existing = db
    .prepare(`
      SELECT b.*, p.full_name as patient_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      WHERE b.id = ?
    `)
    .get(budgetId) as
    | {
        id: number;
        patient_id: number;
        professional_id: number | null;
        patient_name: string;
        title: string;
        total_amount: number;
        paid_amount: number;
        status: string;
        notes: string;
      }
    | undefined;

  if (!existing) {
    return Response.json({ error: "Presupuesto no encontrado." }, { status: 404 });
  }

  // Si viene payment_amount, registramos el cobro en caja y actualizamos paid_amount
  if (body.payment_amount !== undefined && Number(body.payment_amount) > 0) {
    const pay = Number(body.payment_amount);
    const method = String(body.payment_method ?? "Efectivo");
    const newPaid = existing.paid_amount + pay;
    const nextStatus =
      newPaid >= existing.total_amount
        ? "Finalizado"
        : existing.status === "Enviado" || existing.status === "Borrador"
          ? "En curso"
          : existing.status;

    db.prepare("UPDATE budgets SET paid_amount = ?, status = ? WHERE id = ?").run(
      newPaid,
      nextStatus,
      budgetId
    );

    db.prepare(`
      INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, budget_id, professional_id)
      VALUES (?, 'ingreso', 'Cobro presupuesto', ?, ?, ?, ?, ?, ?)
    `).run(
      String(body.payment_date ?? todayISO()),
      `${existing.title} - ${existing.patient_name}`,
      pay,
      method,
      existing.patient_id,
      budgetId,
      existing.professional_id ?? null
    );
  } else if (Array.isArray(body.items)) {
    const patientId = Number(body.patient_id ?? existing.patient_id);
    const title = String(body.title ?? existing.title).trim();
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

    db.exec("BEGIN TRANSACTION");
    try {
      db.prepare(`
        UPDATE budgets
        SET patient_id = ?,
            professional_id = ?,
            title = ?,
            insurance_name = ?,
            discount_amount = ?,
            total_amount = ?,
            notes = ?,
            valid_until = ?,
            validity_days = ?,
            cash_discount_percent = ?,
            cash_payment_note = ?,
            credit_installments = ?,
            per_procedure_note = ?,
            estimated_duration = ?
        WHERE id = ?
      `).run(
        patientId,
        body.professional_id ? Number(body.professional_id) : null,
        title,
        String(body.insurance_name ?? "Particular").trim() || "Particular",
        opts.discount,
        totalAmount,
        String(body.notes ?? "").trim(),
        String(body.valid_until ?? "").trim(),
        opts.validityDays,
        opts.cashDiscountPercent,
        opts.cashPaymentNote,
        opts.creditInstallments,
        opts.perProcedureNote,
        opts.estimatedDuration,
        budgetId
      );

      db.prepare("DELETE FROM budget_items WHERE budget_id = ?").run(budgetId);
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
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } else {
    db.prepare("UPDATE budgets SET status = ?, notes = ? WHERE id = ?").run(
      String(body.status ?? existing.status),
      String(body.notes ?? existing.notes),
      budgetId
    );
  }

  const updated = db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      WHERE b.id = ?
    `)
    .get(budgetId);
  const items = db.prepare("SELECT * FROM budget_items WHERE budget_id = ?").all(budgetId);

  return Response.json({ budget: { ...updated, items } });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const db = getDb();
  db.prepare("DELETE FROM budgets WHERE id = ?").run(Number(id));
  return Response.json({ ok: true });
}
