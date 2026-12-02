import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const apptId = Number(id);
  const body = await req.json();
  const db = await getDb();

  const existing = await db
    .prepare("SELECT * FROM appointments WHERE id = ?")
    .get<Record<string, string>>(apptId);
  if (!existing) {
    return Response.json({ error: "Turno no encontrado." }, { status: 404 });
  }

  await db.prepare(`
    UPDATE appointments SET
      status = ?,
      date = ?,
      time = ?,
      treatment = ?,
      notes = ?,
      reminder_sent_at = ?
    WHERE id = ?
  `).run(
    String(body.status ?? existing.status),
    String(body.date ?? existing.date),
    String(body.time ?? existing.time),
    String(body.treatment ?? existing.treatment),
    String(body.notes ?? existing.notes),
    String(body.reminder_sent_at ?? existing.reminder_sent_at),
    apptId
  );

  const appointment = await db.prepare("SELECT * FROM appointments WHERE id = ?").get(apptId);
  return Response.json({ appointment });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const db = await getDb();
  await db.prepare("DELETE FROM appointments WHERE id = ?").run(Number(id));
  return Response.json({ ok: true });
}
