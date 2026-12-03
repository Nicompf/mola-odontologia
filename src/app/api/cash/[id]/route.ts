import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { resolveBudgetStatusAfterPaymentRevert } from "@/lib/budgets-shared";
import { getDb } from "@/lib/db";
import { getClientIp, logAudit } from "@/lib/security";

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
  let auditSummary = `id=${movementId}`;

  await db.transaction(async (tx) => {
    const movement = await tx
      .prepare(
        "SELECT id, type, category, description, amount, patient_id, budget_id, charge_id FROM cash_movements WHERE id = ?"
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
    }
  });

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    revertedReceivable ? "cash_payment_reverted" : "cash_movement_deleted",
    auditSummary,
    getClientIp(req)
  );

  return Response.json({ ok: true, revertedReceivable });
}
