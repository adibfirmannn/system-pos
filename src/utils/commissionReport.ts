// Helper murni laporan komisi kapster (G-03): rentang tanggal Asia/Jakarta dan CSV.

export type CommissionPeriod = 'today' | 'last7' | 'thisMonth' | 'custom';

export interface BarberCommissionRow {
  barber_id: string | null;
  barber_name: string;
  commission_rate: number | null;
  service_count: number;
  gross_sales: number;
  commission_total: number;
}

/** Tanggal kalender Asia/Jakarta, format YYYY-MM-DD. */
export function jakartaYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const startOfDayJakarta = (ymd: string) => `${ymd}T00:00:00+07:00`;

/**
 * Rentang [start, end) untuk RPC get_barber_commission_report.
 * customFrom/customTo inklusif (YYYY-MM-DD).
 */
export function getCommissionRange(
  period: CommissionPeriod,
  today: string,
  customFrom?: string,
  customTo?: string,
): { start: string; end: string; fromYmd: string; toYmd: string } {
  let fromYmd: string;
  let toYmd: string;
  if (period === 'today') {
    fromYmd = today; toYmd = today;
  } else if (period === 'last7') {
    fromYmd = addDaysYmd(today, -6); toYmd = today;
  } else if (period === 'thisMonth') {
    fromYmd = `${today.slice(0, 7)}-01`; toYmd = today;
  } else {
    fromYmd = customFrom || today;
    toYmd = customTo || fromYmd;
    if (toYmd < fromYmd) [fromYmd, toYmd] = [toYmd, fromYmd];
  }
  return { start: startOfDayJakarta(fromYmd), end: startOfDayJakarta(addDaysYmd(toYmd, 1)), fromYmd, toYmd };
}

export function summarizeCommission(rows: BarberCommissionRow[]) {
  return rows.reduce(
    (acc, r) => ({
      serviceCount: acc.serviceCount + Number(r.service_count),
      grossSales: acc.grossSales + Number(r.gross_sales),
      commissionTotal: acc.commissionTotal + Number(r.commission_total),
    }),
    { serviceCount: 0, grossSales: 0, commissionTotal: 0 },
  );
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildCommissionCsv(rows: BarberCommissionRow[], fromYmd: string, toYmd: string): string {
  const header = ['Periode', 'Kapster', 'Tarif Saat Ini (%)', 'Jumlah Layanan', 'Omzet Layanan (Rp)', 'Komisi (Rp)'];
  const periode = fromYmd === toYmd ? fromYmd : `${fromYmd} s.d. ${toYmd}`;
  const lines = rows.map((r) => [
    periode,
    r.barber_name,
    r.commission_rate ?? '',
    Number(r.service_count),
    Math.round(Number(r.gross_sales)),
    Math.round(Number(r.commission_total)),
  ].map(csvCell).join(','));
  return [header.join(','), ...lines].join('\n');
}
