export function normalizeWhatsAppPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  // Si empieza con 0 (ej. 011...), quitamos el 0 inicial
  const withoutLeadingZero = digits.startsWith("0") ? digits.slice(1) : digits;
  // Si tiene 10 dígitos (ej. 3512145309 en Argentina), anteponemos 549
  if (withoutLeadingZero.length === 10) {
    return `549${withoutLeadingZero}`;
  }
  return withoutLeadingZero;
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  const norm = normalizeWhatsAppPhone(phone);
  if (!norm) return "-";
  // Formato legible argentino: +54 9 351 214-5309 (13 dígitos con 549)
  if (norm.startsWith("549") && norm.length === 13) {
    const area = norm.slice(3, 6);
    const first = norm.slice(6, 9);
    const second = norm.slice(9);
    return `+54 9 ${area} ${first}-${second}`;
  }
  return `+${norm}`;
}

export function buildWhatsAppWebUrl(phone: string, message: string, useWebClient = true): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  if (!normalized) {
    return useWebClient
      ? `https://web.whatsapp.com/send?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
  }
  return useWebClient
    ? `https://web.whatsapp.com/send?phone=${normalized}&text=${encoded}`
    : `https://wa.me/${normalized}?text=${encoded}`;
}

export function fillTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  let result = template;
  for (const [key, val] of Object.entries(vars)) {
    const pattern = new RegExp(`\\{${key}\\}`, "g");
    result = result.replace(pattern, String(val ?? ""));
  }
  return result;
}
