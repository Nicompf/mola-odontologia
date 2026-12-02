"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  Plus,
  Shield,
  Users,
  Wallet,
} from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney, todayISO } from "@/lib/format";
import { buildWhatsAppWebUrl, fillTemplate } from "@/lib/whatsapp";

interface BootstrapData {
  today: string;
  settings: { clinic_name: string };
  templates: { slug: string; name: string; message: string }[];
  kpis: {
    appointmentsToday: number;
    pendingOnline: number;
    cashTodayIn: number;
    cashTodayOut: number;
    cashTodayNet: number;
    pendingReceivables: number;
    pendingClaimsAmount: number;
    patientsCount: number;
  };
}

interface Appointment {
  id: number;
  patient_id: number | null;
  patient_name: string;
  patient_phone: string;
  professional_name: string;
  date: string;
  time: string;
  treatment: string;
  insurance_name: string;
  affiliate_number?: string;
  status: string;
  source: string;
  reminder_sent_at: string;
}

export default function PanelDashboardPage() {
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  const [reloadTick, setReloadTick] = useState(0);

  async function loadAll() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchDashboard() {
      const today = todayISO();
      const [bRes, aRes] = await Promise.all([
        fetch("/api/bootstrap"),
        fetch(`/api/appointments?date=${today}`),
      ]);
      const bData = await bRes.json();
      const aData = await aRes.json();
      if (cancelled) return;
      setBoot(bData);
      setAppointments(aData.appointments ?? []);
      setLoading(false);
    }
    void fetchDashboard();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  async function updateStatus(id: number, status: string) {
    await fetch(`/api/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadAll();
  }

  async function openWhatsAppReminder(appt: Appointment) {
    const tpl =
      boot?.templates.find((t) => t.slug === "recordatorio_turno")?.message ??
      "Hola {paciente}! Te recordamos tu turno el {fecha} a las {hora} hs en {clinica}.";
    const msg = fillTemplate(tpl, {
      paciente: appt.patient_name,
      clinica: boot?.settings.clinic_name ?? "el consultorio",
      fecha: formatDateAR(appt.date),
      hora: appt.time,
      profesional: appt.professional_name,
      tratamiento: appt.treatment,
    });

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
    await loadAll();
  }

  const kpis = boot?.kpis;

  return (
    <PanelShell
      title="Resumen del Día"
      subtitle={boot?.today ? `Hoy ${formatDateAR(boot.today)} — Vista general del consultorio` : "Vista general del consultorio"}
      actions={
        <div className="flex gap-2">
          <Link
            href="/panel/turnos"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Nuevo Turno
          </Link>
          <Link
            href="/panel/presupuestos"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileText className="h-4 w-4 text-blue-600" />
            Presupuesto
          </Link>
        </div>
      }
    >
      {loading || !kpis ? (
        <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">Cargando tablero...</div>
      ) : (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Turnos de Hoy</span>
                <CalendarCheck className="h-5 w-5 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{kpis.appointmentsToday}</p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300 font-medium">
                {kpis.pendingOnline} pendientes por confirmar
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Caja Neta de Hoy</span>
                <Wallet className="h-5 w-5 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {formatMoney(kpis.cashTodayNet)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ingresos {formatMoney(kpis.cashTodayIn)} · Egresos {formatMoney(kpis.cashTodayOut)}
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Saldos de Presupuestos</span>
                <FileText className="h-5 w-5 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {formatMoney(kpis.pendingReceivables)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Por cobrar de pacientes</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Obras Sociales</span>
                <Shield className="h-5 w-5 text-sky-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {formatMoney(kpis.pendingClaimsAmount)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Órdenes por liquidar · {kpis.patientsCount} pacientes
              </p>
            </div>
          </div>

          {/* Agenda de Hoy */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-900 dark:text-slate-100 text-base">Agenda de Hoy</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cambiá estados al instante o enviá recordatorios por WhatsApp Web
                </p>
              </div>
              <Link
                href="/panel/turnos"
                className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline"
              >
                Ver agenda completa →
              </Link>
            </div>

            {appointments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No hay turnos cargados para hoy.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/70"
                  >
                    <div className="flex items-start gap-3.5 min-w-[240px]">
                      <div className="rounded-xl bg-blue-50 dark:bg-blue-950/80 text-blue-800 dark:text-blue-200 px-3 py-2 text-center font-mono text-xs font-bold shrink-0">
                        <Clock className="h-3.5 w-3.5 mx-auto mb-0.5 text-blue-600 dark:text-blue-400" />
                        {appt.time}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                            {appt.patient_name}
                          </span>
                          <StatusBadge value={appt.status} />
                          {appt.source === "Web" && (
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 px-2 py-0.5 rounded-full">
                              Turno Web
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {appt.treatment} ·{" "}
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {appt.professional_name}
                          </span>{" "}
                          · {appt.insurance_name}
                          {appt.affiliate_number ? ` (Afiliado: ${appt.affiliate_number})` : ""}
                        </p>
                        {appt.reminder_sent_at && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5 inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> WhatsApp enviado
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {appt.status === "Pendiente" && (
                        <button
                          onClick={() => updateStatus(appt.id, "Confirmado")}
                          className="rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-2.5 py-1.5 text-xs font-semibold"
                        >
                          Confirmar
                        </button>
                      )}
                      {(appt.status === "Pendiente" || appt.status === "Confirmado") && (
                        <button
                          onClick={() => updateStatus(appt.id, "En sala")}
                          className="rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60 px-2.5 py-1.5 text-xs font-semibold"
                        >
                          En sala
                        </button>
                      )}
                      {appt.status !== "Atendido" && appt.status !== "Cancelado" && (
                        <button
                          onClick={() => updateStatus(appt.id, "Atendido")}
                          className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 px-2.5 py-1.5 text-xs font-semibold"
                        >
                          Atendido
                        </button>
                      )}
                      <button
                        onClick={() => openWhatsAppReminder(appt)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Accesos rápidos */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Link
              href="/panel/pacientes"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-blue-400 transition-colors flex items-center gap-3.5"
            >
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-slate-100">Fichas de Pacientes</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Historia clínica, alergias y odontograma</p>
              </div>
            </Link>
            <Link
              href="/panel/caja"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-blue-400 transition-colors flex items-center gap-3.5"
            >
              <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-slate-100">Caja, Finanzas y O.S.</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Caja diaria, gastos, flujo y liquidaciones</p>
              </div>
            </Link>
            <Link
              href="/panel/whatsapp"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-blue-400 transition-colors flex items-center gap-3.5"
            >
              <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-slate-100">WhatsApp Web y Redes</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Plantillas y datos del sitio público</p>
              </div>
            </Link>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
