import { cookies } from "next/headers";
import { connection, NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { getAuthenticatedAdmin, hashPassword, verifyPassword } from "@/lib/auth-server";
import { getDb } from "@/lib/db";

export async function GET() {
  await connection();
  const session = await getAuthenticatedAdmin();
  if (!session) {
    return Response.json({ authenticated: false }, { status: 401 });
  }
  const db = getDb();
  const user = db
    .prepare("SELECT username, display_name FROM admin_users WHERE username = ?")
    .get(session.username) as { username: string; display_name: string } | undefined;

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

  const db = getDb();
  const user = db
    .prepare("SELECT id, username, password_hash, display_name FROM admin_users WHERE username = ?")
    .get(username) as
    | { id: number; username: string; password_hash: string; display_name: string }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    return Response.json({ error: "Usuario o contraseña incorrectos." }, { status: 401 });
  }

  const token = await signSessionToken(user.username);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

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

  if (!currentPassword || newPassword.length < 6 || !newUsername) {
    return Response.json(
      { error: "Ingresá tu clave actual, usuario válido y nueva clave (mín. 6 caracteres)." },
      { status: 400 }
    );
  }

  const db = getDb();
  const user = db
    .prepare("SELECT id, password_hash FROM admin_users WHERE username = ?")
    .get(session.username) as { id: number; password_hash: string } | undefined;

  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    return Response.json({ error: "La contraseña actual no coincide." }, { status: 400 });
  }

  db.prepare("UPDATE admin_users SET username = ?, password_hash = ? WHERE id = ?").run(
    newUsername,
    hashPassword(newPassword),
    user.id
  );

  const token = await signSessionToken(newUsername);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return Response.json({ ok: true, username: newUsername });
}

export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  return Response.json({ ok: true });
}
