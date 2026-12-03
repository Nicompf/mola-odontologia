export const SESSION_COOKIE_NAME = "mola_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 horas

const SESSION_SECRET =
  process.env.AUTH_SECRET ||
  (process.env.TURSO_AUTH_TOKEN
    ? `mola-session:${process.env.TURSO_AUTH_TOKEN}`
    : "mola-odontologia-panel-secret-2026-local");

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function getHmacKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signSessionToken(username: string): Promise<string> {
  const exp = Date.now() + SESSION_TTL_SECONDS * 1000;
  const payload = `${username}.${exp}`;
  const key = await getHmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${toHex(sig)}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<{ username: string } | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [username, expStr, sigHex] = parts;
  const exp = Number(expStr);
  if (!username || !Number.isFinite(exp) || Date.now() > exp) return null;

  const payload = `${username}.${expStr}`;
  const key = await getHmacKey();
  const expectedSig = toHex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
  );

  if (expectedSig.length !== sigHex.length) return null;
  let diff = 0;
  for (let i = 0; i < expectedSig.length; i++) {
    diff |= expectedSig.charCodeAt(i) ^ sigHex.charCodeAt(i);
  }
  return diff === 0 ? { username } : null;
}
