import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

interface AppointmentRow {
  id: number;
  patient_id: number | null;
  patient_name: string;
  patient_phone: string;
  professional_id: number | null;
  professional_name: string;
  date: string;
  time: string;
  duration_min: number;
  treatment: string;
  insurance_name: string;
  affiliate_number: string;
  status: string;
  source: string;
  notes: string;
  reminder_sent_at: string;
}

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
    .get<AppointmentRow>(apptId);
  if (!existing) {
    return Response.json({ error: "Turno no encontrado." }, { status: 404 });
  }

  const nextName =
    body.patient_name !== undefined ? String(body.patient_name).trim() : existing.patient_name;
  const nextPhone =
    body.patient_phone !== undefined ? String(body.patient_phone).trim() : existing.patient_phone;
  const nextDate = body.date !== undefined ? String(body.date).trim() : existing.date;
  const nextTime = body.time !== undefined ? String(body.time).trim() : existing.time;
  const nextTreatment =
    body.treatment !== undefined ? String(body.treatment).trim() : existing.treatment;

  if (!nextName || !nextPhone || !nextDate || !nextTime || !nextTreatment) {
    return Response.json(
      { error: "Completá nombre, teléfono, fecha, horario y motivo del turno." },
      { status: 400 }
    );
  }

  const nextPatientId =
    body.patient_id !== undefined
      ? body.patient_id
        ? Number(body.patient_id)
        : null
      : existing.patient_id;
  const nextProfessionalId =
    body.professional_id !== undefined
      ? body.professional_id
        ? Number(body.professional_id)
        : null
      : existing.professional_id;
  const nextProfessionalName =
    body.professional_name !== undefined
      ? String(body.professional_name).trim()
      : existing.professional_name;
  const nextInsuranceName =
    body.insurance_name !== undefined
      ? String(body.insurance_name).trim() || "Particular"
      : existing.insurance_name;
  const nextAffiliateNumber =
    body.affiliate_number !== undefined
      ? String(body.affiliate_number).trim()
      : existing.affiliate_number;

  await db.prepare(`
    UPDATE appointments SET
      patient_id = ?,
      patient_name = ?,
      patient_phone = ?,
      professional_id = ?,
      professional_name = ?,
      status = ?,
      date = ?,
      time = ?,
      treatment = ?,
      insurance_name = ?,
      affiliate_number = ?,
      notes = ?,
      reminder_sent_at = ?
    WHERE id = ?
  `).run(
    nextPatientId,
    nextName,
    nextPhone,
    nextProfessionalId,
    nextProfessionalName,
    String(body.status ?? existing.status),
    nextDate,
    nextTime,
    nextTreatment,
    nextInsuranceName,
    nextAffiliateNumber,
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
