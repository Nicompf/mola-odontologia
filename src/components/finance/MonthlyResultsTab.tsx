"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { formatDateAR, formatMoney, formatMonthYearES, PAYMENT_METHODS } from "@/lib/format";
import { CashMovement, FinancePayload, FixedExpenseRow, ProfessionalFeeRow } from "./types";

function useHistoricalMovements(
  query: string,
  historyType: "ingreso" | "egreso",
  refreshKey: number
) {
  const [state, setState] = useState<{
    query: string;
    results: CashMovement[];
    loading: boolean;
  }>({ query: "", results: [], loading: false });

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setState((prev) => ({ ...prev, query: trimmed, loading: true }));
      try {
        const params = new URLSearchParams({
          history_q: trimmed,
          history_type: historyType,
        });
        const res = await fetch(`/api/finance?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = await res.json();
        if (!cancelled) {
          setState({
            query: trimmed,
            results: (payload.results ?? []) as CashMovement[],
            loading: false,
          });
        }
      } catch {
        if (!cancelled) {
          setState({ query: trimmed, results: [], loading: false });
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, historyType, refreshKey]);

  if (!trimmed) {
    return { active: false, loading: false, results: null as CashMovement[] | null };
  }

  return {
    active: true,
    loading: state.loading || state.query !== trimmed,
    results: state.query === trimmed ? state.results : null,
  };
}

export function MonthlyResultsTab({
  data,
  selectedMonth,
  selectedYear,
  onMonthChange,
  onYearChange,
  onRefresh,
}: {
  data: FinancePayload;
  selectedMonth: string;
  selectedYear: string;
  onMonthChange: (m: string) => void;
  onYearChange: (y: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [viewMode, setViewMode] = useState<"monthly" | "annual">("monthly");
  const [cameFromAnnual, setCameFromAnnual] = useState<string | null>(null);
  const [expSearch, setExpSearch] = useState("");

  const [payingFee, setPayingFee] = useState<ProfessionalFeeRow | null>(null);
  const [feeAmount, setFeeAmount] = useState("");
  const [feeMethod, setFeeMethod] = useState<string>("Transferencia");
  const [feeDate, setFeeDate] = useState("");

  const [showAddFixed, setShowAddFixed] = useState(false);
  const [fixedName, setFixedName] = useState("");
  const [fixedDefaultAmount, setFixedDefaultAmount] = useState("");
  const [fixedDueDay, setFixedDueDay] = useState("10");

  const [editedAmounts, setEditedAmounts] = useState<Record<number, string>>({});
  const [fixedPayMonths, setFixedPayMonths] = useState<Record<number, string>>({});
  const [editedFeePercents, setEditedFeePercents] = useState<Record<number, string>>({});
  const [payingFixedId, setPayingFixedId] = useState<number | null>(null);
  const [fixedError, setFixedError] = useState("");
  const [fixedNotice, setFixedNotice] = useState<{ text: string; targetMonth?: string } | null>(null);

  // Pagos / ingresos de Obras Sociales
  const [insIncomeChoice, setInsIncomeChoice] = useState("");
  const [insIncomeCustomName, setInsIncomeCustomName] = useState("");
  const [insIncomeDesc, setInsIncomeDesc] = useState("");
  const [insIncomeAmount, setInsIncomeAmount] = useState("");
  const [insIncomeMethod, setInsIncomeMethod] = useState<string>("Transferencia");
  const [insIncomeDate, setInsIncomeDate] = useState("");
  const [savingInsIncome, setSavingInsIncome] = useState(false);
  const [insIncomeMsg, setInsIncomeMsg] = useState<{ text: string; targetMonth?: string; isError?: boolean } | null>(null);
  const [insIncomeSearch, setInsIncomeSearch] = useState("");
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // Modal editar movimiento (Ingresos / Egresos)
  const [editingMov, setEditingMov] = useState<CashMovement | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editAffiliate, setEditAffiliate] = useState("");
  const [editInsuranceId, setEditInsuranceId] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState<string>("Efectivo");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const incomeHistory = useHistoricalMovements(insIncomeSearch, "ingreso", historyRefreshKey);
  const expenseHistory = useHistoricalMovements(expSearch, "egreso", historyRefreshKey);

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
    setFixedNotice(null);
    const rawDraft = editedAmounts[fe.id];
    const amountToPay = rawDraft !== undefined ? Number(rawDraft) : fe.default_amount;
    if (!Number.isFinite(amountToPay) || amountToPay <= 0) {
      setFixedError(`Ingresá un monto habitual mayor a $ 0 en "${fe.name}" para poder pagar.`);
      return;
    }

    const activeMonth = selectedMonth || data.today.slice(0, 7);
    const targetMonth = fixedPayMonths[fe.id] || activeMonth;
    let payDate = data.today;
    if (targetMonth !== data.today.slice(0, 7)) {
      const [yStr, mStr] = targetMonth.split("-");
      const maxDay = new Date(Number(yStr), Number(mStr), 0).getDate();
      const clampedDay = Math.min(fe.due_day, maxDay);
      payDate = `${targetMonth}-${String(clampedDay).padStart(2, "0")}`;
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
          update_default: targetMonth === activeMonth,
        }),
      });
      if (res.ok) {
        setEditedAmounts((prev) => {
          const copy = { ...prev };
          delete copy[fe.id];
          return copy;
        });
        if (targetMonth !== activeMonth) {
          setFixedNotice({
            text: `Pago de "${fe.name}" registrado en ${formatMonthYearES(payDate)}.`,
            targetMonth,
          });
        }
        setHistoryRefreshKey((k) => k + 1);
        await onRefresh();
      }
    } finally {
      setPayingFixedId(null);
    }
  }

  async function deleteMovement(id: number) {
    const res = await fetch(`/api/cash/${id}`, { method: "DELETE" });
    if (res.ok) {
      setHistoryRefreshKey((k) => k + 1);
      await onRefresh();
    }
  }

  function openEditMovement(mov: CashMovement) {
    setEditError("");
    setEditingMov(mov);
    setEditDate(mov.date || data.today);
    setEditCategory(mov.category ?? "");
    setEditDesc(mov.description ?? "");
    setEditAffiliate(mov.affiliate_name?.trim() || mov.patient_name?.trim() || "");
    setEditInsuranceId(mov.insurance_id ? String(mov.insurance_id) : "");
    setEditAmount(String(mov.amount ?? ""));
    setEditMethod(mov.payment_method || "Efectivo");
  }

  async function saveMovementEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMov) return;
    setEditError("");
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/cash/${editingMov.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: editDate || editingMov.date,
          category: editCategory.trim(),
          description: editDesc.trim(),
          affiliate_name: editAffiliate.trim(),
          insurance_id: editInsuranceId ? Number(editInsuranceId) : null,
          amount: Number(editAmount),
          payment_method: editMethod,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(result.error ?? "No se pudo actualizar el movimiento.");
        return;
      }
      setEditingMov(null);
      setHistoryRefreshKey((k) => k + 1);
      await onRefresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function addInsuranceIncome(e: React.FormEvent) {
    e.preventDefault();
    setInsIncomeMsg(null);
    const activeChoice =
      insIncomeChoice || (data.insurances[0]?.id ? String(data.insurances[0].id) : "__custom__");
    const isCustom = activeChoice === "__custom__";
    const payDate = insIncomeDate || data.today;

    setSavingInsIncome(true);
    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_insurance_income",
          insurance_id: isCustom ? null : Number(activeChoice),
          custom_insurance_name: isCustom ? insIncomeCustomName.trim() : "",
          description: insIncomeDesc.trim(),
          amount: Number(insIncomeAmount),
          payment_method: insIncomeMethod,
          date: payDate,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setInsIncomeMsg({
          text: result.error ?? "No se pudo registrar el cobro.",
          isError: true,
        });
        return;
      }

      setInsIncomeAmount("");
      setInsIncomeDesc("");
      if (isCustom) setInsIncomeCustomName("");

      const payYm = payDate.slice(0, 7);
      const payYear = payDate.slice(0, 4);
      const outsideActivePeriod = isAnnual
        ? payYear !== activeYear
        : payYm !== (selectedMonth || m.month);
      if (outsideActivePeriod) {
        setInsIncomeMsg({
          text: `Cobro guardado el ${formatDateAR(payDate)}.`,
          targetMonth: payYm,
        });
      }
      setHistoryRefreshKey((k) => k + 1);
      await onRefresh();
    } finally {
      setSavingInsIncome(false);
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
        date: feeDate || data.today,
        description: `Liquidación honorarios ${selectedMonth || data.monthly.month} - ${payingFee.name}`,
      }),
    });
    if (res.ok) {
      setPayingFee(null);
      setFeeAmount("");
      await onRefresh();
    }
  }

  async function saveProfessionalFeePercent(pf: ProfessionalFeeRow) {
    const draft = editedFeePercents[pf.id];
    if (draft === undefined) return;
    if (draft.trim() === "") {
      setEditedFeePercents((prev) => {
        const copy = { ...prev };
        delete copy[pf.id];
        return copy;
      });
      return;
    }
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) return;
    const nextPct = Math.max(0, Math.min(100, parsed));
    if (nextPct === pf.fee_percent) {
      setEditedFeePercents((prev) => {
        const copy = { ...prev };
        delete copy[pf.id];
        return copy;
      });
      return;
    }
    const res = await fetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_professional_fee",
        professional_id: pf.id,
        fee_percent: nextPct,
      }),
    });
    if (res.ok) {
      setEditedFeePercents((prev) => {
        const copy = { ...prev };
        delete copy[pf.id];
        return copy;
      });
      await onRefresh();
    }
  }

  const m = data.monthly;
  const a = data.annual;
  const isAnnual = viewMode === "annual";
  const activeYear = selectedYear || a.year;
  const summary = isAnnual ? a : m;
  const periodLabel = isAnnual ? `del Año ${activeYear}` : "del Mes";
  const periodCode = isAnnual ? `Año ${activeYear}` : m.month;

  const maxDailyBar = Math.max(
    1,
    ...m.cashFlow.map((d) => Math.max(d.ingresos, d.egresos))
  );
  const maxAnnualBar = Math.max(
    1,
    ...a.months.map((mo) => Math.max(mo.ingresos, mo.egresos))
  );

  function drillDownToMonth(monthIso: string) {
    setCameFromAnnual(activeYear);
    onMonthChange(monthIso);
    setViewMode("monthly");
  }

  function returnToAnnual() {
    if (cameFromAnnual) {
      onYearChange(cameFromAnnual);
    }
    setCameFromAnnual(null);
    setViewMode("annual");
  }

  function shiftYear(delta: number) {
    const parsed = Number(activeYear) || Number(data.today.slice(0, 4));
    onYearChange(String(parsed + delta));
  }

  return (
    <div className="space-y-6">
      <datalist id="mola-affiliates-list">
        {data.patients.map((p) => (
          <option key={p.id} value={p.full_name} />
        ))}
      </datalist>
      {/* Header + Selector Vista Mensual / Anual */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          {!isAnnual && cameFromAnnual && (
            <button
              type="button"
              onClick={returnToAnnual}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a vista anual {cameFromAnnual}
            </button>
          )}
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isAnnual
              ? `Resumen Anual ${activeYear}, Gastos, Honorarios y Flujo Mensual`
              : "Resultado del Mes, Gastos, Honorarios y Flujo de Caja"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAnnual
              ? "Ingresos, egresos y rentabilidad mes a mes — seleccioná cualquier mes en el gráfico para ver su detalle"
              : "Rentabilidad mensual, liquidación de profesionales y evolución diaria de caja"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              onClick={() => {
                setViewMode("monthly");
                setCameFromAnnual(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                !isAnnual
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Vista Mensual
            </button>
            <button
              type="button"
              onClick={() => {
                setCameFromAnnual(null);
                setViewMode("annual");
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                isAnnual
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Vista Anual
            </button>
          </div>

          {isAnnual ? (
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1">
              <button
                type="button"
                onClick={() => shiftYear(-1)}
                title="Año anterior"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                aria-label="Seleccionar año"
                value={activeYear}
                onChange={(e) => onYearChange(e.target.value)}
                className="bg-transparent px-2 py-1 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
              >
                {a.availableYears.map((yr) => (
                  <option key={yr} value={yr} className="bg-white dark:bg-slate-900">
                    {yr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => shiftYear(1)}
                title="Año siguiente"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <input
              type="month"
              value={selectedMonth || m.month}
              onChange={(e) => {
                setCameFromAnnual(null);
                onMonthChange(e.target.value);
              }}
              className="rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold"
            />
          )}
        </div>
      </div>

      {/* Resultado (P&L) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Ingresos {periodLabel}
          </span>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
            {formatMoney(summary.ingresos)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Incluye {formatMoney(summary.insuranceIncomeTotal)} de obras sociales
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Gastos Operativos</span>
          <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 mt-1">
            {formatMoney(summary.gastosOperativos)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Incluye {formatMoney(summary.gastosFijos)} de gastos fijos
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Honorarios Abonados</span>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
            {formatMoney(summary.honorarios)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Liquidados a profesionales</p>
        </div>
        <div className="rounded-2xl bg-blue-600 text-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-100">
              Resultado Neto {periodLabel}
            </span>
            <TrendingUp className="h-4 w-4 text-blue-100" />
          </div>
          <p className="text-2xl font-bold mt-1">{formatMoney(summary.resultado)}</p>
          <p className="text-[11px] text-blue-100 mt-1">Margen neto: {summary.margenPercent}%</p>
        </div>
      </div>

      {/* Flujo de Caja (Diario en Vista Mensual / 12 Meses Interactivo en Vista Anual) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              {isAnnual ? `Flujo Mensual (${activeYear})` : `Flujo de Caja (${m.month})`}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            {isAnnual && (
              <span className="text-slate-400 font-normal hidden sm:inline">
                Hacé clic en un mes para abrir su detalle
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" /> Ingresos
            </span>
            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500 inline-block" /> Egresos
            </span>
          </div>
        </div>

        {isAnnual ? (
          <>
            {/* Gráfico interactivo de los 12 meses del año */}
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 sm:gap-2 items-end pt-4 pb-3 px-1 border-b border-slate-100 dark:border-slate-800">
              {a.months.map((mo) => {
                const inH = mo.ingresos > 0 ? Math.max(8, Math.round((mo.ingresos / maxAnnualBar) * 124)) : 3;
                const outH = mo.egresos > 0 ? Math.max(8, Math.round((mo.egresos / maxAnnualBar) * 124)) : 3;
                const hasActivity = mo.ingresos > 0 || mo.egresos > 0;
                return (
                  <button
                    key={mo.month}
                    type="button"
                    onClick={() => drillDownToMonth(mo.month)}
                    title={`${mo.fullLabel} ${activeYear}\nIngresos: ${formatMoney(mo.ingresos)}\nEgresos: ${formatMoney(mo.egresos)}\nNeto: ${formatMoney(mo.neto)}\nClic para ver detalle`}
                    className="group flex flex-col items-center gap-1.5 rounded-xl py-2 px-1 hover:bg-blue-50/80 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                  >
                    <div className="flex items-end justify-center gap-1 h-[126px] w-full">
                      <div
                        style={{ height: `${inH}px` }}
                        className={`w-3 sm:w-3.5 rounded-t transition-opacity ${
                          mo.ingresos > 0
                            ? "bg-blue-600 group-hover:bg-blue-500"
                            : "bg-slate-200 dark:bg-slate-800"
                        }`}
                      />
                      <div
                        style={{ height: `${outH}px` }}
                        className={`w-3 sm:w-3.5 rounded-t transition-opacity ${
                          mo.egresos > 0
                            ? "bg-rose-500 group-hover:bg-rose-400"
                            : "bg-slate-200 dark:bg-slate-800"
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        hasActivity
                          ? "text-slate-700 dark:text-slate-200 group-hover:text-blue-700 dark:group-hover:text-blue-300"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {mo.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tabla resumen de los 12 meses (clickeable para ver detalle del mes) */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Mes</th>
                    <th className="px-3 py-2 font-semibold text-right">Ingresos</th>
                    <th className="px-3 py-2 font-semibold text-right">Gastos Op.</th>
                    <th className="px-3 py-2 font-semibold text-right">Honorarios</th>
                    <th className="px-3 py-2 font-semibold text-right">Egresos Tot.</th>
                    <th className="px-3 py-2 font-semibold text-right">Neto Mes</th>
                    <th className="px-3 py-2 font-semibold text-right">Acumulado</th>
                    <th className="px-3 py-2 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {a.months.map((mo) => {
                    const hasActivity = mo.ingresos > 0 || mo.egresos > 0;
                    return (
                      <tr
                        key={mo.month}
                        onClick={() => drillDownToMonth(mo.month)}
                        className={`cursor-pointer transition-colors hover:bg-blue-50/60 dark:hover:bg-slate-800/60 ${
                          hasActivity ? "" : "opacity-60"
                        }`}
                      >
                        <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                          {mo.fullLabel} {activeYear}
                        </td>
                        <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                          +{formatMoney(mo.ingresos)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                          {formatMoney(mo.gastosOperativos)}
                        </td>
                        <td className="px-3 py-2 text-right text-amber-700 dark:text-amber-300">
                          {formatMoney(mo.honorarios)}
                        </td>
                        <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-300 font-semibold">
                          -{formatMoney(mo.egresos)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                          {formatMoney(mo.neto)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-blue-700 dark:text-blue-300">
                          {formatMoney(mo.acumulado)}
                        </td>
                        <td className="px-3 py-2 text-right text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                          Ver detalle →
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : m.cashFlow.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            No hay movimientos registrados en este mes.
          </p>
        ) : (
          <>
            {/* Gráfico diario del mes */}
            <div className="flex items-end gap-3 h-40 pt-4 pb-2 px-2 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
              {m.cashFlow.map((day) => {
                const inH = Math.max(4, Math.round((day.ingresos / maxDailyBar) * 110));
                const outH = Math.max(4, Math.round((day.egresos / maxDailyBar) * 110));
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
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            Honorarios por Profesional ({periodCode})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Profesional</th>
                <th className="px-4 py-2.5 font-semibold text-right">Monto Total</th>
                <th className="px-4 py-2.5 font-semibold text-right">% Acordado</th>
                <th className="px-4 py-2.5 font-semibold text-right">Liquidado</th>
                <th className="px-4 py-2.5 font-semibold text-right">Consultorio</th>
                <th className="px-4 py-2.5 font-semibold text-right">Pendiente</th>
                <th className="px-4 py-2.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.professionalFees.map((pf) => {
                const draftPct = editedFeePercents[pf.id];
                const effectivePct =
                  draftPct !== undefined && draftPct.trim() !== ""
                    ? Math.max(0, Math.min(100, Number(draftPct) || 0))
                    : pf.fee_percent;
                const calculatedFee = Math.round((pf.produccion_mes * effectivePct) / 100);
                const clinicAmount = Math.max(0, Math.round(pf.produccion_mes - calculatedFee));
                const pendingFee = Math.max(0, calculatedFee - pf.honorario_pagado);
                return (
                  <tr key={pf.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{pf.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{pf.specialty}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800 dark:text-slate-200">
                      {formatMoney(pf.produccion_mes)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={draftPct !== undefined ? draftPct : String(pf.fee_percent)}
                          aria-label={`Porcentaje acordado de ${pf.name}`}
                          onChange={(e) =>
                            setEditedFeePercents((prev) => ({ ...prev, [pf.id]: e.target.value }))
                          }
                          onBlur={() => void saveProfessionalFeePercent(pf)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                        />
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(calculatedFee)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap">
                      {formatMoney(clinicAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-amber-700 dark:text-amber-300">
                      {formatMoney(pendingFee)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          void saveProfessionalFeePercent(pf);
                          setPayingFee(pf);
                          setFeeAmount(
                            String(pendingFee > 0 ? pendingFee : 50000)
                          );
                          setFeeDate(data.today);
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Liquidar
                      </button>
                    </td>
                  </tr>
                );
              })}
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
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha
              </label>
              <input
                type="date"
                value={feeDate || data.today}
                onChange={(e) => setFeeDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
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

      {/* Gastos Fijos del Lugar (solo Vista Mensual; en Vista Anual mostramos total e invitación a abrir un mes) */}
      {isAnnual ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-blue-600" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Gastos Fijos del Consultorio ({activeYear})
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Abonado en todo {activeYear}: <strong>{formatMoney(a.gastosFijos)}</strong> · Para pagar o revisar vencimientos mes a mes, elegí un mes en el gráfico superior.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => drillDownToMonth(selectedMonth || data.today.slice(0, 7))}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Ir a vista mensual
          </button>
        </div>
      ) : (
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
            <input
              type="month"
              value={m.month}
              aria-label="Cambiar mes de gastos fijos"
              onChange={(e) => {
                if (e.target.value) {
                  setFixedNotice(null);
                  onMonthChange(e.target.value);
                }
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            />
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
                <th className="px-4 py-2.5 font-semibold">Mes a pagar</th>
                <th className="px-4 py-2.5 font-semibold text-right">Estado en {m.month}</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.fixedExpenses.map((fe) => {
                const paid = fe.paid_this_month > 0;
                const rowPayMonth = fixedPayMonths[fe.id] || m.month;
                const isOtherMonth = rowPayMonth !== m.month;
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
                    <td className="px-4 py-3">
                      <input
                        type="month"
                        value={rowPayMonth}
                        aria-label={`Mes a pagar de ${fe.name}`}
                        onChange={(e) => {
                          setFixedError("");
                          setFixedNotice(null);
                          setFixedPayMonths((prev) => ({
                            ...prev,
                            [fe.id]: e.target.value || m.month,
                          }));
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                      />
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
                      {paid && !isOtherMonth ? (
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

        {fixedNotice && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 rounded-lg">
            <span>{fixedNotice.text}</span>
            {fixedNotice.targetMonth && (
              <button
                type="button"
                onClick={() => {
                  onMonthChange(fixedNotice.targetMonth!);
                  setFixedNotice(null);
                }}
                className="underline font-bold"
              >
                Ver mes
              </button>
            )}
          </div>
        )}

        {fixedError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
            {fixedError}
          </p>
        )}
        </div>
      )}

      {/* Ingresos de Obras Sociales del Período */}
      {(() => {
        const effectiveInsChoice =
          insIncomeChoice || (data.insurances[0]?.id ? String(data.insurances[0].id) : "__custom__");
        const isCustomIns = effectiveInsChoice === "__custom__";
        return (
          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            <form
              onSubmit={addInsuranceIncome}
              className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-600" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Registrar Pago de Obra Social
                </h3>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Obra Social / Prepaga *
                </label>
                <select
                  value={effectiveInsChoice}
                  onChange={(e) => {
                    setInsIncomeChoice(e.target.value);
                    setInsIncomeMsg(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white dark:bg-slate-900"
                >
                  {data.insurances.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.name}
                    </option>
                  ))}
                  <option value="__custom__">Otra (escribir nombre...)</option>
                </select>
              </div>
              {isCustomIns && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nombre de la Obra Social *
                  </label>
                  <input
                    required
                    value={insIncomeCustomName}
                    onChange={(e) => setInsIncomeCustomName(e.target.value)}
                    placeholder="Ej. OMINT, APROSS..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Detalle / Período (opcional)
                </label>
                <input
                  value={insIncomeDesc}
                  onChange={(e) => setInsIncomeDesc(e.target.value)}
                  placeholder="Ej. Liquidación noviembre / órdenes"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Fecha de pago
                  </label>
                  <input
                    type="date"
                    value={insIncomeDate || data.today}
                    onChange={(e) => setInsIncomeDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Medio
                  </label>
                  <select
                    value={insIncomeMethod}
                    onChange={(e) => setInsIncomeMethod(e.target.value)}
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
                  Importe cobrado ($) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={insIncomeAmount}
                  onChange={(e) => setInsIncomeAmount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </div>
              {insIncomeMsg && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] font-semibold flex items-start justify-between gap-2 border ${
                    insIncomeMsg.isError
                      ? "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  <span className="flex items-start gap-1.5">
                    {insIncomeMsg.isError && <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />}
                    <span>{insIncomeMsg.text}</span>
                  </span>
                  {insIncomeMsg.targetMonth && (
                    <button
                      type="button"
                      onClick={() => {
                        onMonthChange(insIncomeMsg.targetMonth!);
                        setViewMode("monthly");
                        setInsIncomeMsg(null);
                      }}
                      className="underline font-bold shrink-0"
                    >
                      Ver mes
                    </button>
                  )}
                </div>
              )}
              </div>
              <button
                type="submit"
                disabled={savingInsIncome}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingInsIncome ? "Guardando..." : "Registrar Pago O.S."}
              </button>
            </form>

            <div className="lg:col-span-8 flex flex-col gap-6">
              <div className="flex-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Ingresos de Obras Sociales ({periodCode})
                </h3>
                <span className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Total cobrado: {formatMoney(summary.insuranceIncomeTotal)}
                </span>
              </div>

              {summary.insuranceIncomesByInsurer.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Sin pagos de obras sociales registrados en {isAnnual ? `el año ${activeYear}` : "este mes"}.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {summary.insuranceIncomesByInsurer.map((ins) => (
                    <span
                      key={ins.insurance_name}
                      className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-800/60 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                    >
                      {ins.insurance_name}: {formatMoney(ins.total)}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={insIncomeSearch}
                    onChange={(e) => setInsIncomeSearch(e.target.value)}
                    placeholder="Buscador histórico de ingresos por afiliado, particular, O.S. o monto (todos los meses y años)..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-8 pr-8 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                  {insIncomeSearch && (
                    <button
                      type="button"
                      onClick={() => setInsIncomeSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      title="Limpiar búsqueda"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {incomeHistory.active && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 px-3 py-1.5 text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                    <span>
                      {incomeHistory.loading
                        ? "Buscando en todos los meses y años..."
                        : `Búsqueda histórica (todos los meses y años): ${(incomeHistory.results ?? []).length} resultado(s)`}
                    </span>
                    {!incomeHistory.loading && incomeHistory.results && (
                      <span>
                        Total: {formatMoney(incomeHistory.results.reduce((s, r) => s + Number(r.amount || 0), 0))}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 dark:text-slate-400 uppercase">
                    <tr>
                      <th className="py-2">Fecha</th>
                      <th className="py-2">Obra Social / Afiliado / Detalle</th>
                      <th className="py-2">Medio</th>
                      <th className="py-2 text-right">Importe</th>
                      <th className="py-2 text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(() => {
                      if (incomeHistory.active && incomeHistory.loading) {
                        return (
                          <tr>
                            <td colSpan={5} className="py-4 text-center text-slate-400">
                              Buscando historial completo...
                            </td>
                          </tr>
                        );
                      }
                      const listToShow = incomeHistory.active
                        ? (incomeHistory.results ?? [])
                        : summary.insuranceIncomes;
                      if (listToShow.length === 0) {
                        return (
                          <tr>
                            <td colSpan={5} className="py-4 text-center text-slate-400">
                              {incomeHistory.active
                                ? "No se encontraron ingresos con ese afiliado, obra social o monto en ningún mes."
                                : "Aún no hay pagos cargados en este período."}
                            </td>
                          </tr>
                        );
                      }
                      return listToShow.map((inc) => {
                        const affLabel = inc.affiliate_name?.trim() || inc.patient_name?.trim() || "";
                        return (
                        <tr key={inc.id}>
                          <td className="py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            <div>{formatDateAR(inc.date)}</div>
                            {incomeHistory.active && (
                              <button
                                type="button"
                                onClick={() => {
                                  onMonthChange(inc.date.slice(0, 7));
                                  setViewMode("monthly");
                                }}
                                className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                {formatMonthYearES(inc.date)}
                              </button>
                            )}
                          </td>
                          <td className="py-2.5">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {inc.description || inc.insurance_name || affLabel || "Ingreso"}
                            </p>
                            {(affLabel || inc.category || (inc.insurance_name && !inc.description.startsWith(inc.insurance_name))) && (
                              <p className="text-[11px] text-slate-400">
                                {[
                                  affLabel ? `Afiliado: ${affLabel}` : null,
                                  inc.insurance_name && !inc.description.startsWith(inc.insurance_name)
                                    ? inc.insurance_name
                                    : null,
                                  incomeHistory.active && inc.category ? inc.category : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 text-slate-600 dark:text-slate-300">
                            {inc.payment_method}
                          </td>
                          <td className="py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                            +{formatMoney(inc.amount)}
                          </td>
                          <td className="py-2.5 text-right pl-2 whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditMovement(inc)}
                                title="Editar movimiento"
                                className="p-1 text-slate-400 hover:text-blue-600"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteMovement(inc.id)}
                                title="Eliminar pago"
                                className="p-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
              </div>

              {/* Gastos del Período */}
              <div className="flex-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                    Gastos y Egresos por Categoría ({periodCode})
                  </h3>
                </div>
                {summary.expensesByCategory.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Sin egresos registrados en {isAnnual ? `el año ${activeYear}` : "este mes"}.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {summary.expensesByCategory.map((cat) => (
                      <span
                        key={cat.category}
                        className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
                      >
                        {cat.category || "Sin categoría"}: {formatMoney(cat.total)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={expSearch}
                      onChange={(e) => setExpSearch(e.target.value)}
                      placeholder="Buscador histórico de egresos por afiliado, detalle o monto (todos los meses y años)..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-8 pr-8 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                    />
                    {expSearch && (
                      <button
                        type="button"
                        onClick={() => setExpSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        title="Limpiar búsqueda"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {expenseHistory.active && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 px-3 py-1.5 text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                      <span>
                        {expenseHistory.loading
                          ? "Buscando en todos los meses y años..."
                          : `Búsqueda histórica (todos los meses y años): ${(expenseHistory.results ?? []).length} resultado(s)`}
                      </span>
                      {!expenseHistory.loading && expenseHistory.results && (
                        <span>
                          Total: {formatMoney(expenseHistory.results.reduce((s, r) => s + Number(r.amount || 0), 0))}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400 uppercase">
                      <tr>
                        <th className="py-2">Fecha</th>
                        <th className="py-2">Categoría / Afiliado / Detalle</th>
                        <th className="py-2">Medio</th>
                        <th className="py-2 text-right">Importe</th>
                        <th className="py-2 text-right" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(() => {
                        if (expenseHistory.active && expenseHistory.loading) {
                          return (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-slate-400">
                                Buscando historial completo...
                              </td>
                            </tr>
                          );
                        }
                        const listToShow = expenseHistory.active
                          ? (expenseHistory.results ?? [])
                          : summary.expenses;
                        if (listToShow.length === 0) {
                          return (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-slate-400">
                                {expenseHistory.active
                                  ? "No se encontraron gastos con ese afiliado o monto en ningún mes."
                                  : `Sin egresos registrados en ${isAnnual ? `el año ${activeYear}` : "este mes"}.`}
                              </td>
                            </tr>
                          );
                        }
                        return listToShow.map((ex) => {
                          const affLabel = ex.affiliate_name?.trim() || ex.patient_name?.trim() || "";
                          return (
                          <tr key={ex.id}>
                            <td className="py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              <div>{formatDateAR(ex.date)}</div>
                              {expenseHistory.active && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMonthChange(ex.date.slice(0, 7));
                                    setViewMode("monthly");
                                  }}
                                  className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                >
                                  {formatMonthYearES(ex.date)}
                                </button>
                              )}
                            </td>
                            <td className="py-2.5">
                              <p className="font-semibold text-slate-800 dark:text-slate-200">
                                {ex.description || affLabel || ex.category || "Egreso"}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {[ex.category || "Sin categoría", affLabel ? `Afiliado: ${affLabel}` : null]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </td>
                            <td className="py-2.5 text-slate-600 dark:text-slate-300">{ex.payment_method}</td>
                            <td className="py-2.5 text-right font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                              -{formatMoney(ex.amount)}
                            </td>
                            <td className="py-2.5 text-right pl-2 whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditMovement(ex)}
                                  title="Editar movimiento"
                                  className="p-1 text-slate-400 hover:text-blue-600"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void deleteMovement(ex.id)}
                                  title="Eliminar movimiento"
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {editingMov && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveMovementEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Editar {editingMov.type === "ingreso" ? "Ingreso" : "Egreso"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Medio
                </label>
                <select
                  value={editMethod}
                  onChange={(e) => setEditMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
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
                Detalle / Descripción
              </label>
              <input
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Detalle del movimiento..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Afiliado / Paciente (opcional)
                </label>
                <input
                  list="mola-affiliates-list"
                  value={editAffiliate}
                  onChange={(e) => setEditAffiliate(e.target.value)}
                  placeholder="Nombre..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Categoría
                </label>
                <input
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  placeholder="Categoría..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {editingMov.type === "ingreso" && data.insurances.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Obra Social (opcional)
                </label>
                <select
                  value={editInsuranceId}
                  onChange={(e) => setEditInsuranceId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Particular / Sin O.S.</option>
                  {data.insurances.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Importe ($) *
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-semibold"
              />
            </div>

            {editError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingEdit ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
