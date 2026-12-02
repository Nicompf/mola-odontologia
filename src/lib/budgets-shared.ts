export interface BudgetPaymentRecord {
  id: number;
  budget_id: number;
  date: string;
  amount: number;
  payment_method: string;
}

export function resolveBudgetStatusAfterPaymentRevert(
  currentStatus: string,
  newPaid: number,
  totalAmount: number
): string {
  if (newPaid >= totalAmount && totalAmount > 0) return "Finalizado";
  if (newPaid > 0) return "En curso";
  if (currentStatus === "Finalizado" || currentStatus === "En curso") {
    return "Enviado";
  }
  return currentStatus;
}

export interface BudgetItemInput {
  phase?: string;
  description: string;
  tooth?: string;
  quantity?: number;
  unit_price: number;
}

export interface SanitizedBudgetItem {
  phase: string;
  description: string;
  tooth: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export function sanitizeBudgetItems(itemsInput: unknown): SanitizedBudgetItem[] {
  if (!Array.isArray(itemsInput)) return [];
  return (itemsInput as BudgetItemInput[])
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
}

export function parseBudgetOptions(body: Record<string, unknown>) {
  return {
    discount: Math.max(0, Number(body.discount_amount ?? 0)),
    validityDays: Math.max(1, Number(body.validity_days ?? 20) || 20),
    cashDiscountPercent: Math.max(0, Math.min(100, Number(body.cash_discount_percent ?? 10))),
    cashPaymentNote: String(
      body.cash_payment_note ??
        "Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar."
    ).trim(),
    creditInstallments: Math.max(0, Number(body.credit_installments ?? 3)),
    perProcedureNote: String(
      body.per_procedure_note ??
        "Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad."
    ).trim(),
    estimatedDuration: String(body.estimated_duration ?? "40-60 días").trim(),
  };
}
