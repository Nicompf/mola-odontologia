"use client";

import { useState } from "react";
import { Bell, CheckCircle2, DollarSign, MessageCircle } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney, PAYMENT_METHODS } from "@/lib/format";
import { buildWhatsAppWebUrl, fillTemplate } from "@/lib/whatsapp";
import { ReceivableItem } from "./types";

export function ReceivablesTab({
  receivables,
  today,
  clinicName,
  balanceTemplate,
  onRefresh,
}: {
  receivables: ReceivableItem[];
  today: string;
  clinicName: string;
  balanceTemplate: string;
  onRefresh: () => Promise<void>;
}) {
  const [collecting, setCollecting] = useState<ReceivableItem | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [collectMethod, setCollectMethod] = useState<string>("Transferencia");
  const [collectDate, setCollectDate] = useState(today);

  const totalPending = receivables.reduce((acc, r) => acc + r.balance, 0);

  async function submitCollect(e: React.FormEvent) {
    e.preventDefault();
    if (!collecting) return;
    const pay = Number(collectAmount);
    if (pay <= 0) return;
    const effectiveDate = collectDate || today;

    if (collecting.kind === "budget") {
      await fetch(`/api/budgets/${collecting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment_amount: pay,
          payment_method: collectMethod,
          payment_date: effectiveDate,
        }),
      });
    } else {
      await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pay_charge",
          charge_id: collecting.id,
          amount: pay,
          payment_method: collectMethod,
          date: effectiveDate,
        }),
      });
    }

    setCollecting(null);
    setCollectAmount("");
    await onRefresh();
  }

  async function sendCollectionNotice(item: ReceivableItem) {
    const msg = fillTemplate(
      balanceTemplate ||
        "Hola {paciente}! Te escribimos de {clinica} para recordarte el saldo pendiente de {monto} ({tratamiento}). Podés abonar por transferencia o en el consultorio.",
      {
        paciente: item.patient_name,
        clinica: clinicName,
        monto: formatMoney(item.balance),
        tratamiento: item.title,
      }
    );

    await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark_notice",
        kind: item.kind,
        id: item.id,
        patient_name: item.patient_name,
        phone: item.patient_phone,
        message: msg,
      }),
    });

    window.open(buildWhatsAppWebUrl(item.patient_phone, msg, true), "_blank", "noopener,noreferrer");
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Saldos por Cobrar</p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">{formatMoney(totalPending)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Cuentas con Saldo Abierto</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{receivables.length}</p>
        </div>
      </div>

      {collecting && (
        <form
          onSubmit={submitCollect}
          className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 p-4 flex flex-wrap items-end gap-3"
        >
          <div className="mr-auto">
            <p className="text-xs font-bold text-blue-950 dark:text-blue-100">
              Cobrar saldo de {collecting.patient_name}
            </p>
            <p className="text-[11px] text-blue-700 dark:text-blue-300">
              {collecting.title} — Saldo actual {formatMoney(collecting.balance)}
            </p>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Importe a cobrar ($)
            </label>
            <input
              type="number"
              required
              min={1}
              value={collectAmount}
              onChange={(e) => setCollectAmount(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-32 font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Fecha de cobro *
            </label>
            <input
              type="date"
              required
              value={collectDate}
              onChange={(e) => setCollectDate(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Medio</label>
            <select
              value={collectMethod}
              onChange={(e) => setCollectMethod(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Registrar Cobro
          </button>
          <button
            type="button"
            onClick={() => setCollecting(null)}
            className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Cancelar
          </button>
        </form>
      )}

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            Seguimiento de Saldos y Avisos de Cobranza
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Registrá pagos parciales o enviá recordatorios de saldo directo por WhatsApp Web
          </p>
        </div>

        {receivables.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            ¡Excelente! No hay saldos pendientes de cobro.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {receivables.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/70"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{item.patient_name}</span>
                    <StatusBadge value={item.status} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {item.title} · Fecha {formatDateAR(item.date)} · Total{" "}
                    {formatMoney(item.total)} · Abonado {formatMoney(item.paid)}
                  </p>
                  {item.last_notice_at && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-300 inline-flex items-center gap-1 font-medium">
                      <Bell className="h-3 w-3" /> Último aviso enviado: {item.last_notice_at}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-bold text-amber-700 dark:text-amber-300 mr-1">
                    Saldo: {formatMoney(item.balance)}
                  </span>
                  <button
                    onClick={() => sendCollectionNotice(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Aviso Cobranza WA
                  </button>
                  <button
                    onClick={() => {
                      setCollecting(item);
                      setCollectAmount(String(item.balance));
                      setCollectDate(today);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <DollarSign className="h-3.5 w-3.5" />
                    Cobrar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
