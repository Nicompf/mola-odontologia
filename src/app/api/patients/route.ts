import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb, isUsingTurso } from "@/lib/db";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const sourceFilter = req.nextUrl.searchParams.get("source")?.trim() ?? "";

  const counts = (await db
    .prepare(`
      SELECT
        COUNT(*) as total,
        COALESCE(SUM(CASE WHEN source = 'Web' THEN 1 ELSE 0 END), 0) as web,
        COALESCE(SUM(CASE WHEN source != 'Web' THEN 1 ELSE 0 END), 0) as panel
      FROM patients
    `)
    .get<{ total: number; web: number; panel: number }>()) ?? { total: 0, web: 0, panel: 0 };

  const clauses: string[] = [];
  const params: string[] = [];

  if (q) {
    const like = `%${q}%`;
    clauses.push("(p.full_name LIKE ? OR p.dni LIKE ? OR p.phone LIKE ?)");
    params.push(like, like, like);
  }

  if (sourceFilter === "Web") {
    clauses.push("p.source = 'Web'");
  } else if (sourceFilter === "Panel") {
    clauses.push("p.source != 'Web'");
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name, i.plan as insurance_catalog_plan,
        (SELECT COUNT(*) FROM patient_documents pd WHERE pd.patient_id = p.id) as docs_count
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      ${where}
      ORDER BY p.id DESC
    `)
    .all(...params);

  return Response.json(
    {
      patients: rows,
      counts,
      ephemeralWarning: process.env.VERCEL === "1" && !isUsingTurso(),
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const quickCreate = Boolean(body.quick_create);
  const fullName = String(body.full_name ?? "").trim();
  const phone = String(body.phone ?? "").trim();

  if (!quickCreate && (!fullName || !phone)) {
    return Response.json({ error: "Nombre y teléfono son obligatorios." }, { status: 400 });
  }

  const resolvedName = fullName || "Sin nombre";
  const createdAtParam = String(body.created_at ?? "").trim().slice(0, 10);

  const db = await getDb();
  const res = createdAtParam
    ? await db
        .prepare(`
          INSERT INTO patients (
            full_name, dni, phone, email, birth_date, insurance_id, insurance_plan, affiliate_number, allergies, notes, source, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Panel', ?)
        `)
        .run(
          resolvedName,
          String(body.dni ?? "").trim(),
          phone,
          String(body.email ?? "").trim(),
          String(body.birth_date ?? "").trim(),
          body.insurance_id ? Number(body.insurance_id) : null,
          String(body.insurance_plan ?? "").trim(),
          String(body.affiliate_number ?? "").trim(),
          String(body.allergies ?? "").trim(),
          String(body.notes ?? "").trim(),
          createdAtParam
        )
    : await db
        .prepare(`
          INSERT INTO patients (
            full_name, dni, phone, email, birth_date, insurance_id, insurance_plan, affiliate_number, allergies, notes, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Panel')
        `)
        .run(
          resolvedName,
          String(body.dni ?? "").trim(),
          phone,
          String(body.email ?? "").trim(),
          String(body.birth_date ?? "").trim(),
          body.insurance_id ? Number(body.insurance_id) : null,
          String(body.insurance_plan ?? "").trim(),
          String(body.affiliate_number ?? "").trim(),
          String(body.allergies ?? "").trim(),
          String(body.notes ?? "").trim()
        );

  const patient = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name, i.plan as insurance_catalog_plan
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      WHERE p.id = ?
    `)
    .get(Number(res.lastInsertRowid));

  return Response.json({ patient }, { status: 201 });
}
