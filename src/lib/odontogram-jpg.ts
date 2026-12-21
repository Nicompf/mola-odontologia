import type {
  OdontogramData,
  OdontogramStatus,
  ToothState,
} from "@/components/Odontogram";
import { formatDateAR, todayISO } from "@/lib/format";

const PERMANENT_TOP_LEFT = ["18", "17", "16", "15", "14", "13", "12", "11"];
const PERMANENT_TOP_RIGHT = ["21", "22", "23", "24", "25", "26", "27", "28"];
const PERMANENT_BOTTOM_LEFT = ["48", "47", "46", "45", "44", "43", "42", "41"];
const PERMANENT_BOTTOM_RIGHT = ["31", "32", "33", "34", "35", "36", "37", "38"];

const TEMP_TOP_LEFT = ["55", "54", "53", "52", "51"];
const TEMP_TOP_RIGHT = ["61", "62", "63", "64", "65"];
const TEMP_BOTTOM_LEFT = ["85", "84", "83", "82", "81"];
const TEMP_BOTTOM_RIGHT = ["71", "72", "73", "74", "75"];

const STATUS_HEX: Record<OdontogramStatus, string> = {
  realizado: "#dc2626",
  a_realizar: "#2563eb",
  realizado_a_realizar: "#eab308",
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = (text || "").split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawToothCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  code: string,
  state?: ToothState
) {
  // Marco exterior del diente
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  // Número FDI
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 17px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(code, x + w / 2, y + 17);

  // Diagrama rectangular de 5 caras
  const dx = x + 9;
  const dy = y + 32;
  const dw = w - 18;
  const dh = h - 41;
  const topH = Math.round(dh * 0.24);
  const botH = Math.round(dh * 0.24);
  const midH = dh - topH - botH;
  const sideW = Math.round(dw / 3);
  const centerW = dw - sideW * 2;

  const surfaces = state?.surfaces ?? {};
  const fillFace = (fx: number, fy: number, fw: number, fh: number, st?: OdontogramStatus) => {
    ctx.fillStyle = st ? STATUS_HEX[st] : "#ffffff";
    ctx.fillRect(fx, fy, fw, fh);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(fx, fy, fw, fh);
  };

  fillFace(dx, dy, dw, topH, surfaces.top);
  fillFace(dx, dy + topH, sideW, midH, surfaces.left);
  fillFace(dx + sideW, dy + topH, centerW, midH, surfaces.center);
  fillFace(dx + sideW + centerW, dy + topH, sideW, midH, surfaces.right);
  fillFace(dx, dy + topH + midH, dw, botH, surfaces.bottom);

  const symbol = state?.symbol;
  if (!symbol) return;

  const color = STATUS_HEX[symbol.status] ?? "#2563eb";
  const cx = dx + dw / 2;
  const cy = dy + dh / 2;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (symbol.kind === "extraccion") {
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(dx + 6, dy + 6);
    ctx.lineTo(dx + dw - 6, dy + dh - 6);
    ctx.moveTo(dx + dw - 6, dy + 6);
    ctx.lineTo(dx + 6, dy + dh - 6);
    ctx.stroke();
  } else if (symbol.kind === "corona") {
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(dw, dh) * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  } else if (symbol.kind === "protesis") {
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(dx + 4, cy);
    ctx.lineTo(dx + dw - 4, cy);
    ctx.stroke();
  } else if (symbol.kind === "sellador") {
    ctx.beginPath();
    ctx.moveTo(cx, dy + 9);
    ctx.lineTo(dx + dw - 8, dy + dh - 9);
    ctx.lineTo(dx + 8, dy + dh - 9);
    ctx.closePath();
    ctx.fill();
  } else if (symbol.kind === "implante") {
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx - 12, dy + 9);
    ctx.lineTo(cx + 12, dy + 9);
    ctx.moveTo(cx, dy + 9);
    ctx.lineTo(cx, dy + dh - 9);
    ctx.moveTo(cx - 8, cy);
    ctx.lineTo(cx + 8, cy);
    ctx.moveTo(cx - 12, dy + dh - 9);
    ctx.lineTo(cx + 12, dy + dh - 9);
    ctx.stroke();
  } else if (symbol.kind === "no_erupcionado") {
    ctx.font = "800 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("NE", cx, cy + 1);
  } else if (symbol.kind === "endodoncia") {
    ctx.font = "800 26px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("E", cx, cy + 1);
  }
}

function drawQuadrantPair(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  leftCodes: string[],
  rightCodes: string[],
  data: OdontogramData,
  cellW: number,
  cellH: number,
  gap: number
) {
  const halfGap = 16;
  const leftWidth = leftCodes.length * cellW + (leftCodes.length - 1) * gap;
  const startLeftX = centerX - halfGap - leftWidth;
  for (let i = 0; i < leftCodes.length; i++) {
    const code = leftCodes[i];
    drawToothCell(ctx, startLeftX + i * (cellW + gap), topY, cellW, cellH, code, data[code]);
  }
  const startRightX = centerX + halfGap;
  for (let i = 0; i < rightCodes.length; i++) {
    const code = rightCodes[i];
    drawToothCell(ctx, startRightX + i * (cellW + gap), topY, cellW, cellH, code, data[code]);
  }
}

