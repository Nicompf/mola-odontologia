import { cookies } from "next/headers";
import { connection, NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, signSessionToken } from "@/lib/auth";
import { getAuthenticatedAdmin, hashPassword, verifyPassword } from "@/lib/auth-server";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  incrementRateLimit,
  isHttpsRequest,
  logAudit,
} from "@/lib/security";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;

async function setSessionCookie(req: NextRequest, token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function GET() {
  await connection();
  const session = await getAuthenticatedAdmin();
  if (!session) {
    return Response.json({ authenticated: false }, { status: 401 });
  }
  const db = await getDb();
  const user = await db
    .prepare("SELECT username, display_name FROM admin_users WHERE username = ?")
    .get<{ username: string; display_name: string }>(session.username);

  return Response.json({
    authenticated: true,
    user: user ?? { username: session.username, display_name: "Mola Odontología" },
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");

  if (!username || !password) {
    return Response.json({ error: "Ingresá usuario y contraseña." }, { status: 400 });
  }

  const db = await getDb();
  const ip = getClientIp(req);
  const limitKey = `login:${ip}`;
  const limit = await checkRateLimit(db, limitKey, LOGIN_MAX_ATTEMPTS);

  if (!limit.allowed) {
    await logAudit(db, username, "login_blocked", `Bloqueo temporal (${limit.retryAfterSec}s)`, ip);
    return Response.json(
      {
        error:
          "Demasiados intentos fallidos. Por seguridad, esperá unos minutos antes de volver a intentar.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec) },
      }
    );
  }

  const user = await db
    .prepare("SELECT id, username, password_hash, display_name FROM admin_users WHERE username = ?")
    .get<{ id: number; username: string; password_hash: string; display_name: string }>(username);

  if (!user || !verifyPassword(password, user.password_hash)) {
    await incrementRateLimit(db, limitKey, LOGIN_WINDOW_MS);
    await logAudit(db, username, "login_failed", "Credenciales inválidas", ip);
    return Response.json({ error: "Usuario o contraseña incorrectos." }, { status: 401 });
  }

  await clearRateLimit(db, limitKey);
  await logAudit(db, user.username, "login_success", "Inicio de sesión correcto", ip);

  const token = await signSessionToken(user.username);
  await setSessionCookie(req, token);

  return Response.json({
    ok: true,
    user: { username: user.username, display_name: user.display_name },
  });
}

export async function PUT(req: NextRequest) {
  const session = await getAuthenticatedAdmin();
  if (!session) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  const body = await req.json();
  const currentPassword = String(body.current_password ?? "");
  const newPassword = String(body.new_password ?? "");
  const newUsername = String(body.new_username ?? session.username).trim();

  if (!currentPassword || newPassword.length < 8 || newUsername.length < 3) {
    return Response.json(
      {
        error:
          "Ingresá tu clave actual, usuario válido (mín. 3 caracteres) y nueva clave (mín. 8 caracteres).",
      },
      { status: 400 }
    );
  }

  const db = await getDb();
  const ip = getClientIp(req);
  const user = await db
    .prepare("SELECT id, password_hash FROM admin_users WHERE username = ?")
    .get<{ id: number; password_hash: string }>(session.username);

  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    await logAudit(db, session.username, "password_change_failed", "Clave actual incorrecta", ip);
    return Response.json({ error: "La contraseña actual no coincide." }, { status: 400 });
  }

  await db.prepare("UPDATE admin_users SET username = ?, password_hash = ? WHERE id = ?").run(
    newUsername,
    hashPassword(newPassword),
    user.id
  );
  await logAudit(db, newUsername, "password_changed", `Usuario actualizado desde ${session.username}`, ip);

  const token = await signSessionToken(newUsername);
  await setSessionCookie(req, token);

  return Response.json({ ok: true, username: newUsername });
}

export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  return Response.json({ ok: true });
}
