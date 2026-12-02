import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { todayISO } from "@/lib/format";
import {
  PublicLanding,
  PublicProfessional,
  PublicSettings,
} from "@/components/PublicLanding";

async function DynamicLanding() {
  await connection();
  const db = await getDb();
  const today = todayISO();
  const settingsRaw = await db.prepare("SELECT * FROM settings WHERE id = 1").get();
  const professionalsRaw = await db
    .prepare("SELECT id, name, specialty, license_number, bio FROM professionals WHERE active = 1 ORDER BY id ASC")
    .all();

  const settings = { ...settingsRaw } as unknown as PublicSettings;
  const professionals = professionalsRaw.map((p) => ({ ...p })) as unknown as PublicProfessional[];

  return (
    <PublicLanding
      today={today}
      settings={settings}
      professionals={professionals}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
          Cargando consultorio...
        </div>
      }
    >
      <DynamicLanding />
    </Suspense>
  );
}
