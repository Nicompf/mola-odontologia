"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  FileDown,
  MessageCircle,
  Pencil,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { StatusBadge } from "@/components/StatusBadge";
import {
  addDaysISO,
  BUDGET_STATUSES,
  formatDateAR,
  formatMoney,
  PAYMENT_METHODS,
  todayISO,
} from "@/lib/format";
import { buildWhatsAppWebUrl, formatPhoneDisplay } from "@/lib/whatsapp";
import { BudgetPaymentRecord } from "@/lib/budgets-shared";
import {
  BudgetClinicInfo,
  BudgetPdfData,
  computeBudgetPaymentDetails,
  DEFAULT_BUDGET_INTERRUPTION_TEXT,
  DEFAULT_BUDGET_SCOPE_TEXT,
  downloadBudgetPdf,
  groupItemsByPhase,
} from "@/lib/budget-pdf";

interface Budget extends BudgetPdfData {
  patient_dni?: string;
  payments?: BudgetPaymentRecord[];
}

function normalizeSearchText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

interface DraftBudgetItem {
  phase: string;
  description: string;
  tooth: string;
  quantity: number | "";
  unit_price: number | "";
}

interface Patient {
  id: number;
  full_name: string;
  insurance_name?: string;
}

interface Professional {
  id: number;
  name: string;
}

const PHASE_SUGGESTIONS = [
  "Fase Periodontal",
  "Fase Quirúrgica",
  "Fase Protética",
  "Fase Endodóntica",
  "Fase Ortodoncia",
  "Fase Estética",
  "Odontología General",
];

const DEFAULT_CASH_NOTE =
  "Se abona el 50% al iniciar el tratamiento y el 50% restante al finalizar.";
const DEFAULT_PER_PROC_NOTE =
  "Sino, ir abonando a medida que se realiza cada prestación, teniendo en cuenta que las prótesis y provisorios se pagan en su totalidad.";
const DEFAULT_DURATION = "40-60 días";