/** Genera y descarga el odontograma completo en una imagen JPG de fondo blanco. */
export function downloadOdontogramJpg({
  data,
  observations,
  patientName,
  patientId,
}: {
  data: OdontogramData;
  observations: string;
  patientName?: string;
  patientId: number;
}) {
  const canvasW = 1600;
  const padX = 72;
  const contentW = canvasW - padX * 2;
  const cellW = 76;
  const cellH = 98;
  const cellGap = 8;

  // Precalcular líneas de observaciones para ajustar alto exacto del lienzo
  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");
  if (!mCtx) return;
  mCtx.font = "22px sans-serif";
  const obsDisplay = observations.trim() || "Sin observaciones.";
  const obsLines = wrapCanvasText(mCtx, obsDisplay, contentW - 40);
  const obsBoxH = Math.max(82, 46 + obsLines.length * 28);
  const canvasH = 770 + obsBoxH + 140;

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Fondo blanco nítido
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Encabezado
  const exportDate = todayISO();
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 34px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("MOLA ODONTOLOGÍA — ODONTOGRAMA DIGITAL", padX, 46);

  ctx.fillStyle = "#475569";
  ctx.font = "600 22px sans-serif";
  const labelPatient = patientName?.trim() || `Paciente #${patientId}`;
  ctx.fillText(`Paciente: ${labelPatient}`, padX, 96);

  ctx.textAlign = "right";
  ctx.fillText(`Fecha: ${formatDateAR(exportDate)}`, canvasW - padX, 96);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, 138);
  ctx.lineTo(canvasW - padX, 138);
  ctx.stroke();

  // Sección Dentición Permanente
  const centerX = canvasW / 2;
  ctx.fillStyle = "#334155";
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DENTICIÓN PERMANENTE", centerX, 158);

  const permTopY = 192;
  const permBotY = permTopY + cellH + 22;
  drawQuadrantPair(
    ctx,
    centerX,
    permTopY,
    PERMANENT_TOP_LEFT,
    PERMANENT_TOP_RIGHT,
    data,
    cellW,
    cellH,
    cellGap
  );
  drawQuadrantPair(
    ctx,
    centerX,
    permBotY,
    PERMANENT_BOTTOM_LEFT,
    PERMANENT_BOTTOM_RIGHT,
    data,
    cellW,
    cellH,
    cellGap
  );

  // Cruz divisoria permanente
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  const permSpan = PERMANENT_TOP_LEFT.length * (cellW + cellGap) + 16;
  ctx.beginPath();
  ctx.moveTo(centerX - permSpan, permTopY + cellH + 11);
  ctx.lineTo(centerX + permSpan, permTopY + cellH + 11);
  ctx.moveTo(centerX, permTopY);
  ctx.lineTo(centerX, permBotY + cellH);
  ctx.stroke();

  // Sección Dentición Temporaria
  const tempLabelY = permBotY + cellH + 34;
  ctx.fillStyle = "#334155";
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DENTICIÓN TEMPORARIA", centerX, tempLabelY);

  const tempTopY = tempLabelY + 34;
  const tempBotY = tempTopY + cellH + 22;
  drawQuadrantPair(
    ctx,
    centerX,
    tempTopY,
    TEMP_TOP_LEFT,
    TEMP_TOP_RIGHT,
    data,
    cellW,
    cellH,
    cellGap
  );
  drawQuadrantPair(
    ctx,
    centerX,
    tempBotY,
    TEMP_BOTTOM_LEFT,
    TEMP_BOTTOM_RIGHT,
    data,
    cellW,
    cellH,
    cellGap
  );

  const tempSpan = TEMP_TOP_LEFT.length * (cellW + cellGap) + 16;
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - tempSpan, tempTopY + cellH + 11);
  ctx.lineTo(centerX + tempSpan, tempTopY + cellH + 11);
  ctx.moveTo(centerX, tempTopY);
  ctx.lineTo(centerX, tempBotY + cellH);
  ctx.stroke();

  // Observaciones
  const obsY = tempBotY + cellH + 38;
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, obsY, contentW, obsBoxH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("Observaciones:", padX + 20, obsY + 14);

  ctx.fillStyle = "#334155";
  ctx.font = "22px sans-serif";
  obsLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 20, obsY + 44 + idx * 28);
  });

  // Referencias
  const refY = obsY + obsBoxH + 28;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, refY);
  ctx.lineTo(canvasW - padX, refY);
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 19px sans-serif";
  ctx.fillText(
    "Referencias:   X - Extracción   ·   O - Coronas   ·   — - Prótesis Removible   ·   ▲ - Sellador   ·   NE - No erupcionado   ·   I - Implante   ·   E - Endodoncia",
    padX,
    refY + 18
  );

  // Leyenda de colores
  const legendY = refY + 54;
  const legendItems: { color: string; label: string }[] = [
    { color: "#dc2626", label: "Rojo: Realizado" },
    { color: "#2563eb", label: "Azul: A realizar" },
    { color: "#eab308", label: "Amarillo: Realizado a realizar" },
  ];
  let lx = padX;
  ctx.font = "bold 19px sans-serif";
  for (const item of legendItems) {
    ctx.fillStyle = item.color;
    ctx.fillRect(lx, legendY + 2, 16, 16);
    ctx.fillStyle = "#334155";
    ctx.fillText(item.label, lx + 24, legendY);
    lx += ctx.measureText(item.label).width + 64;
  }

  const safeName =
    (patientName || `Paciente-${patientId}`)
      .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]/g, "")
      .trim() || `Paciente-${patientId}`;

  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Odontograma - ${safeName} - ${exportDate}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
    "image/jpeg",
    0.94
  );
}
