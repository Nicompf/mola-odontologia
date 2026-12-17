import { AsyncDb } from "./db";
import { formatMoney } from "./format";

const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function formatMonthYearES(isoDate: string): string {
  const ym = (isoDate || "").slice(0, 7);
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12 && y) {
    return `${MONTHS_ES[idx]} ${y}`;
  }
  return ym || isoDate;
}

export interface DuplicateConsumptionMatch {
  id: number;
  date: string;
  monthLabel: string;
  affiliate: string;
  amount: number;
  description: string;
  category: string;
}

export async function resolveAffiliateAndPatient(
  db: AsyncDb,
  rawAffiliateName: unknown,
  rawPatientId: unknown
): Promise<{ affiliateName: string; patientId: number | null }> {
  const typedName = String(rawAffiliateName ?? "").trim();
  const explicitId = rawPatientId ? Number(rawPatientId) : null;

  if (explicitId) {
    if (typedName) {
      return { affiliateName: typedName, patientId: explicitId };
    }
    const pat = await db
      .prepare("SELECT full_name FROM patients WHERE id = ?")
      .get<{ full_name: string }>(explicitId);
    return { affiliateName: pat?.full_name?.trim() ?? "", patientId: explicitId };
  }

  if (typedName) {
    const matched = await db
      .prepare("SELECT id FROM patients WHERE LOWER(TRIM(full_name)) = LOWER(TRIM(?)) LIMIT 1")
      .get<{ id: number }>(typedName);
    return { affiliateName: typedName, patientId: matched?.id ?? null };
  }

  return { affiliateName: "", patientId: null };
}

export async function findDuplicateConsumption(
  db: AsyncDb,
  params: {
    type: "ingreso" | "egreso";
    amount: number;
    affiliateName: string;
    description: string;
    category: string;
  }
): Promise<DuplicateConsumptionMatch | null> {
  const affiliateNorm = params.affiliateName.trim().toLowerCase();
  if (!affiliateNorm || !Number.isFinite(params.amount) || params.amount <= 0) {
    return null;
  }

  const rows = await db
    .prepare(`
      SELECT c.id, c.date, c.amount, c.description, c.category,
             COALESCE(NULLIF(TRIM(c.affiliate_name), ''), TRIM(p.full_name), '') as resolved_affiliate
      FROM cash_movements c
      LEFT JOIN patients p ON p.id = c.patient_id
      WHERE c.type = ?
        AND c.amount = ?
        AND LOWER(COALESCE(NULLIF(TRIM(c.affiliate_name), ''), TRIM(p.full_name), '')) = ?
      ORDER BY c.date DESC, c.id DESC
    `)
    .all<{
      id: number;
      date: string;
      amount: number;
      description: string;
      category: string;
      resolved_affiliate: string;
    }>(params.type, params.amount, affiliateNorm);

  if (rows.length === 0) return null;

  const descNorm = params.description.trim().toLowerCase();
  const catNorm = params.category.trim().toLowerCase();

  const match = rows.find((row) => {
    const rowDesc = (row.description ?? "").trim().toLowerCase();
    const rowCat = (row.category ?? "").trim().toLowerCase();
    if (descNorm && rowDesc) {
      return descNorm === rowDesc;
    }
    return !catNorm || !rowCat || catNorm === rowCat;
  });

  if (!match) return null;

  return {
    id: match.id,
    date: match.date,
    monthLabel: formatMonthYearES(match.date),
    affiliate: match.resolved_affiliate || params.affiliateName.trim(),
    amount: match.amount,
    description: match.description,
    category: match.category,
  };
}

export function buildDuplicateErrorMessage(match: DuplicateConsumptionMatch): string {
  return `Ya se cargó ese monto (${formatMoney(match.amount)}) con el afiliado "${match.affiliate}" en ${match.monthLabel}.`;
}