export default function PresupuestosPage() {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [clinicInfo, setClinicInfo] = useState<BudgetClinicInfo>({
    clinic_name: "Mola Odontología",
    address: "Mendoza 1889",
    city: "Villa Allende, Córdoba",
    phone_whatsapp: "5493512145309",
    email: "mola.odonto@gmail.com",
    instagram_url: "https://www.instagram.com/od.mola/",
  });

  const [showNewModal, setShowNewModal] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [payBudget, setPayBudget] = useState<Budget | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<string>("Transferencia");
  const [payDate, setPayDate] = useState("");
  const [revertBudget, setRevertBudget] = useState<Budget | null>(null);
  const [revertingKey, setRevertingKey] = useState<number | "all" | null>(null);
  const [printBudget, setPrintBudget] = useState<Budget | null>(null);
  const [copiedSignId, setCopiedSignId] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  // Nuevo presupuesto
  const [patientId, setPatientId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [title, setTitle] = useState("");
  const [insuranceName, setInsuranceName] = useState("Particular");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [validityDays, setValidityDays] = useState("20");
  const [cashDiscountPercent, setCashDiscountPercent] = useState("10");
  const [cashPaymentNote, setCashPaymentNote] = useState(DEFAULT_CASH_NOTE);
  const [creditInstallments, setCreditInstallments] = useState("3");
  const [perProcedureNote, setPerProcedureNote] = useState(DEFAULT_PER_PROC_NOTE);
  const [estimatedDuration, setEstimatedDuration] = useState(DEFAULT_DURATION);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftBudgetItem[]>([
    { phase: "Fase Periodontal", description: "", tooth: "", quantity: 1, unit_price: "" },
  ]);

  const [reloadTick, setReloadTick] = useState(0);

  async function loadAll() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchBudgets() {
      const [bRes, pRes, bootRes] = await Promise.all([
        fetch("/api/budgets"),
        fetch("/api/patients"),
        fetch("/api/bootstrap"),
      ]);
      const bData = await bRes.json();
      const pData = await pRes.json();
      const bootData = await bootRes.json();
      if (cancelled) return;
      setBudgets(bData.budgets ?? []);
      setPatients(pData.patients ?? []);
      setProfessionals(bootData.professionals ?? []);
      if (bootData.settings) {
        setClinicInfo({
          clinic_name: bootData.settings.clinic_name ?? "Mola Odontología",
          address: bootData.settings.address ?? "Mendoza 1889",
          city: bootData.settings.city ?? "Villa Allende, Córdoba",
          phone_whatsapp: bootData.settings.phone_whatsapp ?? "5493512145309",
          email: bootData.settings.email ?? "mola.odonto@gmail.com",
          instagram_url: bootData.settings.instagram_url ?? "https://www.instagram.com/od.mola/",
        });
      }
      setPatientId((prev) => prev || (pData.patients?.[0] ? String(pData.patients[0].id) : ""));
      setInsuranceName((prev) =>
        prev === "Particular" && pData.patients?.[0]?.insurance_name
          ? pData.patients[0].insurance_name
          : prev
      );
      setProfessionalId((prev) =>
        prev || (bootData.professionals?.[0] ? String(bootData.professionals[0].id) : "")
      );
    }
    void fetchBudgets();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const draftGross = items.reduce(
    (acc, it) => acc + Number(it.quantity || 1) * Number(it.unit_price || 0),
    0
  );
  const draftNet = Math.max(0, draftGross - Number(discountAmount || 0));
  const draftCashPct = Math.max(0, Math.min(100, Number(cashDiscountPercent || 0)));
  const draftCashTotal =
    draftCashPct > 0 ? Math.round(draftNet * (1 - draftCashPct / 100)) : draftNet;
  const draftInstallments = Math.max(0, Number(creditInstallments || 0));
  const draftInstallmentVal =
    draftInstallments > 0 ? Math.round(draftNet / draftInstallments) : 0;

  function resetFormToDefaults() {
    const firstPatient = patients[0];
    setPatientId(firstPatient ? String(firstPatient.id) : "");
    setProfessionalId(professionals[0] ? String(professionals[0].id) : "");
    setTitle("");
    setInsuranceName(firstPatient?.insurance_name ?? "Particular");
    setDiscountAmount("0");
    setValidityDays("20");
    setCashDiscountPercent("10");
    setCashPaymentNote(DEFAULT_CASH_NOTE);
    setCreditInstallments("3");
    setPerProcedureNote(DEFAULT_PER_PROC_NOTE);
    setEstimatedDuration(DEFAULT_DURATION);
    setNotes("");
    setItems([
      { phase: "Fase Periodontal", description: "", tooth: "", quantity: 1, unit_price: "" },
    ]);
  }

  function openCreateModal() {
    setEditingBudget(null);
    resetFormToDefaults();
    setShowNewModal(true);
  }

  function openEditModal(b: Budget) {
    setEditingBudget(b);
    setPatientId(b.patient_id ? String(b.patient_id) : patients[0] ? String(patients[0].id) : "");
    setProfessionalId(b.professional_id ? String(b.professional_id) : "");
    setTitle(b.title);
    setInsuranceName(b.insurance_name || "Particular");
    setDiscountAmount(String(b.discount_amount ?? 0));
    setValidityDays(String(b.validity_days ?? 20));
    setCashDiscountPercent(String(b.cash_discount_percent ?? 10));
    setCashPaymentNote(b.cash_payment_note ?? DEFAULT_CASH_NOTE);
    setCreditInstallments(String(b.credit_installments ?? 3));
    setPerProcedureNote(b.per_procedure_note ?? DEFAULT_PER_PROC_NOTE);
    setEstimatedDuration(b.estimated_duration ?? DEFAULT_DURATION);
    setNotes(b.notes ?? "");
    setItems(
      b.items.length > 0
        ? b.items.map((it) => ({
            phase: it.phase ?? "",
            description: it.description,
            tooth: it.tooth ?? "",
            quantity: it.quantity || 1,
            unit_price: it.unit_price > 0 ? it.unit_price : "",
          }))
        : [{ phase: "Fase Periodontal", description: "", tooth: "", quantity: 1, unit_price: "" }]
    );
    setShowNewModal(true);
  }

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    const days = Math.max(1, Number(validityDays || 20));
    const baseDate = editingBudget?.created_at
      ? editingBudget.created_at.slice(0, 10)
      : todayISO();

    const payload = {
      patient_id: Number(patientId),
      professional_id: professionalId ? Number(professionalId) : null,
      title,
      insurance_name: insuranceName,
      discount_amount: Number(discountAmount || 0),
      status: editingBudget?.status ?? "Enviado",
      notes,
      valid_until: addDaysISO(baseDate, days),
      validity_days: days,
      cash_discount_percent: Number(cashDiscountPercent || 0),
      cash_payment_note: cashPaymentNote,
      credit_installments: Number(creditInstallments || 0),
      per_procedure_note: perProcedureNote,
      estimated_duration: estimatedDuration,
      items: items.map((it) => ({
        phase: it.phase,
        description: it.description,
        tooth: it.tooth,
        quantity: Math.max(1, Number(it.quantity || 1)),
        unit_price: Math.max(0, Number(it.unit_price || 0)),
      })),
    };

    const res = await fetch(
      editingBudget ? `/api/budgets/${editingBudget.id}` : "/api/budgets",
      {
        method: editingBudget ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    if (res.ok) {
      setShowNewModal(false);
      setEditingBudget(null);
      resetFormToDefaults();
      await loadAll();
    }
  }

  async function updateStatus(id: number, status: string) {
    await fetch(`/api/budgets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadAll();
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payBudget) return;
    const res = await fetch(`/api/budgets/${payBudget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payment_amount: Number(payAmount),
        payment_method: payMethod,
        payment_date: payDate || todayISO(),
      }),
    });
    if (res.ok) {
      setPayBudget(null);
      setPayAmount("");
      await loadAll();
    }
  }

  async function handleRevertPayment(
    budgetId: number,
    paymentId?: number,
    revertAll = false
  ) {
    setRevertingKey(revertAll ? "all" : (paymentId ?? "all"));
    try {
      const res = await fetch(`/api/budgets/${budgetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "revert_payment",
          ...(paymentId ? { payment_id: paymentId } : {}),
          ...(revertAll ? { revert_all: true } : {}),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const updated: Budget | undefined = data.budget;
        if (updated && (updated.paid_amount > 0 || (updated.payments?.length ?? 0) > 0)) {
          setRevertBudget(updated);
        } else {
          setRevertBudget(null);
        }
        await loadAll();
      }
    } finally {
      setRevertingKey(null);
    }
  }

  async function deleteBudget(id: number) {
    await fetch(`/api/budgets/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function sendWhatsAppBudget(b: Budget) {
    const groups = groupItemsByPhase(b.items, b.title);
    const payment = computeBudgetPaymentDetails(b);
    const lines = groups
      .map((g) => {
        const gLines = g.items
          .map(
            (it) =>
              `• ${it.description}${it.tooth ? ` (Pieza ${it.tooth})` : ""}${
                it.quantity > 1 ? ` x${it.quantity}` : ""
              }: ${formatMoney(it.subtotal ?? it.quantity * it.unit_price)}`
          )
          .join("\n");
        return `*${g.phase}:*\n${gLines}`;
      })
      .join("\n\n");

    const paymentLines: string[] = [];
    if (payment.cashDiscountPercent > 0) {
      paymentLines.push(
        `• Efectivo / Transferencia (${payment.cashDiscountPercent}% off): ${formatMoney(payment.cashTotal)}${
          payment.cashPaymentNote ? ` (${payment.cashPaymentNote})` : ""
        }`
      );
    }
    if (payment.creditInstallments > 0) {
      paymentLines.push(
        `• Tarjeta de crédito: ${payment.creditInstallments} cuotas sin interés de ${formatMoney(
          payment.installmentAmount
        )}`
      );
    }

    const signUrl = await ensureAndGetSignUrl(b);
    const signSuffix =
      !b.signed_at && signUrl
        ? `\n\nPara revisarlo y *firmarlo desde tu celular* ingresá acá:\n${signUrl}`
        : "";

    const msg = `Hola ${b.patient_name}! Te compartimos tu presupuesto de *${clinicInfo.clinic_name}*:\n\n*${b.title}*\n\n${lines}\n\n${
      b.discount_amount > 0 ? `Cobertura / Descuento: -${formatMoney(b.discount_amount)}\n` : ""
    }*TOTAL PRESUPUESTO: ${formatMoney(b.total_amount)}*${
      paymentLines.length > 0 ? `\n\n*Formas de pago:*\n${paymentLines.join("\n")}` : ""
    }${b.notes ? `\n\nNotas: ${b.notes}` : ""}${signSuffix}\n\nTe adjuntamos también el detalle completo en PDF. Cualquier consulta escribinos por acá.`;

    await fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_name: b.patient_name,
        phone: b.patient_phone,
        template_name: "Envío de Presupuesto",
        message: msg,
      }),
    });
    window.open(buildWhatsAppWebUrl(b.patient_phone, msg, true), "_blank", "noopener,noreferrer");
  }

  async function ensureAndGetSignUrl(b: Budget): Promise<string> {
    let token = b.sign_token?.trim() ?? "";
    if (!token) {
      const res = await fetch(`/api/budgets/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ensure_sign_token" }),
      });
      if (res.ok) {
        const data = await res.json();
        token = String(data.sign_token ?? "").trim();
        if (token) {
          setBudgets((prev) =>
            prev.map((item) => (item.id === b.id ? { ...item, sign_token: token } : item))
          );
        }
      }
    }
    if (!token || typeof window === "undefined") return "";
    return `${window.location.origin}/presupuesto/firmar/${token}`;
  }

  async function copySignLink(b: Budget) {
    const url = await ensureAndGetSignUrl(b);
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopiedSignId(b.id);
    setTimeout(() => {
      setCopiedSignId((curr) => (curr === b.id ? null : curr));
    }, 2000);
  }

  async function openSignPage(b: Budget) {
    const url = await ensureAndGetSignUrl(b);
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function triggerPrint(b: Budget) {
    setPrintBudget(b);
    setTimeout(() => {
      window.print();
    }, 150);
  }

  const searchTerms = normalizeSearchText(search).trim().split(/\s+/).filter(Boolean);
  const filteredBudgets =
    searchTerms.length === 0
      ? budgets
      : budgets.filter((b) => {
          const haystack = normalizeSearchText(
            [
              b.patient_name,
              b.patient_dni,
              b.patient_phone,
              b.title,
              b.insurance_name,
              b.professional_name,
              b.status,
              formatDateAR(b.created_at),
              b.items.map((it) => `${it.phase ?? ""} ${it.description}`).join(" "),
            ].join(" ")
          );
          return searchTerms.every((term) => haystack.includes(term));
        });

  return (
    <PanelShell
      title="Presupuestos Odontológicos"
      subtitle="Armá presupuestos por tratamiento, envialos por WhatsApp y cobrá entregas en Caja"
      actions={
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Nuevo Presupuesto
        </button>
      }
    >
      {/* Buscador y Lista de Presupuestos */}
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[260px] max-w-xl">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por paciente, DNI, teléfono, título, tratamiento o fecha..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-9 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                title="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {budgets.length > 0 && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {search.trim()
                ? `Mostrando ${filteredBudgets.length} de ${budgets.length} presupuestos`
                : `${budgets.length} ${budgets.length === 1 ? "presupuesto" : "presupuestos"}`}
            </span>
          )}
        </div>

        {budgets.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No hay presupuestos cargados todavía.
          </div>
        ) : filteredBudgets.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
            <p>No se encontraron presupuestos para &ldquo;{search.trim()}&rdquo;.</p>
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Ver todos los presupuestos
            </button>
          </div>
        ) : (
          filteredBudgets.map((b) => {
            const balance = Math.max(0, b.total_amount - b.paid_amount);
            return (
              <div
                key={b.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{b.title}</h2>
                      <StatusBadge value={b.status} />
                      {b.signed_at && b.signature_data_url && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Firmado · {formatDateAR(b.signed_at)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Paciente: <strong className="text-slate-700 dark:text-slate-300">{b.patient_name}</strong> (
                      {b.patient_phone}) · Cobertura: {b.insurance_name} ·{" "}
                      {b.professional_name ?? "Profesional"}
                    </p>
                    {b.signed_at && b.signature_data_url && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                        Firmado electrónicamente por <strong>{b.signer_name}</strong> (DNI{" "}
                        {b.signer_dni})
                        {b.signature_hash
                          ? ` · Cód. ${b.signature_hash.slice(0, 12).toUpperCase()}`
                          : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={
                        (BUDGET_STATUSES as readonly string[]).includes(b.status)
                          ? b.status
                          : "Enviado"
                      }
                      onChange={(e) => updateStatus(b.id, e.target.value)}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {BUDGET_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => sendWhatsAppBudget(b)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Enviar WA
                    </button>
                    {!b.signed_at && (
                      <>
                        <button
                          type="button"
                          onClick={() => void openSignPage(b)}
                          title="Abrir pantalla para que el paciente firme ahora desde este dispositivo"
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                        >
                          <PenTool className="h-3.5 w-3.5" />
                          Firmar
                        </button>
                        <button
                          type="button"
                          onClick={() => void copySignLink(b)}
                          title="Copiar link único para que el paciente firme desde su celular"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {copiedSignId === b.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Link copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Link firma
                            </>
                          )}
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => openEditModal(b)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      onClick={() => void downloadBudgetPdf(b, clinicInfo)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold hover:opacity-90"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Descargar PDF
                    </button>
                    <button
                      onClick={() => triggerPrint(b)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimir
                    </button>
                    {balance > 0 && (
                      <button
                        onClick={() => {
                          setPayBudget(b);
                          setPayAmount(String(balance));
                          setPayDate(todayISO());
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Registrar Pago
                      </button>
                    )}
                    {(b.paid_amount > 0 || (b.payments?.length ?? 0) > 0) && (
                      <button
                        onClick={() => setRevertBudget(b)}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Revertir Pago
                      </button>
                    )}
                    <button
                      onClick={() => deleteBudget(b.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Items */}
                <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3.5 py-2 font-semibold">Fase</th>
                        <th className="px-3.5 py-2 font-semibold">Prestación</th>
                        <th className="px-3.5 py-2 font-semibold">Pieza</th>
                        <th className="px-3.5 py-2 font-semibold">Cant.</th>
                        <th className="px-3.5 py-2 font-semibold text-right">Precio Unit.</th>
                        <th className="px-3.5 py-2 font-semibold text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {b.items.map((it, idx) => (
                        <tr key={it.id ?? idx}>
                          <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">
                            {it.phase || "-"}
                          </td>
                          <td className="px-3.5 py-2 font-medium text-slate-800 dark:text-slate-200">
                            {it.description}
                          </td>
                          <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">{it.tooth || "-"}</td>
                          <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">{it.quantity}</td>
                          <td className="px-3.5 py-2 text-right text-slate-600 dark:text-slate-300">
                            {formatMoney(it.unit_price)}
                          </td>
                          <td className="px-3.5 py-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                            {formatMoney(it.subtotal ?? it.quantity * it.unit_price)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 text-xs pt-1">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                    {(() => {
                      const pay = computeBudgetPaymentDetails(b);
                      return (
                        <>
                          {pay.cashDiscountPercent > 0 && (
                            <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Efectivo/Transf. (-{pay.cashDiscountPercent}%): {formatMoney(pay.cashTotal)}
                            </span>
                          )}
                          {pay.creditInstallments > 0 && (
                            <span className="rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                              {pay.creditInstallments} cuotas s/i de {formatMoney(pay.installmentAmount)}
                            </span>
                          )}
                        </>
                      );
                    })()}
                    {b.notes && <span>Nota: {b.notes} · </span>}
                    {b.valid_until && <span>Válido hasta {formatDateAR(b.valid_until)}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    {b.discount_amount > 0 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Desc/Cobertura: -{formatMoney(b.discount_amount)}
                      </span>
                    )}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      Total: {formatMoney(b.total_amount)}
                    </span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Pagado: {formatMoney(b.paid_amount)}
                    </span>
                    <span
                      className={`font-bold ${balance > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-400"}`}
                    >
                      Saldo: {formatMoney(balance)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Vista solo para Impresión */}
      {printBudget && (() => {
        const pay = computeBudgetPaymentDetails(printBudget);
        const groups = groupItemsByPhase(printBudget.items, printBudget.title);
        const igHandle = clinicInfo.instagram_url
          ? `@${clinicInfo.instagram_url.replace(/\/+$/, "").split("/").pop() || "od.mola"}`
          : "@od.mola";
        return (
          <div className="hidden print:block p-8 bg-white text-slate-900 text-sm leading-relaxed">
            <div className="flex justify-between items-end border-b-2 border-slate-800 pb-3 mb-4">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#243856]">MOLA</h1>
                <p className="text-[10px] tracking-[0.2em] font-semibold text-slate-600 uppercase">
                  Odontología
                </p>
              </div>
              <div className="text-right text-xs italic text-slate-700">
                <p>Córdoba - Argentina</p>
                <p>Presupuesto válido por {pay.validityDays} días</p>
              </div>
            </div>

            <div className="border-b border-slate-800 pb-3 mb-5 text-xs font-bold space-y-1">
              <p>
                <span className="inline-block w-28">PACIENTE :</span>
                {printBudget.patient_name}
              </p>
              <p>
                <span className="inline-block w-28">FECHA :</span>
                {formatDateAR(printBudget.created_at)}
              </p>
              <p>
                <span className="inline-block w-28">PROFESIONAL :</span>
                {printBudget.professional_name || "Equipo Mola Odontología"}
              </p>
            </div>

            <div className="space-y-4 mb-5">
              {groups.map((g, gi) => (
                <div key={gi}>
                  <h2 className="font-bold text-sm underline mb-1.5">{g.phase}:</h2>
                  <ul className="list-disc pl-6 space-y-1 text-xs">
                    {g.items.map((it, ii) => {
                      const sub = it.subtotal ?? Number(it.quantity || 1) * Number(it.unit_price || 0);
                      return (
                        <li key={ii}>
                          {it.description}
                          {it.tooth ? ` (Pieza ${it.tooth})` : ""}{" "}
                          <span className="font-semibold">
                            {it.quantity > 1
                              ? `${formatMoney(it.unit_price)} c/u (x${it.quantity}: ${formatMoney(sub)})`
                              : formatMoney(sub)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mb-4">
              <p className="text-sm font-bold mb-1.5">
                <span className="underline mr-2">Formas de pago:</span>
                TOTAL PRESUPUESTO: {formatMoney(printBudget.total_amount)}
              </p>
              <ul className="list-disc pl-6 space-y-1 text-xs">
                {printBudget.discount_amount > 0 && (
                  <li>
                    Cobertura / descuento aplicado: -{formatMoney(printBudget.discount_amount)}.
                  </li>
                )}
                {pay.cashDiscountPercent > 0 ? (
                  <li>
                    En efectivo o transferencia, el valor es un {pay.cashDiscountPercent}% menor:{" "}
                    <strong>TOTAL {formatMoney(pay.cashTotal)}</strong>. {pay.cashPaymentNote}
                  </li>
                ) : (
                  pay.cashPaymentNote && <li>{pay.cashPaymentNote}</li>
                )}
                {pay.creditInstallments > 0 && (
                  <li>
                    Otra opción es con tarjeta de crédito,{" "}
                    <strong>{pay.creditInstallments} Cuotas Sin Interés</strong> ({pay.creditInstallments} cuotas de{" "}
                    {formatMoney(pay.installmentAmount)}).
                  </li>
                )}
                {pay.perProcedureNote && <li>{pay.perProcedureNote}</li>}
                {printBudget.notes && <li>{printBudget.notes}</li>}
              </ul>
            </div>

            <p className="text-[11px] text-slate-700 mb-3">
              {pay.estimatedDuration
                ? `El tratamiento completo tiene un tiempo estimado de ${pay.estimatedDuration}, siempre sujeto a la correcta evolución clínica y al cumplimiento de los turnos programados. Este plazo es aproximado y puede extenderse o reducirse algunos días según las necesidades del tratamiento o situaciones imprevistas. `
                : ""}
              {DEFAULT_BUDGET_SCOPE_TEXT}
            </p>

            <div className="mb-8">
              <p className="text-xs font-bold underline mb-1">Interrupción o abandono del tratamiento:</p>
              <p className="text-[11px] text-slate-700">{DEFAULT_BUDGET_INTERRUPTION_TEXT}</p>
            </div>

            {printBudget.signed_at && printBudget.signature_data_url ? (
              <div className="flex items-end justify-between gap-4 mb-8 pt-2">
                <div className="text-[10px] text-slate-600 space-y-0.5">
                  <p>
                    Firmado electrónicamente por <strong>{printBudget.signer_name}</strong> · DNI{" "}
                    <strong>{printBudget.signer_dni}</strong>
                  </p>
                  <p>
                    Fecha: {formatDateAR(printBudget.signed_at)}
                    {printBudget.signature_hash
                      ? ` · Verif.: ${printBudget.signature_hash.slice(0, 16).toUpperCase()}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={printBudget.signature_data_url}
                    alt="Firma del paciente"
                    className="h-12 w-auto object-contain mb-1"
                  />
                  <div className="w-52 border-t border-dashed border-emerald-600 pt-1 text-center text-[10px] font-semibold text-emerald-700">
                    Firma electrónica del paciente
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex justify-end mb-8">
                <div className="w-52 border-t border-dashed border-slate-500 pt-1 text-center text-[11px] text-slate-600">
                  Firma, Aclaración y DNI del paciente
                </div>
              </div>
            )}

            <div className="border-t border-slate-500 pt-3 text-[11px] text-slate-700 space-y-0.5">
              <p className="font-semibold">
                {clinicInfo.address} — {clinicInfo.city}
              </p>
              <p>Whatsapp: {formatPhoneDisplay(clinicInfo.phone_whatsapp)}</p>
              <p>E-mail: {clinicInfo.email}</p>
              <p>Instagram: {igHandle}</p>
            </div>
          </div>
        );
      })()}

      {/* Modal Crear / Editar Presupuesto */}
      {showNewModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">
                {editingBudget ? "Editar Presupuesto" : "Crear Presupuesto"}
              </h2>
              <button
                onClick={() => {
                  setShowNewModal(false);
                  setEditingBudget(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={saveBudget} className="space-y-4">
              {editingBudget?.signed_at && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                  Este presupuesto ya está firmado por {editingBudget.signer_name}. Si guardás
                  modificaciones en los montos o prestaciones, la firma actual se anulará para que el
                  paciente vuelva a firmar el presupuesto actualizado.
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Paciente *
                  </label>
                  <select
                    required
                    value={patientId}
                    onChange={(e) => {
                      setPatientId(e.target.value);
                      const pat = patients.find((p) => String(p.id) === e.target.value);
                      if (pat) setInsuranceName(pat.insurance_name ?? "Particular");
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Profesional
                  </label>
                  <select
                    value={professionalId}
                    onChange={(e) => setProfessionalId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    {professionals.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título del Plan / Presupuesto *
                  </label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej. Ortodoncia con alineadores / Corona pieza 14"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cobertura
                  </label>
                  <input
                    value={insuranceName}
                    onChange={(e) => setInsuranceName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Ítems */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Prestaciones / Ítems agrupados por Fase
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setItems([
                        ...items,
                        {
                          phase: items[items.length - 1]?.phase ?? "",
                          description: "",
                          tooth: "",
                          quantity: 1,
                          unit_price: "",
                        },
                      ])
                    }
                    className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    + Agregar ítem
                  </button>
                </div>

                <datalist id="mola-phase-options">
                  {PHASE_SUGGESTIONS.map((ph) => (
                    <option key={ph} value={ph} />
                  ))}
                </datalist>

                <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-0.5">
                  <span className="col-span-3">Fase</span>
                  <span className="col-span-5">Descripción</span>
                  <span className="col-span-1">Cant.</span>
                  <span className="col-span-2">Precio ($)</span>
                  <span className="col-span-1" />
                </div>

                {items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      list="mola-phase-options"
                      value={it.phase}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].phase = e.target.value;
                        setItems(copy);
                      }}
                      placeholder="Fase (ej. Periodontal)"
                      className="col-span-12 sm:col-span-3 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      required
                      value={it.description}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].description = e.target.value;
                        setItems(copy);
                      }}
                      placeholder="Descripción tratamiento"
                      className="col-span-12 sm:col-span-5 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].quantity =
                          e.target.value === "" ? "" : Math.max(1, Number(e.target.value));
                        setItems(copy);
                      }}
                      title="Cantidad"
                      className="col-span-4 sm:col-span-1 rounded-xl border border-slate-300 px-2 py-2 text-xs text-center"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.unit_price}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].unit_price =
                          e.target.value === "" ? "" : Math.max(0, Number(e.target.value));
                        setItems(copy);
                      }}
                      placeholder="Precio"
                      className="col-span-7 sm:col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => items.length > 1 && setItems(items.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Descuento / Cobertura Obra Social ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950/60 p-3 text-right">
                  <span className="text-xs text-blue-800 dark:text-blue-200 block">Total Final al Paciente</span>
                  <span className="text-lg font-bold text-blue-900 dark:text-blue-100">{formatMoney(draftNet)}</span>
                </div>
              </div>

              {/* Condiciones y Formas de Pago para el PDF */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Formas de pago y condiciones del documento PDF
                </p>

                <div className="grid sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Validez (días)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={validityDays}
                      onChange={(e) => setValidityDays(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Tiempo estimado
                    </label>
                    <input
                      value={estimatedDuration}
                      onChange={(e) => setEstimatedDuration(e.target.value)}
                      placeholder="Ej. 40-60 días"
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Desc. Efvo/Transf. (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cashDiscountPercent}
                      onChange={(e) => setCashDiscountPercent(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                    {draftCashPct > 0 && (
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5">
                        Total: {formatMoney(draftCashTotal)}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Cuotas s/ interés
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={creditInstallments}
                      onChange={(e) => setCreditInstallments(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                    {draftInstallments > 0 && (
                      <p className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold mt-0.5">
                        {draftInstallments}x {formatMoney(draftInstallmentVal)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Condición efectivo / transferencia
                    </label>
                    <input
                      value={cashPaymentNote}
                      onChange={(e) => setCashPaymentNote(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Aclaración adicional (opcional)
                    </label>
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Incluye control post-operatorio"
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Opción pago por prestación (dejar vacío para omitir)
                  </label>
                  <input
                    value={perProcedureNote}
                    onChange={(e) => setPerProcedureNote(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewModal(false);
                    setEditingBudget(null);
                  }}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {editingBudget ? "Guardar Cambios" : "Guardar Presupuesto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Pago */}
      {payBudget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">Registrar Cobro en Caja</h2>
              <button
                onClick={() => setPayBudget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Presupuesto: <strong>{payBudget.title}</strong> ({payBudget.patient_name})
            </p>
            <form onSubmit={submitPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Monto a cobrar ($) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha de pago
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Medio de pago
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayBudget(null)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Confirmar Cobro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Revertir Pago */}
      {revertBudget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">Revertir Pago Registrado</h2>
              <button
                onClick={() => setRevertBudget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p>
                Presupuesto: <strong>{revertBudget.title}</strong> ({revertBudget.patient_name})
              </p>
              <p>
                Pagado actual: <strong className="text-emerald-700 dark:text-emerald-300">{formatMoney(revertBudget.paid_amount)}</strong>
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Al anular un cobro, se descontará del total pagado del presupuesto, volverá a figurar como saldo pendiente y se eliminará el ingreso correspondiente de Caja Diaria.
            </p>

            {(revertBudget.payments?.length ?? 0) > 0 ? (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {revertBudget.payments!.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatMoney(p.amount)}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {formatDateAR(p.date)} · {p.payment_method}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revertingKey !== null}
                      onClick={() => handleRevertPayment(revertBudget.id, p.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {revertingKey === p.id ? "Revirtiendo..." : "Anular"}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                No hay movimientos vinculados en Caja, pero podés restablecer el monto pagado a $ 0.
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevertBudget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Cerrar
              </button>
              {(revertBudget.payments?.length ?? 0) !== 1 && (
                <button
                  type="button"
                  disabled={revertingKey !== null}
                  onClick={() => handleRevertPayment(revertBudget.id, undefined, true)}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {revertingKey === "all"
                    ? "Revirtiendo..."
                    : (revertBudget.payments?.length ?? 0) > 1
                      ? "Anular todos los cobros"
                      : "Restablecer pagado a $ 0"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
