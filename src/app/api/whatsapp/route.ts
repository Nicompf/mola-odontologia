import { connection, NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

export async function GET() {
  await connection();
  const authError = await requireApiAuth();
  if (authError) return authError;
  const db = await getDb();

  const settings = await db.prepare("SELECT * FROM settings WHERE id = 1").get();
  const templates = await db.prepare("SELECT * FROM whatsapp_templates ORDER BY id ASC").all();
  const logs = await db.prepare("SELECT * FROM whatsapp_logs ORDER BY id DESC LIMIT 40").all();
  const upcomingAppointments = await db
    .prepare(`
      SELECT * FROM appointments
      WHERE status IN ('Pendiente', 'Confirmado')
      ORDER BY date ASC, time ASC
      LIMIT 30
    `)
    .all();

  return Response.json({ settings, templates, logs, upcomingAppointments });
}

export async function PUT(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const db = await getDb();

  if (body.kind === "template") {
    const id = Number(body.id);
    await db.prepare("UPDATE whatsapp_templates SET name = ?, message = ? WHERE id = ?").run(
      String(body.name ?? "").trim(),
      String(body.message ?? "").trim(),
      id
    );
    const template = await db.prepare("SELECT * FROM whatsapp_templates WHERE id = ?").get(id);
    return Response.json({ template });
  }

  const current = (await db.prepare("SELECT * FROM settings WHERE id = 1").get<Record<string, string>>()) ?? {};
  await db.prepare(`
    UPDATE settings SET
      clinic_name = ?,
      tagline = ?,
      phone_whatsapp = ?,
      email = ?,
      address = ?,
      city = ?,
      hours_weekdays = ?,
      hours_saturday = ?,
      instagram_url = ?,
      facebook_url = ?,
      tiktok_url = ?,
      maps_url = ?,
      hero_title = ?,
      hero_subtitle = ?
    WHERE id = 1
  `).run(
    String(body.clinic_name ?? current.clinic_name).trim(),
    String(body.tagline ?? current.tagline).trim(),
    String(body.phone_whatsapp ?? current.phone_whatsapp).trim(),
    String(body.email ?? current.email).trim(),
    String(body.address ?? current.address).trim(),
    String(body.city ?? current.city).trim(),
    String(body.hours_weekdays ?? current.hours_weekdays).trim(),
    String(body.hours_saturday ?? current.hours_saturday).trim(),
    String(body.instagram_url ?? current.instagram_url).trim(),
    String(body.facebook_url ?? current.facebook_url).trim(),
    String(body.tiktok_url ?? current.tiktok_url).trim(),
    String(body.maps_url ?? current.maps_url).trim(),
    String(body.hero_title ?? current.hero_title).trim(),
    String(body.hero_subtitle ?? current.hero_subtitle).trim()
  );

  const settings = await db.prepare("SELECT * FROM settings WHERE id = 1").get();
  return Response.json({ settings });
}

export async function POST(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const body = await req.json();
  const db = await getDb();

  const res = await db
    .prepare(`
      INSERT INTO whatsapp_logs (patient_name, phone, template_name, message)
      VALUES (?, ?, ?, ?)
    `)
    .run(
      String(body.patient_name ?? "").trim(),
      String(body.phone ?? "").trim(),
      String(body.template_name ?? "Manual").trim(),
      String(body.message ?? "").trim()
    );

  if (body.appointment_id) {
    await db
      .prepare("UPDATE appointments SET reminder_sent_at = datetime('now', 'localtime') WHERE id = ?")
      .run(Number(body.appointment_id));
  }

  const log = await db
    .prepare("SELECT * FROM whatsapp_logs WHERE id = ?")
    .get(Number(res.lastInsertRowid));
  return Response.json({ log }, { status: 201 });
}
