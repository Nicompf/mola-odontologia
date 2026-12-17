import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { resolveBudgetStatusAfterPaymentRevert } from "@/lib/budgets-shared";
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
  const movementId = Number(id);
  const body = await req.json();
  const db = await getDb();

  const existing = await db
    .prepare("SELECT * FROM cash_movements WHERE id = ?")
    .get<{
      id: number;
      date: string;
      type: "ingreso" | "egreso";
      category: string;
      description: string;
      amount: number;
      payment_method: string;
      patient_id: number | null;
      budget_id: number | null;
      charge_id: number | null;
      claim_id: number | null;
      insurance_id: number | null;
      professional_id: number | null;
      affiliate_name: string;
    }>(movementId);

  if (!existing) {
    return Response.json({ error: "Movimiento no encontrado." }, { status: 404 });
  }

  const nextType: "ingreso" | "egreso" =
    body.type === "egreso" ? "egreso" : body.type === "ingreso" ? "ingreso" : existing.type;
  const nextDate = String(body.date ?? existing.date).trim().slice(0, 10) || todayISO();
  const nextCategory = String(body.category ?? existing.category).trim();
  const nextDescription = String(body.description ?? existing.description).trim();
  const nextAmount = Number(body.amount ?? existing.amount);
  const nextMethod = String(body.payment_method ?? existing.payment_method).trim() || "Efectivo";
  const nextPatientId =
    body.patient_id === null || body.patient_id === ""
      ? null
      : body.patient_id !== undefined
        ? Number(body.patient_id)
        : existing.patient_id;
  const nextProfId =
    body.professional_id === null || body.professional_id === ""
      ? null
      : body.professional_id !== undefined
        ? Number(body.professional_id)
        : existing.professional_id;
  const nextInsuranceId =
    body.insurance_id === null || body.insurance_id === ""
      ? null
      : body.insurance_id !== undefined
        ? Number(body.insurance_id)
        : existing.insurance_id;
  const nextAffiliateName =
    body.affiliate_name !== undefined
      ? String(body.affiliate_name ?? "").trim()
      : (existing.affiliate_name ?? "");

  if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
    return Response.json(
      { error: "Ingresá un monto mayor a 0." },
      { status: 400 }
    );
  }

  const deltaAmount = nextAmount - Number(existing.amount);

  await db.transaction(async (tx) => {
    await tx
      .prepare(`
        UPDATE cash_movements
        SET date = ?, type = ?, category = ?, description = ?, amount = ?,
            payment_method = ?, patient_id = ?, professional_id = ?,
            insurance_id = ?, affiliate_name = ?
        WHERE id = ?
      `)
      .run(
        nextDate,
        nextType,
        nextCategory,
        nextDescription,
        nextAmount,
        nextMethod,
        nextPatientId,
        nextProfId,
        nextInsuranceId,
        nextAffiliateName,
        movementId
      );

    if (deltaAmount !== 0 && existing.type === "ingreso" && nextType === "ingreso") {
      if (existing.budget_id) {
        const budget = await tx
          .prepare("SELECT id, paid_amount, total_amount, status FROM budgets WHERE id = ?")
          .get<{ id: number; paid_amount: number; total_amount: number; status: string }>(
            existing.budget_id
          );
        if (budget) {
          const newPaid = Math.max(0, Number(budget.paid_amount) + deltaAmount);
          const nextStatus = resolveBudgetStatusAfterPaymentRevert(
            budget.status,
            newPaid,
            Number(budget.total_amount)
          );
          await tx
            .prepare("UPDATE budgets SET paid_amount = ?, status = ? WHERE id = ?")
            .run(newPaid, nextStatus, budget.id);
        }
      } else if (existing.charge_id) {
        const charge = await tx
          .prepare("SELECT id, paid_amount FROM patient_charges WHERE id = ?")
          .get<{ id: number; paid_amount: number }>(existing.charge_id);
        if (charge) {
          const newPaid = Math.max(0, Number(charge.paid_amount) + deltaAmount);
          await tx
            .prepare("UPDATE patient_charges SET paid_amount = ? WHERE id = ?")
            .run(newPaid, charge.id);
        }
      }
    }
  });

  const movement = await db
    .prepare(`
      SELECT c.*, p.full_name as patient_name, i.name as insurance_name, pr.name as professional_name
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      LEFT JOIN insurances i ON i.id = c.insurance_id
      LEFT JOIN professionals pr ON pr.id = c.professional_id
      WHERE c.id = ?
    `)
    .get(movementId);

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "cash_movement_updated",
    `id=${movementId} ${nextDate} ${nextType} ${nextCategory} $${nextAmount} (${nextDescription})`,
    getClientIp(req)
  );

  return Response.json({ movement });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const movementId = Number(id);
  const db = await getDb();

  let revertedReceivable = false;
  let revertedClaim = false;
  let auditSummary = `id=${movementId}`;

  await db.transaction(async (tx) => {
    const movement = await tx
      .prepare(
        "SELECT id, type, category, description, amount, patient_id, budget_id, charge_id, claim_id, insurance_id FROM cash_movements WHERE id = ?"
      )
      .get<{
        id: number;
        type: string;
        category: string;
        description: string;
        amount: number;
        patient_id: number | null;
        budget_id: number | null;
        charge_id: number | null;
        claim_id: number | null;
        insurance_id: number | null;
      }>(movementId);

    if (movement) {
      auditSummary = `id=${movement.id} ${movement.type} ${movement.category} $${movement.amount} (${movement.description})`;
    }

    await tx.prepare("DELETE FROM cash_movements WHERE id = ?").run(movementId);

    if (movement?.budget_id && movement.type === "ingreso") {
      const budget = await tx
        .prepare("SELECT id, paid_amount, total_amount, status FROM budgets WHERE id = ?")
        .get<{ id: number; paid_amount: number; total_amount: number; status: string }>(
          movement.budget_id
        );
      if (budget) {
        const newPaid = Math.max(0, Number(budget.paid_amount) - Number(movement.amount));
        const nextStatus = resolveBudgetStatusAfterPaymentRevert(
          budget.status,
          newPaid,
          Number(budget.total_amount)
        );
        await tx
          .prepare("UPDATE budgets SET paid_amount = ?, status = ? WHERE id = ?")
          .run(newPaid, nextStatus, budget.id);
        revertedReceivable = true;
      }
    } else if (movement?.charge_id && movement.type === "ingreso") {
      const charge = await tx
        .prepare("SELECT id, paid_amount FROM patient_charges WHERE id = ?")
        .get<{ id: number; paid_amount: number }>(movement.charge_id);
      if (charge) {
        const newPaid = Math.max(0, Number(charge.paid_amount) - Number(movement.amount));
        await tx
          .prepare("UPDATE patient_charges SET paid_amount = ? WHERE id = ?")
          .run(newPaid, charge.id);
        revertedReceivable = true;
      }
    } else if (
      movement &&
      movement.type === "ingreso" &&
      movement.category === "Cobro cuenta corriente" &&
      movement.patient_id
    ) {
      // Fallback para cobros de cuenta corriente previos a charge_id
      const charges = await tx
        .prepare("SELECT id, description, paid_amount FROM patient_charges WHERE patient_id = ? AND paid_amount > 0 ORDER BY id DESC")
        .all<{ id: number; description: string; paid_amount: number }>(movement.patient_id);
      const matched = charges.find((c) => movement.description.startsWith(c.description)) ?? charges[0];
      if (matched) {
        const newPaid = Math.max(0, Number(matched.paid_amount) - Number(movement.amount));
        await tx
          .prepare("UPDATE patient_charges SET paid_amount = ? WHERE id = ?")
          .run(newPaid, matched.id);
        revertedReceivable = true;
      }
    } else if (movement?.claim_id && movement.type === "ingreso") {
      const claim = await tx
        .prepare("SELECT id, presented_at FROM insurance_claims WHERE id = ? AND status = 'Cobrada'")
        .get<{ id: number; presented_at: string }>(movement.claim_id);
      if (claim) {
        const nextStatus = claim.presented_at ? "Presentada" : "Pendiente";
        await tx
          .prepare("UPDATE insurance_claims SET status = ?, collected_at = '' WHERE id = ?")
          .run(nextStatus, claim.id);
        revertedClaim = true;
      }
    } else if (
      movement &&
      movement.type === "ingreso" &&
      movement.category === "Liquidación Obra Social" &&
      movement.insurance_id
    ) {
      // Fallback para cobros de Obra Social previos a claim_id
      const claims = await tx
        .prepare(
          "SELECT id, patient_name, procedure_name, amount, presented_at FROM insurance_claims WHERE insurance_id = ? AND status = 'Cobrada' ORDER BY id DESC"
        )
        .all<{
          id: number;
          patient_name: string;
          procedure_name: string;
          amount: number;
          presented_at: string;
        }>(movement.insurance_id);
      const matched =
        claims.find(
          (c) =>
            Number(c.amount) === Number(movement.amount) &&
            movement.description.includes(c.patient_name)
        ) ?? claims.find((c) => Number(c.amount) === Number(movement.amount));
      if (matched) {
        const nextStatus = matched.presented_at ? "Presentada" : "Pendiente";
        await tx
          .prepare("UPDATE insurance_claims SET status = ?, collected_at = '' WHERE id = ?")
          .run(nextStatus, matched.id);
        revertedClaim = true;
      }
    }
  });

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    revertedReceivable || revertedClaim ? "cash_payment_reverted" : "cash_movement_deleted",
    auditSummary,
    getClientIp(req)
  );

  return Response.json({ ok: true, revertedReceivable, revertedClaim });
}
