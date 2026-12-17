"use client";

import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney, PAYMENT_METHODS } from "@/lib/format";
import { CashMovement, FinancePayload, ProfessionalFeeRow } from "./types";

export function DailyCashLedgerTab({
  data,
  selectedDate,
  onDateChange,
  professionals,
  onRefresh,
}: {
  data: FinancePayload;
  selectedDate: string;
  onDateChange: (d: string) => void;
  professionals: ProfessionalFeeRow[];
  onRefresh: () => Promise<void>;
}) {
  // Form Caja Diaria
  const [type, setType] = useState<"ingreso" | "egreso">("ingreso");
  const [movDate, setMovDate] = useState("");
  const [category, setCategory] = useState("Consulta / Coseguro");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>("Efectivo");
  const [movPatientId, setMovPatientId] = useState("");
  const [patientQuery, setPatientQuery] = useState("");
  const [newPatDate, setNewPatDate] = useState("");
  const [newPatFirstName, setNewPatFirstName] = useState("");
  const [newPatLastName, setNewPatLastName] = useState("");
  const [savingQuickPatient, setSavingQuickPatient] = useState(false);
  const [movProfId, setMovProfId] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    targetDate?: string;
    isError?: boolean;
  } | null>(null);

  // Modal editar movimiento
  const [editingMov, setEditingMov] = useState<CashMovement | null>(null);
  const [editType, setEditType] = useState<"ingreso" | "egreso">("ingreso");
  const [editDate, setEditDate] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState<string>("Efectivo");
  const [editPatientId, setEditPatientId] = useState("");
  const [editProfId, setEditProfId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  function calcProfessionalFee(profIdStr: string, rawAmount: string | number) {
    const prof = professionals.find((pr) => String(pr.id) === String(profIdStr));
    if (!prof) return null;
    const amt = Number(rawAmount) || 0;
    return {
      prof,
      feeAmount: Math.round((amt * prof.fee_percent) / 100),
    };
  }

  async function createQuickPatient(fallbackDate: string): Promise<number | null> {
    const fullName = [newPatFirstName.trim(), newPatLastName.trim()].filter(Boolean).join(" ");
    const res = await fetch("/api/patients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quick_create: true,
        full_name: fullName,
        created_at: (newPatDate || fallbackDate).trim(),
      }),
    });
    if (!res.ok) return null;
    const result = await res.json();
    const createdId = result.patient?.id ? Number(result.patient.id) : null;
    setNewPatFirstName("");
    setNewPatLastName("");
    setNewPatDate("");
    return createdId;
  }

  async function handleQuickSavePatient() {
    setSavingQuickPatient(true);
    try {
      const createdId = await createQuickPatient(movDate || selectedDate || data.today);
      if (createdId) {
        setMovPatientId(String(createdId));
        await onRefresh();
      }
    } finally {
      setSavingQuickPatient(false);
    }
  }

  async function addCashMovement(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const activeDay = selectedDate || data.today;
    const effectiveDate = movDate || activeDay;

    let resolvedPatientId: number | null =
      movPatientId && movPatientId !== "__new__" && movPatientId !== "__search__"
        ? Number(movPatientId)
        : null;
    if (movPatientId === "__new__") {
      resolvedPatientId = await createQuickPatient(effectiveDate);
    }

    const res = await fetch("/api/cash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: effectiveDate,
        type,
        category,
        description,
        amount: Number(amount),
        payment_method: paymentMethod,
        patient_id: resolvedPatientId,
        professional_id: movProfId ? Number(movProfId) : null,
        check_duplicate: type === "egreso" && Boolean(resolvedPatientId),
      }),
    });
    if (!res.ok) {
      const result = await res.json().catch(() => ({}));
      setFeedback({
        text: result.error ?? "No se pudo registrar el movimiento.",
        targetDate: result.duplicateDate,
        isError: true,
      });
      return;
    }
    setDescription("");
    setAmount("");
    if (movPatientId === "__new__" || movPatientId === "__search__") {
      setMovPatientId("");
    }
    setPatientQuery("");
    if (effectiveDate !== activeDay) {
      setFeedback({
        text: `Movimiento registrado en la fecha ${formatDateAR(effectiveDate)}.`,
        targetDate: effectiveDate,
      });
    }
    await onRefresh();
  }

  function openEditMovement(m: CashMovement) {
    setEditingMov(m);
    setEditType(m.type);
    setEditDate(m.date || selectedDate || data.today);
    setEditCategory(m.category);
    setEditDescription(m.description);
    setEditAmount(String(m.amount));
    setEditMethod(m.payment_method);
    setEditPatientId(m.patient_id ? String(m.patient_id) : "");
    setEditProfId(m.professional_id ? String(m.professional_id) : "");
  }

  async function saveMovementEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMov) return;
    setSavingEdit(true);
    setFeedback(null);
    const activeDay = selectedDate || data.today;
    const effectiveDate = editDate || activeDay;
    try {
      const res = await fetch(`/api/cash/${editingMov.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: effectiveDate,
          type: editType,
          category: editCategory,
          description: editDescription,
          amount: Number(editAmount),
          payment_method: editMethod,
          patient_id: editPatientId ? Number(editPatientId) : null,
          professional_id: editProfId ? Number(editProfId) : null,
        }),
      });
      if (res.ok) {
        setEditingMov(null);
        if (effectiveDate !== activeDay) {
          setFeedback({
            text: `Movimiento actualizado y movido al ${formatDateAR(effectiveDate)}.`,
            targetDate: effectiveDate,
          });
        }
        await onRefresh();
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function deleteMovement(id: number, isRevert = false) {
    setFeedback(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/cash/${id}`, { method: "DELETE" });
      if (res.ok) {
        const result = (await res.json()) as {
          revertedReceivable?: boolean;
          revertedClaim?: boolean;
        };
        if (result.revertedClaim && !result.revertedReceivable) {
          setFeedback({ text: "Cobro revertido correctamente." });
        } else if (isRevert || result.revertedReceivable || result.revertedClaim) {
          setFeedback({
            text: "Cobro revertido: el saldo volvió a figurar como pendiente de cobro.",
          });
        }
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* CAJA DIARIA Y MEDIOS DE COBRO */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Caja Diaria y Medios de Cobro
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Controlá los ingresos, egresos y el arqueo por cada medio de pago del día
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={selectedDate || data.today}
              onChange={(e) => onDateChange(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold"
            />
            {selectedDate !== data.today && (
              <button
                type="button"
                onClick={() => onDateChange(data.today)}
                className="rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-3 py-1.5 text-xs font-semibold hover:bg-blue-100"
              >
                Ir a Hoy
              </button>
            )}
          </div>
        </div>

        {/* KPIs del día */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" /> Ingresos del Día
            </p>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
              {formatMoney(data.daily.summary.ingresos)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ArrowUpRight className="h-4 w-4 text-rose-600" /> Egresos del Día
            </p>
            <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 mt-1">
              {formatMoney(data.daily.summary.egresos)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-blue-600" /> Saldo Neto del Día
            </p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              {formatMoney(data.daily.summary.neto)}
            </p>
          </div>
        </div>

        {/* Arqueo por Medio de Cobro */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
            <CreditCard className="h-4 w-4 text-blue-600" />
            Desglose por Medio de Cobro ({formatDateAR(data.daily.date)})
          </p>
          {data.daily.summary.byMethod.length === 0 ? (
            <p className="text-xs text-slate-400">Sin movimientos registrados en esta fecha.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {data.daily.summary.byMethod.map((m) => (
                <div
                  key={m.payment_method}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-700 dark:text-slate-300">{m.payment_method}</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">{formatMoney(m.net)}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    +{formatMoney(m.ingresos)} / -{formatMoney(m.egresos)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
              feedback.isError
                ? "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                : "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200"
            }`}
          >
            <span>{feedback.text}</span>
            <div className="flex items-center gap-3 shrink-0">
              {feedback.targetDate && (
                <button
                  type="button"
                  onClick={() => {
                    onDateChange(feedback.targetDate!);
                    setFeedback(null);
                  }}
                  className="underline font-bold text-blue-700 dark:text-blue-300"
                >
                  Ver ese día
                </button>
              )}
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className={
                  feedback.isError
                    ? "text-rose-700 dark:text-rose-300 hover:underline"
                    : "text-amber-700 dark:text-amber-300 hover:underline"
                }
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Form movimiento */}
          <form
            onSubmit={addCashMovement}
            className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3"
          >
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Nuevo Movimiento en Caja</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setType("ingreso");
                  setCategory("Consulta / Coseguro");
                }}
                className={`rounded-xl py-2 text-xs font-semibold border ${
                  type === "ingreso"
                    ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                + Ingreso
              </button>
              <button
                type="button"
                onClick={() => {
                  setType("egreso");
                  setCategory("Insumos dentales");
                }}
                className={`rounded-xl py-2 text-xs font-semibold border ${
                  type === "egreso"
                    ? "bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                - Egreso
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Categoría <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Medio de cobro
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white dark:bg-slate-900"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Descripción <span className="font-normal text-slate-400">(opcional)</span>
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Consulta particular / Compra insumos"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Paciente (opcional)
                </label>
                {(() => {
                  const selectedPatient =
                    movPatientId && movPatientId !== "__new__" && movPatientId !== "__search__"
                      ? data.patients.find((p) => String(p.id) === String(movPatientId))
                      : undefined;
                  return (
                    <select
                      value={movPatientId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMovPatientId(val);
                        if (val === "__new__") {
                          setNewPatDate(movDate || selectedDate || data.today);
                          setPatientQuery("");
                        } else if (val === "__search__") {
                          setPatientQuery("");
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white dark:bg-slate-900"
                    >
                      <option value="">-- Ninguno --</option>
                      <option value="__new__">+ Nuevo...</option>
                      <option value="__search__">Buscar paciente...</option>
                      {selectedPatient && (
                        <option value={selectedPatient.id}>
                          {selectedPatient.full_name}
                        </option>
                      )}
                    </select>
                  );
                })()}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Profesional (opcional)
                </label>
                <select
                  value={movProfId}
                  onChange={(e) => setMovProfId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white dark:bg-slate-900"
                >
                  <option value="">-- Ninguno --</option>
                  {professionals.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name} ({pr.fee_percent}%)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {movPatientId === "__search__" && (() => {
              const q = patientQuery.trim().toLowerCase();
              const matches = q
                ? data.patients
                    .filter(
                      (p) =>
                        p.full_name.toLowerCase().includes(q) ||
                        (p.dni ?? "").toLowerCase().includes(q) ||
                        (p.phone ?? "").toLowerCase().includes(q)
                    )
                    .slice(0, 8)
                : [];
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Buscar paciente
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMovPatientId("");
                        setPatientQuery("");
                      }}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Cancelar
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      autoFocus
                      value={patientQuery}
                      onChange={(e) => setPatientQuery(e.target.value)}
                      placeholder="Escribí nombre, DNI o teléfono..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  {q && (
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      {matches.length === 0 ? (
                        <p className="px-2.5 py-2 text-[11px] text-slate-400">
                          No se encontró ningún paciente.
                        </p>
                      ) : (
                        matches.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setMovPatientId(String(p.id));
                              setPatientQuery("");
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors flex items-center justify-between gap-2"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {p.full_name}
                            </span>
                            {p.dni && (
                              <span className="text-[10px] text-slate-400 shrink-0">
                                DNI {p.dni}
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {movPatientId === "__new__" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Nuevo paciente (campos opcionales)
                  </span>
                  <button
                    type="button"
                    onClick={() => setMovPatientId("")}
                    className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={newPatDate || movDate || selectedDate || data.today}
                    onChange={(e) => setNewPatDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      Nombre
                    </label>
                    <input
                      value={newPatFirstName}
                      onChange={(e) => setNewPatFirstName(e.target.value)}
                      placeholder="Nombre"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      Apellido
                    </label>
                    <input
                      value={newPatLastName}
                      onChange={(e) => setNewPatLastName(e.target.value)}
                      placeholder="Apellido"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingQuickPatient}
                  onClick={() => void handleQuickSavePatient()}
                  className="w-full rounded-lg bg-slate-800 dark:bg-slate-700 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50"
                >
                  {savingQuickPatient ? "Guardando paciente..." : "Guardar paciente ahora"}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {type === "ingreso" ? "Fecha de cobro *" : "Fecha de pago *"}
                </label>
                <input
                  type="date"
                  required
                  value={movDate || selectedDate || data.today}
                  onChange={(e) => setMovDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Importe ($) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </div>
            </div>

            {type === "ingreso" && (() => {
              const calc = calcProfessionalFee(movProfId, amount);
              if (!calc) return null;
              return (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-2 text-[11px] space-y-0.5">
                  <div className="flex items-center justify-between font-semibold text-blue-900 dark:text-blue-200">
                    <span>Honorario ({calc.prof.fee_percent}% acordado):</span>
                    <span>{formatMoney(calc.feeAmount)}</span>
                  </div>
                  <p className="text-[10px] text-blue-700 dark:text-blue-300">
                    Se suma automáticamente en Honorarios por Profesional (Gastos, Honorarios y Flujo).
                  </p>
                </div>
              );
            })()}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Registrar Movimiento
            </button>
          </form>

          {/* Movimientos del día */}
          <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tipo</th>
                  <th className="px-4 py-3 font-semibold">Detalle / Profesional</th>
                  <th className="px-4 py-3 font-semibold">Medio</th>
                  <th className="px-4 py-3 font-semibold text-right">Importe</th>
                  <th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.daily.movements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No hay movimientos cargados para {formatDateAR(data.daily.date)}.
                    </td>
                  </tr>
                ) : (
                  data.daily.movements.map((m) => {
                    const feeInfo =
                      m.type === "ingreso" && m.professional_id
                        ? calcProfessionalFee(String(m.professional_id), m.amount)
                        : null;
                    const primaryLabel =
                      m.description ||
                      m.patient_name ||
                      m.category ||
                      (m.type === "ingreso" ? "Ingreso en caja" : "Egreso en caja");
                    const subParts = [
                      m.patient_name && m.description && !m.description.includes(m.patient_name)
                        ? m.patient_name
                        : null,
                      m.category,
                      m.professional_name,
                      feeInfo
                        ? `Hon. ${feeInfo.prof.fee_percent}%: ${formatMoney(feeInfo.feeAmount)}`
                        : null,
                    ].filter(Boolean);
                    return (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="px-4 py-3">
                        <StatusBadge value={m.type} />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {primaryLabel}
                        </p>
                        {subParts.length > 0 && (
                          <p className="text-slate-400">{subParts.join(" · ")}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.payment_method}</td>
                      <td
                        className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                          m.type === "ingreso" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {m.type === "ingreso" ? "+" : "-"}
                        {formatMoney(m.amount)}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {m.type === "ingreso" &&
                            (Boolean(m.budget_id) ||
                              Boolean(m.charge_id) ||
                              Boolean(m.claim_id) ||
                              m.category === "Cobro presupuesto" ||
                              m.category === "Cobro cuenta corriente" ||
                              m.category === "Liquidación Obra Social") && (
                              <button
                                type="button"
                                disabled={busyId === m.id}
                                onClick={() => void deleteMovement(m.id, true)}
                                title="Volver atrás: anular cobro y devolverlo como pendiente"
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Volver atrás
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() => openEditMovement(m)}
                            className="p-1 text-slate-400 hover:text-blue-600 disabled:opacity-50"
                            title="Editar movimiento"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() => void deleteMovement(m.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-50"
                            title="Eliminar movimiento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Modal Editar Movimiento */}
      {editingMov && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                Editar Movimiento en Caja
              </h2>
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={saveMovementEdit} className="space-y-3">
              {!(editingMov.budget_id || editingMov.charge_id || editingMov.claim_id) && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditType("ingreso")}
                    className={`rounded-xl py-2 text-xs font-semibold border ${
                      editType === "ingreso"
                        ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200"
                        : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    + Ingreso
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditType("egreso")}
                    className={`rounded-xl py-2 text-xs font-semibold border ${
                      editType === "egreso"
                        ? "bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200"
                        : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    - Egreso
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {editType === "ingreso" ? "Fecha de cobro *" : "Fecha de pago *"}
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Importe ($) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Categoría <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <input
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Medio
                  </label>
                  <select
                    value={editMethod}
                    onChange={(e) => setEditMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white dark:bg-slate-900"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Descripción <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Paciente (opcional)
                  </label>
                  <select
                    value={editPatientId}
                    onChange={(e) => setEditPatientId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white dark:bg-slate-900"
                  >
                    <option value="">-- Ninguno --</option>
                    {data.patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Profesional (opcional)
                  </label>
                  <select
                    value={editProfId}
                    onChange={(e) => setEditProfId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white dark:bg-slate-900"
                  >
                    <option value="">-- Ninguno --</option>
                    {professionals.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.name} ({pr.fee_percent}%)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editType === "ingreso" && (() => {
                const calc = calcProfessionalFee(editProfId, editAmount);
                if (!calc) return null;
                return (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-2 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between font-semibold text-blue-900 dark:text-blue-200">
                      <span>Honorario ({calc.prof.fee_percent}% acordado):</span>
                      <span>{formatMoney(calc.feeAmount)}</span>
                    </div>
                    <p className="text-[10px] text-blue-700 dark:text-blue-300">
                      Se actualiza automáticamente en Honorarios por Profesional.
                    </p>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMov(null)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingEdit ? "Guardando..." : "Guardar Cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
