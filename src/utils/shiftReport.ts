// Rekap shift kas lama untuk Owner (G-12): penjualan, tip, kas keluar, dan selisih per shift.
// Fungsi murni; data diambil dari cash_shifts, transactions (Done), dan cash_movements.

import { buildCsv, csvDateTime } from './csvExport';

export interface ShiftRow {
  id: string;
  operator_name: string | null;
  start_time: string;
  end_time: string | null;
  starting_cash: number | string | null;
  expected_cash: number | string | null;
  actual_cash: number | string | null;
  status: string;
}

export interface ShiftTransactionRow {
  shift_id: string | null;
  payment_method: string | null;
  total_amount: number | string | null;
}

export interface ShiftMovementRow {
  shift_id: string;
  tipe: string;
  metode: string | null;
  amount: number | string | null;
}

export interface ShiftReportEntry {
  id: string;
  operatorName: string;
  startTime: string;
  endTime: string | null;
  isOpen: boolean;
  startingCash: number;
  txCount: number;
  cashSales: number;
  nonCashSales: number;
  tipCash: number;
  tipNonCash: number;
  expenses: number;
  /** Shift tutup: angka yang tersimpan saat tutup shift. Shift buka: dihitung dari data server saat ini. */
  expectedCash: number;
  /** null = shift masih buka. */
  actualCash: number | null;
  /** Kas dihitung − kas seharusnya. Negatif = kas kurang. null = shift masih buka. */
  variance: number | null;
}

export interface ShiftReportSummary {
  shiftCount: number;
  openCount: number;
  cashSales: number;
  nonCashSales: number;
  /** Jumlah selisih shift yang sudah tutup. */
  totalVariance: number;
  shortCount: number;
  shortTotal: number;
  overCount: number;
}

const money = (v: number | string | null | undefined) => Math.round(Number(v) || 0);

export function buildShiftReport(
  shifts: ShiftRow[],
  transactions: ShiftTransactionRow[],
  movements: ShiftMovementRow[],
): ShiftReportEntry[] {
  const entries = new Map<string, ShiftReportEntry>();
  for (const s of shifts) {
    const isOpen = s.status !== 'Closed';
    entries.set(s.id, {
      id: s.id,
      operatorName: s.operator_name || '',
      startTime: s.start_time,
      endTime: s.end_time,
      isOpen,
      startingCash: money(s.starting_cash),
      txCount: 0,
      cashSales: 0,
      nonCashSales: 0,
      tipCash: 0,
      tipNonCash: 0,
      expenses: 0,
      expectedCash: isOpen ? 0 : money(s.expected_cash),
      actualCash: isOpen ? null : money(s.actual_cash),
      variance: null,
    });
  }

  for (const tx of transactions) {
    const e = tx.shift_id ? entries.get(tx.shift_id) : undefined;
    if (!e) continue;
    e.txCount += 1;
    if (tx.payment_method === 'Cash') e.cashSales += money(tx.total_amount);
    else e.nonCashSales += money(tx.total_amount);
  }

  for (const m of movements) {
    const e = entries.get(m.shift_id);
    if (!e) continue;
    const amount = money(m.amount);
    if (m.tipe === 'Tip') {
      if (m.metode === 'Tunai') e.tipCash += amount;
      else e.tipNonCash += amount;
    } else {
      e.expenses += amount;
    }
  }

  const result = [...entries.values()];
  for (const e of result) {
    if (e.isOpen) {
      // Rumus sama dengan selectShiftSummary: modal + penjualan tunai + tip tunai − kas keluar.
      e.expectedCash = e.startingCash + e.cashSales + e.tipCash - e.expenses;
    } else {
      e.variance = (e.actualCash ?? 0) - e.expectedCash;
    }
  }
  return result.sort((a, b) => b.startTime.localeCompare(a.startTime));
}

export function summarizeShiftReport(entries: ShiftReportEntry[]): ShiftReportSummary {
  const summary: ShiftReportSummary = {
    shiftCount: entries.length,
    openCount: 0,
    cashSales: 0,
    nonCashSales: 0,
    totalVariance: 0,
    shortCount: 0,
    shortTotal: 0,
    overCount: 0,
  };
  for (const e of entries) {
    summary.cashSales += e.cashSales;
    summary.nonCashSales += e.nonCashSales;
    if (e.variance === null) {
      summary.openCount += 1;
      continue;
    }
    summary.totalVariance += e.variance;
    if (e.variance < 0) {
      summary.shortCount += 1;
      summary.shortTotal += e.variance;
    } else if (e.variance > 0) {
      summary.overCount += 1;
    }
  }
  return summary;
}

export function buildShiftCsv(entries: ShiftReportEntry[]): string {
  const header = [
    'Buka', 'Tutup', 'Kasir', 'Status', 'Modal (Rp)', 'Jumlah Nota', 'Penjualan Tunai (Rp)', 'Penjualan Non-Tunai (Rp)',
    'Tip Tunai (Rp)', 'Tip Non-Tunai (Rp)', 'Kas Keluar (Rp)', 'Kas Seharusnya (Rp)', 'Kas Dihitung (Rp)', 'Selisih (Rp)',
  ];
  return buildCsv(header, entries.map((e) => [
    csvDateTime(e.startTime),
    csvDateTime(e.endTime),
    e.operatorName,
    e.isOpen ? 'Masih buka' : 'Tutup',
    e.startingCash,
    e.txCount,
    e.cashSales,
    e.nonCashSales,
    e.tipCash,
    e.tipNonCash,
    e.expenses,
    e.expectedCash,
    e.actualCash,
    e.variance,
  ]));
}
