"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Eraser, FileDown } from "lucide-react";
import { downloadOdontogramJpg } from "@/lib/odontogram-jpg";

export type OdontogramStatus = "realizado" | "a_realizar" | "realizado_a_realizar";
export type ToothSurfaceKey = "top" | "left" | "center" | "right" | "bottom";
export type WholeToothSymbol =
  | "extraccion"
  | "corona"
  | "protesis"
  | "sellador"
  | "no_erupcionado"
  | "implante"
  | "endodoncia";
export type OdontogramTool = "restauracion" | WholeToothSymbol | "borrar";

export interface ToothState {
  surfaces?: Partial<Record<ToothSurfaceKey, OdontogramStatus>>;
  symbol?: { kind: WholeToothSymbol; status: OdontogramStatus } | null;
}

export type OdontogramData = Record<string, ToothState>;

export interface OdontogramState {
  teeth: OdontogramData;
  observations: string;
}

const PERMANENT_Q1 = ["18", "17", "16", "15", "14", "13", "12", "11"];
const PERMANENT_Q2 = ["21", "22", "23", "24", "25", "26", "27", "28"];
const PERMANENT_Q4 = ["48", "47", "46", "45", "44", "43", "42", "41"];
const PERMANENT_Q3 = ["31", "32", "33", "34", "35", "36", "37", "38"];

const TEMP_Q5 = ["55", "54", "53", "52", "51"];
const TEMP_Q6 = ["61", "62", "63", "64", "65"];
const TEMP_Q8 = ["85", "84", "83", "82", "81"];
const TEMP_Q7 = ["71", "72", "73", "74", "75"];

const TOOL_OPTIONS: { value: OdontogramTool; label: string }[] = [
  { value: "restauracion", label: "Restauración" },
  { value: "extraccion", label: "Extracción (X)" },
  { value: "corona", label: "Coronas (O)" },
  { value: "protesis", label: "Prótesis Removible (—)" },
  { value: "sellador", label: "Sellador (▲)" },
  { value: "no_erupcionado", label: "No erupcionado (NE)" },
  { value: "implante", label: "Implante (I)" },
  { value: "endodoncia", label: "Endodoncia (E)" },
  { value: "borrar", label: "Borrar" },
];

export function parseOdontogramJson(raw?: string | null): OdontogramState {
  if (!raw) return { teeth: {}, observations: "" };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      if ("teeth" in parsed && parsed.teeth && typeof parsed.teeth === "object") {
        return {
          teeth: parsed.teeth as OdontogramData,
          observations: typeof parsed.observations === "string" ? parsed.observations : "",
        };
      }
      return {
        teeth: parsed as OdontogramData,
        observations: "",
      };
    }
  } catch {
    // JSON inválido: devolvemos odontograma vacío sin romper la vista
  }
  return { teeth: {}, observations: "" };
}

const STATUS_STYLES: Record<OdontogramStatus, { fill: string; stroke: string }> = {
  realizado: {
    fill: "bg-red-500/90 hover:bg-red-500",
    stroke: "#dc2626",
  },
  a_realizar: {
    fill: "bg-blue-500/90 hover:bg-blue-500",
    stroke: "#2563eb",
  },
  realizado_a_realizar: {
    fill: "bg-yellow-400 hover:bg-yellow-500",
    stroke: "#eab308",
  },
};

function surfaceFillClass(status?: OdontogramStatus): string {
  if (!status) {
    return "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800";
  }
  return STATUS_STYLES[status]?.fill ?? "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800";
}

function symbolStrokeColor(status: OdontogramStatus): string {
  return STATUS_STYLES[status]?.stroke ?? "#2563eb";
}

