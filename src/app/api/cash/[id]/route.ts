import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { resolveBudgetStatusAfterPaymentRevert } from "@/lib/budgets-shared";
import { getDb } from "@/lib/db";

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const movementId = Number(id);
  const db = await getDb();

  await db.transaction(async (tx) => {
    const movement = await tx
      .prepare("SELECT id, type, amount, budget_id FROM cash_movements WHERE id = ?")
      .get<{ id: number; type: string; amount: number; budget_id: number | null }>(movementId);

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
      }
    }
  });

  return Response.json({ ok: true });
}
