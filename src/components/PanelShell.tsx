"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarCheck,
  ChevronDown,
  DollarSign,
  Download,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Shield,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

const PREPAGAS_LINKS = [
  { label: "SANCOR", href: "https://traditum.odontocube.com/usuario/login" },
  { label: "FEDERACION", href: "https://fopc.org.ar/" },
  { label: "OSDE", href: "https://www.osde.com.ar/" },
  { label: "COZCO", href: "http://www.cozco.com.ar/" },
] as const;

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  external?: boolean;
}> = [
  { href: "/panel", label: "Resumen del Día", icon: LayoutDashboard },
  { href: "/panel/turnos", label: "Turnos y Agenda", icon: CalendarCheck },
  { href: "/panel/pacientes", label: "Pacientes e Historia", icon: Users },
  { href: "/panel/presupuestos", label: "Presupuestos", icon: FileText },
  { href: "/panel/caja", label: "Caja y Finanzas", icon: Wallet },
  {
    href: "https://share.google/0hqnXMKKZuASL7KAY",
    label: "Aranceles",
    icon: DollarSign,
    external: true,
  },
  { href: "/panel/whatsapp", label: "WhatsApp y Sitio Web", icon: MessageCircle },
];

export function PanelShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [prepagasOpen, setPrepagasOpen] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [keyMsg, setKeyMsg] = useState("");
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupError, setBackupError] = useState("");

  async function handleDownloadBackup() {
    setBackupError("");
    setDownloadingBackup(true);
    try {
      const res = await fetch("/api/backup", { cache: "no-store" });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setBackupError(errData.error ?? "No se pudo descargar el backup.");
        return;
      }
      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") ?? "";
      const match = disp.match(/filename="([^"]+)"/);
      const fileName = match?.[1] || `mola-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setBackupError("Error de conexión al descargar el backup.");
    } finally {
      setDownloadingBackup(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", { method: "DELETE" });
    router.push("/panel/login");
    router.refresh();
  }

  async function handleChangeCredentials(e: React.FormEvent) {
    e.preventDefault();
    setKeyMsg("");
    const res = await fetch("/api/auth", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_password: currentPassword,
        new_username: newUsername || undefined,
        new_password: newPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setKeyMsg(data.error ?? "No se pudo actualizar la clave.");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setShowKeyModal(false);
  }

  function renderNavLinks(onNavigate?: () => void) {
    return NAV_ITEMS.map((item) => {
      const Icon = item.icon;
      if (item.external) {
        return (
          <div key={item.href} className="space-y-1">
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onNavigate}
              className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
            >
              <Icon className="h-4 w-4 text-slate-400" />
              <span className="flex-1">{item.label}</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            </a>

            <div>
              <button
                type="button"
                onClick={() => setPrepagasOpen((v) => !v)}
                aria-expanded={prepagasOpen}
                className="flex items-center gap-3 w-full rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white text-left"
              >
                <Shield className="h-4 w-4 text-slate-400" />
                <span className="flex-1">Prepagas</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    prepagasOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {prepagasOpen && (
                <div className="mt-1 ml-4 pl-3 border-l border-slate-200 dark:border-slate-700 space-y-1">
                  {PREPAGAS_LINKS.map((prep) => (
                    <a
                      key={prep.label}
                      href={prep.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onNavigate}
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                    >
                      <span>{prep.label}</span>
                      <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }

      const active =
        item.href === "/panel"
          ? pathname === "/panel"
          : pathname.startsWith(item.href);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
            active
              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 font-semibold"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <Icon className={`h-4 w-4 ${active ? "text-blue-600 dark:text-blue-400" : "text-slate-400"}`} />
          {item.label}
        </Link>
      );
    });
  }

  const sidebarFooter = (
    <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
      <button
        type="button"
        onClick={() => void handleDownloadBackup()}
        disabled={downloadingBackup}
        className="flex items-center justify-center gap-2 w-full rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 transition-colors"
      >
        <Download className="h-4 w-4 shrink-0" />
        {downloadingBackup ? "Generando backup..." : "Descargar Backup"}
      </button>
      {backupError && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 text-center px-1">
          {backupError}
        </p>
      )}
      <Link
        href="/"
        className="flex items-center justify-center gap-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
      >
        <Globe className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        Ver Sitio Público
      </Link>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowKeyModal(true)}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Clave
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60"
        >
          <LogOut className="h-3.5 w-3.5" />
          Salir
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Sidebar Desktop */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-100 dark:border-slate-800">
          <Image
            src="/images/mola-logo.png"
            alt="Mola Odontología"
            width={150}
            height={48}
            className="h-9 w-auto rounded-lg shadow-sm"
          />
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded-full">
            Panel
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {renderNavLinks()}
        </nav>

        {sidebarFooter}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-full bg-white dark:bg-slate-900 h-full flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-4 h-16 border-b border-slate-100 dark:border-slate-800">
              <Image
                src="/images/mola-logo.png"
                alt="Mola Odontología"
                width={140}
                height={45}
                className="h-9 w-auto rounded-lg shadow-sm"
              />
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {renderNavLinks(() => setMobileOpen(false))}
            </nav>
            {sidebarFooter}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Abrir menú"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
                {subtitle && <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {actions}
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Modal Cambiar Usuario / Contraseña */}
      {showKeyModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-bold text-base text-slate-900">
                Cambiar Usuario y Contraseña
              </h2>
              <button
                onClick={() => setShowKeyModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleChangeCredentials} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contraseña actual *
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nuevo usuario (opcional, dejar vacío para mantener)
                </label>
                <input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Ej. admin o dr.mola"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nueva contraseña (mín. 8 caracteres) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {keyMsg && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
                  {keyMsg}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowKeyModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Actualizar Acceso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
