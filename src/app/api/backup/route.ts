import { NextRequest } from "next/server";
import { getAuthenticatedAdmin, requireApiAuth } from "@/lib/auth-server";
import { buildBackupPayload } from "@/lib/backup";
import { getDb, isUsingTurso } from "@/lib/db";
import { getClientIp, logAudit } from "@/lib/security";

export async function GET(req: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  const db = await getDb();
  const session = await getAuthenticatedAdmin();
  const source = isUsingTurso() ? "turso-panel" : "local-panel";

  await logAudit(
    db,
    session?.username ?? "panel",
    "backup_downloaded",
    `Manual JSON backup (${source})`,
    getClientIp(req)
  );

  const payload = await buildBackupPayload(db, source);
  const dateStamp = payload.exportedAt.slice(0, 10);
  const fileName = `mola-backup-${dateStamp}.json`;

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    },
  });
}
