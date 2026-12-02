"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, Send } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney } from "@/lib/format";
import { Claim, Insurance } from "./types";

const CLAIM_STATUSES = ["Todas", "Pendiente", "Presentada", "Observada", "Cobrada"] as const;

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

  // Form convenio
  const [insName, setInsName] = useState("");
  const [insPlan, setInsPlan] = useState("");
  const [insNote, setInsNote] = useState("");
  const [insCopay, setInsCopay] = useState("0");

  // Form prestación
  const [claimInsId, setClaimInsId] = useState(
    insurances[0]?.id ? String(insurances[0].id) : ""
  );
  const [claimPatient, setClaimPatient] = useState("");
  const [claimCode, setClaimCode] = useState("");
  const [claimProc, setClaimProc] = useState("");
  const [claimAmount, setClaimAmount] = useState("");

  // Modal/inline observación
  const [observingClaim, setObservingClaim] = useState<Claim | null>(null);
  const [obsReason, setObsReason] = useState("");

  async function addInsurance(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/insurances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: insName,
        plan: insPlan,
        coverage_note: insNote,
        copay_percent: Number(insCopay || 0),
      }),
    });
    if (res.ok) {
      setInsName("");
      setInsPlan("");
      setInsNote("");
      setInsCopay("0");
      await onRefresh();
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
    return true;
  });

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
            <div className="grid grid-cols-3 gap-2">
              <input
                value={insNote}
                onChange={(e) => setInsNote(e.target.value)}
                placeholder="Cobertura"
                className="col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={insCopay}
                onChange={(e) => setInsCopay(e.target.value)}
                placeholder="% coseg."
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Guardar Convenio
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-sm">
            {insurances.map((ins) => (
              <div key={ins.id} className="p-3.5 flex items-start justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {ins.name}{" "}
                    {ins.plan && <span className="font-normal text-blue-700 dark:text-blue-300">({ins.plan})</span>}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">{ins.coverage_note}</p>
                </div>
                <span className="font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                  Coseg. {ins.copay_percent}%
                </span>
              </div>
            ))}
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
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Registrar Prestación
            </button>
          </form>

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
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900 dark:text-slate-100">{c.insurance_name}</p>
                        <p className="text-[11px] text-slate-400">Período {c.period}</p>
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
                          {c.status !== "Cobrada" && (
                            <button
                              onClick={() => updateClaimStatus(c, "Cobrada", { registerCash: true })}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 px-2.5 py-1.5 font-semibold"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Cobrar → Caja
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
