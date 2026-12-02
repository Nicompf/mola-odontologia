"use client";

import { useState } from "react";
import { BarChart3, Building2, CheckCircle2, Plus, Receipt, Trash2, TrendingUp, Users } from "lucide-react";
import { formatDateAR, formatMoney, PAYMENT_METHODS } from "@/lib/format";
import { FinancePayload, FixedExpenseRow, ProfessionalFeeRow } from "./types";

const EXPENSE_CATEGORIES = [
  "Alquiler del lugar",
  "Luz",
  "Agua",
  "Gas",
  "Internet y telefonía",
  "Expensas / Municipal",
  "Impuestos y tasas",
  "Insumos dentales",
  "Laboratorio protésico",
  "Mantenimiento y equipos",
  "Sueldos y recepción",
  "Marketing y redes",
  "Otros gastos",
];

export function MonthlyResultsTab({
  data,
  selectedMonth,
  onMonthChange,
  onRefresh,
}: {
  data: FinancePayload;
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expMethod, setExpMethod] = useState<string>("Transferencia");
  const [expDate, setExpDate] = useState("");

  const [payingFee, setPayingFee] = useState<ProfessionalFeeRow | null>(null);
  const [feeAmount, setFeeAmount] = useState("");
  const [feeMethod, setFeeMethod] = useState<string>("Transferencia");

  const [showAddFixed, setShowAddFixed] = useState(false);
  const [fixedName, setFixedName] = useState("");
  const [fixedDefaultAmount, setFixedDefaultAmount] = useState("");
  const [fixedDueDay, setFixedDueDay] = useState("10");

  const [editedAmounts, setEditedAmounts] = useState<Record<number, string>>({});
  const [payingFixedId, setPayingFixedId] = useState<number | null>(null);
  const [fixedError, setFixedError] = useState("");

  async function addFixedExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!fixedName.trim()) return;
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_fixed_expense",
        name: fixedName.trim(),
        category: fixedName.trim(),
        default_amount: Number(fixedDefaultAmount || 0),
        due_day: Number(fixedDueDay || 10),
      }),
    });
    if (res.ok) {
      setFixedName("");
      setFixedDefaultAmount("");
      setFixedDueDay("10");
      setShowAddFixed(false);
      await onRefresh();
    }
  }

  async function saveFixedDefaultAmount(fe: FixedExpenseRow) {
    const draft = editedAmounts[fe.id];
    if (draft === undefined) return;
    const nextAmount = Math.max(0, Number(draft || 0));
    if (!Number.isFinite(nextAmount) || nextAmount === fe.default_amount) {
      setEditedAmounts((prev) => {
        const copy = { ...prev };
        delete copy[fe.id];
        return copy;
      });
      return;
    }
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_fixed_expense",
        fixed_expense_id: fe.id,
        default_amount: nextAmount,
      }),
    });
    if (res.ok) {
      setEditedAmounts((prev) => {
        const copy = { ...prev };
        delete copy[fe.id];
        return copy;
      });
      await onRefresh();
    }
  }

  async function payFixedOneClick(fe: FixedExpenseRow) {
    setFixedError("");
    const rawDraft = editedAmounts[fe.id];
    const amountToPay = rawDraft !== undefined ? Number(rawDraft) : fe.default_amount;
    if (!Number.isFinite(amountToPay) || amountToPay <= 0) {
      setFixedError(`Ingresá un monto habitual mayor a $ 0 en "${fe.name}" para poder pagar.`);
      return;
    }

    const activeMonth = selectedMonth || data.today.slice(0, 7);
    let payDate = data.today;
    if (activeMonth !== data.today.slice(0, 7)) {
      const [yStr, mStr] = activeMonth.split("-");
      const maxDay = new Date(Number(yStr), Number(mStr), 0).getDate();
      const clampedDay = Math.min(fe.due_day, maxDay);
      payDate = `${activeMonth}-${String(clampedDay).padStart(2, "0")}`;
    }

    setPayingFixedId(fe.id);
    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pay_fixed_expense",
          fixed_expense_id: fe.id,
          amount: amountToPay,
          date: payDate,
          payment_method: "Transferencia",
          update_default: true,
        }),
      });
      if (res.ok) {
        setEditedAmounts((prev) => {
          const copy = { ...prev };
          delete copy[fe.id];
          return copy;
        });
        await onRefresh();
      }
    } finally {
      setPayingFixedId(null);
    }
  }

  async function deleteExpenseMovement(id: number) {
    const res = await fetch(`/api/cash/${id}`, { method: "DELETE" });
    if (res.ok) {
      await onRefresh();
    }
  }

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/cash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: expDate || data.today,
        type: "egreso",
        category: expCategory,
        description: expDesc,
        amount: Number(expAmount),
        payment_method: expMethod,
      }),
    });
    if (res.ok) {
      setExpDesc("");
      setExpAmount("");
      await onRefresh();
    }
  }

  async function submitFeePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payingFee) return;
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "pay_fee",
        professional_id: payingFee.id,
        amount: Number(feeAmount),
        payment_method: feeMethod,
        date: data.today,
        description: `Liquidación honorarios ${selectedMonth || data.monthly.month} - ${payingFee.name}`,
      }),
    });
    if (res.ok) {
      setPayingFee(null);
      setFeeAmount("");
      await onRefresh();
    }
  }

  const m = data.monthly;
  const maxBar = Math.max(
    1,
    ...m.cashFlow.map((d) => Math.max(d.ingresos, d.egresos))
  );

  return (
    <div className="space-y-6">
      {/* Header + Selector de Mes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Resultado del Mes, Gastos, Honorarios y Flujo de Caja
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rentabilidad mensual, liquidación de profesionales y evolución diaria de caja
          </p>
        </div>
        <input
          type="month"
          value={selectedMonth || m.month}
          onChange={(e) => onMonthChange(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold"
        />
      </div>

      {/* Resultado del Mes (P&L) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Ingresos del Mes</span>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">{formatMoney(m.ingresos)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Cobros y liquidaciones ingresadas</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Gastos Operativos</span>
          <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 mt-1">
            {formatMoney(m.gastosOperativos)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Incluye {formatMoney(m.gastosFijos)} de gastos fijos
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Honorarios Abonados</span>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">{formatMoney(m.honorarios)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Liquidados a profesionales</p>
        </div>
        <div className="rounded-2xl bg-blue-600 text-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-100">Resultado Neto del Mes</span>
            <TrendingUp className="h-4 w-4 text-blue-100" />
          </div>
          <p className="text-2xl font-bold mt-1">{formatMoney(m.resultado)}</p>
          <p className="text-[11px] text-blue-100 mt-1">Margen neto: {m.margenPercent}%</p>
        </div>
      </div>

      {/* Flujo de Caja del Mes */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Flujo de Caja ({m.month})</h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" /> Ingresos
            </span>
            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500 inline-block" /> Egresos
            </span>
          </div>
        </div>

        {m.cashFlow.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            No hay movimientos registrados en este mes.
          </p>
        ) : (
          <>
            {/* Gráfico simple de barras */}
            <div className="flex items-end gap-3 h-40 pt-4 pb-2 px-2 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
              {m.cashFlow.map((day) => {
                const inH = Math.max(4, Math.round((day.ingresos / maxBar) * 110));
                const outH = Math.max(4, Math.round((day.egresos / maxBar) * 110));
                return (
                  <div key={day.date} className="flex flex-col items-center gap-1.5 min-w-[54px]">
                    <div className="flex items-end gap-1 h-[112px]">
                      <div
                        title={`Ingresos: ${formatMoney(day.ingresos)}`}
                        style={{ height: `${day.ingresos > 0 ? inH : 2}px` }}
                        className="w-4 rounded-t bg-blue-600"
                      />
                      <div
                        title={`Egresos: ${formatMoney(day.egresos)}`}
                        style={{ height: `${day.egresos > 0 ? outH : 2}px` }}
                        className="w-4 rounded-t bg-rose-500"
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {day.date.slice(8, 10)}/{day.date.slice(5, 7)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Tabla flujo diario */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Fecha</th>
                    <th className="px-3 py-2 font-semibold text-right">Ingresos</th>
                    <th className="px-3 py-2 font-semibold text-right">Egresos</th>
                    <th className="px-3 py-2 font-semibold text-right">Neto Día</th>
                    <th className="px-3 py-2 font-semibold text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {m.cashFlow.map((d) => (
                    <tr key={d.date}>
                      <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                        {formatDateAR(d.date)}
                      </td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                        +{formatMoney(d.ingresos)}
                      </td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-300 font-semibold">
                        -{formatMoney(d.egresos)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatMoney(d.neto)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-blue-700 dark:text-blue-300">
                        {formatMoney(d.acumulado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Honorarios por Profesional */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-blue-600" />
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Honorarios por Profesional</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Profesional</th>
                <th className="px-4 py-2.5 font-semibold text-right">Producción Cobrada</th>
                <th className="px-4 py-2.5 font-semibold text-right">% Acordado</th>
                <th className="px-4 py-2.5 font-semibold text-right">Honorario Calc.</th>
                <th className="px-4 py-2.5 font-semibold text-right">Liquidado</th>
                <th className="px-4 py-2.5 font-semibold text-right">Pendiente</th>
                <th className="px-4 py-2.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.professionalFees.map((pf) => (
                <tr key={pf.id}>
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900 dark:text-slate-100">{pf.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{pf.specialty}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-800 dark:text-slate-200">
                    {formatMoney(pf.produccion_mes)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">{pf.fee_percent}%</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                    {formatMoney(pf.honorario_calculado)}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                    {formatMoney(pf.honorario_pagado)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-amber-700 dark:text-amber-300">
                    {formatMoney(pf.pendiente_liquidar)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => {
                        setPayingFee(pf);
                        setFeeAmount(
                          String(pf.pendiente_liquidar > 0 ? pf.pendiente_liquidar : 50000)
                        );
                      }}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Liquidar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {payingFee && (
          <form
            onSubmit={submitFeePayment}
            className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/60 dark:bg-blue-950/40 p-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                Liquidar honorarios a {payingFee.name}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-300">Se registrará como egreso en Caja</p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Monto ($)
              </label>
              <input
                type="number"
                required
                min={1}
                value={feeAmount}
                onChange={(e) => setFeeAmount(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-32"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Medio</label>
              <select
                value={feeMethod}
                onChange={(e) => setFeeMethod(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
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
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar Pago
            </button>
            <button
              type="button"
              onClick={() => setPayingFee(null)}
              className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
          </form>
        )}
      </div>

      {/* Gastos Fijos del Lugar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Gastos Fijos del Consultorio ({m.month})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Alquiler del lugar, luz, agua, gas, internet, expensas y servicios recurrentes
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Abonado en el mes: {formatMoney(m.gastosFijos)}
            </span>
            <button
              type="button"
              onClick={() => setShowAddFixed((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar gasto fijo
            </button>
          </div>
        </div>

        {showAddFixed && (
          <form
            onSubmit={addFixedExpense}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Concepto *
              </label>
              <input
                required
                value={fixedName}
                onChange={(e) => setFixedName(e.target.value)}
                placeholder="Ej. Seguro consultorio / Alarma / Limpieza"
                className="w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Monto habitual ($)
              </label>
              <input
                type="number"
                min={0}
                value={fixedDefaultAmount}
                onChange={(e) => setFixedDefaultAmount(e.target.value)}
                placeholder="0"
                className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-32"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Día venc.
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={fixedDueDay}
                onChange={(e) => setFixedDueDay(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-20"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setShowAddFixed(false)}
              className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Gasto fijo</th>
                <th className="px-4 py-2.5 font-semibold">Vencimiento</th>
                <th className="px-4 py-2.5 font-semibold text-right">Monto habitual</th>
                <th className="px-4 py-2.5 font-semibold text-right">Estado en {m.month}</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.fixedExpenses.map((fe) => {
                const paid = fe.paid_this_month > 0;
                const currentValue =
                  editedAmounts[fe.id] !== undefined
                    ? editedAmounts[fe.id]
                    : fe.default_amount > 0
                      ? String(fe.default_amount)
                      : "";
                return (
                  <tr key={fe.id}>
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">{fe.name}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">Día {fe.due_day} de cada mes</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <span className="text-slate-400 font-semibold">$</span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={currentValue}
                          placeholder="0"
                          aria-label={`Monto habitual de ${fe.name}`}
                          onChange={(e) => {
                            setFixedError("");
                            setEditedAmounts((prev) => ({ ...prev, [fe.id]: e.target.value }));
                          }}
                          onBlur={() => void saveFixedDefaultAmount(fe)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {paid ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Pagado {formatMoney(fe.paid_this_month)}
                          {fe.last_paid_date ? ` · ${formatDateAR(fe.last_paid_date)}` : ""}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Pendiente
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {paid ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/15 dark:bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pagado
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={payingFixedId === fe.id}
                          onClick={() => void payFixedOneClick(fe)}
                          className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          {payingFixedId === fe.id ? "Pagando..." : "Pagar"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {fixedError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
            {fixedError}
          </p>
        )}
      </div>

      {/* Gastos del Mes */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={addExpense}
          className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-rose-600" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Registrar Gasto</h3>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Categoría
            </label>
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white dark:bg-slate-900"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Detalle *
            </label>
            <input
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Ej. Corona laboratorio / Alquiler"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Fecha</label>
              <input
                type="date"
                value={expDate || data.today}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Medio</label>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white dark:bg-slate-900"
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
              Importe ($) *
            </label>
            <input
              type="number"
              required
              min={1}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Guardar Gasto
          </button>
        </form>

        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            Gastos y Egresos por Categoría ({m.month})
          </h3>
          <div className="flex flex-wrap gap-2">
            {m.expensesByCategory.map((cat) => (
              <span
                key={cat.category}
                className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
              >
                {cat.category}: {formatMoney(cat.total)}
              </span>
            ))}
          </div>

          <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="py-2">Fecha</th>
                  <th className="py-2">Categoría / Detalle</th>
                  <th className="py-2">Medio</th>
                  <th className="py-2 text-right">Importe</th>
                  <th className="py-2 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {m.expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">{formatDateAR(ex.date)}</td>
                    <td className="py-2.5">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{ex.description}</p>
                      <p className="text-[11px] text-slate-400">{ex.category}</p>
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">{ex.payment_method}</td>
                    <td className="py-2.5 text-right font-bold text-rose-700 dark:text-rose-300">
                      -{formatMoney(ex.amount)}
                    </td>
                    <td className="py-2.5 text-right pl-2">
                      <button
                        type="button"
                        onClick={() => void deleteExpenseMovement(ex.id)}
                        title="Eliminar movimiento"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
