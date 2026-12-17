import crypto from "node:crypto";
import type { AsyncDb } from "./db";

export function generateBudgetSignToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

export async function ensureBudgetSignToken(db: AsyncDb, budgetId: number): Promise<string> {
  const row = await db
    .prepare("SELECT sign_token FROM budgets WHERE id = ?")
    .get<{ sign_token?: string }>(budgetId);
  const current = String(row?.sign_token ?? "").trim();
  if (current) return current;
  const created = generateBudgetSignToken();
  await db.prepare("UPDATE budgets SET sign_token = ? WHERE id = ?").run(created, budgetId);
  return created;
}

export interface SignatureHashInput {
  budgetId: number;
  patientName: string;
  title: string;
  totalAmount: number;
  items: {
    phase: string;
    description: string;
    tooth: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }[];
  signerName: string;
  signerDni: string;
  signedAt: string;
  signatureDataUrl: string;
}

/** Genera huella SHA-256 canónica sobre el presupuesto exacto y la firma del paciente. */
export function computeBudgetSignatureHash(input: SignatureHashInput): string {
  const canonical = JSON.stringify({
    budgetId: input.budgetId,
    patientName: input.patientName,
    title: input.title,
    totalAmount: Number(input.totalAmount),
    items: input.items.map((it) => ({
      phase: it.phase,
      description: it.description,
      tooth: it.tooth,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      subtotal: Number(it.subtotal),
    })),
    signerName: input.signerName,
    signerDni: input.signerDni,
    signedAt: input.signedAt,
    signatureDataUrl: input.signatureDataUrl,
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}
