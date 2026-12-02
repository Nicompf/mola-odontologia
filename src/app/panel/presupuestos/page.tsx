"use client";

import { useEffect, useState } from "react";
import {
  DollarSign,
  MessageCircle,
  Plus,
  Printer,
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
import { buildWhatsAppWebUrl } from "@/lib/whatsapp";

interface BudgetItem {
  id?: number;
  description: string;
  tooth: string;
  quantity: number;
  unit_price: number;
  subtotal?: number;
}

interface Budget {
  id: number;
  patient_id: number;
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
  created_at: string;
  items: BudgetItem[];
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

export default function PresupuestosPage() {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [clinicName, setClinicName] = useState("Mola Odontología");

  const [showNewModal, setShowNewModal] = useState(false);
  const [payBudget, setPayBudget] = useState<Budget | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<string>("Transferencia");
  const [printBudget, setPrintBudget] = useState<Budget | null>(null);

  // Nuevo presupuesto
  const [patientId, setPatientId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [title, setTitle] = useState("");
  const [insuranceName, setInsuranceName] = useState("Particular");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<BudgetItem[]>([
    { description: "", tooth: "", quantity: 1, unit_price: 0 },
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
      setClinicName(bootData.settings?.clinic_name ?? "Mola Odontología");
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

  async function createBudget(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_id: Number(patientId),
        professional_id: professionalId ? Number(professionalId) : null,
        title,
        insurance_name: insuranceName,
        discount_amount: Number(discountAmount || 0),
        status: "Enviado",
        notes,
        valid_until: addDaysISO(todayISO(), 15),
        items,
      }),
    });
    if (res.ok) {
      setShowNewModal(false);
      setTitle("");
      setDiscountAmount("0");
      setNotes("");
      setItems([{ description: "", tooth: "", quantity: 1, unit_price: 0 }]);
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
      }),
    });
    if (res.ok) {
      setPayBudget(null);
      setPayAmount("");
      await loadAll();
    }
  }

  async function deleteBudget(id: number) {
    await fetch(`/api/budgets/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function sendWhatsAppBudget(b: Budget) {
    const lines = b.items
      .map(
        (it) =>
          `• ${it.description}${it.tooth ? ` (Pieza ${it.tooth})` : ""} x${it.quantity}: ${formatMoney(it.subtotal ?? it.quantity * it.unit_price)}`
      )
      .join("\n");
    const msg = `Hola ${b.patient_name}! Te compartimos el presupuesto de *${clinicName}*:\n\n*${b.title}*\n${lines}\n${
      b.discount_amount > 0 ? `Cobertura / Descuento: -${formatMoney(b.discount_amount)}\n` : ""
    }*Total: ${formatMoney(b.total_amount)}*\n${
      b.notes ? `\nNotas: ${b.notes}` : ""
    }\n\nCualquier consulta sobre financiación o turnos escribinos por acá.`;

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

  function triggerPrint(b: Budget) {
    setPrintBudget(b);
    setTimeout(() => {
      window.print();
    }, 150);
  }

  return (
    <PanelShell
      title="Presupuestos Odontológicos"
      subtitle="Armá presupuestos por tratamiento, envialos por WhatsApp y cobrá entregas en Caja"
      actions={
        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Nuevo Presupuesto
        </button>
      }
    >
      {/* Lista de Presupuestos */}
      <div className="no-print space-y-4">
        {budgets.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No hay presupuestos cargados todavía.
          </div>
        ) : (
          budgets.map((b) => {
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
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Paciente: <strong className="text-slate-700 dark:text-slate-300">{b.patient_name}</strong> (
                      {b.patient_phone}) · Cobertura: {b.insurance_name} ·{" "}
                      {b.professional_name ?? "Profesional"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={b.status}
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
                    <button
                      onClick={() => triggerPrint(b)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimir / PDF
                    </button>
                    {balance > 0 && (
                      <button
                        onClick={() => {
                          setPayBudget(b);
                          setPayAmount(String(balance));
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Registrar Pago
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
                  <div className="text-slate-500 dark:text-slate-400">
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

      {/* Vista solo para Impresión / PDF */}
      {printBudget && (
        <div className="hidden print:block p-8 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
          <div className="flex justify-between items-start border-b-2 border-blue-600 pb-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold text-blue-800 dark:text-blue-200">{clinicName}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">Presupuesto Odontológico #{printBudget.id}</p>
            </div>
            <div className="text-right text-xs text-slate-600 dark:text-slate-300">
              <p>Fecha: {formatDateAR(printBudget.created_at)}</p>
              <p>Válido hasta: {formatDateAR(printBudget.valid_until)}</p>
            </div>
          </div>
          <div className="mb-6 text-sm space-y-1">
            <p>
              <strong>Paciente:</strong> {printBudget.patient_name} ({printBudget.patient_phone})
            </p>
            <p>
              <strong>Cobertura:</strong> {printBudget.insurance_name}
            </p>
            <p>
              <strong>Plan de tratamiento:</strong> {printBudget.title}
            </p>
          </div>
          <table className="w-full text-sm border-collapse mb-6">
            <thead>
              <tr className="border-b border-slate-300 text-left">
                <th className="py-2">Prestación</th>
                <th className="py-2">Pieza</th>
                <th className="py-2">Cant.</th>
                <th className="py-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {printBudget.items.map((it, idx) => (
                <tr key={idx} className="border-b border-slate-200 dark:border-slate-800">
                  <td className="py-2">{it.description}</td>
                  <td className="py-2">{it.tooth || "-"}</td>
                  <td className="py-2">{it.quantity}</td>
                  <td className="py-2 text-right">
                    {formatMoney(it.subtotal ?? it.quantity * it.unit_price)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-right space-y-1 text-sm">
            {printBudget.discount_amount > 0 && (
              <p>Cobertura / Descuento: -{formatMoney(printBudget.discount_amount)}</p>
            )}
            <p className="text-lg font-bold">Total: {formatMoney(printBudget.total_amount)}</p>
            <p>Abonado: {formatMoney(printBudget.paid_amount)}</p>
            <p className="font-semibold">
              Saldo pendiente:{" "}
              {formatMoney(Math.max(0, printBudget.total_amount - printBudget.paid_amount))}
            </p>
          </div>
          {printBudget.notes && (
            <p className="mt-6 text-xs text-slate-600 dark:text-slate-300 border-t pt-3">
              Observaciones: {printBudget.notes}
            </p>
          )}
        </div>
      )}

      {/* Modal Nuevo Presupuesto */}
      {showNewModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">Crear Presupuesto</h2>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={createBudget} className="space-y-4">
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
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Prestaciones / Ítems</label>
                  <button
                    type="button"
                    onClick={() =>
                      setItems([
                        ...items,
                        { description: "", tooth: "", quantity: 1, unit_price: 0 },
                      ])
                    }
                    className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    + Agregar ítem
                  </button>
                </div>

                {items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      required
                      value={it.description}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].description = e.target.value;
                        setItems(copy);
                      }}
                      placeholder="Descripción tratamiento"
                      className="col-span-5 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      value={it.tooth}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].tooth = e.target.value;
                        setItems(copy);
                      }}
                      placeholder="Pieza"
                      className="col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].quantity = Number(e.target.value || 1);
                        setItems(copy);
                      }}
                      className="col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.unit_price}
                      onChange={(e) => {
                        const copy = [...items];
                        copy[idx].unit_price = Number(e.target.value || 0);
                        setItems(copy);
                      }}
                      placeholder="Precio"
                      className="col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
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
                  <span className="text-lg font-bold text-blue-900">{formatMoney(draftNet)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Notas / Condiciones de pago
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. 50% de seña y saldo en 2 cuotas sin interés"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Guardar Presupuesto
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
    </PanelShell>
  );
}
