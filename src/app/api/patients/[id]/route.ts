import { connection, NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";
import { getClientIp, logAudit } from "@/lib/security";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const patientId = Number(id);
  const db = await getDb();

  const patient = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name, i.plan as insurance_catalog_plan
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      WHERE p.id = ?
    `)
    .get(patientId);

  if (!patient) {
    return Response.json({ error: "Paciente no encontrado." }, { status: 404 });
  }

  const clinicalNotes = await db
    .prepare(
      "SELECT * FROM clinical_notes WHERE patient_id = ? ORDER BY substr(created_at, 1, 10) DESC, id DESC"
    )
    .all(patientId);
  const appointments = await db
    .prepare("SELECT * FROM appointments WHERE patient_id = ? ORDER BY date DESC, time DESC")
    .all(patientId);
  const budgets = await db
    .prepare("SELECT * FROM budgets WHERE patient_id = ? ORDER BY id DESC")
    .all(patientId);
  const documents = await db
    .prepare(
      "SELECT id, patient_id, title, file_name, mime_type, file_size, created_at FROM patient_documents WHERE patient_id = ? ORDER BY id DESC"
    )
    .all(patientId);

  return Response.json(
    { patient, clinicalNotes, appointments, budgets, documents },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const patientId = Number(id);
  const body = await req.json();
  const db = await getDb();

  if (body.kind === "odontogram") {
    const existingPatient = await db
      .prepare("SELECT id FROM patients WHERE id = ?")
      .get<{ id: number }>(patientId);
    if (!existingPatient) {
      return Response.json({ error: "Paciente no encontrado." }, { status: 404 });
    }
    const serialized =
      typeof body.odontogram === "string"
        ? body.odontogram
        : JSON.stringify(body.odontogram ?? {});
    await db
      .prepare("UPDATE patients SET odontogram_json = ? WHERE id = ?")
      .run(serialized, patientId);
    return Response.json({ ok: true, odontogram_json: serialized });
  }

  if (body.kind === "clinical_note") {
    const noteId = Number(body.note_id);
    const procedureName = String(body.procedure_name ?? "").trim();
    if (!noteId || !procedureName) {
      return Response.json(
        { error: "La prestación realizada es obligatoria." },
        { status: 400 }
      );
    }

    const existingNote = await db
      .prepare("SELECT * FROM clinical_notes WHERE id = ? AND patient_id = ?")
      .get<{ id: number; created_at: string }>(noteId, patientId);
    if (!existingNote) {
      return Response.json({ error: "Registro no encontrado." }, { status: 404 });
    }

    const nextDate =
      body.date !== undefined && String(body.date).trim()
        ? String(body.date).trim().slice(0, 10)
        : existingNote.created_at;

    await db
      .prepare(`
        UPDATE clinical_notes
        SET procedure_name = ?, procedure_code = ?, tooth = ?, surface = ?, notes = ?, created_at = ?
        WHERE id = ? AND patient_id = ?
      `)
      .run(
        procedureName,
        String(body.procedure_code ?? "").trim(),
        String(body.tooth ?? "").trim(),
        String(body.surface ?? "").trim(),
        String(body.notes ?? "").trim(),
        nextDate,
        noteId,
        patientId
      );

    const note = await db
      .prepare("SELECT * FROM clinical_notes WHERE id = ?")
      .get(noteId);
    return Response.json({ note });
  }

  if (body.kind === "clinical_note_billing") {
    const noteId = Number(body.note_id);
    if (!noteId) {
      return Response.json({ error: "Registro inválido." }, { status: 400 });
    }

    const existingNote = await db
      .prepare(
        "SELECT id, billed_date, billed, professional_name FROM clinical_notes WHERE id = ? AND patient_id = ?"
      )
      .get<{
        id: number;
        billed_date?: string;
        billed?: number;
        professional_name?: string;
      }>(noteId, patientId);
    if (!existingNote) {
      return Response.json({ error: "Registro no encontrado." }, { status: 404 });
    }

    const nextBilledDate =
      body.billed_date !== undefined
        ? String(body.billed_date ?? "").trim().slice(0, 10)
        : (existingNote.billed_date ?? "");
    const nextBilled =
      body.billed !== undefined
        ? body.billed
          ? 1
          : 0
        : existingNote.billed
          ? 1
          : 0;
    const nextProfessionalName =
      body.professional_name !== undefined
        ? String(body.professional_name ?? "").trim()
        : (existingNote.professional_name ?? "");

    await db
      .prepare(
        "UPDATE clinical_notes SET billed_date = ?, billed = ?, professional_name = ? WHERE id = ? AND patient_id = ?"
      )
      .run(nextBilledDate, nextBilled, nextProfessionalName, noteId, patientId);

    const note = await db
      .prepare("SELECT * FROM clinical_notes WHERE id = ?")
      .get(noteId);
    return Response.json({ note });
  }

  const existing = await db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get<{
      full_name: string;
      dni: string;
      phone: string;
      email: string;
      birth_date: string;
      insurance_id: number | null;
      insurance_plan: string;
      affiliate_number: string;
      allergies: string;
      notes: string;
    }>(patientId);
  if (!existing) {
    return Response.json({ error: "Paciente no encontrado." }, { status: 404 });
  }

  await db.prepare(`
    UPDATE patients SET
      full_name = ?,
      dni = ?,
      phone = ?,
      email = ?,
      birth_date = ?,
      insurance_id = ?,
      insurance_plan = ?,
      affiliate_number = ?,
      allergies = ?,
      notes = ?
    WHERE id = ?
  `).run(
    String(body.full_name ?? existing.full_name).trim(),
    String(body.dni ?? existing.dni).trim(),
    String(body.phone ?? existing.phone).trim(),
    String(body.email ?? existing.email).trim(),
    String(body.birth_date ?? existing.birth_date).trim(),
    body.insurance_id === null || body.insurance_id === ""
      ? null
      : body.insurance_id !== undefined
        ? Number(body.insurance_id)
        : existing.insurance_id,
    String(body.insurance_plan ?? existing.insurance_plan ?? "").trim(),
    String(body.affiliate_number ?? existing.affiliate_number).trim(),
    String(body.allergies ?? existing.allergies).trim(),
    String(body.notes ?? existing.notes).trim(),
    patientId
  );

  const patient = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name, i.plan as insurance_catalog_plan,
        (SELECT COUNT(*) FROM patient_documents pd WHERE pd.patient_id = p.id) as docs_count
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      WHERE p.id = ?
    `)
    .get(patientId);

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "patient_updated",
    `patient=${patientId} (${String(body.full_name ?? existing.full_name).trim()})`,
    getClientIp(req)
  );

  return Response.json({ patient });
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const patientId = Number(id);
  const body = await req.json();
  const procedureName = String(body.procedure_name ?? "").trim();

  if (!procedureName) {
    return Response.json({ error: "El procedimiento es obligatorio." }, { status: 400 });
  }

  const noteDate = String(body.date ?? "").trim().slice(0, 10) || todayISO();
  const db = await getDb();
  const res = await db
    .prepare(`
      INSERT INTO clinical_notes (patient_id, professional_name, procedure_code, tooth, surface, procedure_name, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      patientId,
      String(body.professional_name ?? "").trim(),
      String(body.procedure_code ?? "").trim(),
      String(body.tooth ?? "").trim(),
      String(body.surface ?? "").trim(),
      procedureName,
      String(body.notes ?? "").trim(),
      noteDate
    );

  const note = await db
    .prepare("SELECT * FROM clinical_notes WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return Response.json({ note }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const patientId = Number(id);
  const noteIdParam = req.nextUrl.searchParams.get("noteId");
  const db = await getDb();

  if (noteIdParam) {
    const noteId = Number(noteIdParam);
    const existingNote = await db
      .prepare("SELECT id FROM clinical_notes WHERE id = ? AND patient_id = ?")
      .get<{ id: number }>(noteId, patientId);
    if (!existingNote) {
      return Response.json({ error: "Registro no encontrado." }, { status: 404 });
    }
    await db
      .prepare("DELETE FROM clinical_notes WHERE id = ? AND patient_id = ?")
      .run(noteId, patientId);
    return Response.json({ ok: true });
  }

  const existing = await db
    .prepare("SELECT id, full_name FROM patients WHERE id = ?")
    .get<{ id: number; full_name: string }>(patientId);

  if (!existing) {
    return Response.json({ error: "Paciente no encontrado." }, { status: 404 });
  }

  await db.prepare("DELETE FROM patients WHERE id = ?").run(patientId);
  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "patient_deleted",
    `patient=${patientId} (${existing.full_name})`,
    getClientIp(req)
  );
  return Response.json({ ok: true });
}
