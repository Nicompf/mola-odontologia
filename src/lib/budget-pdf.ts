import { jsPDF } from "jspdf";
import { formatDateAR, formatMoney } from "./format";
import { formatPhoneDisplay } from "./whatsapp";

export interface BudgetItemPdf {
  id?: number;
  phase?: string;
  description: string;
  tooth: string;
  quantity: number;
  unit_price: number;
  subtotal?: number;
}

export interface BudgetPdfData {
  id: number;
  patient_id?: number;
  professional_id?: number | null;
  patient_name: string;
  patient_phone: string;
  professional_name: string | null;
  title: string;
  insurance_name: string;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  status: string;
  notes: string;
  valid_until: string;
  validity_days?: number;
  cash_discount_percent?: number;
  cash_payment_note?: string;
  credit_installments?: number;
  per_procedure_note?: string;
  estimated_duration?: string;
  sign_token?: string;
  signed_at?: string;
  signer_name?: string;
  signer_dni?: string;
  signature_data_url?: string;
  signature_hash?: string;
  created_at: string;
  items: BudgetItemPdf[];
}

function formatSignedTimestampAR(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return formatDateAR(iso);
  try {
    return new Intl.DateTimeFormat("es-AR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "America/Argentina/Cordoba",
    }).format(parsed);
  } catch {
    return formatDateAR(iso);
  }
}

export interface BudgetClinicInfo {
  clinic_name: string;
  address: string;
  city: string;
  phone_whatsapp: string;
  email: string;
  instagram_url: string;
}

export interface PhaseGroup {
  phase: string;
  items: BudgetItemPdf[];
}

export const DEFAULT_BUDGET_SCOPE_TEXT =
  "El presupuesto presentado incluye tanto el arancel profesional como los costos de laboratorio y mecánico dental, por lo que no se prevén cargos adicionales relacionados con dichos conceptos, salvo que durante el tratamiento surja la necesidad de realizar procedimientos no contemplados en este presupuesto, los cuales serán informados previamente.";

export const DEFAULT_BUDGET_INTERRUPTION_TEXT =
  "La continuidad del tratamiento es fundamental para alcanzar los resultados planificados. En caso de que el paciente decida interrumpir o abandonar el tratamiento antes de su finalización, será su exclusiva responsabilidad. El profesional no será responsable por las complicaciones, alteraciones o resultados derivados de dicha interrupción. Asimismo, los importes abonados hasta el momento no serán reintegrados, ya que corresponden a prestaciones y materiales utilizados o comprometidos para la realización del tratamiento.";

export function groupItemsByPhase(items: BudgetItemPdf[], fallbackTitle?: string): PhaseGroup[] {
  const groups: PhaseGroup[] = [];
  const map = new Map<string, BudgetItemPdf[]>();

  for (const item of items) {
    const key = (item.phase ?? "").trim() || fallbackTitle || "Plan de Tratamiento";
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
      groups.push({ phase: key, items: list });
    }
    list.push(item);
  }
  return groups;
}

export function computeBudgetPaymentDetails(budget: BudgetPdfData) {
  const validityDays = budget.validity_days ?? 20;
  const cashDiscountPercent = budget.cash_discount_percent ?? 10;
  const cashTotal =
    cashDiscountPercent > 0
      ? Math.round(budget.total_amount * (1 - cashDiscountPercent / 100))
      : budget.total_amount;
  const cashPaymentNote = (
    budget.cash_payment_note ??
    "Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar."
  ).trim();
  const creditInstallments = budget.credit_installments ?? 3;
  const installmentAmount =
    creditInstallments > 0 ? Math.round(budget.total_amount / creditInstallments) : 0;
  const perProcedureNote = (budget.per_procedure_note ?? "").trim();
  const estimatedDuration = (budget.estimated_duration ?? "").trim();

  return {
    validityDays,
    cashDiscountPercent,
    cashTotal,
    cashPaymentNote,
    creditInstallments,
    installmentAmount,
    perProcedureNote,
    estimatedDuration,
  };
}

function formatInstagramHandle(url: string): string {
  if (!url) return "@od.mola";
  const clean = url.replace(/\/+$/, "");
  const last = clean.split("/").pop() || "od.mola";
  return last.startsWith("@") ? last : `@${last}`;
}

const FONT_FILES = [
  { file: "Montserrat-Regular.ttf", url: "/fonts/Montserrat-Regular.ttf", style: "normal" },
  { file: "Montserrat-Bold.ttf", url: "/fonts/Montserrat-Bold.ttf", style: "bold" },
  { file: "Montserrat-Italic.ttf", url: "/fonts/Montserrat-Italic.ttf", style: "italic" },
] as const;

