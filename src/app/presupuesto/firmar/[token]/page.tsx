import type { Metadata } from "next";
import { Suspense } from "react";
import { SignBudgetClient } from "./SignBudgetClient";

export const metadata: Metadata = {
  title: "Firma de Presupuesto | Mola Odontología",
  robots: { index: false, follow: false },
};

async function SignBudgetLoader({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SignBudgetClient token={token} />;
}

export default function SignBudgetPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <p className="text-sm font-medium text-slate-500">Cargando presupuesto...</p>
        </div>
      }
    >
      <SignBudgetLoader params={params} />
    </Suspense>
  );
}
