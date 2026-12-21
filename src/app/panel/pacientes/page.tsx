"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Eye,
  FileDown,
  FileText,
  FileUp,
  Globe,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Odontogram, parseOdontogramJson } from "@/components/Odontogram";
import { PanelShell } from "@/components/PanelShell";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateAR, formatMoney, formatMonthYearES, todayISO } from "@/lib/format";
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
  insurance_plan?: string;
  insurance_catalog_plan?: string | null;
  affiliate_number: string;
  allergies: string;
  notes: string;
  odontogram_json?: string;
  source?: string;
  docs_count?: number;
}

function formatPatientInsurance(pat: Patient): string {
  const base = pat.insurance_name?.trim() || "";
  const plan = pat.insurance_plan?.trim() || pat.insurance_catalog_plan?.trim() || "";
  if (!base && !plan) return "Particular";
  if (!base) return plan;
  if (!plan) return base;
  return plan.toLowerCase().includes(base.toLowerCase()) ? plan : `${base} ${plan}`;
}

interface PatientDocument {
  id: number;
  patient_id: number;
  title: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function prepareUploadFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 1.2 * 1024 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1800;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "") || "imagen";
          resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.84
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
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
    procedure_code?: string;
    tooth: string;
    surface?: string;
    procedure_name: string;
    notes: string;
    billed_date?: string;
    billed?: number;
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
  documents?: PatientDocument[];
}

function groupClinicalNotesByMonth(notes: PatientDetail["clinicalNotes"]) {
  const groups = new Map<string, PatientDetail["clinicalNotes"]>();
  for (const cn of notes) {
    const rawYm = (cn.created_at ?? "").slice(0, 7);
    const monthKey = /^\d{4}-\d{2}$/.test(rawYm) ? rawYm : "sin-fecha";
    const bucket = groups.get(monthKey);
    if (bucket) {
      bucket.push(cn);
    } else {
      groups.set(monthKey, [cn]);
    }
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => {
      if (a === "sin-fecha") return 1;
      if (b === "sin-fecha") return -1;
      return b.localeCompare(a);
    })
    .map(([monthKey, monthNotes]) => ({
      monthKey,
      label: monthKey === "sin-fecha" ? "Sin fecha" : formatMonthYearES(monthKey),
      notes: monthNotes,
    }));
}

interface Insurance {
  id: number;
  name: string;
  plan?: string;
}

