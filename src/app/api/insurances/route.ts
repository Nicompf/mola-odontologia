import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET() {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();

  const insurances = await db.prepare("SELECT * FROM insurances ORDER BY id ASC").all();
  const claims = await db
    .prepare(`
      SELECT ic.*, i.name as insurance_name
      FROM insurance_claims ic
      JOIN insurances i ON i.id = ic.insurance_id
      ORDER BY ic.id DESC
    `)
    .all();

  return Response.json({ insurances, claims }, { headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const db = await getDb();

  if (body.kind === "claim") {
    const insuranceId = Number(body.insurance_id);
    const patientName = String(body.patient_name ?? "").trim();
    const procedureName = String(body.procedure_name ?? "").trim();
    const amount = Number(body.amount ?? 0);

    if (!insuranceId || !patientName || !procedureName || amount <= 0) {
      return Response.json(
        { error: "Completá obra social, paciente, prestación e importe." },
        { status: 400 }
      );
    }

    const res = await db
      .prepare(`
        INSERT INTO insurance_claims (
          insurance_id, patient_id, patient_name, procedure_code, procedure_name, amount, status, period, expected_payment_month, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        insuranceId,
        body.patient_id ? Number(body.patient_id) : null,
        patientName,
        String(body.procedure_code ?? "").trim(),
        procedureName,
        amount,
        String(body.status ?? "Pendiente"),
        String(body.period ?? todayISO().slice(0, 7)),
        String(body.expected_payment_month ?? "").trim(),
        String(body.notes ?? "").trim()
      );

    const claim = await db
      .prepare(`
        SELECT ic.*, i.name as insurance_name
        FROM insurance_claims ic
        JOIN insurances i ON i.id = ic.insurance_id
        WHERE ic.id = ?
      `)
      .get(Number(res.lastInsertRowid));

    return Response.json({ claim }, { status: 201 });
  }

  const name = String(body.name ?? "").trim();
  if (!name) {
    return Response.json({ error: "El nombre de la obra social es obligatorio." }, { status: 400 });
  }

  const res = await db
    .prepare(`
      INSERT INTO insurances (name, plan, coverage_note, copay_percent, billing_day, active)
      VALUES (?, ?, ?, ?, ?, 1)
    `)
    .run(
      name,
      String(body.plan ?? "").trim(),
      String(body.coverage_note ?? "").trim(),
      Number(body.copay_percent ?? 0),
      Number(body.billing_day ?? 10)
    );

  const insurance = await db
    .prepare("SELECT * FROM insurances WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return Response.json({ insurance }, { status: 201 });
}
