import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { getClientIp, logAudit } from "@/lib/security";

const MAX_FILE_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB seguro para Vercel Serverless
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function inferMimeType(file: File): string {
  const raw = (file.type || "").toLowerCase().trim();
  if (raw === "image/jpg") return "image/jpeg";
  if (ALLOWED_MIME_TYPES.has(raw)) return raw;
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".webp")) return "image/webp";
  return raw;
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  const { id } = await ctx.params;
  const patientId = Number(id);
  const db = await getDb();

  const patient = await db
    .prepare("SELECT id, full_name FROM patients WHERE id = ?")
    .get<{ id: number; full_name: string }>(patientId);
  if (!patient) {
    return Response.json({ error: "Paciente no encontrado." }, { status: 404 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json({ error: "Formato de carga inválido." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Seleccioná un archivo (imagen o PDF)." }, { status: 400 });
  }

  const mimeType = inferMimeType(file);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return Response.json(
      { error: "Formato no permitido. Solo se aceptan imágenes (JPG, PNG, WEBP) o PDF." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return Response.json(
      { error: "El archivo debe pesar como máximo 3,5 MB." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  const safeFileName = (file.name || "archivo").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
  const rawTitle = String(formData.get("title") ?? "").trim();
  const title = rawTitle || safeFileName.replace(/\.[^.]+$/, "") || "Ficha médica";

  const res = await db
    .prepare(`
      INSERT INTO patient_documents (patient_id, title, file_name, mime_type, file_size, data_base64)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(patientId, title, safeFileName, mimeType, file.size, base64);

  const document = await db
    .prepare(
      "SELECT id, patient_id, title, file_name, mime_type, file_size, created_at FROM patient_documents WHERE id = ?"
    )
    .get(Number(res.lastInsertRowid));

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "patient_document_uploaded",
    `patient=${patientId} (${patient.full_name}) file=${safeFileName} (${mimeType}, ${file.size}B)`,
    getClientIp(req)
  );

  return Response.json({ document }, { status: 201 });
}
