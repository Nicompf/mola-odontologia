import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import { getClientIp, logAudit } from "@/lib/security";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; docId: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  const { id, docId } = await ctx.params;
  const db = await getDb();
  const doc = await db
    .prepare(
      "SELECT id, file_name, mime_type, data_base64 FROM patient_documents WHERE id = ? AND patient_id = ?"
    )
    .get<{ id: number; file_name: string; mime_type: string; data_base64: string }>(
      Number(docId),
      Number(id)
    );

  if (!doc) {
    return Response.json({ error: "Archivo no encontrado." }, { status: 404 });
  }

  const buffer = Buffer.from(doc.data_base64, "base64");
  const isDownload = req.nextUrl.searchParams.get("download") === "1";
  const safeName = doc.file_name.replace(/["\\\r\n]/g, "_");

  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": doc.mime_type,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; docId: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  const { id, docId } = await ctx.params;
  const patientId = Number(id);
  const documentId = Number(docId);
  const db = await getDb();

  const existing = await db
    .prepare("SELECT id, file_name FROM patient_documents WHERE id = ? AND patient_id = ?")
    .get<{ id: number; file_name: string }>(documentId, patientId);

  if (!existing) {
    return Response.json({ error: "Archivo no encontrado." }, { status: 404 });
  }

  await db
    .prepare("DELETE FROM patient_documents WHERE id = ? AND patient_id = ?")
    .run(documentId, patientId);

  const session = await getAuthenticatedAdmin();
  await logAudit(
    db,
    session?.username ?? "panel",
    "patient_document_deleted",
    `patient=${patientId} doc=${documentId} (${existing.file_name})`,
    getClientIp(req)
  );

  return Response.json({ ok: true });
}
