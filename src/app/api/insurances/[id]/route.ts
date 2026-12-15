import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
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
        presented_at: string;
        expected_payment_month: string;
      }>(itemId);

    if (!existing) {
      return Response.json({ error: "Orden no encontrada." }, { status: 404 });
    }

    const nextExpectedMonth =
      body.expected_payment_month !== undefined
        ? String(body.expected_payment_month).trim()
        : existing.expected_payment_month;

    if (body.action === "revert_payment") {
      const revertedStatus = existing.presented_at ? "Presentada" : "Pendiente";
      const expectedDesc = `${existing.insurance_name} - ${existing.patient_name} (${existing.procedure_name})`;

      await db.transaction(async (tx) => {
        const deletedDirect = await tx
          .prepare("DELETE FROM cash_movements WHERE claim_id = ? AND type = 'ingreso'")
          .run(itemId);

        if (deletedDirect.changes === 0) {
          const fallbackMov = await tx
            .prepare(`
              SELECT id FROM cash_movements
              WHERE type = 'ingreso'
                AND category = 'Liquidación Obra Social'
                AND insurance_id = ?
                AND description = ?
                AND amount = ?
              ORDER BY id DESC LIMIT 1
            `)
            .get<{ id: number }>(existing.insurance_id, expectedDesc, existing.amount);
          if (fallbackMov) {
            await tx.prepare("DELETE FROM cash_movements WHERE id = ?").run(fallbackMov.id);
          }
        }

        await tx
          .prepare("UPDATE insurance_claims SET status = ?, collected_at = '' WHERE id = ?")
          .run(revertedStatus, itemId);
      });

      const session = await getAuthenticatedAdmin();
      await logAudit(
        db,
        session?.username ?? "panel",
        "insurance_claim_payment_reverted",
        `claim=${itemId} (${expectedDesc}) $${existing.amount}`,
        getClientIp(req)
      );
    } else if (body.expected_payment_month !== undefined && body.status === undefined) {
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

      await db.transaction(async (tx) => {
        if (nextStatus === "Presentada") {
          await tx
            .prepare(
              "UPDATE insurance_claims SET status = ?, observation_reason = '', presented_at = ?, expected_payment_month = ? WHERE id = ?"
            )
            .run(nextStatus, today, nextExpectedMonth, itemId);
        } else if (nextStatus === "Observada") {
          await tx
            .prepare(
              "UPDATE insurance_claims SET status = ?, observation_reason = ?, expected_payment_month = ? WHERE id = ?"
            )
            .run(nextStatus, obsReason ?? "Observada por auditoría", nextExpectedMonth, itemId);
        } else if (nextStatus === "Cobrada") {
          await tx
            .prepare(
              "UPDATE insurance_claims SET status = ?, collected_at = ?, expected_payment_month = ? WHERE id = ?"
            )
            .run(nextStatus, today, nextExpectedMonth, itemId);
        } else {
          await tx
            .prepare("UPDATE insurance_claims SET status = ?, expected_payment_month = ? WHERE id = ?")
            .run(nextStatus, nextExpectedMonth, itemId);
        }

        // Si pasa a Cobrada y se pidió registrar en caja, vinculamos claim_id
        if (nextStatus === "Cobrada" && existing.status !== "Cobrada" && body.register_cash) {
          await tx
            .prepare(`
              INSERT INTO cash_movements (date, type, category, description, amount, payment_method, patient_id, claim_id, insurance_id)
              VALUES (?, 'ingreso', 'Liquidación Obra Social', ?, ?, 'Transferencia', ?, ?, ?)
            `)
            .run(
              today,
              `${existing.insurance_name} - ${existing.patient_name} (${existing.procedure_name})`,
              existing.amount,
              existing.patient_id,
              itemId,
              existing.insurance_id
            );
        }
      });

      if (nextStatus === "Cobrada" && existing.status !== "Cobrada" && body.register_cash) {
        const session = await getAuthenticatedAdmin();
        await logAudit(
          db,
          session?.username ?? "panel",
          "insurance_claim_collected",
          `claim=${itemId} (${existing.insurance_name} - ${existing.patient_name}) $${existing.amount}`,
          getClientIp(req)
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

  const existingInsurance = await db
    .prepare("SELECT * FROM insurances WHERE id = ?")
    .get<{
      id: number;
      name: string;
      plan: string;
      coverage_note: string;
      active: number;
    }>(itemId);

  if (!existingInsurance) {
    return Response.json({ error: "Obra social no encontrada." }, { status: 404 });
  }

  const nextName =
    body.name !== undefined ? String(body.name).trim() : existingInsurance.name;
  if (!nextName) {
    return Response.json(
      { error: "El nombre de la obra social es obligatorio." },
      { status: 400 }
    );
  }
  const nextPlan =
    body.plan !== undefined ? String(body.plan).trim() : existingInsurance.plan;
  const nextCoverageNote =
    body.coverage_note !== undefined
      ? String(body.coverage_note).trim()
      : existingInsurance.coverage_note;
  const nextActive =
    body.active !== undefined ? (body.active ? 1 : 0) : existingInsurance.active;

  await db
    .prepare("UPDATE insurances SET name = ?, plan = ?, coverage_note = ?, active = ? WHERE id = ?")
    .run(nextName, nextPlan, nextCoverageNote, nextActive, itemId);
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
