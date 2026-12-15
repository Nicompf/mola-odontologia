import { connection, NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { checkRateLimit, getClientIp, incrementRateLimit } from "@/lib/security";

const PUBLIC_APPT_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_APPT_MAX = 8;

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();
  const date = req.nextUrl.searchParams.get("date")?.trim();
  const status = req.nextUrl.searchParams.get("status")?.trim();

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (date) {
    clauses.push("date = ?");
    params.push(date);
  }
  if (status && status !== "Todos") {
    clauses.push("status = ?");
    params.push(status);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const appointments = await db
    .prepare(`SELECT * FROM appointments ${where} ORDER BY date ASC, time ASC`)
    .all(...params);

  return Response.json({ appointments });
}

export async function POST(req: NextRequest) {
  const session = await getAuthenticatedAdmin();
  const body = await req.json();
  const patientName = String(body.patient_name ?? "").trim();
  const patientPhone = String(body.patient_phone ?? "").trim();
  const date = String(body.date ?? "").trim();
  const time = String(body.time ?? "").trim();
  const treatment = String(body.treatment ?? "").trim();

  if (!patientName || !patientPhone || !date || !time || !treatment) {
    return Response.json(
      { error: "Completá nombre, teléfono, fecha, horario y motivo del turno." },
      { status: 400 }
    );
  }

  const dni = String(body.dni ?? "").trim();
  const effectiveSource = session ? String(body.source ?? "Panel") : "Web";

  if (effectiveSource === "Web" && !dni) {
    return Response.json({ error: "El DNI es obligatorio." }, { status: 400 });
  }

  const coverageType = String(body.coverage_type ?? "").trim();
  const insurancePlan = String(body.insurance_plan ?? "").trim();
  const affiliateNumber =
    coverageType === "Particular" ? "" : String(body.affiliate_number ?? "").trim();

  if (coverageType === "Con Obra Social" && (!insurancePlan || !affiliateNumber)) {
    return Response.json(
      { error: "Completá el plan de Obra Social y tu número de afiliado." },
      { status: 400 }
    );
  }

  const db = await getDb();
  if (!session) {
    const ip = getClientIp(req);
    const key = `appt:${ip}`;
    const limit = await checkRateLimit(db, key, PUBLIC_APPT_MAX);
    if (!limit.allowed) {
      return Response.json(
        { error: "Alcanzaste el límite temporal de solicitudes online. Intentá en unos minutos o escribinos por WhatsApp." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }
    await incrementRateLimit(db, key, PUBLIC_APPT_WINDOW_MS);
  }
  let patientId = session && body.patient_id ? Number(body.patient_id) : null;
  const insuranceName =
    coverageType === "Particular"
      ? "Particular"
      : coverageType === "Con Obra Social"
        ? insurancePlan
        : String(body.insurance_name ?? "Particular").trim() || "Particular";
  const effectiveStatus = session ? String(body.status ?? "Pendiente") : "Pendiente";

  // Si viene de la web o sin patient_id, buscamos por teléfono o creamos el paciente automáticamente
  if (!patientId) {
    const cleanDigits = patientPhone.replace(/\D/g, "");
    const existing = cleanDigits
      ? await db
          .prepare("SELECT id FROM patients WHERE REPLACE(REPLACE(phone, '-', ''), ' ', '') LIKE ?")
          .get<{ id: number }>(`%${cleanDigits.slice(-8)}%`)
      : undefined;

    if (existing) {
      patientId = existing.id;
      if (dni) {
        await db.prepare("UPDATE patients SET dni = ? WHERE id = ? AND dni = ''").run(dni, existing.id);
      }
      if (affiliateNumber) {
        await db
          .prepare("UPDATE patients SET affiliate_number = ? WHERE id = ? AND affiliate_number = ''")
          .run(affiliateNumber, existing.id);
      }
    } else {
      const allIns = await db
        .prepare("SELECT id, name FROM insurances WHERE active = 1")
        .all<{ id: number; name: string }>();
      const lowerName = insuranceName.toLowerCase();
      const ins = allIns.find(
        (item) =>
          lowerName.includes(item.name.toLowerCase()) ||
          item.name.toLowerCase().includes(lowerName)
      );
      const inserted = await db
        .prepare(
          "INSERT INTO patients (full_name, dni, phone, insurance_id, insurance_plan, affiliate_number, notes, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          patientName,
          dni,
          patientPhone,
          ins?.id ?? null,
          coverageType === "Con Obra Social" ? insurancePlan : "",
          affiliateNumber,
          effectiveSource === "Web" ? "Registrado desde turno online" : "",
          effectiveSource === "Web" ? "Web" : "Panel"
        );
      patientId = Number(inserted.lastInsertRowid);
    }
  }

  let professionalId = body.professional_id ? Number(body.professional_id) : null;
  let professionalName = String(body.professional_name ?? "").trim();
  if (professionalId && !professionalName) {
    const prof = await db
      .prepare("SELECT name FROM professionals WHERE id = ?")
      .get<{ name: string }>(professionalId);
    professionalName = prof?.name ?? "";
  } else if (!professionalId && !professionalName) {
    const firstProf = await db
      .prepare("SELECT id, name FROM professionals WHERE active = 1 ORDER BY id ASC LIMIT 1")
      .get<{ id: number; name: string }>();
    if (firstProf) {
      professionalId = firstProf.id;
      professionalName = firstProf.name;
    }
  }

  const res = await db
    .prepare(`
      INSERT INTO appointments (
        patient_id, patient_name, patient_phone, professional_id, professional_name,
        date, time, duration_min, treatment, insurance_name, affiliate_number, status, source, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      patientId,
      patientName,
      patientPhone,
      professionalId,
      professionalName,
      date,
      time,
      Number(body.duration_min ?? 30),
      treatment,
      insuranceName,
      affiliateNumber,
      effectiveStatus,
      effectiveSource,
      String(body.notes ?? "").trim()
    );

  const appointment = await db
    .prepare("SELECT * FROM appointments WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return Response.json({ appointment }, { status: 201 });
}
