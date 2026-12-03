"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Globe,
  MessageCircle,
  Plus,
  Search,
  Stethoscope,
  UserPlus,
  X,
} from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney } from "@/lib/format";
import { buildWhatsAppWebUrl } from "@/lib/whatsapp";

interface Patient {
  id: number;
  full_name: string;
  dni: string;
  phone: string;
  email: string;
  birth_date: string;
  insurance_id: number | null;
  insurance_name: string | null;
  affiliate_number: string;
  allergies: string;
  notes: string;
  source?: string;
}

function renderOriginBadge(source?: string) {
  const isWeb = source === "Web";
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
        isWeb
          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60"
          : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60"
      }`}
    >
      {isWeb && <Globe className="h-2.5 w-2.5" />}
      {isWeb ? "Web" : "Panel"}
    </span>
  );
}

interface PatientDetail {
  patient: Patient;
  clinicalNotes: {
    id: number;
    professional_name: string;
    tooth: string;
    procedure_name: string;
    notes: string;
    created_at: string;
  }[];
  appointments: {
    id: number;
    date: string;
    time: string;
    treatment: string;
    status: string;
  }[];
  budgets: {
    id: number;
    title: string;
    total_amount: number;
    paid_amount: number;
    status: string;
  }[];
}

interface Insurance {
  id: number;
  name: string;
}

export default function PacientesPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [counts, setCounts] = useState({ total: 0, web: 0, panel: 0 });
  const [insurances, setInsurances] = useState<Insurance[]>([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"Todos" | "Web" | "Panel">("Todos");
  const [selectedDetail, setSelectedDetail] = useState<PatientDetail | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  // Form nuevo paciente
  const [fullName, setFullName] = useState("");
  const [dni, setDni] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [insuranceId, setInsuranceId] = useState("");
  const [affiliateNumber, setAffiliateNumber] = useState("");
  const [allergies, setAllergies] = useState("");
  const [notes, setNotes] = useState("");

  // Form evolución clínica
  const [tooth, setTooth] = useState("");
  const [procedureName, setProcedureName] = useState("");
  const [profName, setProfName] = useState("Dra. Lucrecia Moyano Pfister");
  const [clinicalNoteText, setClinicalNoteText] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  async function loadPatients() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchPatients() {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (sourceFilter !== "Todos") params.set("source", sourceFilter);
      const [pRes, iRes] = await Promise.all([
        fetch(`/api/patients?${params.toString()}`),
        fetch("/api/insurances"),
      ]);
      const pData = await pRes.json();
      const iData = await iRes.json();
      if (cancelled) return;
      setPatients(pData.patients ?? []);
      if (pData.counts) {
        setCounts(pData.counts);
      }
      setInsurances(iData.insurances ?? []);
    }
    void fetchPatients();
    return () => {
      cancelled = true;
    };
  }, [search, sourceFilter, reloadTick]);

  async function openPatient(id: number) {
    const res = await fetch(`/api/patients/${id}`);
    const data = await res.json();
    setSelectedDetail(data);
  }

  async function createPatient(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/patients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName,
        dni,
        phone,
        email,
        birth_date: birthDate,
        insurance_id: insuranceId ? Number(insuranceId) : null,
        affiliate_number: affiliateNumber,
        allergies,
        notes,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setShowNewModal(false);
      setFullName("");
      setDni("");
      setPhone("");
      setEmail("");
      setBirthDate("");
      setInsuranceId("");
      setAffiliateNumber("");
      setAllergies("");
      setNotes("");
      await loadPatients();
      await openPatient(data.patient.id);
    }
  }

  async function addClinicalNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDetail || !procedureName.trim()) return;
    const res = await fetch(`/api/patients/${selectedDetail.patient.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tooth,
        procedure_name: procedureName,
        professional_name: profName,
        notes: clinicalNoteText,
      }),
    });
    if (res.ok) {
      setTooth("");
      setProcedureName("");
      setClinicalNoteText("");
      await openPatient(selectedDetail.patient.id);
    }
  }

  return (
    <PanelShell
      title="Pacientes e Historia Clínica"
      subtitle="Fichas personales, cobertura médica, evolución dental y presupuestos"
      actions={
        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm"
        >
          <UserPlus className="h-4 w-4" />
          Nuevo Paciente
        </button>
      }
    >
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Lista de pacientes */}
        <div className="lg:col-span-5 space-y-3">
          {/* Contadores y filtro por origen */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { key: "Todos", label: "Todos", count: counts.total },
                { key: "Web", label: "Origen Web", count: counts.web },
                { key: "Panel", label: "Origen Panel", count: counts.panel },
              ] as const
            ).map((opt) => {
              const selected = sourceFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSourceFilter(opt.key)}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    selected
                      ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <span
                    className={`block text-[11px] font-semibold ${
                      selected ? "text-blue-100" : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {opt.label}
                  </span>
                  <span className="text-base font-bold">{opt.count}</span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
              }}
              placeholder="Buscar por nombre, DNI o teléfono..."
              className="w-full rounded-xl border border-slate-300 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-sm max-h-[680px] overflow-y-auto">
            {patients.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No se encontraron pacientes.
              </div>
            ) : (
              patients.map((pat) => {
                const active = selectedDetail?.patient.id === pat.id;
                return (
                  <button
                    key={pat.id}
                    onClick={() => openPatient(pat.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      active ? "bg-blue-50/70 dark:bg-blue-950/60" : "hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">{pat.full_name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {renderOriginBadge(pat.source)}
                        <span className="text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-0.5 rounded-full">
                          {pat.insurance_name ?? "Particular"}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      DNI: {pat.dni || "-"} · Tel: {pat.phone}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Ficha del Paciente */}
        <div className="lg:col-span-7">
          {!selectedDetail ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 p-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              Seleccioná un paciente de la lista para ver su ficha clínica, turnos, presupuestos y
              cargar evoluciones.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                        {selectedDetail.patient.full_name}
                      </h2>
                      {renderOriginBadge(selectedDetail.patient.source)}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      DNI {selectedDetail.patient.dni || "N/D"} · Tel {selectedDetail.patient.phone}{" "}
                      · {selectedDetail.patient.email || "Sin email"}
                    </p>
                  </div>
                  <a
                    href={buildWhatsAppWebUrl(
                      selectedDetail.patient.phone,
                      `Hola ${selectedDetail.patient.full_name}! Te escribimos del consultorio.`,
                      true
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Abrir WhatsApp Web
                  </a>
                </div>

                <div className="grid sm:grid-cols-3 gap-3 text-xs bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Obra Social</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {selectedDetail.patient.insurance_name ?? "Particular"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">N° Afiliado</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {selectedDetail.patient.affiliate_number || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Nacimiento</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateAR(selectedDetail.patient.birth_date)}
                    </span>
                  </div>
                </div>

                {selectedDetail.patient.allergies &&
                  selectedDetail.patient.allergies.toLowerCase() !== "ninguna" && (
                    <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Alergias / Antecedentes: {selectedDetail.patient.allergies}
                    </div>
                  )}

                {selectedDetail.patient.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Observaciones:</strong> {selectedDetail.patient.notes}
                  </p>
                )}
              </div>

              {/* Nueva Evolución Clínica */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-blue-600" />
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                    Historia Clínica / Odontograma por Visita
                  </h3>
                </div>

                <form onSubmit={addClinicalNote} className="grid sm:grid-cols-12 gap-2.5">
                  <input
                    value={tooth}
                    onChange={(e) => setTooth(e.target.value)}
                    placeholder="Pieza (ej. 36)"
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    required
                    value={procedureName}
                    onChange={(e) => setProcedureName(e.target.value)}
                    placeholder="Prestación / Tratamiento realizado *"
                    className="sm:col-span-5 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    placeholder="Profesional"
                    className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Cargar
                  </button>
                  <input
                    value={clinicalNoteText}
                    onChange={(e) => setClinicalNoteText(e.target.value)}
                    placeholder="Detalle clínico, medicación o indicaciones para próxima sesión..."
                    className="sm:col-span-12 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </form>

                <div className="space-y-2.5 pt-2">
                  {selectedDetail.clinicalNotes.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin evoluciones registradas aún.</p>
                  ) : (
                    selectedDetail.clinicalNotes.map((cn) => (
                      <div
                        key={cn.id}
                        className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {cn.tooth ? `Pieza ${cn.tooth} — ` : ""}
                            {cn.procedure_name}
                          </span>
                          <span className="text-slate-400">
                            {formatDateAR(cn.created_at)} · {cn.professional_name}
                          </span>
                        </div>
                        {cn.notes && <p className="text-slate-600 dark:text-slate-300">{cn.notes}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Turnos y Presupuestos del Paciente */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Últimos Turnos</h3>
                  {selectedDetail.appointments.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin turnos registrados.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedDetail.appointments.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2"
                        >
                          <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-200">{a.treatment}</p>
                            <p className="text-slate-500 dark:text-slate-400">
                              {formatDateAR(a.date)} · {a.time} hs
                            </p>
                          </div>
                          <StatusBadge value={a.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Presupuestos</h3>
                  {selectedDetail.budgets.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin presupuestos asociados.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedDetail.budgets.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2"
                        >
                          <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-200">{b.title}</p>
                            <p className="text-slate-500 dark:text-slate-400">
                              Total {formatMoney(b.total_amount)} · Pagado{" "}
                              {formatMoney(b.paid_amount)}
                            </p>
                          </div>
                          <StatusBadge value={b.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Nuevo Paciente */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">Registrar Nuevo Paciente</h2>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={createPatient} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre y Apellido *
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">DNI</label>
                  <input
                    value={dni}
                    onChange={(e) => setDni(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    WhatsApp / Teléfono *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha de Nacimiento
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Obra Social
                  </label>
                  <select
                    value={insuranceId}
                    onChange={(e) => setInsuranceId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    <option value="">Particular</option>
                    {insurances.map((ins) => (
                      <option key={ins.id} value={ins.id}>
                        {ins.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    N° Afiliado
                  </label>
                  <input
                    value={affiliateNumber}
                    onChange={(e) => setAffiliateNumber(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Alergias / Antecedentes médicos
                </label>
                <input
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  placeholder="Ej. Penicilina, hipertensión, embarazo..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Notas</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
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
                  Guardar Paciente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
