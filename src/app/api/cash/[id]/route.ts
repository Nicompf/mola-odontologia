import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth();
  if (authError) return authError;
  const { id } = await ctx.params;
  const db = await getDb();
  await db.prepare("DELETE FROM cash_movements WHERE id = ?").run(Number(id));
  return Response.json({ ok: true });
}