let cachedFontData: Record<string, string> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function registerMontserratFont(doc: jsPDF): Promise<"Montserrat" | "helvetica"> {
  try {
    if (!cachedFontData) {
      const entries = await Promise.all(
        FONT_FILES.map(async ({ file, url }) => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`No se pudo cargar ${file}`);
          const buf = await res.arrayBuffer();
          return [file, arrayBufferToBase64(buf)] as const;
        })
      );
      cachedFontData = Object.fromEntries(entries);
    }

    for (const { file, style } of FONT_FILES) {
      doc.addFileToVFS(file, cachedFontData[file]);
      doc.addFont(file, "Montserrat", style);
    }
    return "Montserrat";
  } catch {
    return "helvetica";
  }
}

export async function downloadBudgetPdf(budget: BudgetPdfData, clinic: BudgetClinicInfo) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const fontFamily = await registerMontserratFont(doc);
  const pageWidth = 210;
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;
  const maxContentY = 256;

  let y = 16;

  const drawFooter = () => {
    const fy = 264;
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, fy, pageWidth - marginX, fy);

    doc.setFont(fontFamily, "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(`${clinic.address || "Mendoza 1889"} — ${clinic.city || "Villa Allende, Córdoba"}`, marginX, fy + 6);

    doc.setFont(fontFamily, "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Whatsapp: ${formatPhoneDisplay(clinic.phone_whatsapp)}`, marginX, fy + 11.5);
    doc.text(`E-mail: ${clinic.email || "mola.odonto@gmail.com"}`, marginX, fy + 16.5);
    doc.text(`Instagram: ${formatInstagramHandle(clinic.instagram_url)}`, marginX, fy + 21.5);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxContentY) {
      drawFooter();
      doc.addPage();
      y = 18;
    }
  };

  const writeWrapped = (
    text: string,
    x: number,
    width: number,
    lineHeight: number,
    fontStyle: "normal" | "bold" | "italic" = "normal",
    fontSize = 9.5
  ) => {
    doc.setFont(fontFamily, fontStyle);
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text, width) as string[];
    ensureSpace(lines.length * lineHeight + 2);
    for (const line of lines) {
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  const payment = computeBudgetPaymentDetails(budget);

  // Header
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(26);
  doc.setTextColor(36, 56, 86);
  doc.text("MOLA", marginX, y + 6);

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text("O D O N T O L O G Í A", marginX + 0.5, y + 10.5);

  doc.setFont(fontFamily, "italic");
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text("Córdoba - Argentina", pageWidth - marginX, y + 4, { align: "right" });
  doc.text(
    `Presupuesto válido por ${payment.validityDays} días`,
    pageWidth - marginX,
    y + 9.5,
    { align: "right" }
  );

  y += 14.5;
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Datos Paciente / Fecha / Profesional
  const metaRows: [string, string][] = [
    ["PACIENTE :", budget.patient_name],
    ["FECHA :", formatDateAR(budget.created_at)],
    ["PROFESIONAL :", budget.professional_name || "Equipo Mola Odontología"],
  ];
  doc.setFontSize(9.5);
  for (const [label, value] of metaRows) {
    doc.setFont(fontFamily, "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(label, marginX, y);
    doc.setFont(fontFamily, "bold");
    doc.text(value, marginX + 34, y);
    y += 5.2;
  }

  y += 1;
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // Fases y prestaciones
  const phaseGroups = groupItemsByPhase(budget.items, budget.title);
  for (const group of phaseGroups) {
    ensureSpace(12);
    const heading = `${group.phase}:`;
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(heading, marginX, y);
    const headingW = doc.getTextWidth(heading);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.line(marginX, y + 0.8, marginX + headingW, y + 0.8);
    y += 5.5;

    doc.setTextColor(30, 41, 59);
    for (const it of group.items) {
      const subtotal = it.subtotal ?? Number(it.quantity || 1) * Number(it.unit_price || 0);
      const priceText =
        it.quantity > 1
          ? `${formatMoney(it.unit_price)} c/u (x${it.quantity}: ${formatMoney(subtotal)})`
          : formatMoney(subtotal);
      const toothText = it.tooth ? ` (Pieza ${it.tooth})` : "";
      const lineText = `•  ${it.description}${toothText} — ${priceText}`;
      writeWrapped(lineText, marginX + 3, contentWidth - 3, 4.6, "normal", 9.5);
      y += 0.8;
    }
    y += 2;
  }

  // Formas de pago
  y += 1;
  ensureSpace(22);
  const payHeading = "Formas de pago:";
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(payHeading, marginX, y);
  const payHeadingW = doc.getTextWidth(payHeading);
  doc.line(marginX, y + 0.8, marginX + payHeadingW, y + 0.8);
  doc.text(`TOTAL PRESUPUESTO: ${formatMoney(budget.total_amount)}`, marginX + payHeadingW + 3, y);
  y += 5.5;

  doc.setTextColor(30, 41, 59);
  if (budget.discount_amount > 0) {
    writeWrapped(
      `•  Cobertura / descuento aplicado sobre arancel: -${formatMoney(budget.discount_amount)}.`,
      marginX + 3,
      contentWidth - 3,
      4.5,
      "normal",
      9.2
    );
    y += 0.6;
  }

  if (payment.cashDiscountPercent > 0) {
    const cashLine = `•  En efectivo o transferencia, el valor es un ${payment.cashDiscountPercent}% menor: TOTAL ${formatMoney(
      payment.cashTotal
    )}.${payment.cashPaymentNote ? ` ${payment.cashPaymentNote}` : ""}`;
    writeWrapped(cashLine, marginX + 3, contentWidth - 3, 4.5, "normal", 9.2);
    y += 0.6;
  } else if (payment.cashPaymentNote) {
    writeWrapped(`•  ${payment.cashPaymentNote}`, marginX + 3, contentWidth - 3, 4.5, "normal", 9.2);
    y += 0.6;
  }

  if (payment.creditInstallments > 0) {
    const cardLine = `•  Otra opción es con tarjeta de crédito, ${payment.creditInstallments} Cuotas Sin Interés (${payment.creditInstallments} cuotas de ${formatMoney(
      payment.installmentAmount
    )}).`;
    writeWrapped(cardLine, marginX + 3, contentWidth - 3, 4.5, "normal", 9.2);
    y += 0.6;
  }

  if (payment.perProcedureNote) {
    writeWrapped(`•  ${payment.perProcedureNote}`, marginX + 3, contentWidth - 3, 4.5, "normal", 9.2);
    y += 0.6;
  }

  if (budget.notes) {
    writeWrapped(`•  ${budget.notes}`, marginX + 3, contentWidth - 3, 4.5, "normal", 9.2);
    y += 0.6;
  }

  // Plazo estimado y alcance
  y += 2.5;
  const durationIntro = payment.estimatedDuration
    ? `El tratamiento completo tiene un tiempo estimado de ${payment.estimatedDuration}, siempre sujeto a la correcta evolución clínica y al cumplimiento de los turnos programados. Este plazo es aproximado y puede extenderse o reducirse algunos días según las necesidades del tratamiento o situaciones imprevistas. `
    : "";
  doc.setTextColor(30, 41, 59);
  writeWrapped(durationIntro + DEFAULT_BUDGET_SCOPE_TEXT, marginX, contentWidth, 4.3, "normal", 8.8);

  // Interrupción o abandono
  y += 2.5;
  ensureSpace(26);
  const intHeading = "Interrupción o abandono del tratamiento:";
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(intHeading, marginX, y);
  const intW = doc.getTextWidth(intHeading);
  doc.line(marginX, y + 0.7, marginX + intW, y + 0.7);
  y += 4.8;

  doc.setTextColor(30, 41, 59);
  writeWrapped(DEFAULT_BUDGET_INTERRUPTION_TEXT, marginX, contentWidth, 4.3, "normal", 8.8);

  // Firma del paciente (electrónica si fue firmado, o línea para papel)
  if (budget.signature_data_url && budget.signed_at) {
    ensureSpace(34);
    y += 5;
    const sigBoxW = 54;
    const sigX = pageWidth - marginX - sigBoxW;
    try {
      doc.addImage(budget.signature_data_url, "PNG", sigX + 3, y, 48, 16);
    } catch {
      // Si la imagen fallara por formato, seguimos mostrando el sello textual
    }
    y += 17;
    doc.setDrawColor(16, 185, 129);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(sigX, y, pageWidth - marginX, y);
    doc.setLineDashPattern([], 0);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(4, 120, 87);
    doc.text("Firmado electrónicamente por el paciente", sigX + sigBoxW / 2, y + 4.2, {
      align: "center",
    });

    doc.setFont(fontFamily, "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(51, 65, 85);
    const signerLabel = `${budget.signer_name || budget.patient_name}${
      budget.signer_dni ? ` · DNI ${budget.signer_dni}` : ""
    }`;
    doc.text(signerLabel, marginX, y - 5);
    const hashSnippet = budget.signature_hash
      ? ` · Verif.: ${budget.signature_hash.slice(0, 16).toUpperCase()}`
      : "";
    doc.text(`Fecha y hora: ${formatSignedTimestampAR(budget.signed_at)}${hashSnippet}`, marginX, y - 1);
  } else {
    ensureSpace(16);
    y += 7;
    doc.setDrawColor(100, 116, 139);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(pageWidth - marginX - 54, y, pageWidth - marginX, y);
    doc.setLineDashPattern([], 0);
    doc.setFont(fontFamily, "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Firma, Aclaración y DNI del paciente", pageWidth - marginX - 27, y + 4.5, {
      align: "center",
    });
  }

  drawFooter();

  const safeName = budget.patient_name.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]/g, "").trim() || "Paciente";
  doc.save(`Presupuesto - ${safeName} - Mola.pdf`);
}
