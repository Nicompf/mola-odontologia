import type { NextRequest } from "next/server";
import type { AsyncDb } from "./db";

/** Extrae la IP real del cliente detrás del proxy de Vercel / Next.js. */
export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

/** Determina si la petición llegó por HTTPS (evita bloquear cookies locales en HTTP). */
export function isHttpsRequest(req: NextRequest): boolean {
  return (
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https"
  );
}

/** Verifica si una clave superó el límite de intentos en la ventana temporal activa. */
export async function checkRateLimit(
  db: AsyncDb,
  key: string,
  maxAttempts: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const row = await db
    .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
    .get<{ count: number; reset_at: number }>(key);
  if (!row) return { allowed: true, retryAfterSec: 0 };

  const now = Date.now();
  if (now >= Number(row.reset_at)) {
    await db.prepare("DELETE FROM rate_limits WHERE key = ?").run(key);
    return { allowed: true, retryAfterSec: 0 };
  }

  if (Number(row.count) >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

/** Registra un intento consumido para rate-limit persistente en base de datos. */
export async function incrementRateLimit(
  db: AsyncDb,
  key: string,
  windowMs: number
): Promise<void> {
  const now = Date.now();
  const row = await db
    .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
    .get<{ count: number; reset_at: number }>(key);

  if (!row || now >= Number(row.reset_at)) {
    await db
      .prepare(
        "INSERT OR REPLACE INTO rate_limits (key, count, reset_at) VALUES (?, ?, ?)"
      )
      .run(key, 1, now + windowMs);
    return;
  }

  await db
    .prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?")
    .run(key);
}

export async function clearRateLimit(db: AsyncDb, key: string): Promise<void> {
  await db.prepare("DELETE FROM rate_limits WHERE key = ?").run(key);
}

/** Guarda un registro de auditoría de eventos de seguridad o movimientos financieros. */
export async function logAudit(
  db: AsyncDb,
  actor: string,
  action: string,
  details: string,
  ip = ""
): Promise<void> {
  try {
    await db
      .prepare(
        "INSERT INTO audit_logs (actor, action, details, ip) VALUES (?, ?, ?, ?)"
      )
      .run(actor || "system", action, details.slice(0, 500), ip);
  } catch {
    // No interrumpir la operación principal si falla el log auxiliar
  }
}
