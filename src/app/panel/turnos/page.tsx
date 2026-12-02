"use client";

import { useEffect, useState } from "react";
import { Calendar, MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { StatusBadge } from "@/components/StatusBadge";
import { APPOINTMENT_STATUSES, formatDateAR, todayISO } from "@/lib/format";
import { buildWhatsAppWebUrl, fillTemplate } from "@/lib/whatsapp";

interface Appointment {
  id: number;
  patient_id: number | null;
  patient_name: string;
  patient_phone: string;
  professional_id: number | null;
  professional_name: string;
  date: string;
  time: string;
  duration_min: number;
  treatment: string;
  insurance_name: string;
  affiliate_number?: string;
  status: string;
  source: string;
  notes: string;
  reminder_sent_at: string;
}

interface Patient {
  id: number;
  full_name: string;
  phone: string;
  insurance_name?: string;
}

interface Professional {
  id: number;
  name: string;
}

interface Insurance {
  id: number;
  name: string;
}

export default function TurnosPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [insurances, setInsurances] = useState<Insurance[]>([]);
  const [reminderTemplate, setReminderTemplate] = useState("");
  const [clinicName, setClinicName] = useState("Mola Odontología");

  const [dateFilter, setDateFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("Todos");
  const [showModal, setShowModal] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);

  // Form
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const [treatment, setTreatment] = useState("Consulta / Control");
  const [insuranceName, setInsuranceName] = useState("Particular");
  const [affiliateNumber, setAffiliateNumber] = useState("");
  const [status, setStatus] = useState("Confirmado");
  const [notes, setNotes] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  async function loadData() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchTurnos() {
      const params = new URLSearchParams();
      if (dateFilter) params.set("date", dateFilter);
      if (statusFilter && statusFilter !== "Todos") params.set("status", statusFilter);

      const [aRes, pRes, bRes] = await Promise.all([
        fetch(`/api/appointments?${params.toString()}`),
        fetch("/api/patients"),
        fetch("/api/bootstrap"),
      ]);
      const aData = await aRes.json();
      const pData = await pRes.json();
      const bData = await bRes.json();
      if (cancelled) return;

      setAppointments(aData.appointments ?? []);
      setPatients(pData.patients ?? []);
      setProfessionals(bData.professionals ?? []);
      setInsurances(bData.insurances ?? []);
      setClinicName(bData.settings?.clinic_name ?? "Mola Odontología");
      const tpl = bData.templates?.find(
        (t: { slug: string; message: string }) => t.slug === "recordatorio_turno"
      );
      if (tpl) setReminderTemplate(tpl.message);
      setDate((prev) => prev || todayISO());
      setProfessionalId((prev) => prev || (bData.professionals?.[0] ? String(bData.professionals[0].id) : ""));
    }
    void fetchTurnos();
    return () => {
      cancelled = true;
    };
  }, [dateFilter, statusFilter, reloadTick]);

  function handleSelectExistingPatient(idStr: string) {
    setSelectedPatientId(idStr);
    const pat = patients.find((p) => String(p.id) === idStr);
    if (pat) {
      setPatientName(pat.full_name);
      setPatientPhone(pat.phone);
      setInsuranceName(pat.insurance_name ?? "Particular");
    }
  }

  function closeModal() {
    setShowModal(false);
    setEditingAppointment(null);
  }

  function openCreateModal() {
    setEditingAppointment(null);
    setSelectedPatientId("");
    setPatientName("");
    setPatientPhone("");
    setProfessionalId(professionals[0] ? String(professionals[0].id) : "");
    setDate(dateFilter || todayISO());
    setTime("10:00");
    setTreatment("Consulta / Control");
    setInsuranceName("Particular");
    setAffiliateNumber("");
    setStatus("Confirmado");
    setNotes("");
    setShowModal(true);
  }

  function openEditModal(appt: Appointment) {
    setEditingAppointment(appt);
    setSelectedPatientId(appt.patient_id ? String(appt.patient_id) : "");
    setPatientName(appt.patient_name);
    setPatientPhone(appt.patient_phone);
    setProfessionalId(
      appt.professional_id
        ? String(appt.professional_id)
        : (professionals.find((p) => p.name === appt.professional_name)?.id
            ? String(professionals.find((p) => p.name === appt.professional_name)!.id)
            : (professionals[0] ? String(professionals[0].id) : ""))
    );
    setDate(appt.date);
    setTime(appt.time);
    setTreatment(appt.treatment);
    setInsuranceName(appt.insurance_name || "Particular");
    setAffiliateNumber(appt.affiliate_number ?? "");
    setStatus(appt.status || "Confirmado");
    setNotes(appt.notes ?? "");
    setShowModal(true);
  }

  async function saveAppointment(e: React.FormEvent) {
    e.preventDefault();
    const prof = professionals.find((p) => String(p.id) === professionalId);
    const payload = {
      patient_id: selectedPatientId ? Number(selectedPatientId) : null,
      patient_name: patientName,
      patient_phone: patientPhone,
      professional_id: professionalId ? Number(professionalId) : null,
      professional_name: prof?.name ?? editingAppointment?.professional_name ?? "",
      date,
      time,
      treatment,
      insurance_name: insuranceName,
      affiliate_number: affiliateNumber,
      status,
      notes,
    };

    const res = editingAppointment
      ? await fetch(`/api/appointments/${editingAppointment.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      : await fetch("/api/appointments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            source: "Panel",
          }),
        });

    if (res.ok) {
      closeModal();
      await loadData();
    }
  }

  async function changeStatus(id: number, status: string) {
    await fetch(`/api/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadData();
  }

  async function removeAppointment(id: number) {
    await fetch(`/api/appointments/${id}`, { method: "DELETE" });
    await loadData();
  }

  async function sendWhatsApp(appt: Appointment) {
    const msg = fillTemplate(
      reminderTemplate ||
        "Hola {paciente}! Te recordamos tu turno el {fecha} a las {hora} hs en {clinica}.",
      {
        paciente: appt.patient_name,
        clinica: clinicName,
        fecha: formatDateAR(appt.date),
        hora: appt.time,
        profesional: appt.professional_name,
        tratamiento: appt.treatment,
      }
    );
    await fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        appointment_id: appt.id,
        patient_name: appt.patient_name,
        phone: appt.patient_phone,
        template_name: "Recordatorio de Turno",
        message: msg,
      }),
    });
    window.open(buildWhatsAppWebUrl(appt.patient_phone, msg, true), "_blank", "noopener,noreferrer");
    await loadData();
  }

  return (
    <PanelShell
      title="Turnos y Agenda"
      subtitle="Administrá turnos presenciales y solicitudes online"
      actions={
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Agendar Turno
        </button>
      }
    >
      {/* Filtros */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 mb-6 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-slate-400" />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium"
          />
          <button
            onClick={() => setDateFilter(todayISO())}
            className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Solo Hoy
          </button>
          {dateFilter && (
            <button
              onClick={() => setDateFilter("")}
              className="rounded-xl text-xs font-semibold text-blue-700 dark:text-blue-300 px-2 py-1 hover:underline"
            >
              Ver todos
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 ml-auto">
          {["Todos", ...APPOINTMENT_STATUSES].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de Turnos */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">Fecha / Hora</th>
              <th className="px-4 py-3 font-semibold">Paciente</th>
              <th className="px-4 py-3 font-semibold">Tratamiento / Profesional</th>
              <th className="px-4 py-3 font-semibold">Cobertura</th>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 font-semibold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {appointments.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                  No se encontraron turnos con esos filtros.
                </td>
              </tr>
            ) : (
              appointments.map((appt) => (
                <tr key={appt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{formatDateAR(appt.date)}</p>
                    <p className="text-xs font-mono text-blue-700 dark:text-blue-300">
                      {appt.time.includes(":") ? `${appt.time} hs` : appt.time}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{appt.patient_name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {appt.patient_phone} ·{" "}
                      <span className="text-slate-400">Origen: {appt.source}</span>
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-slate-800 dark:text-slate-200">{appt.treatment}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{appt.professional_name}</p>
                    {appt.notes && (
                      <p className="text-[11px] text-slate-400 mt-0.5">{appt.notes}</p>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <p>{appt.insurance_name}</p>
                    {appt.affiliate_number && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Afiliado: {appt.affiliate_number}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      value={appt.status}
                      onChange={(e) => changeStatus(appt.id, e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 block"
                    >
                      {APPOINTMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <StatusBadge value={appt.status} />
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => openEditModal(appt)}
                        title="Editar turno"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        onClick={() => sendWhatsApp(appt)}
                        title="Enviar recordatorio por WhatsApp Web"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WA
                      </button>
                      <button
                        onClick={() => removeAppointment(appt.id)}
                        title="Eliminar turno"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Nuevo / Editar Turno */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">
                {editingAppointment ? "Editar Turno" : "Agendar Nuevo Turno"}
              </h2>
              <button
                onClick={closeModal}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={saveAppointment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Seleccionar paciente existente (opcional)
                </label>
                <select
                  value={selectedPatientId}
                  onChange={(e) => handleSelectExistingPatient(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                >
                  <option value="">-- Paciente nuevo / carga rápida --</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre *
                  </label>
                  <input
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    required
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Hora *</label>
                  <input
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cobertura
                  </label>
                  <select
                    value={insuranceName}
                    onChange={(e) => setInsuranceName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    {insurances.map((ins) => (
                      <option key={ins.id} value={ins.name}>
                        {ins.name}
                      </option>
                    ))}
                    <option value="Particular">Particular</option>
                    {insuranceName &&
                      insuranceName !== "Particular" &&
                      !insurances.some((ins) => ins.name === insuranceName) && (
                        <option value={insuranceName}>{insuranceName}</option>
                      )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    N° Afiliado (opcional)
                  </label>
                  <input
                    value={affiliateNumber}
                    onChange={(e) => setAffiliateNumber(e.target.value)}
                    placeholder="Si tiene Obra Social"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estado
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    {APPOINTMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tratamiento / Motivo *
                </label>
                <input
                  required
                  value={treatment}
                  onChange={(e) => setTreatment(e.target.value)}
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
                  onClick={closeModal}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {editingAppointment ? "Guardar Cambios" : "Guardar Turno"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
