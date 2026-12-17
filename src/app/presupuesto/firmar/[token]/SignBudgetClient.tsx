"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { CheckCircle2, FileDown, Lock, ShieldCheck } from "lucide-react";
import { SignaturePad } from "@/components/SignaturePad";
import {
  BudgetClinicInfo,
  BudgetPdfData,
  computeBudgetPaymentDetails,
  DEFAULT_BUDGET_INTERRUPTION_TEXT,
  DEFAULT_BUDGET_SCOPE_TEXT,
  downloadBudgetPdf,
  groupItemsByPhase,
} from "@/lib/budget-pdf";
import { formatDateAR, formatMoney } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/whatsapp";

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

export function SignBudgetClient({ token }: { token: string }) {
  const [budget, setBudget] = useState<BudgetPdfData | null>(null);
  const [clinic, setClinic] = useState<BudgetClinicInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [signerName, setSignerName] = useState("");
  const [signerDni, setSignerDni] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const res = await fetch(`/api/budgets/sign/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(data.error ?? "No se pudo cargar el presupuesto.");
          return;
        }
        setBudget(data.budget);
        setClinic(data.clinic);
        if (data.budget?.patient_name) {
          setSignerName(data.budget.patient_name);
        }
      } catch {
        if (!cancelled) setLoadError("Error de conexión al cargar el presupuesto.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!budget) return;
    setSubmitError("");
    if (!signatureDataUrl) {
      setSubmitError("Dibujá tu firma dentro del recuadro antes de confirmar.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/budgets/sign/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signer_name: signerName.trim(),
          signer_dni: signerDni.trim(),
          accepted,
          signature_data_url: signatureDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.budget) {
          setBudget(data.budget);
        }
        setSubmitError(data.error ?? "No se pudo registrar la firma.");
        return;
      }
      if (data.budget) {
        setBudget(data.budget);
      }
      if (data.clinic) {
        setClinic(data.clinic);
      }
    } catch {
      setSubmitError("Error de conexión al enviar tu firma. Intentá nuevamente.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-500">Cargando presupuesto...</p>
      </div>
    );
  }

  if (loadError || !budget || !clinic) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-2 shadow-sm">
          <h1 className="text-base font-bold text-slate-900">Enlace no disponible</h1>
          <p className="text-xs text-slate-500">{loadError || "Presupuesto no encontrado."}</p>
        </div>
      </div>
    );
  }

  const payment = computeBudgetPaymentDetails(budget);
  const phaseGroups = groupItemsByPhase(budget.items, budget.title);
  const isSigned = Boolean(budget.signed_at && budget.signature_data_url);

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-4 sm:px-6 text-slate-900">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Encabezado consultorio */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Image
              src="/images/mola-logo.png"
              alt={clinic.clinic_name}
              width={130}
              height={42}
              className="h-9 w-auto rounded-lg"
            />
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-semibold text-slate-700">
              {clinic.address} · {clinic.city}
            </p>
            <p>Presupuesto válido por {payment.validityDays} días</p>
          </div>
        </div>

        {/* Estado ya firmado */}
        {isSigned && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <h2 className="text-sm font-bold text-emerald-900">
                  Presupuesto firmado electrónicamente
                </h2>
                <p className="text-xs text-emerald-800">
                  Firmante: <strong>{budget.signer_name}</strong> · DNI{" "}
                  <strong>{budget.signer_dni}</strong>
                </p>
                <p className="text-[11px] text-emerald-700">
                  Fecha y hora: {formatSignedTimestampAR(budget.signed_at!)}
                  {budget.signature_hash
                    ? ` · Código: ${budget.signature_hash.slice(0, 16).toUpperCase()}`
                    : ""}
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-white border border-emerald-200 p-3 flex items-center justify-between gap-3 flex-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={budget.signature_data_url}
                alt="Firma del paciente"
                className="h-16 w-auto max-w-full object-contain"
              />
              <button
                type="button"
                onClick={() => void downloadBudgetPdf(budget, clinic)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <FileDown className="h-4 w-4" />
                Descargar PDF firmado
              </button>
            </div>
          </div>
        )}

        {/* Detalle del presupuesto */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
          <div className="border-b border-slate-200 pb-4 space-y-1.5">
            <h1 className="text-lg font-extrabold text-slate-900">{budget.title}</h1>
            <div className="text-xs text-slate-600 space-y-0.5">
              <p>
                <span className="font-semibold text-slate-800">Paciente:</span> {budget.patient_name}
              </p>
              <p>
                <span className="font-semibold text-slate-800">Fecha:</span>{" "}
                {formatDateAR(budget.created_at)} ·{" "}
                <span className="font-semibold text-slate-800">Profesional:</span>{" "}
                {budget.professional_name || `Equipo ${clinic.clinic_name}`}
              </p>
            </div>
          </div>

          {/* Fases y prestaciones */}
          <div className="space-y-4">
            {phaseGroups.map((g, gi) => (
              <div key={gi} className="space-y-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 underline">
                  {g.phase}
                </h2>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {g.items.map((it, ii) => {
                    const sub = it.subtotal ?? Number(it.quantity || 1) * Number(it.unit_price || 0);
                    return (
                      <li
                        key={it.id ?? ii}
                        className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2"
                      >
                        <span>
                          {it.description}
                          {it.tooth ? ` (Pieza ${it.tooth})` : ""}
                          {it.quantity > 1 ? ` x${it.quantity}` : ""}
                        </span>
                        <span className="font-bold text-slate-900 whitespace-nowrap">
                          {formatMoney(sub)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          {/* Totales y formas de pago */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
            <div className="flex items-center justify-between text-sm font-extrabold text-slate-900">
              <span>TOTAL PRESUPUESTO</span>
              <span>{formatMoney(budget.total_amount)}</span>
            </div>
            {budget.discount_amount > 0 && (
              <p>• Cobertura / descuento aplicado: -{formatMoney(budget.discount_amount)}.</p>
            )}
            {payment.cashDiscountPercent > 0 ? (
              <p>
                • Efectivo o transferencia ({payment.cashDiscountPercent}% off):{" "}
                <strong>TOTAL {formatMoney(payment.cashTotal)}</strong>.{" "}
                {payment.cashPaymentNote}
              </p>
            ) : (
              payment.cashPaymentNote && <p>• {payment.cashPaymentNote}</p>
            )}
            {payment.creditInstallments > 0 && (
              <p>
                • Tarjeta de crédito: <strong>{payment.creditInstallments} Cuotas Sin Interés</strong>{" "}
                ({payment.creditInstallments} cuotas de {formatMoney(payment.installmentAmount)}).
              </p>
            )}
            {payment.perProcedureNote && <p>• {payment.perProcedureNote}</p>}
            {budget.notes && <p>• {budget.notes}</p>}
          </div>

          {/* Condiciones */}
          <div className="text-[11px] text-slate-600 space-y-2.5 leading-relaxed">
            <p>
              {payment.estimatedDuration
                ? `El tratamiento completo tiene un tiempo estimado de ${payment.estimatedDuration}, siempre sujeto a la correcta evolución clínica y al cumplimiento de los turnos programados. Este plazo es aproximado y puede extenderse o reducirse algunos días según las necesidades del tratamiento o situaciones imprevistas. `
                : ""}
              {DEFAULT_BUDGET_SCOPE_TEXT}
            </p>
            <div>
              <p className="font-bold text-slate-800 underline mb-0.5">
                Interrupción o abandono del tratamiento:
              </p>
              <p>{DEFAULT_BUDGET_INTERRUPTION_TEXT}</p>
            </div>
          </div>
        </div>

        {/* Formulario de firma */}
        {!isSigned && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Conformidad y Firma Electrónica del Paciente
                </h2>
                <p className="text-[11px] text-slate-500">
                  Completá tus datos y firmá en el recuadro desde tu celular o computadora.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nombre y Apellido completo *
                </label>
                <input
                  required
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Tu nombre y apellido"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  DNI *
                </label>
                <input
                  required
                  inputMode="numeric"
                  value={signerDni}
                  onChange={(e) => setSignerDni(e.target.value)}
                  placeholder="Ej. 35123456"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                Tu firma *
              </label>
              <SignaturePad onChange={setSignatureDataUrl} />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>
                Declaro haber leído en su totalidad el presente presupuesto odontológico, sus
                formas de pago y condiciones de alcance e interrupción, prestando mi conformidad.
              </span>
            </label>

            {submitError && (
              <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {submitting ? "Registrando firma..." : "Confirmar y Firmar Presupuesto"}
            </button>
          </form>
        )}

        <p className="text-center text-[11px] text-slate-400">
          {clinic.clinic_name} · WhatsApp {formatPhoneDisplay(clinic.phone_whatsapp)}
        </p>
      </div>
    </div>
  );
}
