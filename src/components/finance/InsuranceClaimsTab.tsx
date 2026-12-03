"use client";

import { useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, RotateCcw, Send, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney, todayISO } from "@/lib/format";
import { Claim, Insurance } from "./types";

const CLAIM_STATUSES = ["Todas", "Pendiente", "Presentada", "Observada", "Cobrada"] as const;
const SHORT_MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function addMonthsMonthISO(monthsAhead: number): string {
  const [yStr, mStr] = todayISO().slice(0, 7).split("-");
  const dt = new Date(Number(yStr), (Number(mStr) || 1) - 1 + monthsAhead, 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

function formatMonthAR(ym?: string): string {
  if (!ym || ym.length < 7) return "Sin definir";
  const [y, m] = ym.slice(0, 7).split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${SHORT_MONTHS[idx]} ${y}` : ym;
}

export function InsuranceClaimsTab({
  insurances,
  claims,
  onRefresh,
}: {
  insurances: Insurance[];
  claims: Claim[];
  onRefresh: () => Promise<void>;
}) {
  const [filterIns, setFilterIns] = useState("Todas");
  const [filterStatus, setFilterStatus] = useState<string>("Todas");
  const [filterMonth, setFilterMonth] = useState<string>("");

  // Form convenio
  const [insName, setInsName] = useState("");
  const [insPlan, setInsPlan] = useState("");
  const [insNote, setInsNote] = useState("");

  // Form prestación
  const [claimInsId, setClaimInsId] = useState(
    insurances[0]?.id ? String(insurances[0].id) : ""
  );
  const [claimPatient, setClaimPatient] = useState("");
  const [claimCode, setClaimCode] = useState("");
  const [claimProc, setClaimProc] = useState("");
  const [claimAmount, setClaimAmount] = useState("");
  const [expectedPayMonth, setExpectedPayMonth] = useState(() => addMonthsMonthISO(2));

  // Modal/inline observación
  const [observingClaim, setObservingClaim] = useState<Claim | null>(null);
  const [obsReason, setObsReason] = useState("");
  const [confirmDeleteInsId, setConfirmDeleteInsId] = useState<number | null>(null);
  const [deletingInsId, setDeletingInsId] = useState<number | null>(null);

  async function addInsurance(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/insurances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: insName,
        plan: insPlan,
        coverage_note: insNote,
        copay_percent: 0,
      }),
    });
    if (res.ok) {
      setInsName("");
      setInsPlan("");
      setInsNote("");
      await onRefresh();
    }
  }

  async function deleteInsurance(insId: number) {
    setDeletingInsId(insId);
    try {
      const res = await fetch(`/api/insurances/${insId}`, { method: "DELETE" });
      if (res.ok) {
        if (claimInsId === String(insId)) setClaimInsId("");
        if (filterIns === String(insId)) setFilterIns("Todas");
        setConfirmDeleteInsId(null);
        await onRefresh();
      }
    } finally {
      setDeletingInsId(null);
    }
  }

  async function addClaim(e: React.FormEvent) {
    e.preventDefault();
    const targetInsId = claimInsId || (insurances[0]?.id ? String(insurances[0].id) : "");
    const res = await fetch("/api/insurances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "claim",
        insurance_id: Number(targetInsId),
        patient_name: claimPatient,
        procedure_code: claimCode,
        procedure_name: claimProc,
        amount: Number(claimAmount),
        expected_payment_month: expectedPayMonth,
      }),
    });
    if (res.ok) {
      setClaimPatient("");
      setClaimCode("");
      setClaimProc("");
      setClaimAmount("");
      await onRefresh();
    }
  }

  async function updateClaimPaymentMonth(claimId: number, nextMonth: string) {
    await fetch(`/api/insurances/${claimId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "claim",
        expected_payment_month: nextMonth,
      }),
    });
    await onRefresh();
  }

  async function revertClaimPayment(claim: Claim) {
    await fetch(`/api/insurances/${claim.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "claim",
        action: "revert_payment",
      }),
    });
    await onRefresh();
  }

  async function updateClaimStatus(
    claim: Claim,
    status: string,
    options?: { registerCash?: boolean; observationReason?: string }
  ) {
    await fetch(`/api/insurances/${claim.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "claim",
        status,
        register_cash: options?.registerCash ?? false,
        observation_reason: options?.observationReason ?? "",
      }),
    });
    setObservingClaim(null);
    setObsReason("");
    await onRefresh();
  }

  const filtered = claims.filter((c) => {
    if (filterIns !== "Todas" && String(c.insurance_id) !== filterIns) return false;
    if (filterStatus !== "Todas" && c.status !== filterStatus) return false;
    if (filterMonth && (c.expected_payment_month || c.period) !== filterMonth) return false;
    return true;
  });

  // Proyección de cobros pendientes agrupada por mes estimado de pago
  const scheduledTotals = Array.from(
    claims
      .filter((c) => c.status !== "Cobrada" && Boolean(c.expected_payment_month))
      .reduce((acc, c) => {
        const m = c.expected_payment_month!;
        acc.set(m, (acc.get(m) ?? 0) + c.amount);
        return acc;
      }, new Map<string, number>())
      .entries()
  ).sort(([a], [b]) => a.localeCompare(b));

  const sumByStatus = (st: string) =>
    claims.filter((c) => c.status === st).reduce((acc, c) => acc + c.amount, 0);
  const countByStatus = (st: string) => claims.filter((c) => c.status === st).length;

  return (
    <div className="space-y-6">
      {/* KPIs por estado de prestación */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Pendientes de Presentar</span>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            {formatMoney(sumByStatus("Pendiente"))}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{countByStatus("Pendiente")} prestaciones</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Presentadas</span>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            {formatMoney(sumByStatus("Presentada"))}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{countByStatus("Presentada")} en auditoría</p>
        </div>
        <div className="rounded-2xl bg-orange-50/70 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/60 p-4 shadow-sm">
          <span className="text-xs font-semibold text-orange-800 dark:text-orange-200">Observadas / Débito</span>
          <p className="text-xl font-bold text-orange-900 dark:text-orange-100 mt-1">
            {formatMoney(sumByStatus("Observada"))}
          </p>
          <p className="text-[11px] text-orange-700 dark:text-orange-300">
            {countByStatus("Observada")} para revisar y re-presentar
          </p>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 p-4 shadow-sm">
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">Cobradas</span>
          <p className="text-xl font-bold text-emerald-900 mt-1">
            {formatMoney(sumByStatus("Cobrada"))}
          </p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
            {countByStatus("Cobrada")} liquidadas en Caja
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Convenios */}
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={addInsurance}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3"
          >
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Agregar Obra Social / Prepaga</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={insName}
                onChange={(e) => setInsName(e.target.value)}
                placeholder="Nombre (ej. OMINT)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={insPlan}
                onChange={(e) => setInsPlan(e.target.value)}
                placeholder="Planes"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <input
              value={insNote}
              onChange={(e) => setInsNote(e.target.value)}
              placeholder="Cobertura / detalles del convenio"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Guardar Convenio
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-sm">
            {insurances.map((ins) => {
              const isConfirming = confirmDeleteInsId === ins.id;
              return (
                <div key={ins.id} className="p-3.5 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {ins.name}{" "}
                      {ins.plan && <span className="font-normal text-blue-700 dark:text-blue-300">({ins.plan})</span>}
                    </p>
                    {ins.coverage_note && (
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{ins.coverage_note}</p>
                    )}
                  </div>
                  {isConfirming ? (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={deletingInsId === ins.id}
                        onClick={() => void deleteInsurance(ins.id)}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {deletingInsId === ins.id ? "..." : "Eliminar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteInsId(null)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteInsId(ins.id)}
                      title={`Eliminar ${ins.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Prestaciones por Obra Social */}
        <div className="lg:col-span-8 space-y-4">
          <form
            onSubmit={addClaim}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3"
          >
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              Cargar Prestación / Orden para Liquidación
            </h3>
            <div className="grid sm:grid-cols-3 gap-2.5">
              <select
                value={claimInsId || (insurances[0]?.id ? String(insurances[0].id) : "")}
                onChange={(e) => setClaimInsId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white dark:bg-slate-900"
              >
                {insurances.map((ins) => (
                  <option key={ins.id} value={ins.id}>
                    {ins.name}
                  </option>
                ))}
              </select>
              <input
                required
                value={claimPatient}
                onChange={(e) => setClaimPatient(e.target.value)}
                placeholder="Paciente *"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                placeholder="Código (ej. 02.01)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5">
              <input
                required
                value={claimProc}
                onChange={(e) => setClaimProc(e.target.value)}
                placeholder="Prestación realizada *"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="number"
                required
                min={1}
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                placeholder="Importe ($) *"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-blue-600" />
                  Mes de cobro estimado:
                </span>
                <input
                  type="month"
                  required
                  value={expectedPayMonth}
                  onChange={(e) => setExpectedPayMonth(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                />
                <div className="inline-flex items-center gap-1">
                  {[1, 2, 3].map((mAhead) => {
                    const targetYm = addMonthsMonthISO(mAhead);
                    const activePreset = expectedPayMonth === targetYm;
                    return (
                      <button
                        key={mAhead}
                        type="button"
                        onClick={() => setExpectedPayMonth(targetYm)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold border transition-colors ${
                          activePreset
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        +{mAhead} {mAhead === 1 ? "mes" : "meses"}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Registrar Prestación
              </button>
            </div>
          </form>

          {/* Proyección de cobros por mes estimado */}
          {scheduledTotals.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-sm flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mr-1">
                Próximos cobros estimados:
              </span>
              {scheduledTotals.map(([ym, total]) => {
                const isSelected = filterMonth === ym;
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => setFilterMonth(isSelected ? "" : ym)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold border transition-colors ${
                      isSelected
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                    }`}
                  >
                    <span>{formatMonthAR(ym)}:</span>
                    <span className="font-bold">{formatMoney(total)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Filtros */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center gap-2.5">
            <select
              value={filterIns}
              onChange={(e) => setFilterIns(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900"
            >
              <option value="Todas">Todas las Obras Sociales</option>
              {insurances.map((ins) => (
                <option key={ins.id} value={String(ins.id)}>
                  {ins.name}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5">
              <input
                type="month"
                aria-label="Filtrar por mes de cobro estimado"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900"
              />
              {filterMonth && (
                <button
                  type="button"
                  onClick={() => setFilterMonth("")}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline px-1"
                >
                  Todos los meses
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 ml-auto">
              {CLAIM_STATUSES.map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filterStatus === st
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Motivo observación */}
          {observingClaim && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateClaimStatus(observingClaim, "Observada", {
                  observationReason: obsReason,
                });
              }}
              className="rounded-2xl border border-orange-200 bg-orange-50 dark:bg-orange-950/60 p-4 flex flex-wrap items-end gap-3"
            >
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-bold text-orange-900 dark:text-orange-100 mb-1">
                  Motivo de observación para {observingClaim.patient_name} (
                  {observingClaim.insurance_name})
                </label>
                <input
                  required
                  value={obsReason}
                  onChange={(e) => setObsReason(e.target.value)}
                  placeholder="Ej. Falta firma del afiliado / Falta Rx preoperatoria"
                  className="w-full rounded-xl border border-orange-300 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
              >
                Guardar Observación
              </button>
              <button
                type="button"
                onClick={() => setObservingClaim(null)}
                className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Cancelar
              </button>
            </form>
          )}

          {/* Tabla Prestaciones */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Obra Social</th>
                  <th className="px-4 py-3">Paciente / Prestación</th>
                  <th className="px-4 py-3 text-right">Importe</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Seguimiento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No hay prestaciones con esos filtros.
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="px-4 py-3 space-y-1">
                        <p className="font-bold text-slate-900 dark:text-slate-100">{c.insurance_name}</p>
                        <p className="text-[11px] text-slate-400">Consumo: {formatMonthAR(c.period)}</p>
                        {c.status !== "Cobrada" ? (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                              Cobro:
                            </span>
                            <input
                              type="month"
                              value={c.expected_payment_month || ""}
                              aria-label={`Mes estimado de cobro para ${c.patient_name}`}
                              onChange={(e) => void updateClaimPaymentMonth(c.id, e.target.value)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                            />
                          </div>
                        ) : (
                          c.expected_payment_month && (
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                              Cobro est.: {formatMonthAR(c.expected_payment_month)}
                            </p>
                          )
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{c.patient_name}</p>
                        <p className="text-slate-500 dark:text-slate-400">
                          {c.procedure_code ? `[${c.procedure_code}] ` : ""}
                          {c.procedure_name}
                        </p>
                        {c.observation_reason && (
                          <p className="text-[11px] text-orange-700 dark:text-orange-300 font-semibold mt-0.5 inline-flex items-center gap-1">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            {c.observation_reason}
                          </p>
                        )}
                        {c.presented_at && c.status !== "Pendiente" && (
                          <p className="text-[11px] text-slate-400">
                            Presentada: {formatDateAR(c.presented_at)}
                            {c.collected_at ? ` · Cobrada: ${formatDateAR(c.collected_at)}` : ""}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatMoney(c.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={c.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {c.status === "Pendiente" && (
                            <button
                              onClick={() => updateClaimStatus(c, "Presentada")}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 px-2.5 py-1.5 font-semibold"
                            >
                              <Send className="h-3 w-3" /> Presentar
                            </button>
                          )}
                          {c.status === "Observada" && (
                            <button
                              onClick={() => updateClaimStatus(c, "Presentada")}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 px-2.5 py-1.5 font-semibold"
                            >
                              <RotateCcw className="h-3 w-3" /> Re-presentar
                            </button>
                          )}
                          {(c.status === "Presentada" || c.status === "Pendiente") && (
                            <button
                              onClick={() => {
                                setObservingClaim(c);
                                setObsReason(c.observation_reason || "");
                              }}
                              className="rounded-lg bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 hover:bg-orange-100 px-2.5 py-1.5 font-semibold"
                            >
                              Observar
                            </button>
                          )}
                          {c.status !== "Cobrada" ? (
                            <button
                              onClick={() => updateClaimStatus(c, "Cobrada", { registerCash: true })}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 px-2.5 py-1.5 font-semibold"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Cobrar → Caja
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void revertClaimPayment(c)}
                              title="Anular cobro de Caja y volver a pendiente para cobrar"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 px-2.5 py-1.5 font-semibold"
                            >
                              <RotateCcw className="h-3 w-3" /> Volver atrás
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
