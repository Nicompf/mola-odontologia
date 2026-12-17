export interface CashMovement {
  id: number;
  date: string;
  type: "ingreso" | "egreso";
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  patient_id: number | null;
  budget_id?: number | null;
  charge_id?: number | null;
  claim_id?: number | null;
  patient_name: string | null;
  affiliate_name?: string | null;
  insurance_id?: number | null;
  insurance_name: string | null;
  professional_id: number | null;
  professional_name: string | null;
}

export interface MethodBreakdown {
  payment_method: string;
  ingresos: number;
  egresos: number;
  net: number;
}

export interface ProfessionalFeeRow {
  id: number;
  name: string;
  specialty: string;
  fee_percent: number;
  produccion_mes: number;
  honorario_calculado: number;
  honorario_pagado: number;
  pendiente_liquidar: number;
}

export interface FixedExpenseRow {
  id: number;
  name: string;
  category: string;
  default_amount: number;
  due_day: number;
  paid_this_month: number;
  last_paid_date: string;
}

export interface CashFlowDay {
  date: string;
  ingresos: number;
  egresos: number;
  neto: number;
  acumulado: number;
}

export interface AnnualMonthRow {
  month: string;
  label: string;
  fullLabel: string;
  ingresos: number;
  egresos: number;
  gastosOperativos: number;
  honorarios: number;
  neto: number;
  acumulado: number;
}

export interface FinancePeriodSummary {
  ingresos: number;
  egresos: number;
  honorarios: number;
  gastosOperativos: number;
  gastosFijos: number;
  insuranceIncomeTotal: number;
  resultado: number;
  margenPercent: number;
  expensesByCategory: { category: string; total: number }[];
  insuranceIncomesByInsurer: { insurance_name: string; total: number }[];
  professionalFees: ProfessionalFeeRow[];
  expenses: CashMovement[];
  insuranceIncomes: CashMovement[];
}

export interface ReceivableItem {
  kind: "budget" | "charge";
  id: number;
  patient_id: number;
  patient_name: string;
  patient_phone: string;
  title: string;
  date: string;
  total: number;
  paid: number;
  balance: number;
  status: string;
  last_notice_at: string;
}

export interface PatientOption {
  id: number;
  full_name: string;
  phone: string;
  dni: string;
  insurance_name: string | null;
}

export interface LedgerData {
  patient: PatientOption | null;
  entries: {
    uid: string;
    date: string;
    kind: string;
    description: string;
    debe: number;
    haber: number;
    method: string;
  }[];
  openCharges: { id: number; description: string; amount: number; paid_amount: number }[];
  openBudgets: { id: number; description: string; amount: number; paid_amount: number }[];
  totalDebe: number;
  totalHaber: number;
  saldo: number;
}

export interface FinancePayload {
  today: string;
  daily: {
    date: string;
    movements: CashMovement[];
    summary: {
      ingresos: number;
      egresos: number;
      neto: number;
      byMethod: MethodBreakdown[];
    };
  };
  monthly: FinancePeriodSummary & {
    month: string;
    byMethod: MethodBreakdown[];
    cashFlow: CashFlowDay[];
    fixedExpenses: FixedExpenseRow[];
  };
  annual: FinancePeriodSummary & {
    year: string;
    availableYears: string[];
    months: AnnualMonthRow[];
  };
  receivables: ReceivableItem[];
  patients: PatientOption[];
  insurances: { id: number; name: string }[];
  ledger: LedgerData | null;
}

export interface Insurance {
  id: number;
  name: string;
  plan: string;
  coverage_note: string;
  copay_percent: number;
  billing_day: number;
  active: number;
}

export interface Claim {
  id: number;
  insurance_id: number;
  insurance_name: string;
  patient_name: string;
  procedure_code: string;
  procedure_name: string;
  amount: number;
  status: string;
  period: string;
  expected_payment_month?: string;
  observation_reason: string;
  presented_at: string;
  collected_at: string;
}
