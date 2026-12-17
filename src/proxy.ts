import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  // Pantalla de login: si ya tiene sesión activa, redirigir al panel
  if (pathname === "/panel/login") {
    if (session) {
      return NextResponse.redirect(new URL("/panel", request.url));
    }
    return NextResponse.next();
  }

  // Cualquier otra ruta bajo /panel requiere sesión
  if (pathname.startsWith("/panel")) {
    if (!session) {
      return NextResponse.redirect(new URL("/panel/login", request.url));
    }
    return NextResponse.next();
  }

  // Rutas API: /api/auth siempre permitida; POST /api/appointments y /api/budgets/sign/* públicos
  if (pathname.startsWith("/api/")) {
    if (pathname === "/api/auth") {
      return NextResponse.next();
    }
    if (pathname === "/api/appointments" && request.method === "POST") {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/budgets/sign/")) {
      return NextResponse.next();
    }
    if (!session) {
      return NextResponse.json(
        { error: "No autorizado. Iniciá sesión para acceder al panel." },
        { status: 401 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/panel/:path*", "/api/:path*"],
};
