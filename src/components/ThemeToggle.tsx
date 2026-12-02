"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("mola_theme", isDark ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Cambiar entre modo claro y modo oscuro"
      title="Cambiar modo claro / oscuro"
      className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
    >
      <span className="inline-flex items-center gap-1.5 dark:hidden">
        <Moon className="h-3.5 w-3.5 text-slate-600" />
        {!compact && <span className="hidden md:inline">Oscuro</span>}
      </span>
      <span className="hidden dark:inline-flex items-center gap-1.5">
        <Sun className="h-3.5 w-3.5 text-amber-400" />
        {!compact && <span className="hidden md:inline">Claro</span>}
      </span>
    </button>
  );
}