function ToothCell({
  code,
  state,
  tool,
  onClickSurface,
  onClickWholeTooth,
}: {
  code: string;
  state?: ToothState;
  tool: OdontogramTool;
  onClickSurface: (code: string, surface: ToothSurfaceKey) => void;
  onClickWholeTooth: (code: string) => void;
}) {
  const surfaces = state?.surfaces ?? {};
  const symbol = state?.symbol ?? null;
  const isWholeMode = tool !== "restauracion";

  const handleSurfaceClick = (surface: ToothSurfaceKey) => {
    if (isWholeMode) {
      onClickWholeTooth(code);
    } else {
      onClickSurface(code, surface);
    }
  };

  return (
    <div
      title={
        isWholeMode
          ? `Diente ${code} — clic para aplicar o quitar`
          : `Diente ${code} — clic en una cara para restaurar`
      }
      className="w-[33px] sm:w-[35px] rounded border border-slate-300 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-950/60 p-1 flex flex-col items-center gap-1 select-none shrink-0"
    >
      <button
        type="button"
        onClick={() => onClickWholeTooth(code)}
        className="w-full text-center text-[10px] font-bold leading-none text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
      >
        {code}
      </button>

      {/* Diagrama rectangular de 5 caras idéntico al odontograma de Obras Sociales */}
      <div className="relative w-[25px] h-[27px] border border-slate-400 dark:border-slate-500 bg-slate-300 dark:bg-slate-600 flex flex-col gap-[1px]">
        {/* Cara superior */}
        <button
          type="button"
          aria-label={`Diente ${code} cara superior`}
          onClick={() => handleSurfaceClick("top")}
          className={`w-full h-[6px] transition-colors ${surfaceFillClass(surfaces.top)}`}
        />

        {/* Fila media: 3 caras verticales */}
        <div className="flex-1 grid grid-cols-3 gap-[1px]">
          <button
            type="button"
            aria-label={`Diente ${code} cara izquierda`}
            onClick={() => handleSurfaceClick("left")}
            className={`h-full transition-colors ${surfaceFillClass(surfaces.left)}`}
          />
          <button
            type="button"
            aria-label={`Diente ${code} cara central`}
            onClick={() => handleSurfaceClick("center")}
            className={`h-full transition-colors ${surfaceFillClass(surfaces.center)}`}
          />
          <button
            type="button"
            aria-label={`Diente ${code} cara derecha`}
            onClick={() => handleSurfaceClick("right")}
            className={`h-full transition-colors ${surfaceFillClass(surfaces.right)}`}
          />
        </div>

        {/* Cara inferior */}
        <button
          type="button"
          aria-label={`Diente ${code} cara inferior`}
          onClick={() => handleSurfaceClick("bottom")}
          className={`w-full h-[6px] transition-colors ${surfaceFillClass(surfaces.bottom)}`}
        />

        {/* Símbolo de pieza completa (X, O, —, ▲) */}
        {symbol && (
          <svg
            viewBox="0 0 26 28"
            className="pointer-events-none absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            {symbol.kind === "extraccion" && (
              <g stroke={symbolStrokeColor(symbol.status)} strokeWidth="2.8" strokeLinecap="round">
                <line x1="3" y1="3" x2="23" y2="25" />
                <line x1="23" y1="3" x2="3" y2="25" />
              </g>
            )}
            {symbol.kind === "corona" && (
              <circle
                cx="13"
                cy="14"
                r="9.5"
                fill="none"
                stroke={symbolStrokeColor(symbol.status)}
                strokeWidth="2.6"
              />
            )}
            {symbol.kind === "protesis" && (
              <line
                x1="2"
                y1="14"
                x2="24"
                y2="14"
                stroke={symbolStrokeColor(symbol.status)}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            )}
            {symbol.kind === "sellador" && (
              <polygon
                points="13,5 22,23 4,23"
                fill={symbolStrokeColor(symbol.status)}
              />
            )}
            {symbol.kind === "implante" && (
              <g stroke={symbolStrokeColor(symbol.status)} strokeWidth="2.5" strokeLinecap="round">
                <line x1="7" y1="5" x2="19" y2="5" />
                <line x1="13" y1="5" x2="13" y2="23" />
                <line x1="9" y1="14" x2="17" y2="14" />
                <line x1="7" y1="23" x2="19" y2="23" />
              </g>
            )}
            {symbol.kind === "no_erupcionado" && (
              <text
                x="13"
                y="18.5"
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fontFamily="sans-serif"
                fill={symbolStrokeColor(symbol.status)}
              >
                NE
              </text>
            )}
            {symbol.kind === "endodoncia" && (
              <text
                x="13"
                y="19"
                textAnchor="middle"
                fontSize="14"
                fontWeight="800"
                fontFamily="sans-serif"
                fill={symbolStrokeColor(symbol.status)}
              >
                E
              </text>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

export function Odontogram({
  patientId,
  patientName,
  initialData,
  onSaved,
}: {
  patientId: number;
  patientName?: string;
  initialData: OdontogramState;
  onSaved?: (serialized: string) => void;
}) {
  const [data, setData] = useState<OdontogramData>(initialData.teeth);
  const [observations, setObservations] = useState<string>(initialData.observations);
  const [tool, setTool] = useState<OdontogramTool>("restauracion");
  const [status, setStatus] = useState<OdontogramStatus>("a_realizar");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmAction, setConfirmAction] = useState<null | "clear" | "download_jpg">(null);
  const obsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTeethRef = useRef<OdontogramData>(initialData.teeth);
  const lastSavedObsRef = useRef<string>(initialData.observations);

  useEffect(() => {
    latestTeethRef.current = data;
  }, [data]);

  useEffect(() => {
    return () => {
      if (obsTimerRef.current) clearTimeout(obsTimerRef.current);
    };
  }, []);

  async function persistOdontogram(nextTeeth: OdontogramData, nextObservations: string) {
    if (obsTimerRef.current) {
      clearTimeout(obsTimerRef.current);
      obsTimerRef.current = null;
    }
    latestTeethRef.current = nextTeeth;
    setData(nextTeeth);
    setSaving(true);
    setSavedNotice(false);
    try {
      const payload: OdontogramState = {
        teeth: nextTeeth,
        observations: nextObservations,
      };
      const serialized = JSON.stringify(payload);
      const res = await fetch(`/api/patients/${patientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "odontogram",
          odontogram: serialized,
        }),
      });
      if (res.ok) {
        lastSavedObsRef.current = nextObservations;
        setSavedNotice(true);
        onSaved?.(serialized);
      }
    } finally {
      setSaving(false);
    }
  }

  function handleObservationsChange(val: string) {
    setObservations(val);
    setSavedNotice(false);
    if (obsTimerRef.current) clearTimeout(obsTimerRef.current);
    obsTimerRef.current = setTimeout(() => {
      void persistOdontogram(latestTeethRef.current, val);
    }, 600);
  }

  function handleObservationsBlur() {
    if (observations !== lastSavedObsRef.current) {
      void persistOdontogram(latestTeethRef.current, observations);
    }
  }

  function handleClickSurface(code: string, surface: ToothSurfaceKey) {
    setConfirmAction(null);
    const current = data[code] ?? {};
    const prevSurfaces = current.surfaces ?? {};
    const nextSurfaces = { ...prevSurfaces };

    if (nextSurfaces[surface] === status) {
      delete nextSurfaces[surface];
    } else {
      nextSurfaces[surface] = status;
    }

    const next: OdontogramData = { ...data };
    const hasSurfaces = Object.keys(nextSurfaces).length > 0;
    if (!hasSurfaces && !current.symbol) {
      delete next[code];
    } else {
      next[code] = {
        ...current,
        surfaces: hasSurfaces ? nextSurfaces : undefined,
      };
    }
    void persistOdontogram(next, observations);
  }

  function handleClickWholeTooth(code: string) {
    setConfirmAction(null);
    const next: OdontogramData = { ...data };

    if (tool === "borrar") {
      delete next[code];
      void persistOdontogram(next, observations);
      return;
    }

    if (tool === "restauracion") {
      return;
    }

    const current = data[code] ?? {};
    const isSameSymbol =
      current.symbol?.kind === tool && current.symbol?.status === status;

    if (isSameSymbol) {
      if (current.surfaces && Object.keys(current.surfaces).length > 0) {
        next[code] = { surfaces: current.surfaces, symbol: null };
      } else {
        delete next[code];
      }
    } else {
      next[code] = {
        ...current,
        symbol: { kind: tool, status },
      };
    }

    void persistOdontogram(next, observations);
  }

  function renderQuadrant(codes: string[]) {
    return (
      <div className="flex items-center gap-1">
        {codes.map((code) => (
          <ToothCell
            key={code}
            code={code}
            state={data[code]}
            tool={tool}
            onClickSurface={handleClickSurface}
            onClickWholeTooth={handleClickWholeTooth}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            Odontograma Digital
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tocá cada cara del diente (Restauración) o la pieza completa (Extracción, Corona, Prótesis, Sellador, No erupcionado, Implante, Endodoncia)
          </p>
        </div>

        <div className="text-[11px] font-semibold">
          {saving ? (
            <span className="text-blue-600 dark:text-blue-400">Guardando...</span>
          ) : savedNotice ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" /> Guardado
            </span>
          ) : null}
        </div>
      </div>

      {/* Controles: Estado, Realizado / A realizar y Limpiar */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Estado:
          </label>
          <select
            value={tool}
            onChange={(e) => setTool(e.target.value as OdontogramTool)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            {TOOL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Realizado:
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as OdontogramStatus)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <option value="a_realizar">A realizar (Azul)</option>
            <option value="realizado">Realizado (Rojo)</option>
            <option value="realizado_a_realizar">Realizado a realizar (Amarillo)</option>
          </select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmAction("download_jpg")}
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
            title="Descargar odontograma en formato JPG"
          >
            <FileDown className="h-3.5 w-3.5" />
            Descargar JPG
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction("clear")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Al limpiar se borrará todo lo cargado en el odontograma"
          >
            <Eraser className="h-3.5 w-3.5" />
            Limpiar
          </button>
        </div>
      </div>

      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmAction(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="odontogram-action-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  confirmAction === "clear"
                    ? "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/60"
                    : "bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800/60"
                }`}
              >
                {confirmAction === "clear" ? (
                  <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <FileDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                )}
              </div>
              <div className="space-y-1">
                <h4
                  id="odontogram-action-title"
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                >
                  {confirmAction === "clear"
                    ? "¿Limpiar odontograma completo?"
                    : "¿Descargar odontograma en JPG?"}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {confirmAction === "clear"
                    ? "Se borrarán todas las piezas marcadas y las observaciones cargadas en este odontograma."
                    : "Se generará y descargará la imagen JPG con el odontograma y observaciones actuales."}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action === "clear") {
                    setObservations("");
                    void persistOdontogram({}, "");
                  } else {
                    downloadOdontogramJpg({
                      data,
                      observations,
                      patientName,
                      patientId,
                    });
                  }
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold text-white ${
                  confirmAction === "clear"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {confirmAction === "clear" ? "Sí, limpiar" : "Sí, descargar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grilla de dientes (Permanentes arriba + Temporarios abajo) */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[590px] flex flex-col items-center gap-5 py-2">
          {/* Dentición Permanente */}
          <div className="space-y-2">
            <div className="flex items-center">
              {renderQuadrant(PERMANENT_Q1)}
              <div className="mx-2 self-stretch w-px bg-slate-300 dark:bg-slate-600" />
              {renderQuadrant(PERMANENT_Q2)}
            </div>
            <div className="h-px w-full bg-slate-300 dark:bg-slate-600" />
            <div className="flex items-center">
              {renderQuadrant(PERMANENT_Q4)}
              <div className="mx-2 self-stretch w-px bg-slate-300 dark:bg-slate-600" />
              {renderQuadrant(PERMANENT_Q3)}
            </div>
          </div>

          {/* Dentición Temporaria */}
          <div className="space-y-2">
            <div className="flex items-center">
              {renderQuadrant(TEMP_Q5)}
              <div className="mx-2 self-stretch w-px bg-slate-300 dark:bg-slate-600" />
              {renderQuadrant(TEMP_Q6)}
            </div>
            <div className="h-px w-full bg-slate-300 dark:bg-slate-600" />
            <div className="flex items-center">
              {renderQuadrant(TEMP_Q8)}
              <div className="mx-2 self-stretch w-px bg-slate-300 dark:bg-slate-600" />
              {renderQuadrant(TEMP_Q7)}
            </div>
          </div>
        </div>
      </div>

      {/* Observaciones del odontograma */}
      <div className="space-y-1.5 pt-1">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Observaciones
        </label>
        <textarea
          rows={2}
          value={observations}
          onChange={(e) => handleObservationsChange(e.target.value)}
          onBlur={handleObservationsBlur}
          placeholder="Observaciones del odontograma..."
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
        />
      </div>

      {/* Referencias */}
      <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-bold text-slate-800 dark:text-slate-200">Referencias:</span>
          <span>
            <strong className="font-mono">X</strong> - Extracción
          </span>
          <span>
            <strong className="font-mono">O</strong> - Coronas
          </span>
          <span>
            <strong className="font-mono">—</strong> - Prótesis Removible
          </span>
          <span>
            <strong>▲</strong> - Sellador
          </span>
          <span>
            <strong className="font-mono">NE</strong> - No erupcionado
          </span>
          <span>
            <strong className="font-mono">I</strong> - Implante
          </span>
          <span>
            <strong className="font-mono">E</strong> - Endodoncia
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-semibold">
          <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-600 inline-block" />
            Rojo: Realizado
          </span>
          <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" />
            Azul: A realizar
          </span>
          <span className="inline-flex items-center gap-1.5 text-yellow-600 dark:text-yellow-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-yellow-400 inline-block" />
            Amarillo: Realizado a realizar
          </span>
        </div>
      </div>
    </div>
  );
}
