import type { Metadata } from "next";
import { Montserrat, Geist_Mono } from "next/font/google";
import { getSiteUrl } from "@/lib/site";
import "./globals.css";

const montserrat = Montserrat({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "Mola Odontología | Consultorio Odontológico en Villa Allende, Córdoba",
  description:
    "Consultorio odontológico en Villa Allende, Córdoba. Turnos online, odontología general, cirugía e implantes, endodoncia, ortodoncia y atención por obras sociales y particular.",
  keywords: [
    "Mola Odontología",
    "odontólogo Villa Allende",
    "consultorio odontológico Córdoba",
    "turnos odontología online",
    "implantes dentales Villa Allende",
    "ortodoncia Córdoba",
  ],
  openGraph: {
    title: "Mola Odontología | Consultorio Odontológico",
    description:
      "Turnos online, odontología general, cirugía e implantes, endodoncia y ortodoncia en Villa Allende, Córdoba.",
    locale: "es_AR",
    type: "website",
    siteName: "Mola Odontología",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${montserrat.variable} ${geistMono.variable} dark h-full scroll-smooth antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('mola_theme');if(t==='light'){document.documentElement.classList.remove('dark');}else{document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 font-sans flex flex-col transition-colors">
        {children}
      </body>
    </html>
  );
}
