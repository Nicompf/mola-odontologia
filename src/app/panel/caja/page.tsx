"use client";

import { useEffect, useState } from "react";
import { BarChart3, Bell, Wallet } from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { DailyCashLedgerTab } from "@/components/finance/DailyCashLedgerTab";
import { MonthlyResultsTab } from "@/components/finance/MonthlyResultsTab";
import { ReceivablesTab } from "@/components/finance/ReceivablesTab";
import { FinancePayload } from "@/components/finance/types";

export default function CajaFinanzasPage() {
  const [tab, setTab] = useState<"caja" | "resultados" | "saldos">("caja");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [finance, setFinance] = useState<FinancePayload | null>(null);
  const [clinicName, setClinicName] = useState("Mola Odontología");
  const [balanceTemplate, setBalanceTemplate] = useState("");

  async function loadAll() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchAll() {
      const params = new URLSearchParams();
      if (selectedDate) params.set("date", selectedDate);
      if (selectedMonth) params.set("month", selectedMonth);
      if (selectedYear) params.set("year", selectedYear);

      const [fRes, bRes] = await Promise.all([
        fetch(`/api/finance?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/bootstrap", { cache: "no-store" }),
      ]);
      const fData = (await fRes.json()) as FinancePayload;
      const bData = await bRes.json();
      if (cancelled) return;

      setFinance(fData);
      setClinicName(bData.settings?.clinic_name ?? "Mola Odontología");
      const tpl = bData.templates?.find(
        (t: { slug: string; message: string }) => t.slug === "recordatorio_saldo"
      );
      if (tpl) setBalanceTemplate(tpl.message);

      setSelectedDate((prev) => prev || fData.today);
      setSelectedMonth((prev) => prev || fData.today.slice(0, 7));
      setSelectedYear((prev) => prev || fData.today.slice(0, 4));
    }
    void fetchAll();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, selectedMonth, selectedYear, reloadTick]);

  const receivablesCount = finance?.receivables.length ?? 0;

  return (
    <PanelShell
      title="Caja y Finanzas"
      subtitle="Caja diaria, gastos, honorarios, flujo y saldos"
    >
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          onClick={() => setTab("caja")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
            tab === "caja"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          <Wallet className="h-4 w-4" />
          Caja Diaria
        </button>

        <button
          onClick={() => setTab("resultados")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
            tab === "resultados"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Gastos, Honorarios y Flujo
        </button>

        <button
          onClick={() => setTab("saldos")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
            tab === "saldos"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          <Bell className="h-4 w-4" />
          Saldos y Cobranzas ({receivablesCount})
        </button>
      </div>

      {!finance ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Cargando información financiera...
        </div>
      ) : (
        <>
          {tab === "caja" && (
            <DailyCashLedgerTab
              data={finance}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              professionals={finance.monthly.professionalFees}
              onRefresh={loadAll}
            />
          )}

          {tab === "resultados" && (
            <MonthlyResultsTab
              data={finance}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onMonthChange={(m) => {
                setSelectedMonth(m);
                if (m && m.length >= 4) {
                  setSelectedYear(m.slice(0, 4));
                }
              }}
              onYearChange={setSelectedYear}
              onRefresh={loadAll}
            />
          )}

          {tab === "saldos" && (
            <ReceivablesTab
              receivables={finance.receivables}
              today={finance.today}
              clinicName={clinicName}
              balanceTemplate={balanceTemplate}
              onRefresh={loadAll}
            />
          )}
        </>
      )}
    </PanelShell>
  );
}
