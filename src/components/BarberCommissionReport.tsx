import { useMemo, useState } from 'react';
import { Download, Loader2, Scissors, WifiOff, AlertCircle } from 'lucide-react';
import { useBarberCommissionReport } from '../hooks/useBarberCommissionReport';
import {
  CommissionPeriod,
  getCommissionRange,
  jakartaYmd,
  summarizeCommission,
  buildCommissionCsv,
} from '../utils/commissionReport';

interface BarberCommissionReportProps {
  isOnline: boolean;
}

const PERIODS: { id: CommissionPeriod; label: string }[] = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'last7', label: '7 Hari' },
  { id: 'thisMonth', label: 'Bulan Ini' },
  { id: 'custom', label: 'Pilih Tanggal' },
];

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

export default function BarberCommissionReport({ isOnline }: BarberCommissionReportProps) {
  const today = jakartaYmd();
  const [period, setPeriod] = useState<CommissionPeriod>('today');
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);

  const range = useMemo(
    () => getCommissionRange(period, today, customFrom, customTo),
    [period, today, customFrom, customTo],
  );
  const { data: rows = [], isLoading, error } = useBarberCommissionReport(range.start, range.end, isOnline);
  const totals = summarizeCommission(rows);

  const downloadCsv = () => {
    const csv = buildCommissionCsv(rows, range.fromYmd, range.toYmd);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `komisi-kapster_${range.fromYmd}_${range.toYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-white border border-line rounded-2xl p-5 shadow-premium-sm space-y-4" data-testid="barber-commission-report">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-secondary text-white flex items-center justify-center">
            <Scissors className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-primary">Komisi Kapster</h3>
            <p className="text-[10px] text-muted font-semibold">
              Transaksi selesai, dihitung dari harga layanan sebelum diskon
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={rows.length === 0}
          className="h-12 px-4 rounded-xl border border-line text-xs font-bold text-primary flex items-center gap-2 hover:bg-tint disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Unduh CSV
        </button>
      </div>

      {/* Periode */}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`h-12 px-4 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              period === p.id ? 'bg-secondary text-white border-secondary' : 'bg-white text-ink-soft border-line hover:bg-tint'
            }`}
          >
            {p.label}
          </button>
        ))}
        {period === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Dari tanggal"
              value={customFrom}
              max={today}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-12 px-3 rounded-xl border border-line text-xs font-semibold text-ink-soft"
            />
            <span className="text-xs text-muted">s.d.</span>
            <input
              type="date"
              aria-label="Sampai tanggal"
              value={customTo}
              max={today}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-12 px-3 rounded-xl border border-line text-xs font-semibold text-ink-soft"
            />
          </div>
        )}
      </div>

      {/* Isi */}
      {!isOnline ? (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-tint text-xs font-semibold text-ink-soft">
          <WifiOff className="w-4 h-4" /> Laporan komisi butuh koneksi internet.
        </div>
      ) : isLoading ? (
        <div className="flex items-center gap-2 p-4 text-xs text-muted">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat laporan...
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-rose-50 text-xs font-semibold text-rose-700">
          <AlertCircle className="w-4 h-4" /> Gagal memuat laporan komisi. Coba lagi.
        </div>
      ) : rows.length === 0 ? (
        <p className="p-4 text-xs text-muted text-center">Belum ada transaksi selesai pada periode ini.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted">
                <th className="py-3 pr-4 font-bold">Kapster</th>
                <th className="py-3 px-4 font-bold text-right">Tarif Saat Ini</th>
                <th className="py-3 px-4 font-bold text-right">Layanan</th>
                <th className="py-3 px-4 font-bold text-right">Omzet Layanan</th>
                <th className="py-3 pl-4 font-bold text-right">Komisi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {rows.map((r) => (
                <tr key={r.barber_id ?? 'none'} className="text-xs" data-testid="commission-row">
                  <td className={`py-3 pr-4 font-bold ${r.barber_id ? 'text-primary' : 'text-muted italic'}`}>{r.barber_name}</td>
                  <td className="py-3 px-4 text-right font-mono text-ink-soft">{r.commission_rate === null ? '-' : `${r.commission_rate}%`}</td>
                  <td className="py-3 px-4 text-right font-mono text-ink-soft">{r.service_count}</td>
                  <td className="py-3 px-4 text-right font-mono text-ink-soft">{rupiah(r.gross_sales)}</td>
                  <td className="py-3 pl-4 text-right font-mono font-bold text-primary">{rupiah(r.commission_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line-strong text-xs font-bold text-primary">
                <td className="py-3 pr-4">Total</td>
                <td className="py-3 px-4" />
                <td className="py-3 px-4 text-right font-mono">{totals.serviceCount}</td>
                <td className="py-3 px-4 text-right font-mono">{rupiah(totals.grossSales)}</td>
                <td className="py-3 pl-4 text-right font-mono" data-testid="commission-total">{rupiah(totals.commissionTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
