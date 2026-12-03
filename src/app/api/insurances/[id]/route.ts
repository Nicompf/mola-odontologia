import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const itemId = Number(id);
  const body = await req.json();
  const db = await getDb();

  if (body.kind === "claim") {
    const existing = await db
      .prepare(`
        SELECT ic.*, i.name as insurance_name
        FROM insurance_claims ic
        JOIN insurances i ON i.id = ic.insurance_id
        WHERE ic.id = ?
      `)
      .get<{
        id: number;
        insurance_id: number;
        insurance_name: string;
        patient_id: number | null;
        patient_name: string;
        procedure_name: string;
        amount: number;
        status: string;
        expected_payment_month: string;
      }>(itemId);

    if (!existing) {
      return Response.json({ error: "Orden no encontrada." }, { status: 404 });
    }

    const nextExpectedMonth =
      body.expected_payment_month !== undefined
        ? String(body.expected_payment_month).trim()
        : existing.expected_payment_month;

    if (body.expected_payment_month !== undefined && body.status === undefined) {
      await db
        .prepare("UPDATE insurance_claims SET expected_payment_month = ? WHERE id = ?")
        .run(nextExpectedMonth, itemId);
    } else {
      const nextStatus = String(body.status ?? existing.status);
      const today = todayISO();
      const obsReason =
        nextStatus === "Observada"
          ? String(body.observation_reason ?? "").trim()
          : nextStatus === "Presentada"
            ? ""
            : undefined;

      if (nextStatus === "Presentada") {
        await db
          .prepare(
            "UPDATE insurance_claims SET status = ?, observation_reason = '', presented_at = ?, expected_payment_month = ? WHERE id = ?"
          )
          .run(nextStatus, today, nextExpectedMonth, itemId);
      } else if (nextStatus === "Observada") {
        await db
          .prepare("UPDATE insurance_claims SET status = ?, observation_reason = ?, expected_payment_month = ? WHERE id = ?")
          .run(nextStatus, obsReason ?? "Observada por auditoría", nextExpectedMonth, itemId);
      } else if (nextStatus === "Cobrada") {
        await db
          .prepare("UPDATE insurance_claims SET status = ?, collected_at = ?, expected_payment_month = ? WHERE id = ?")
          .run(nextStatus, today, nextExpectedMonth, itemId);
      } else {
        await db
          .prepare("UPDATE insurance_claims SET status = ?, expected_payment_month = ? WHERE id = ?")
          .run(nextStatus, nextExpectedMonth, itemId);
      }

      // Si pasa a Cobrada y se pidió registrar en caja
      if (nextStatus === "Cobrada" && existing.status !== "Cobrada" && body.register_cash) {
        await db
          .prepare(`
            INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, insurance_id)
            VALUES (?, 'ingreso', 'Liquidación Obra Social', ?, ?, 'Transferencia', ?, ?)
          `)
          .run(
            todayISO(),
            `${existing.insurance_name} - ${existing.patient_name} (${existing.procedure_name})`,
            existing.amount,
            existing.patient_id,
            existing.insurance_id
          );
      }
    }

    const claim = await db
      .prepare(`
        SELECT ic.*, i.name as insurance_name
        FROM insurance_claims ic
        JOIN insurances i ON i.id = ic.insurance_id
        WHERE ic.id = ?
      `)
      .get(itemId);

    return Response.json({ claim });
  }

  await db.prepare("UPDATE insurances SET active = ? WHERE id = ?").run(
    body.active ? 1 : 0,
    itemId
  );
  const insurance = await db.prepare("SELECT * FROM insurances WHERE id = ?").get(itemId);
  return Response.json({ insurance });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const kind = req.nextUrl.searchParams.get("kind");
  const db = await getDb();
  if (kind === "claim") {
    await db.prepare("DELETE FROM insurance_claims WHERE id = ?").run(Number(id));
  } else {
    await db.prepare("DELETE FROM insurances WHERE id = ?").run(Number(id));
  }
  return Response.json({ ok: true });
}
