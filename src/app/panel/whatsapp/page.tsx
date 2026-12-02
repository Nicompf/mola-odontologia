"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Globe, MessageCircle, Save, Send } from "lucide-react";
import { PanelShell } from "@/components/PanelShell";
import { formatDateAR } from "@/lib/format";
import { buildWhatsAppWebUrl, fillTemplate } from "@/lib/whatsapp";

interface Settings {
  clinic_name: string;
  tagline: string;
  phone_whatsapp: string;
  email: string;
  address: string;
  city: string;
  hours_weekdays: string;
  hours_saturday: string;
  instagram_url: string;
  facebook_url: string;
  tiktok_url: string;
  maps_url: string;
  hero_title: string;
  hero_subtitle: string;
}

interface Template {
  id: number;
  slug: string;
  name: string;
  message: string;
}

interface Appointment {
  id: number;
  patient_name: string;
  patient_phone: string;
  professional_name: string;
  date: string;
  time: string;
  treatment: string;
  status: string;
  reminder_sent_at: string;
}

interface LogEntry {
  id: number;
  patient_name: string;
  phone: string;
  template_name: string;
  message: string;
  created_at: string;
}

export default function WhatsAppWebPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [selectedTplId, setSelectedTplId] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  async function loadAll() {
    setReloadTick((n) => n + 1);
  }

  useEffect(() => {
    let cancelled = false;
    async function fetchWhatsApp() {
      const res = await fetch("/api/whatsapp");
      const data = await res.json();
      if (cancelled) return;
      setSettings(data.settings);
      setTemplates(data.templates ?? []);
      setAppointments(data.upcomingAppointments ?? []);
      setLogs(data.logs ?? []);
      setSelectedTplId((prev) => prev ?? (data.templates?.[0]?.id ?? null));
    }
    void fetchWhatsApp();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const activeTemplate = templates.find((t) => t.id === selectedTplId) ?? templates[0];

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTemplate) return;
    await fetch("/api/whatsapp", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "template",
        id: activeTemplate.id,
        name: activeTemplate.name,
        message: activeTemplate.message,
      }),
    });
    setSavedNotice("Plantilla guardada correctamente.");
    setTimeout(() => setSavedNotice(""), 3000);
    await loadAll();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    await fetch("/api/whatsapp", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    setSavedNotice("Datos del sitio web y redes guardados.");
    setTimeout(() => setSavedNotice(""), 3000);
    await loadAll();
  }

  async function sendFromQueue(appt: Appointment) {
    const tpl =
      activeTemplate?.message ??
      "Hola {paciente}! Te escribimos de {clinica} por tu turno del {fecha} a las {hora} hs.";
    const msg = fillTemplate(tpl, {
      paciente: appt.patient_name,
      clinica: settings?.clinic_name ?? "Mola Odontología",
      fecha: formatDateAR(appt.date),
      hora: appt.time,
      profesional: appt.professional_name,
      tratamiento: appt.treatment,
      monto: "",
    });
    await fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        appointment_id: appt.id,
        patient_name: appt.patient_name,
        phone: appt.patient_phone,
        template_name: activeTemplate?.name ?? "WhatsApp",
        message: msg,
      }),
    });
    window.open(buildWhatsAppWebUrl(appt.patient_phone, msg, true), "_blank", "noopener,noreferrer");
    await loadAll();
  }

  return (
    <PanelShell
      title="WhatsApp Web, Redes y Sitio Público"
      subtitle="Atención rápida por WhatsApp Web, plantillas y personalización de tu página"
      actions={
        savedNotice && (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {savedNotice}
          </span>
        )
      }
    >
      <div className="space-y-6">
        {/* Cola de WhatsApp Web + Plantillas */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Cola de Atención por WhatsApp Web
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Elegí la plantilla a la derecha y hacé clic para abrir el chat ya redactado
                </p>
              </div>
              <a
                href="https://web.whatsapp.com"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
              >
                Abrir WhatsApp Web →
              </a>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[430px] overflow-y-auto">
              {appointments.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No hay turnos próximos para contactar.
                </div>
              ) : (
                appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <div>
                      <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {appt.patient_name}{" "}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          ({appt.patient_phone})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDateAR(appt.date)} {appt.time} hs · {appt.treatment}
                      </p>
                      {appt.reminder_sent_at && (
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                          Último envío: {appt.reminder_sent_at}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => sendFromQueue(appt)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Enviar por WA Web
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Plantillas de Mensajes</h2>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTplId(t.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    activeTemplate?.id === t.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>

            {activeTemplate && (
              <form onSubmit={saveTemplate} className="space-y-3">
                <textarea
                  rows={5}
                  value={activeTemplate.message}
                  onChange={(e) =>
                    setTemplates((prev) =>
                      prev.map((t) =>
                        t.id === activeTemplate.id ? { ...t, message: e.target.value } : t
                      )
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs leading-relaxed focus:border-blue-600 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Variables disponibles:{" "}
                  <code>{`{paciente}, {clinica}, {fecha}, {hora}, {profesional}, {tratamiento}, {monto}`}</code>
                </p>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  Guardar Plantilla
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Configuración Sitio Web y Redes */}
        {settings && (
          <form
            onSubmit={saveSettings}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-blue-600" />
                <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Configuración del Sitio Web Público y Redes Sociales
                </h2>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Save className="h-3.5 w-3.5" />
                Guardar Cambios en la Web
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre del Consultorio
                </label>
                <input
                  value={settings.clinic_name}
                  onChange={(e) => setSettings({ ...settings, clinic_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp del Consultorio (con código país)
                </label>
                <input
                  value={settings.phone_whatsapp}
                  onChange={(e) => setSettings({ ...settings, phone_whatsapp: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input
                  value={settings.email}
                  onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Dirección</label>
                <input
                  value={settings.address}
                  onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Ciudad</label>
                <input
                  value={settings.city}
                  onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Horario Lunes a Viernes
                </label>
                <input
                  value={settings.hours_weekdays}
                  onChange={(e) => setSettings({ ...settings, hours_weekdays: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Instagram URL
                </label>
                <input
                  value={settings.instagram_url}
                  onChange={(e) => setSettings({ ...settings, instagram_url: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Facebook URL
                </label>
                <input
                  value={settings.facebook_url}
                  onChange={(e) => setSettings({ ...settings, facebook_url: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">TikTok URL</label>
                <input
                  value={settings.tiktok_url}
                  onChange={(e) => setSettings({ ...settings, tiktok_url: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Título principal de la portada (Hero)
                </label>
                <input
                  value={settings.hero_title}
                  onChange={(e) => setSettings({ ...settings, hero_title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </form>
        )}

        {/* Registro de envíos */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm mb-3">
            Historial reciente de mensajes WhatsApp
          </h3>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Todavía no registraste envíos desde el panel.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 p-3 text-xs flex justify-between gap-4"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {l.patient_name} ({l.phone}) — {l.template_name}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">{l.message}</p>
                  </div>
                  <span className="text-slate-400 whitespace-nowrap">{l.created_at}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
}
