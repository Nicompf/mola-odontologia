import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (q) {
    const like = `%${q}%`;
    const rows = await db
      .prepare(`
        SELECT p.*, i.name as insurance_name
        FROM patients p
        LEFT JOIN insurances i ON i.id = p.insurance_id
        WHERE p.full_name LIKE ? OR p.dni LIKE ? OR p.phone LIKE ?
        ORDER BY p.id DESC
      `)
      .all(like, like, like);
    return Response.json({ patients: rows });
  }

  const rows = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      ORDER BY p.id DESC
    `)
    .all();

  return Response.json({ patients: rows });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const fullName = String(body.full_name ?? "").trim();
  const phone = String(body.phone ?? "").trim();

  if (!fullName || !phone) {
    return Response.json({ error: "Nombre y teléfono son obligatorios." }, { status: 400 });
  }

  const db = await getDb();
  const res = await db
    .prepare(`
      INSERT INTO patients (
        full_name, dni, phone, email, birth_date, insurance_id, affiliate_number, allergies, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      fullName,
      String(body.dni ?? "").trim(),
      phone,
      String(body.email ?? "").trim(),
      String(body.birth_date ?? "").trim(),
      body.insurance_id ? Number(body.insurance_id) : null,
      String(body.affiliate_number ?? "").trim(),
      String(body.allergies ?? "").trim(),
      String(body.notes ?? "").trim()
    );

  const patient = await db
    .prepare(`
      SELECT p.*, i.name as insurance_name
      FROM patients p
      LEFT JOIN insurances i ON i.id = p.insurance_id
      WHERE p.id = ?
    `)
    .get(Number(res.lastInsertRowid));

  return Response.json({ patient }, { status: 201 });
}
