import { connection, NextRequest } from "next/server";
import { computeBudgetSignatureHash } from "@/lib/budget-signature";
import { getDb } from "@/lib/db";
import { checkRateLimit, getClientIp, incrementRateLimit, logAudit } from "@/lib/security";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

function isValidToken(token: string): boolean {
  return /^[a-f0-9]{24,64}$/i.test(token.trim());
}

interface PublicBudgetRow {
  id: number;
  title: string;
  patient_name: string;
  patient_phone: string;
  professional_name: string | null;
  insurance_name: string;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  status: string;
  notes: string;
  valid_until: string;
  validity_days: number;
  cash_discount_percent: number;
  cash_payment_note: string;
  credit_installments: number;
  per_procedure_note: string;
  estimated_duration: string;
  created_at: string;
  sign_token: string;
  signed_at: string;
  signer_name: string;
  signer_dni: string;
  signature_data_url: string;
  signature_hash: string;
}

interface PublicBudgetItem {
  id: number;
  phase: string;
  description: string;
  tooth: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

async function fetchPublicBudgetByToken(token: string) {
  const db = await getDb();
  const budget = await db
    .prepare(`
      SELECT b.id, b.title, p.full_name as patient_name, p.phone as patient_phone,
             pr.name as professional_name, b.insurance_name, b.discount_amount,
             b.total_amount, b.paid_amount, b.status, b.notes, b.valid_until,
             b.validity_days, b.cash_discount_percent, b.cash_payment_note,
             b.credit_installments, b.per_procedure_note, b.estimated_duration,
             b.created_at, b.sign_token, b.signed_at, b.signer_name, b.signer_dni,
             b.signature_data_url, b.signature_hash
      FROM budgets b
      JOIN patients p ON p.id = b.patient_id
      LEFT JOIN professionals pr ON pr.id = b.professional_id
      WHERE b.sign_token = ?
    `)
    .get<PublicBudgetRow>(token);

  if (!budget) return null;

  const items = await db
    .prepare(
      "SELECT id, phase, description, tooth, quantity, unit_price, subtotal FROM budget_items WHERE budget_id = ? ORDER BY id ASC"
    )
    .all<PublicBudgetItem>(budget.id);

  const clinic = await db
    .prepare(
      "SELECT clinic_name, address, city, phone_whatsapp, email, instagram_url FROM settings WHERE id = 1"
    )
    .get<{
      clinic_name: string;
      address: string;
      city: string;
      phone_whatsapp: string;
      email: string;
      instagram_url: string;
    }>();

  return {
    db,
    budget: { ...budget, items },
    clinic: clinic ?? {
      clinic_name: "Mola Odontología",
      address: "Mendoza 1889",
      city: "Villa Allende, Córdoba",
      phone_whatsapp: "5493512145309",
      email: "mola.odonto@gmail.com",
      instagram_url: "https://www.instagram.com/od.mola/",
    },
  };
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  await connection();
  const { token } = await ctx.params;
  if (!isValidToken(token)) {
    return Response.json({ error: "Enlace de presupuesto inválido." }, { status: 400 });
  }

  const loaded = await fetchPublicBudgetByToken(token.trim());
  if (!loaded) {
    return Response.json(
      { error: "No encontramos este presupuesto o el enlace expiró." },
      { status: 404 }
    );
  }

  return Response.json(
    { budget: loaded.budget, clinic: loaded.clinic },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  const { token } = await ctx.params;
  if (!isValidToken(token)) {
    return Response.json({ error: "Enlace de presupuesto inválido." }, { status: 400 });
  }

  const db = await getDb();
  const ip = getClientIp(req);
  const limit = await checkRateLimit(db, `budget-sign:${ip}`, 25);
  if (!limit.allowed) {
    return Response.json(
      { error: `Demasiados intentos. Esperá ${limit.retryAfterSec} segundos.` },
      { status: 429 }
    );
  }
  await incrementRateLimit(db, `budget-sign:${ip}`, 15 * 60 * 1000);

  const loaded = await fetchPublicBudgetByToken(token.trim());
  if (!loaded) {
    return Response.json(
      { error: "Presupuesto no encontrado." },
      { status: 404 }
    );
  }

  if (loaded.budget.signed_at) {
    return Response.json(
      {
        error: "Este presupuesto ya fue firmado anteriormente.",
        budget: loaded.budget,
        clinic: loaded.clinic,
      },
      { status: 409 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const signerName = String(body.signer_name ?? "").trim();
  const signerDni = String(body.signer_dni ?? "").replace(/[^\dA-Za-z.-]/g, "").trim();
  const accepted = Boolean(body.accepted);
  const signatureDataUrl = String(body.signature_data_url ?? "").trim();

  if (signerName.length < 3) {
    return Response.json(
      { error: "Ingresá tu nombre y apellido completo." },
      { status: 400 }
    );
  }
  if (signerDni.replace(/\D/g, "").length < 6) {
    return Response.json(
      { error: "Ingresá un DNI válido." },
      { status: 400 }
    );
  }
  if (!accepted) {
    return Response.json(
      { error: "Marcá la casilla de conformidad para confirmar la firma." },
      { status: 400 }
    );
  }
  if (
    !signatureDataUrl.startsWith("data:image/png;base64,") ||
    signatureDataUrl.length < 200 ||
    signatureDataUrl.length > 250_000
  ) {
    return Response.json(
      { error: "Dibujá tu firma dentro del recuadro antes de confirmar." },
      { status: 400 }
    );
  }

  const signedAt = new Date().toISOString();
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 250);
  const signatureHash = computeBudgetSignatureHash({
    budgetId: loaded.budget.id,
    patientName: loaded.budget.patient_name,
    title: loaded.budget.title,
    totalAmount: loaded.budget.total_amount,
    items: loaded.budget.items,
    signerName,
    signerDni,
    signedAt,
    signatureDataUrl,
  });

  const upd = await db
    .prepare(`
      UPDATE budgets
      SET signed_at = ?,
          signer_name = ?,
          signer_dni = ?,
          signature_data_url = ?,
          signer_ip = ?,
          signer_user_agent = ?,
          signature_hash = ?
      WHERE id = ? AND signed_at = ''
    `)
    .run(
      signedAt,
      signerName,
      signerDni,
      signatureDataUrl,
      ip,
      userAgent,
      signatureHash,
      loaded.budget.id
    );

  if (upd.changes === 0) {
    return Response.json(
      { error: "Este presupuesto ya fue firmado." },
      { status: 409 }
    );
  }

  await logAudit(
    db,
    `paciente:${signerName}`,
    "budget_signed",
    `budget=${loaded.budget.id} dni=${signerDni} hash=${signatureHash.slice(0, 16)}`,
    ip
  );

  const refreshed = await fetchPublicBudgetByToken(token.trim());
  return Response.json(
    {
      ok: true,
      budget: refreshed?.budget ?? loaded.budget,
      clinic: refreshed?.clinic ?? loaded.clinic,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
