import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { ensureBudgetSignToken } from "@/lib/budget-signature";
import {
  parseBudgetOptions,
  resolveBudgetStatusAfterPaymentRevert,
  sanitizeBudgetItems,
} from "@/lib/budgets-shared";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";
import { getClientIp, logAudit } from "@/lib/security";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const budgetId = Number(id);
  const body = await req.json();
  const db = await getDb();

  const existing = await db
    .prepare(`
      SELECT b.*, p.full_name as patient_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      WHERE b.id = ?
    `)
    .get<{
      id: number;
      patient_id: number;
      professional_id: number | null;
      patient_name: string;
      title: string;
      total_amount: number;
      paid_amount: number;
      status: string;
      notes: string;
      signed_at?: string;
    }>(budgetId);

  if (!existing) {
    return Response.json({ error: "Presupuesto no encontrado." }, { status: 404 });
  }

  if (body.action === "ensure_sign_token") {
    const signToken = await ensureBudgetSignToken(db, budgetId);
    return Response.json({ sign_token: signToken });
  }

  // Si viene action === "revert_payment", revertimos el cobro en caja y recalculamos paid_amount/status
  if (body.action === "revert_payment") {
    const revertAll = Boolean(body.revert_all);
    const paymentId = body.payment_id ? Number(body.payment_id) : null;

    const revertError = await db.transaction(async (tx) => {
      let newPaid = 0;

      if (revertAll) {
        await tx
          .prepare("DELETE FROM cash_movements WHERE budget_id = ? AND type = 'ingreso'")
          .run(budgetId);
        newPaid = 0;
      } else if (paymentId) {
        const paymentRow = await tx
          .prepare("SELECT id, amount FROM cash_movements WHERE id = ? AND budget_id = ? AND type = 'ingreso'")
          .get<{ id: number; amount: number }>(paymentId, budgetId);
        if (!paymentRow) {
          return "Cobro no encontrado para este presupuesto.";
        }
        await tx.prepare("DELETE FROM cash_movements WHERE id = ? AND budget_id = ?").run(paymentId, budgetId);
        newPaid = Math.max(0, Number(existing.paid_amount) - Number(paymentRow.amount));
      } else {
        const latest = await tx
          .prepare("SELECT id, amount FROM cash_movements WHERE budget_id = ? AND type = 'ingreso' ORDER BY id DESC LIMIT 1")
          .get<{ id: number; amount: number }>(budgetId);
        if (latest) {
          await tx.prepare("DELETE FROM cash_movements WHERE id = ? AND budget_id = ?").run(latest.id, budgetId);
          newPaid = Math.max(0, Number(existing.paid_amount) - Number(latest.amount));
        } else {
          newPaid = 0;
        }
      }

      const nextStatus = resolveBudgetStatusAfterPaymentRevert(
        existing.status,
        newPaid,
        Number(existing.total_amount)
      );

      await tx.prepare("UPDATE budgets SET paid_amount = ?, status = ? WHERE id = ?").run(
        newPaid,
        nextStatus,
        budgetId
      );
      return null;
    });

    if (revertError) {
      return Response.json({ error: revertError }, { status: 404 });
    }
  } else if (body.payment_amount !== undefined && Number(body.payment_amount) > 0) {
    // Si viene payment_amount, registramos el cobro en caja y actualizamos paid_amount
    const pay = Number(body.payment_amount);
    const method = String(body.payment_method ?? "Efectivo");
    const newPaid = existing.paid_amount + pay;
    const nextStatus =
      newPaid >= existing.total_amount
        ? "Finalizado"
        : existing.status === "Enviado" || existing.status === "Borrador"
          ? "En curso"
          : existing.status;

    await db.transaction(async (tx) => {
      await tx.prepare("UPDATE budgets SET paid_amount = ?, status = ? WHERE id = ?").run(
        newPaid,
        nextStatus,
        budgetId
      );

      await tx.prepare(`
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
    });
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

    await db.transaction(async (tx) => {
      await tx.prepare(`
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
            estimated_duration = ?,
            signed_at = '',
            signer_name = '',
            signer_dni = '',
            signature_data_url = '',
            signer_ip = '',
            signer_user_agent = '',
            signature_hash = ''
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

      await tx.prepare("DELETE FROM budget_items WHERE budget_id = ?").run(budgetId);
      const insertItem = tx.prepare(`
        INSERT INTO budget_items (budget_id, phase, description, tooth, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of cleanItems) {
        await insertItem.run(
          budgetId,
          it.phase,
          it.description,
          it.tooth,
          it.quantity,
          it.unit_price,
          it.subtotal
        );
      }
    });
  } else {
    await db.prepare("UPDATE budgets SET status = ?, notes = ? WHERE id = ?").run(
      String(body.status ?? existing.status),
      String(body.notes ?? existing.notes),
      budgetId
    );
  }

  const updated = await db
    .prepare(`
      SELECT b.*, p.full_name as patient_name, p.phone as patient_phone, p.dni as patient_dni,
             pr.name as professional_name
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      WHERE b.id = ?
    `)
    .get(budgetId);
  const items = await db.prepare("SELECT * FROM budget_items WHERE budget_id = ?").all(budgetId);
  const payments = await db
    .prepare(
      "SELECT id, budget_id, date, amount, payment_method FROM cash_movements WHERE budget_id = ? AND type = 'ingreso' ORDER BY id DESC"
    )
    .all(budgetId);

  if (body.action === "revert_payment" || (body.payment_amount !== undefined && Number(body.payment_amount) > 0)) {
    const session = await getAuthenticatedAdmin();
    await logAudit(
      db,
      session?.username ?? "panel",
      body.action === "revert_payment" ? "budget_payment_reverted" : "budget_payment_recorded",
      `budget=${budgetId} (${existing.title}) amount=${body.payment_amount ?? "revert"}`,
      getClientIp(req)
    );
  } else if (Array.isArray(body.items) && existing.signed_at) {
    const session = await getAuthenticatedAdmin();
    await logAudit(
      db,
      session?.username ?? "panel",
      "budget_signature_invalidated",
      `budget=${budgetId} (${existing.title}) edited after signature`,
      getClientIp(req)
    );
  }

  return Response.json({ budget: { ...updated, items, payments } });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const db = await getDb();
  const session = await getAuthenticatedAdmin();
  await db.prepare("DELETE FROM budgets WHERE id = ?").run(Number(id));
  await logAudit(db, session?.username ?? "panel", "budget_deleted", `budget=${id}`, getClientIp(req));
  return Response.json({ ok: true });
}
