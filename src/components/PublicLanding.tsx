"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  ArrowRight,
  Share2,
} from "lucide-react";
import { buildWhatsAppWebUrl, formatPhoneDisplay } from "@/lib/whatsapp";
import { formatDateAR } from "@/lib/format";
import { ThemeToggle } from "@/components/ThemeToggle";

function renderHeroSubtitle(subtitle: string) {
  const marker = "profesional y";
  const idx = subtitle.toLowerCase().indexOf(marker);
  if (idx === -1) return subtitle;

  const before = subtitle.slice(0, idx);
  const target = subtitle.slice(idx, idx + marker.length);
  const after = subtitle.slice(idx + marker.length);

  return (
    <>
      {before}
      <span className="relative inline-block whitespace-nowrap mb-5 sm:mb-0">
        {target}
        <Image
          src="/images/sonrisa-mola.png"
          alt=""
          aria-hidden="true"
          width={973}
          height={268}
          className="pointer-events-none select-none absolute left-0 right-0 top-full mt-1 w-full h-auto"
        />
      </span>
      {after}
    </>
  );
}

export interface PublicSettings {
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

export interface PublicProfessional {
  id: number;
  name: string;
  specialty: string;
  license_number: string;
  bio: string;
}

const SERVICES = [
  {
    title: "Odontología general",
    desc: "Prevención, limpieza, arreglos, control.\nOdontología Digital.",
  },
  {
    title: "Ortodoncia/Ortopedia",
    desc: "Brackets estéticos, metálicos, Ortopedia. Alineadores.",
  },
  {
    title: "Implantes/Prótesis",
    desc: "Rehabilitación de alta complejidad.",
  },
  {
    title: "Endodoncia",
    desc: "Tratamiento de conducto.",
  },
  {
    title: "Odontopediatría",
    desc: "Selladores, flúor, control escolar.",
  },
  {
    title: "Cirugía",
    desc: "Extracciones simples y complejas. Otras.",
  },
];

const COVERAGES = [
  "Avalian",
  "Galeno",
  "Medifé",
  "OMINT",
  "OSDE",
  "Ospecor",
  "Prevención Salud",
  "Sancor Salud",
  "Swiss Medical",
];

function getProfessionalsForService(
  serviceTitle: string,
  professionals: PublicProfessional[]
): PublicProfessional[] {
  const s = serviceTitle.toLowerCase();
  if (s.includes("urgencia")) {
    return professionals;
  }

  const matched = professionals.filter((p) => {
    const spec = p.specialty.toLowerCase();
    const name = p.name.toLowerCase();
    if (s.includes("endodoncia")) {
      return spec.includes("endodoncia") || name.includes("barbara");
    }
    if (s.includes("ortodoncia") || s.includes("ortopedia") || s.includes("odontopediatría")) {
      return (
        spec.includes("ortodoncia") ||
        spec.includes("ortopedia") ||
        spec.includes("odontopediatría") ||
        name.includes("agustina")
      );
    }
    return (
      spec.includes("general") ||
      spec.includes("cirugía") ||
      spec.includes("implantes") ||
      name.includes("lucrecia")
    );
  });

  return matched.length > 0 ? matched : professionals;
}

export function PublicLanding({
  today,
  settings,
  professionals,
}: {
  today: string;
  settings: PublicSettings;
  professionals: PublicProfessional[];
}) {
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [dni, setDni] = useState("");
  const [treatment, setTreatment] = useState(SERVICES[0].title);
  const availableProfessionals = getProfessionalsForService(treatment, professionals);
  const [professionalId, setProfessionalId] = useState<string>(() => {
    const initial = getProfessionalsForService(SERVICES[0].title, professionals)[0];
    return initial?.id ? String(initial.id) : "";
  });
  const [coverageType, setCoverageType] = useState<"" | "Con Obra Social" | "Particular">("");
  const [insurancePlan, setInsurancePlan] = useState("");
  const [affiliateNumber, setAffiliateNumber] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState<"Mañana" | "Tarde">("Mañana");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [bookedAppt, setBookedAppt] = useState<{
    patient_name: string;
    date: string;
    time: string;
    treatment: string;
    professional_name: string;
    insurance_name: string;
    affiliate_number?: string;
  } | null>(null);

  const clinicWhatsAppGeneral = buildWhatsAppWebUrl(
    settings.phone_whatsapp,
    `Hola ${settings.clinic_name}! Quisiera hacer una consulta sobre turnos y atención.`,
    false
  );

  function applyServiceSelection(serviceTitle: string) {
    setTreatment(serviceTitle);
    const eligible = getProfessionalsForService(serviceTitle, professionals);
    if (eligible[0]) {
      setProfessionalId(String(eligible[0].id));
    }
  }

  function selectServiceForBooking(serviceTitle: string) {
    setBookedAppt(null);
    applyServiceSelection(serviceTitle);
    const el = document.getElementById("turnos-online");
    el?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    if (!dni.trim()) {
      setErrorMsg("El DNI es obligatorio.");
      return;
    }
    if (!coverageType) {
      setErrorMsg("Seleccioná si tenés Obra Social/Prepaga o atención Particular.");
      return;
    }
    if (coverageType === "Con Obra Social" && (!insurancePlan.trim() || !affiliateNumber.trim())) {
      setErrorMsg("Completá tu plan de Obra Social y número de afiliado.");
      return;
    }
    setSubmitting(true);
    try {
      const selectedProf = professionals.find((p) => String(p.id) === professionalId);
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patientName,
          patient_phone: patientPhone,
          dni,
          professional_id: professionalId ? Number(professionalId) : null,
          professional_name: selectedProf?.name ?? "",
          date,
          time,
          treatment,
          coverage_type: coverageType,
          insurance_plan: coverageType === "Con Obra Social" ? insurancePlan.trim() : "",
          affiliate_number: coverageType === "Con Obra Social" ? affiliateNumber.trim() : "",
          insurance_name: coverageType === "Con Obra Social" ? insurancePlan.trim() : "Particular",
          status: "Pendiente",
          source: "Web",
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "No pudimos registrar tu solicitud.");
        return;
      }
      setBookedAppt(data.appointment);
      setPatientName("");
      setPatientPhone("");
      setDni("");
      setCoverageType("");
      setInsurancePlan("");
      setAffiliateNumber("");
      setNotes("");
    } catch {
      setErrorMsg("Error de conexión al enviar tu solicitud.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 dark:border-slate-800 dark:bg-slate-900/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <Image
              src="/images/mola-logo.png"
              alt={settings.clinic_name}
              width={180}
              height={57}
              priority
              className="h-10 sm:h-11 w-auto shrink-0 rounded-xl shadow-sm"
            />
            <span className="hidden 2xl:inline-block whitespace-nowrap text-xs text-slate-500 dark:text-slate-400 font-medium border-l border-slate-200 dark:border-slate-700 pl-3">
              Consultorio Odontológico
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-xs xl:text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <a href="#especialidades" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
              Especialidades
            </a>
            <a href="#profesionales" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
              Profesionales
            </a>
            <a href="#obras-sociales" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
              Obras Sociales
            </a>
            <a href="#turnos-online" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
              Turnos Online
            </a>
            <a href="#contacto" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
              Redes y Ubicación
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            {settings.instagram_url && (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                style={{ background: "linear-gradient(135deg, #E1306C 0%, #C13584 100%)" }}
                className="hidden sm:inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-pink-600 px-3.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity shadow-sm"
              >
                <Camera className="h-4 w-4 text-white shrink-0" />
                Instagram
              </a>
            )}
            <a
              href={clinicWhatsAppGeneral}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors shadow-sm"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              WhatsApp
            </a>
            <a
              href="#turnos-online"
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Calendar className="h-4 w-4 shrink-0" />
              Reservar Turno
            </a>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-50 via-white to-slate-50 dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 border-b border-slate-100 dark:border-slate-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-100/80 dark:bg-blue-900/50 px-3.5 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200">
              <ShieldCheck className="h-4 w-4" />
              {settings.tagline}
            </div>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-relaxed">
              {settings.hero_title}
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {renderHeroSubtitle(settings.hero_subtitle)}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#turnos-online"
                className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 transition-all"
              >
                <Calendar className="h-4 w-4" />
                Reservar Turno Online
              </a>
              <a
                href={clinicWhatsAppGeneral}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-white dark:border-emerald-700/60 dark:bg-slate-900 px-6 py-3.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-all shadow-sm"
              >
                <MessageCircle className="h-4 w-4" />
                Consultar por WhatsApp
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-blue-600 dark:bg-slate-900 text-white dark:text-slate-100 p-6 sm:p-8 shadow-xl shadow-blue-600/25 dark:shadow-black/30 border border-blue-500 dark:border-slate-800 space-y-5">
              <div className="flex items-center justify-between border-b border-blue-500/60 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-100 dark:text-blue-400">
                    Atención inmediata
                  </p>
                  <h2 className="text-lg font-bold text-white">Horarios y Ubicación</h2>
                </div>
                <div className="h-10 w-10 rounded-2xl bg-white/15 dark:bg-blue-950 text-white dark:text-blue-400 flex items-center justify-center">
                  <Stethoscope className="h-5 w-5" />
                </div>
              </div>

              <div className="space-y-3 text-sm text-blue-100 dark:text-slate-300">
                <div className="flex items-start gap-3">
                  <Clock className="h-4 w-4 text-blue-100 dark:text-blue-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-white dark:text-slate-100">{settings.hours_weekdays}</p>
                    <p>{settings.hours_saturday}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="h-4 w-4 text-blue-100 dark:text-blue-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-white dark:text-slate-100">{settings.address}</p>
                    <p>{settings.city}</p>
                    {settings.maps_url && (
                      <a
                        href={settings.maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-white dark:text-blue-400 hover:underline mt-0.5"
                      >
                        Cómo llegar (Google Maps) <ArrowRight className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-blue-100 dark:text-blue-400 shrink-0" />
                  <a
                    href={clinicWhatsAppGeneral}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-white dark:text-slate-100 hover:underline dark:hover:text-emerald-400"
                  >
                    {formatPhoneDisplay(settings.phone_whatsapp)}
                  </a>
                </div>
                <div className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-blue-100 dark:text-blue-400 shrink-0" />
                  <a
                    href={`mailto:${settings.email}`}
                    className="font-medium text-white dark:text-slate-100 hover:underline dark:hover:text-blue-400"
                  >
                    {settings.email}
                  </a>
                </div>
                {settings.instagram_url && (
                  <div className="flex items-center gap-3">
                    <Camera className="h-4 w-4 text-pink-200 dark:text-pink-500 shrink-0" />
                    <a
                      href={settings.instagram_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-white dark:text-blue-400 hover:underline"
                    >
                      @od.mola en Instagram
                    </a>
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-white/15 dark:bg-blue-950/60 p-4 border border-white/20 dark:border-blue-900 text-xs text-white dark:text-blue-200">
                <p className="font-semibold mb-1">Presupuestos claros y financiación</p>
                <p className="text-blue-50 dark:text-blue-300">
                  Evaluamos tu caso en la primera consulta y te entregamos el presupuesto detallado
                  por escrito o por WhatsApp.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Especialidades */}
      <section id="especialidades" className="py-16 sm:py-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Especialidades
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
            Tratamientos integrales en un solo lugar
          </h2>
          <p className="text-slate-600 dark:text-slate-300 mt-2 text-sm sm:text-base">
            Hacé clic en cualquier especialidad para preseleccionarla en el formulario de turno
            online.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {SERVICES.map((srv) => (
            <button
              key={srv.title}
              type="button"
              onClick={() => selectServiceForBooking(srv.title)}
              className="text-left group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-lg hover:shadow-blue-900/5 transition-all"
            >
              <div className="mb-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950 group-hover:bg-blue-600 transition-colors">
                  <span
                    aria-hidden="true"
                    style={{
                      WebkitMaskImage: "url(/images/muelita.png)",
                      maskImage: "url(/images/muelita.png)",
                      WebkitMaskSize: "contain",
                      maskSize: "contain",
                      WebkitMaskRepeat: "no-repeat",
                      maskRepeat: "no-repeat",
                      WebkitMaskPosition: "center",
                      maskPosition: "center",
                    }}
                    className="h-5 w-5 bg-blue-600 dark:bg-blue-400 group-hover:bg-white transition-colors"
                  />
                </span>
              </div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{srv.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed whitespace-pre-line">
                {srv.desc}
              </p>
              <p className="mt-4 text-xs font-semibold text-blue-700 dark:text-blue-400 inline-flex items-center gap-1">
                Pedir turno <ArrowRight className="h-3.5 w-3.5" />
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Profesionales */}
      <section id="profesionales" className="py-16 bg-slate-50 dark:bg-slate-900/60 border-y border-slate-200/70 dark:border-slate-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Equipo Odontológico
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
              Profesionales dedicados a tu bienestar
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {professionals.map((prof) => {
              const lowerName = prof.name.toLowerCase();
              const photoSrc = lowerName.includes("lucrecia")
                ? "/images/dra-lucrecia.jpg"
                : lowerName.includes("agustina")
                  ? "/images/dra-agustina.jpg"
                  : lowerName.includes("barbara")
                    ? "/images/dra-barbara.jpg"
                    : null;
              return (
                <div
                  key={prof.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-3"
                >
                  <div className="flex items-center gap-3.5">
                    {photoSrc ? (
                      <Image
                        src={photoSrc}
                        alt={prof.name}
                        width={64}
                        height={64}
                        className="h-16 w-16 shrink-0 rounded-2xl object-cover object-[center_20%] border border-slate-200 dark:border-slate-700 shadow-sm"
                      />
                    ) : (
                      <div className="h-16 w-16 shrink-0 rounded-2xl bg-blue-600/10 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold">
                        <UserCheck className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white">{prof.name}</h3>
                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                        {prof.specialty}
                      </p>
                    </div>
                  </div>
                  {prof.bio && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {prof.bio}
                    </p>
                  )}
                  {prof.license_number && prof.license_number !== "Directora" && (
                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                      Mat. {prof.license_number}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Obras Sociales */}
      <section id="obras-sociales" className="py-16 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">Coberturas</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
              Obras Sociales, Prepagas y Particular
            </h2>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
            Sobre tu cobertura escribinos y te asesoramos.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {/* Rectángulo 1: Obras Sociales y Prepagas */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Obras Sociales y Prepagas
              </h3>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {COVERAGES.map((name) => (
                  <span
                    key={name}
                    className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Rectángulo 2: Otras Obras Sociales */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  Otras Obras Sociales
                </h3>
                <a
                  href={clinicWhatsAppGeneral}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-semibold px-2.5 py-0.5 hover:underline"
                >
                  Consultar
                </a>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                Consultá cobertura vigente para tu obra social o mutual.
              </p>
            </div>
          </div>

          {/* Rectángulo 3: Particular */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">Particular</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                Aranceles detallados y personalizados.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Turno Online */}
      <section
        id="turnos-online"
        className="py-16 sm:py-20 bg-gradient-to-b from-blue-700 via-blue-700 to-blue-800 text-white"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-100">
              Turnos Online
            </p>
            <h2 className="text-3xl font-bold leading-tight">
              Reservá tu consulta en menos de un minuto
            </h2>
            <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
              Tu solicitud ingresa directamente a la agenda del consultorio.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-6 sm:p-8 shadow-2xl border border-transparent dark:border-slate-800">
              {bookedAppt ? (
                <div className="space-y-5 py-4 text-center">
                  <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                      ¡Solicitud recibida, {bookedAppt.patient_name}!
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Registramos tu pedido para el{" "}
                      <strong>{formatDateAR(bookedAppt.date)}</strong> (turno{" "}
                      <strong>{bookedAppt.time}</strong> · {bookedAppt.treatment}).
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <a
                      href={buildWhatsAppWebUrl(
                        settings.phone_whatsapp,
                        `Hola ${settings.clinic_name}! Acabo de solicitar un turno online:\n- Paciente: ${bookedAppt.patient_name}\n- Fecha: ${formatDateAR(bookedAppt.date)} (${bookedAppt.time})\n- Tratamiento: ${bookedAppt.treatment}\n- Cobertura: ${bookedAppt.insurance_name}${bookedAppt.affiliate_number ? `\n- N° de afiliado: ${bookedAppt.affiliate_number}` : ""}`,
                        false
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Confirmar por WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => setBookedAppt(null)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Solicitar otro turno
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nombre y Apellido *
                      </label>
                      <input
                        required
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="Ej. Laura Gómez"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        WhatsApp / Teléfono *
                      </label>
                      <input
                        required
                        value={patientPhone}
                        onChange={(e) => setPatientPhone(e.target.value)}
                        placeholder="Ej. 351 214 5309"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        DNI *
                      </label>
                      <input
                        required
                        value={dni}
                        onChange={(e) => setDni(e.target.value)}
                        placeholder="35.123.456"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Orden: Obra Social/Prepaga * -> Plan de Obra Social * -> Número de afiliado * */}
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Obra Social / Prepaga *
                      </label>
                      <select
                        required
                        value={coverageType}
                        onChange={(e) => {
                          const val = e.target.value as "" | "Con Obra Social" | "Particular";
                          setCoverageType(val);
                          if (val !== "Con Obra Social") {
                            setInsurancePlan("");
                            setAffiliateNumber("");
                          }
                        }}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="">Seleccioná una opción...</option>
                        <option value="Con Obra Social">Con Obra Social</option>
                        <option value="Particular">Particular</option>
                      </select>
                    </div>

                    {coverageType === "Con Obra Social" && (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Plan de Obra Social *
                          </label>
                          <input
                            type="text"
                            required
                            value={insurancePlan}
                            onChange={(e) => setInsurancePlan(e.target.value)}
                            placeholder="Ej. OSDE 210 / Swiss Medical"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Número de afiliado *
                          </label>
                          <input
                            type="text"
                            required
                            value={affiliateNumber}
                            onChange={(e) => setAffiliateNumber(e.target.value)}
                            placeholder="Ej. 210-884321-01"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Especialidad *
                      </label>
                      <select
                        value={treatment}
                        onChange={(e) => applyServiceSelection(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        {SERVICES.map((s) => (
                          <option key={s.title} value={s.title}>
                            {s.title}
                          </option>
                        ))}
                        <option value="Urgencia odontológica">Urgencia odontológica</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Profesional
                      </label>
                      <select
                        value={professionalId}
                        onChange={(e) => setProfessionalId(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        {availableProfessionals.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Fecha preferida *
                      </label>
                      <input
                        type="date"
                        required
                        value={date}
                        min={today}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Horario preferido *
                      </label>
                      <select
                        required
                        value={time}
                        onChange={(e) => setTime(e.target.value as "Mañana" | "Tarde")}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="Mañana">Mañana</option>
                        <option value="Tarde">Tarde</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Comentarios adicionales / Motivo de la consulta (opcional)
                    </label>
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Dolor en muela superior derecha, control general..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {errorMsg && (
                    <p className="text-xs font-medium text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors shadow-md shadow-blue-600/20"
                  >
                    {submitting ? "Enviando solicitud..." : "Solicitar Turno Online"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Redes Sociales y Contacto */}
      <footer id="contacto" className="bg-slate-950 text-slate-300 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-10">
          <div className="space-y-3">
            <Image
              src="/images/mola-logo.png"
              alt={settings.clinic_name}
              width={160}
              height={51}
              className="h-10 w-auto rounded-xl"
            />
            <p className="text-sm text-slate-400">{settings.tagline}</p>
            <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
              <Mail className="h-4 w-4 text-blue-200" />
              {settings.email}
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="text-white font-semibold">Consultorio</h3>
            <p className="flex items-start gap-2 text-slate-400">
              <MapPin className="h-4 w-4 text-blue-200 mt-0.5 shrink-0" />
              <span>
                {settings.address} — {settings.city}
              </span>
            </p>
            <p className="text-slate-400">{settings.hours_weekdays}</p>
            <p className="text-slate-400">{settings.hours_saturday}</p>
            {settings.maps_url && (
              <a
                href={settings.maps_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200 hover:underline pt-1"
              >
                Abrir en Google Maps <ArrowRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-white font-semibold">Redes Sociales y WhatsApp</h3>
            <div className="flex flex-wrap gap-2.5">
              {settings.instagram_url && (
                <a
                  href={settings.instagram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:border-pink-500/50"
                >
                  <Camera className="h-4 w-4 text-pink-400" />
                  Instagram
                </a>
              )}
              {settings.facebook_url && (
                <a
                  href={settings.facebook_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:border-sky-500/50"
                >
                  <Share2 className="h-4 w-4 text-sky-400" />
                  Facebook
                </a>
              )}
              {settings.tiktok_url && (
                <a
                  href={settings.tiktok_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:border-blue-500/50"
                >
                  <Share2 className="h-4 w-4 text-blue-200" />
                  TikTok
                </a>
              )}
              <a
                href={clinicWhatsAppGeneral}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp Directo
              </a>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mt-10 pt-6 border-t border-slate-800/80 text-center">
          <p className="text-xs text-slate-400 tracking-wide">©2026 MPF</p>
        </div>
      </footer>

      {/* Botón flotante WhatsApp */}
      <a
        href={clinicWhatsAppGeneral}
        target="_blank"
        rel="noreferrer"
        aria-label="Escribir por WhatsApp"
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xl shadow-emerald-900/30 hover:bg-emerald-700 transition-transform hover:scale-105"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