export default function PacientesPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [counts, setCounts] = useState({ total: 0, web: 0, panel: 0 });
  const [ephemeralWarning, setEphemeralWarning] = useState(false);
  const [insurances, setInsurances] = useState<Insurance[]>([]);
  const [professionals, setProfessionals] = useState<{ id: number; name: string }[]>([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"Todos" | "Web" | "Panel">("Todos");
  const [selectedDetail, setSelectedDetail] = useState<PatientDetail | null>(null);
  const [showPatientModal, setShowPatientModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [savingPatient, setSavingPatient] = useState(false);

  // Form nuevo paciente
  const [fullName, setFullName] = useState("");
  const [dni, setDni] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [insuranceId, setInsuranceId] = useState("");
  const [insurancePlan, setInsurancePlan] = useState("");
  const [affiliateNumber, setAffiliateNumber] = useState("");
  const [allergies, setAllergies] = useState("");
  const [notes, setNotes] = useState("");

  // Form evolución clínica
  const [noteDate, setNoteDate] = useState("");
  const [procedureName, setProcedureName] = useState("");
  const [procedureCode, setProcedureCode] = useState("");
  const [tooth, setTooth] = useState("");
  const [toothSurface, setToothSurface] = useState("");
  const [clinicalNoteText, setClinicalNoteText] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteDate, setEditNoteDate] = useState("");
  const [editNoteProcedureName, setEditNoteProcedureName] = useState("");
  const [editNoteCode, setEditNoteCode] = useState("");
  const [editNoteTooth, setEditNoteTooth] = useState("");
  const [editNoteSurface, setEditNoteSurface] = useState("");
  const [editNoteNotes, setEditNoteNotes] = useState("");
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<number | null>(null);
  const [openClinicalMonths, setOpenClinicalMonths] = useState<Record<string, boolean>>({});

  // Carga y visor de Ficha Médica (imágenes / PDF)
  const [uploadTarget, setUploadTarget] = useState<{ id: number; full_name: string } | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [previewDoc, setPreviewDoc] = useState<PatientDocument | null>(null);
  const [confirmDeletePatientId, setConfirmDeletePatientId] = useState<number | null>(null);
  const [deletingPatientId, setDeletingPatientId] = useState<number | null>(null);

  // Gestión rápida de Obras Sociales desde el modal de paciente
  const [manageInsurancesOpen, setManageInsurancesOpen] = useState(false);
  const [newInsuranceName, setNewInsuranceName] = useState("");
  const [newInsurancePlan, setNewInsurancePlan] = useState("");
  const [savingInsurance, setSavingInsurance] = useState(false);
  const [editingInsuranceId, setEditingInsuranceId] = useState<number | null>(null);
  const [editingInsuranceName, setEditingInsuranceName] = useState("");
  const [editingInsurancePlan, setEditingInsurancePlan] = useState("");
  const [confirmDeleteInsuranceId, setConfirmDeleteInsuranceId] = useState<number | null>(null);
  const [insuranceError, setInsuranceError] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  const fetchPatientsList = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (sourceFilter !== "Todos") params.set("source", sourceFilter);
    const [pRes, iRes] = await Promise.all([
      fetch(`/api/patients?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/insurances", { cache: "no-store" }),
    ]);
    const pData = await pRes.json();
    const iData = await iRes.json();
    setPatients(pData.patients ?? []);
    if (pData.counts) {
      setCounts(pData.counts);
    }
    setEphemeralWarning(Boolean(pData.ephemeralWarning));
    setInsurances(iData.insurances ?? []);
  }, [search, sourceFilter]);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (sourceFilter !== "Todos") params.set("source", sourceFilter);
      const [pRes, iRes] = await Promise.all([
        fetch(`/api/patients?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/insurances", { cache: "no-store" }),
      ]);
      const pData = await pRes.json();
      const iData = await iRes.json();
      if (cancelled) return;
      setPatients(pData.patients ?? []);
      if (pData.counts) {
        setCounts(pData.counts);
      }
      setEphemeralWarning(Boolean(pData.ephemeralWarning));
      setInsurances(iData.insurances ?? []);
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [search, sourceFilter, reloadTick]);

  useEffect(() => {
    let cancelled = false;
    async function loadProfessionals() {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!cancelled) {
        setProfessionals(data.professionals ?? []);
      }
    }
    void loadProfessionals();
    return () => {
      cancelled = true;
    };
  }, []);

  async function loadPatients() {
    setReloadTick((n) => n + 1);
    await fetchPatientsList();
  }

  async function openPatient(id: number) {
    if (selectedDetail?.patient.id !== id) {
      setOpenClinicalMonths({});
    }
    setEditingNoteId(null);
    setConfirmDeleteNoteId(null);
    setNoteDate(todayISO());
    const res = await fetch(`/api/patients/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setSelectedDetail(data);
  }

  function resetPatientForm() {
    setFullName("");
    setDni("");
    setPhone("");
    setEmail("");
    setBirthDate("");
    setInsuranceId("");
    setInsurancePlan("");
    setAffiliateNumber("");
    setAllergies("");
    setNotes("");
  }

  function openCreatePatientModal() {
    setEditingPatient(null);
    resetPatientForm();
    setShowPatientModal(true);
  }

  function openEditPatientModal(pat: Patient) {
    setConfirmDeletePatientId(null);
    setEditingPatient(pat);
    setFullName(pat.full_name ?? "");
    setDni(pat.dni ?? "");
    setPhone(pat.phone ?? "");
    setEmail(pat.email ?? "");
    setBirthDate(pat.birth_date ?? "");
    setInsuranceId(pat.insurance_id ? String(pat.insurance_id) : "");
    setInsurancePlan(pat.insurance_plan ?? "");
    setAffiliateNumber(pat.affiliate_number ?? "");
    setAllergies(pat.allergies ?? "");
    setNotes(pat.notes ?? "");
    setShowPatientModal(true);
  }

  function closePatientModal() {
    setShowPatientModal(false);
    setEditingPatient(null);
    setManageInsurancesOpen(false);
    setEditingInsuranceId(null);
    setEditingInsuranceName("");
    setEditingInsurancePlan("");
    setConfirmDeleteInsuranceId(null);
    setNewInsuranceName("");
    setNewInsurancePlan("");
    setInsuranceError("");
  }

  async function handleAddInsurance() {
    const trimmed = newInsuranceName.trim();
    const trimmedPlan = newInsurancePlan.trim();
    if (!trimmed) {
      setInsuranceError("Escribí el nombre de la obra social.");
      return;
    }
    setInsuranceError("");
    setSavingInsurance(true);
    try {
      const res = await fetch("/api/insurances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, plan: trimmedPlan }),
      });
      const data = await res.json();
      if (!res.ok) {
        setInsuranceError(data.error ?? "No se pudo agregar la obra social.");
        return;
      }
      if (data.insurance) {
        setInsurances((prev) => [...prev, data.insurance]);
        setInsuranceId(String(data.insurance.id));
        if (trimmedPlan) {
          setInsurancePlan(trimmedPlan);
        }
      }
      setNewInsuranceName("");
      setNewInsurancePlan("");
      await loadPatients();
    } finally {
      setSavingInsurance(false);
    }
  }

  async function handleSaveInsuranceEdit(id: number) {
    const trimmed = editingInsuranceName.trim();
    const trimmedPlan = editingInsurancePlan.trim();
    if (!trimmed) {
      setInsuranceError("El nombre de la obra social no puede quedar vacío.");
      return;
    }
    setInsuranceError("");
    setSavingInsurance(true);
    try {
      const res = await fetch(`/api/insurances/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, plan: trimmedPlan }),
      });
      const data = await res.json();
      if (!res.ok) {
        setInsuranceError(data.error ?? "No se pudo editar la obra social.");
        return;
      }
      if (data.insurance) {
        setInsurances((prev) =>
          prev.map((item) => (item.id === id ? data.insurance : item))
        );
      }
      setEditingInsuranceId(null);
      setEditingInsuranceName("");
      setEditingInsurancePlan("");
      await loadPatients();
      if (selectedDetail) {
        await openPatient(selectedDetail.patient.id);
      }
    } finally {
      setSavingInsurance(false);
    }
  }

  async function handleDeleteInsurance(id: number) {
    setInsuranceError("");
    setSavingInsurance(true);
    try {
      const res = await fetch(`/api/insurances/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setInsuranceError(data.error ?? "No se pudo eliminar la obra social.");
        return;
      }
      setInsurances((prev) => prev.filter((item) => item.id !== id));
      if (insuranceId === String(id)) {
        setInsuranceId("");
      }
      setConfirmDeleteInsuranceId(null);
      if (editingInsuranceId === id) {
        setEditingInsuranceId(null);
        setEditingInsuranceName("");
      }
      await loadPatients();
      if (selectedDetail) {
        await openPatient(selectedDetail.patient.id);
      }
    } finally {
      setSavingInsurance(false);
    }
  }

  async function savePatient(e: React.FormEvent) {
    e.preventDefault();
    setSavingPatient(true);
    try {
      const payload = {
        full_name: fullName,
        dni,
        phone,
        email,
        birth_date: birthDate,
        insurance_id: insuranceId ? Number(insuranceId) : null,
        insurance_plan: insurancePlan,
        affiliate_number: affiliateNumber,
        allergies,
        notes,
      };
      const res = editingPatient
        ? await fetch(`/api/patients/${editingPatient.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/patients", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      if (res.ok) {
        const data = await res.json();
        const savedId = editingPatient?.id ?? data.patient?.id;
        closePatientModal();
        resetPatientForm();
        await loadPatients();
        if (savedId) {
          await openPatient(savedId);
        }
      }
    } finally {
      setSavingPatient(false);
    }
  }

  async function addClinicalNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDetail || !procedureName.trim()) return;
    const res = await fetch(`/api/patients/${selectedDetail.patient.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: noteDate || todayISO(),
        procedure_name: procedureName.trim(),
        procedure_code: procedureCode.trim(),
        tooth: tooth.trim(),
        surface: toothSurface.trim(),
        notes: clinicalNoteText.trim(),
      }),
    });
    if (res.ok) {
      const targetYm = (noteDate || todayISO()).slice(0, 7);
      setOpenClinicalMonths((prev) => ({ ...prev, [targetYm]: true }));
      setProcedureName("");
      setProcedureCode("");
      setTooth("");
      setToothSurface("");
      setClinicalNoteText("");
      await openPatient(selectedDetail.patient.id);
    }
  }

  function startEditingClinicalNote(cn: PatientDetail["clinicalNotes"][number]) {
    setConfirmDeleteNoteId(null);
    setEditingNoteId(cn.id);
    setEditNoteDate((cn.created_at ?? "").slice(0, 10) || todayISO());
    setEditNoteProcedureName(cn.procedure_name ?? "");
    setEditNoteCode(cn.procedure_code ?? "");
    setEditNoteTooth(cn.tooth ?? "");
    setEditNoteSurface(cn.surface ?? "");
    setEditNoteNotes(cn.notes ?? "");
  }

  async function saveClinicalNoteEdit(noteId: number) {
    if (!selectedDetail || !editNoteProcedureName.trim()) return;
    setSavingNoteId(noteId);
    try {
      const res = await fetch(`/api/patients/${selectedDetail.patient.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "clinical_note",
          note_id: noteId,
          date: editNoteDate || todayISO(),
          procedure_name: editNoteProcedureName.trim(),
          procedure_code: editNoteCode.trim(),
          tooth: editNoteTooth.trim(),
          surface: editNoteSurface.trim(),
          notes: editNoteNotes.trim(),
        }),
      });
      if (res.ok) {
        const targetYm = (editNoteDate || todayISO()).slice(0, 7);
        setOpenClinicalMonths((prev) => ({ ...prev, [targetYm]: true }));
        setEditingNoteId(null);
        await openPatient(selectedDetail.patient.id);
      }
    } finally {
      setSavingNoteId(null);
    }
  }

  async function updateClinicalNoteBilling(
    noteId: number,
    updates: { billed_date?: string; billed?: boolean; professional_name?: string }
  ) {
    if (!selectedDetail) return;
    const currentPatientId = selectedDetail.patient.id;
    setSelectedDetail((prev) => {
      if (!prev || prev.patient.id !== currentPatientId) return prev;
      return {
        ...prev,
        clinicalNotes: prev.clinicalNotes.map((item) =>
          item.id === noteId
            ? {
                ...item,
                ...(updates.billed_date !== undefined ? { billed_date: updates.billed_date } : {}),
                ...(updates.billed !== undefined ? { billed: updates.billed ? 1 : 0 } : {}),
                ...(updates.professional_name !== undefined
                  ? { professional_name: updates.professional_name }
                  : {}),
              }
            : item
        ),
      };
    });

    const res = await fetch(`/api/patients/${currentPatientId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "clinical_note_billing",
        note_id: noteId,
        ...updates,
      }),
    });
    if (res.ok) {
      const payload = await res.json();
      if (payload.note) {
        setSelectedDetail((prev) => {
          if (!prev || prev.patient.id !== currentPatientId) return prev;
          return {
            ...prev,
            clinicalNotes: prev.clinicalNotes.map((item) =>
              item.id === noteId ? { ...item, ...payload.note } : item
            ),
          };
        });
      }
    } else {
      await openPatient(currentPatientId);
    }
  }

  async function deleteClinicalNote(noteId: number) {
    if (!selectedDetail) return;
    setSavingNoteId(noteId);
    try {
      const res = await fetch(`/api/patients/${selectedDetail.patient.id}?noteId=${noteId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteNoteId(null);
        if (editingNoteId === noteId) {
          setEditingNoteId(null);
        }
        await openPatient(selectedDetail.patient.id);
      }
    } finally {
      setSavingNoteId(null);
    }
  }

  function openUploadModalFor(target: { id: number; full_name: string }) {
    setUploadTarget(target);
    setDocTitle("");
    setDocFiles([]);
    setUploadError("");
  }

  async function handleUploadDocuments(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadTarget || docFiles.length === 0) return;
    setUploadingDocs(true);
    setUploadError("");
    try {
      for (const rawFile of docFiles) {
        const prepared = await prepareUploadFile(rawFile);
        if (prepared.size > 3.5 * 1024 * 1024) {
          setUploadError(`"${rawFile.name}" supera el límite de 3,5 MB.`);
          return;
        }
        const fd = new FormData();
        fd.append("file", prepared);
        if (docTitle.trim()) {
          fd.append("title", docFiles.length > 1 ? `${docTitle.trim()} - ${rawFile.name}` : docTitle.trim());
        }
        const res = await fetch(`/api/patients/${uploadTarget.id}/documents`, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setUploadError(data.error ?? `No se pudo subir "${rawFile.name}".`);
          return;
        }
      }

      const targetId = uploadTarget.id;
      setUploadTarget(null);
      setDocFiles([]);
      setDocTitle("");
      await loadPatients();
      await openPatient(targetId);
    } finally {
      setUploadingDocs(false);
    }
  }

  async function handleDeleteDocument(patientId: number, docId: number) {
    const res = await fetch(`/api/patients/${patientId}/documents/${docId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (previewDoc?.id === docId) setPreviewDoc(null);
      await loadPatients();
      await openPatient(patientId);
    }
  }

  async function handleDeletePatient(patientId: number) {
    setDeletingPatientId(patientId);
    try {
      const res = await fetch(`/api/patients/${patientId}`, { method: "DELETE" });
      if (res.ok) {
        if (selectedDetail?.patient.id === patientId) {
          setSelectedDetail(null);
        }
        setConfirmDeletePatientId(null);
        await loadPatients();
      }
    } finally {
      setDeletingPatientId(null);
    }
  }

  return (
    <PanelShell
      title="Pacientes e Historia Clínica"
      subtitle="Fichas personales, cobertura médica, evolución dental y presupuestos"
      actions={
        <button
          onClick={openCreatePatientModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-sm"
        >
          <UserPlus className="h-4 w-4" />
          Nuevo Paciente
        </button>
      }
    >
      {ephemeralWarning && (
        <div className="mb-4 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            ATENCIÓN: Vercel no detectó <code>TURSO_DATABASE_URL</code> en Production y está usando un archivo temporal distinto por servidor. Por eso los pacientes y archivos pueden aparecer y desaparecer al recargar. Conectá tu base Turso a Production en Vercel y hacé Redeploy.
          </span>
        </div>
      )}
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
                  <div
                    key={pat.id}
                    className={`flex items-stretch transition-colors ${
                      active ? "bg-blue-50/70 dark:bg-blue-950/60" : "hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openPatient(pat.id)}
                      className="flex-1 min-w-0 text-left p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">
                          {pat.full_name}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {renderOriginBadge(pat.source)}
                          <span className="text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-0.5 rounded-full">
                            {formatPatientInsurance(pat)}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        DNI: {pat.dni || "-"} · Tel: {pat.phone}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => openUploadModalFor({ id: pat.id, full_name: pat.full_name })}
                      title="Cargar ficha médica o estudios (imagen / PDF)"
                      className="w-[52px] flex flex-col items-center justify-center gap-0.5 border-l border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-300 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 transition-colors shrink-0"
                    >
                      <FileUp className="h-4 w-4" />
                      <span className="text-[10px] font-semibold">Ficha</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditPatientModal(pat)}
                      title={`Editar a ${pat.full_name}`}
                      className="w-[52px] flex flex-col items-center justify-center gap-0.5 border-l border-slate-100 dark:border-slate-800 text-slate-400 hover:text-blue-600 dark:hover:text-blue-300 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 transition-colors shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="text-[10px] font-semibold">Editar</span>
                    </button>
                    {confirmDeletePatientId === pat.id ? (
                      <div className="px-2 flex flex-col items-center justify-center gap-1 border-l border-slate-100 dark:border-slate-800 bg-rose-50/70 dark:bg-rose-950/30 shrink-0">
                        <button
                          type="button"
                          disabled={deletingPatientId === pat.id}
                          onClick={() => void handleDeletePatient(pat.id)}
                          className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {deletingPatientId === pat.id ? "..." : "Eliminar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePatientId(null)}
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePatientId(pat.id)}
                        title={`Eliminar a ${pat.full_name}`}
                        className="px-2.5 flex items-center justify-center border-l border-slate-100 dark:border-slate-800 text-slate-400 hover:text-rose-600 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 transition-colors shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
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
                    <span className="text-slate-500 dark:text-slate-400 block">Obra Social / Plan</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatPatientInsurance(selectedDetail.patient)}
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

              {/* Ficha Médica y Documentos Adjuntos (Imágenes / PDF) */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Paperclip className="h-4 w-4 text-blue-600" />
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                        Ficha Médica y Estudios Adjuntos ({selectedDetail.documents?.length ?? 0})
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Imágenes, radiografías, consentimientos y fichas médicas en PDF
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openUploadModalFor({
                        id: selectedDetail.patient.id,
                        full_name: selectedDetail.patient.full_name,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Subir imagen o PDF
                  </button>
                </div>

                {(selectedDetail.documents?.length ?? 0) === 0 ? (
                  <p className="text-xs text-slate-400">
                    Todavía no hay archivos cargados en la ficha médica de este paciente.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {selectedDetail.documents!.map((doc) => {
                      const isImage = doc.mime_type.startsWith("image/");
                      const docUrl = `/api/patients/${selectedDetail.patient.id}/documents/${doc.id}`;
                      return (
                        <div
                          key={doc.id}
                          className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            title="Ver archivo"
                            className="h-12 w-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center shrink-0"
                          >
                            {isImage ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={docUrl}
                                alt={doc.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <FileText className="h-6 w-6 text-rose-600" />
                            )}
                          </button>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                              {doc.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {doc.file_name} · {formatFileSize(doc.file_size)}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {formatDateAR(doc.created_at)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              title="Ver archivo"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <a
                              href={`${docUrl}?download=1`}
                              title="Descargar"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-700"
                            >
                              <FileDown className="h-4 w-4" />
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDocument(selectedDetail.patient.id, doc.id)}
                              title="Eliminar archivo"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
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

                <form onSubmit={addClinicalNote} className="grid sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Fecha
                    </label>
                    <input
                      type="date"
                      value={noteDate}
                      onChange={(e) => setNoteDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Prestación realizada *
                    </label>
                    <input
                      required
                      value={procedureName}
                      onChange={(e) => setProcedureName(e.target.value)}
                      placeholder="Ej. Arreglo dental"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Código
                    </label>
                    <input
                      value={procedureCode}
                      onChange={(e) => setProcedureCode(e.target.value)}
                      placeholder="Ej. 0201"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Diente
                    </label>
                    <input
                      value={tooth}
                      onChange={(e) => setTooth(e.target.value)}
                      placeholder="Ej. 36"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Cara
                    </label>
                    <input
                      value={toothSurface}
                      onChange={(e) => setToothSurface(e.target.value)}
                      placeholder="Ej. O / M / D"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Observaciones <span className="font-normal text-slate-400">(opcional)</span>
                    </label>
                    <input
                      value={clinicalNoteText}
                      onChange={(e) => setClinicalNoteText(e.target.value)}
                      placeholder="Observaciones..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Cargar
                  </button>
                </form>

                <div className="space-y-2.5 pt-2">
                  {selectedDetail.clinicalNotes.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin evoluciones registradas aún.</p>
                  ) : (
                    groupClinicalNotesByMonth(selectedDetail.clinicalNotes).map((group) => {
                      const isOpen = Boolean(openClinicalMonths[group.monthKey]);
                      return (
                        <div
                          key={group.monthKey}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenClinicalMonths((prev) => ({
                                ...prev,
                                [group.monthKey]: !prev[group.monthKey],
                              }))
                            }
                            aria-expanded={isOpen}
                            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <ChevronDown
                                className={`h-4 w-4 text-slate-400 transition-transform ${
                                  isOpen ? "rotate-180" : ""
                                }`}
                              />
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                {group.label}
                              </span>
                            </div>
                            <span className="rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                              {group.notes.length}{" "}
                              {group.notes.length === 1 ? "registro" : "registros"}
                            </span>
                          </button>

                          {isOpen && (
                            <div className="p-2.5 space-y-2 border-t border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/30">
                              {group.notes.map((cn) => (
                                <div
                                  key={cn.id}
                                  className={`rounded-xl border p-3 text-xs space-y-2 transition-colors ${
                                    cn.billed
                                      ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/55"
                                      : "border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70"
                                  }`}
                                >
                        {editingNoteId === cn.id ? (
                          <div className="space-y-2">
                            <div className="grid sm:grid-cols-12 gap-2">
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Fecha
                                </label>
                                <input
                                  type="date"
                                  value={editNoteDate}
                                  onChange={(e) => setEditNoteDate(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-5">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Prestación realizada *
                                </label>
                                <input
                                  required
                                  value={editNoteProcedureName}
                                  onChange={(e) => setEditNoteProcedureName(e.target.value)}
                                  className="w-full rounded-lg border border-blue-400 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Código
                                </label>
                                <input
                                  value={editNoteCode}
                                  onChange={(e) => setEditNoteCode(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Diente
                                </label>
                                <input
                                  value={editNoteTooth}
                                  onChange={(e) => setEditNoteTooth(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Cara
                                </label>
                                <input
                                  value={editNoteSurface}
                                  onChange={(e) => setEditNoteSurface(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-9">
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Observaciones
                                </label>
                                <input
                                  value={editNoteNotes}
                                  onChange={(e) => setEditNoteNotes(e.target.value)}
                                  placeholder="Observaciones..."
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={savingNoteId === cn.id || !editNoteProcedureName.trim()}
                                onClick={() => void saveClinicalNoteEdit(cn.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                {savingNoteId === cn.id ? "Guardando..." : "Guardar"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1">
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  {cn.procedure_name}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {cn.procedure_code && (
                                    <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-2 py-0.5 font-semibold text-blue-700 dark:text-blue-300">
                                      Código: {cn.procedure_code}
                                    </span>
                                  )}
                                  {cn.tooth && (
                                    <span className="rounded-md bg-slate-200/80 dark:bg-slate-700 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-200">
                                      Diente: {cn.tooth}
                                    </span>
                                  )}
                                  {cn.surface && (
                                    <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                                      Cara: {cn.surface}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-slate-400 mr-1">
                                  {formatDateAR(cn.created_at)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => startEditingClinicalNote(cn)}
                                  title="Editar registro"
                                  className="rounded-md p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {confirmDeleteNoteId === cn.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={savingNoteId === cn.id}
                                      onClick={() => void deleteClinicalNote(cn.id)}
                                      className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                    >
                                      Eliminar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteNoteId(null)}
                                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteNoteId(cn.id)}
                                    title="Eliminar registro"
                                    className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-700 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            {cn.notes && (
                              <p className="text-slate-600 dark:text-slate-300">
                                <span className="font-semibold text-slate-500 dark:text-slate-400">
                                  Observaciones:
                                </span>{" "}
                                {cn.notes}
                              </p>
                            )}
                            <div
                              className={`pt-1.5 border-t space-y-1.5 ${
                                cn.billed
                                  ? "border-emerald-200/80 dark:border-emerald-800/70"
                                  : "border-slate-200/70 dark:border-slate-700/70"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  Facturado
                                </span>
                                <input
                                  type="date"
                                  value={cn.billed_date ?? ""}
                                  onChange={(e) =>
                                    void updateClinicalNoteBilling(cn.id, {
                                      billed_date: e.target.value,
                                    })
                                  }
                                  aria-label="Facturado"
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={Boolean(cn.billed)}
                                  aria-label={cn.billed ? "Facturado" : "Marcar como facturado"}
                                  title={cn.billed ? "Facturado (clic para desmarcar)" : "Marcar como facturado"}
                                  onClick={() =>
                                    void updateClinicalNoteBilling(cn.id, {
                                      billed: !cn.billed,
                                    })
                                  }
                                  className={`h-6 w-6 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                                    cn.billed
                                      ? "border-emerald-500 bg-emerald-500 text-white shadow-sm"
                                      : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-transparent hover:border-emerald-400"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  Prestador
                                </span>
                                <select
                                  value={cn.professional_name ?? ""}
                                  onChange={(e) =>
                                    void updateClinicalNoteBilling(cn.id, {
                                      professional_name: e.target.value,
                                    })
                                  }
                                  aria-label="Prestador"
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100"
                                >
                                  <option value="">-- Seleccionar --</option>
                                  {professionals.map((pr) => (
                                    <option key={pr.id} value={pr.name}>
                                      {pr.name}
                                    </option>
                                  ))}
                                  {cn.professional_name &&
                                    !professionals.some((pr) => pr.name === cn.professional_name) && (
                                      <option value={cn.professional_name}>
                                        {cn.professional_name}
                                      </option>
                                    )}
                                </select>
                              </div>
                            </div>
                          </>
                        )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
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

              {/* Odontograma Digital */}
              <Odontogram
                key={selectedDetail.patient.id}
                patientId={selectedDetail.patient.id}
                patientName={selectedDetail.patient.full_name}
                initialData={parseOdontogramJson(selectedDetail.patient.odontogram_json)}
                onSaved={(serialized) => {
                  setSelectedDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          patient: { ...prev.patient, odontogram_json: serialized },
                        }
                      : null
                  );
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modal Nuevo / Editar Paciente */}
      {showPatientModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">
                {editingPatient ? "Editar Paciente" : "Registrar Nuevo Paciente"}
              </h2>
              <button
                onClick={closePatientModal}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={savePatient} className="space-y-3">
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Obra Social
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setManageInsurancesOpen((v) => !v);
                        setInsuranceError("");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      {manageInsurancesOpen ? "Cerrar" : "Agregar / editar"}
                    </button>
                  </div>
                  <select
                    value={insuranceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setInsuranceId(nextId);
                      if (!nextId) {
                        setInsurancePlan("");
                      } else if (!insurancePlan.trim()) {
                        const matched = insurances.find((item) => String(item.id) === nextId);
                        if (matched?.plan) setInsurancePlan(matched.plan);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white dark:bg-slate-900"
                  >
                    <option value="">Particular</option>
                    {insurances.map((ins) => (
                      <option key={ins.id} value={ins.id}>
                        {ins.plan ? `${ins.name} (${ins.plan})` : ins.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Plan <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <input
                    value={insurancePlan}
                    onChange={(e) => setInsurancePlan(e.target.value)}
                    placeholder="Ej. 1300, 210, 4500..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {manageInsurancesOpen && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Administrar Obras Sociales
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Se actualiza en toda la agenda y pacientes
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newInsuranceName}
                      onChange={(e) => setNewInsuranceName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddInsurance();
                        }
                      }}
                      placeholder="Obra social (ej. OMINT)"
                      className="sm:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={newInsurancePlan}
                      onChange={(e) => setNewInsurancePlan(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddInsurance();
                        }
                      }}
                      placeholder="Plan (ej. 1300)"
                      className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={savingInsurance}
                      onClick={() => void handleAddInsurance()}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar
                    </button>
                  </div>

                  {insuranceError && (
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {insuranceError}
                    </p>
                  )}

                  {insurances.length > 0 && (
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      {insurances.map((ins) => (
                        <div
                          key={ins.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                        >
                          {editingInsuranceId === ins.id ? (
                            <div className="flex-1 flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                value={editingInsuranceName}
                                onChange={(e) => setEditingInsuranceName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleSaveInsuranceEdit(ins.id);
                                  } else if (e.key === "Escape") {
                                    setEditingInsuranceId(null);
                                    setEditingInsuranceName("");
                                    setEditingInsurancePlan("");
                                  }
                                }}
                                placeholder="Nombre"
                                autoFocus
                                className="flex-1 min-w-[110px] rounded-md border border-blue-400 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                              />
                              <input
                                type="text"
                                value={editingInsurancePlan}
                                onChange={(e) => setEditingInsurancePlan(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleSaveInsuranceEdit(ins.id);
                                  } else if (e.key === "Escape") {
                                    setEditingInsuranceId(null);
                                    setEditingInsuranceName("");
                                    setEditingInsurancePlan("");
                                  }
                                }}
                                placeholder="Plan (ej. 1300)"
                                className="w-28 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={savingInsurance}
                                  onClick={() => void handleSaveInsuranceEdit(ins.id)}
                                  title="Guardar cambios"
                                  className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-0.5"
                                >
                                  <Check className="h-3 w-3" />
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingInsuranceId(null);
                                    setEditingInsuranceName("");
                                    setEditingInsurancePlan("");
                                  }}
                                  className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {ins.name}
                                {ins.plan && (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    · Plan {ins.plan}
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteInsuranceId(null);
                                    setEditingInsuranceId(ins.id);
                                    setEditingInsuranceName(ins.name);
                                    setEditingInsurancePlan(ins.plan ?? "");
                                    setInsuranceError("");
                                  }}
                                  title={`Editar ${ins.name}`}
                                  className="rounded-md p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {confirmDeleteInsuranceId === ins.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={savingInsurance}
                                      onClick={() => void handleDeleteInsurance(ins.id)}
                                      className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                    >
                                      Eliminar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteInsuranceId(null)}
                                      className="rounded-md border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteInsuranceId(ins.id)}
                                    title={`Eliminar ${ins.name}`}
                                    className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Opcional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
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
                  onClick={closePatientModal}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPatient}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingPatient
                    ? "Guardando..."
                    : editingPatient
                      ? "Guardar Cambios"
                      : "Guardar Paciente"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cargar Ficha Médica (Imágenes / PDF) */}
      {uploadTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                  Cargar Ficha Médica / Estudios
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Paciente: <strong>{uploadTarget.full_name}</strong>
                </p>
              </div>
              <button
                onClick={() => setUploadTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUploadDocuments} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre o descripción (opcional)
                </label>
                <input
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Ej. Ficha médica, Radiografía panorámica, Consentimiento"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Seleccionar imagen o PDF *
                </label>
                <input
                  type="file"
                  required
                  multiple
                  accept="image/*,application/pdf"
                  onChange={(e) => {
                    setUploadError("");
                    setDocFiles(Array.from(e.target.files ?? []));
                  }}
                  className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-3 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-700"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Formatos: JPG, PNG, WEBP o PDF (máx. 3,5 MB por archivo; las fotos grandes se optimizan automáticamente).
                </p>
              </div>

              {docFiles.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  {docFiles.length === 1
                    ? `Archivo seleccionado: ${docFiles[0].name} (${formatFileSize(docFiles[0].size)})`
                    : `${docFiles.length} archivos seleccionados`}
                </div>
              )}

              {uploadError && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                  {uploadError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadTarget(null)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploadingDocs || docFiles.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {uploadingDocs ? "Guardando..." : "Guardar en Ficha"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Previsualizar Archivo (Imagen o PDF) */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="min-w-0">
                <h2 className="font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                  {previewDoc.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {previewDoc.file_name} · {formatFileSize(previewDoc.file_size)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/patients/${previewDoc.patient_id}/documents/${previewDoc.id}?download=1`}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Descargar
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 flex items-center justify-center max-h-[75vh]">
              {previewDoc.mime_type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/patients/${previewDoc.patient_id}/documents/${previewDoc.id}`}
                  alt={previewDoc.title}
                  className="max-h-[74vh] w-auto object-contain"
                />
              ) : (
                <iframe
                  src={`/api/patients/${previewDoc.patient_id}/documents/${previewDoc.id}`}
                  title={previewDoc.title}
                  className="w-full h-[74vh] border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
