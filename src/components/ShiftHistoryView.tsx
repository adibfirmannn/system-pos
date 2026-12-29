import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Download, Landmark, WifiOff } from 'lucide-react';
import { MAX_RANGE_DAYS, jakartaDateKey, normalizeRange, rangeBounds, rangeDays } from '../utils/transactionHistory';
import {
  ShiftMovementRow,
  ShiftRow,
  ShiftTransactionRow,
  buildShiftCsv,
  buildShiftReport,
  summarizeShiftReport,
} from '../utils/shiftReport';
import { csvFileName, downloadCsv } from '../utils/csvExport';
import DateRangeInput from './DateRangeInput';

const SHIFT_LIMIT = 500;
const PAGE_SIZE = 1000;
const CHIP_CLASS = 'min-h-12 px-4 rounded-full border text-xs font-bold cursor-pointer';

interface ShiftHistoryViewProps {
  isOnline: boolean;
}

interface ShiftReportData {
  shifts: ShiftRow[];
  transactions: ShiftTransactionRow[];
  movements: ShiftMovementRow[];
}

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

function signedRupiah(n: number): string {
  if (n === 0) return 'Rp 0';
  return `${n > 0 ? '+' : '−'}${rupiah(Math.abs(n))}`;
}

function varianceTone(n: number | null): string {
  if (n === null || n === 0) return 'text-primary';
  return n < 0 ? 'text-rose-700' : 'text-emerald-700';
}

function formatDateKey(key: string): string {
  return new Date(`${key}T00:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).replace('.', ':');
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta' });
}

/** Ambil semua baris sebuah query per halaman (PostgREST membatasi 1.000 baris per permintaan). */
async function fetchAllPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** Rekap shift kas lama (Owner): penjualan, tip, kas keluar, dan selisih kas per shift. Hanya baca. */
export default function ShiftHistoryView({ isOnline }: ShiftHistoryViewProps) {
  const today = jakartaDateKey(new Date());
  const [range, setRange] = useState(() => normalizeRange(today, today, today));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const activePreset = range.to === today ? rangeDays(range.from, range.to) : null;

  const updateRange = (from: string, to: string) => {
    setRange(normalizeRange(from, to, today));
    setExpandedId(null);
  };
  const presetDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (days - 1));
    updateRange(d.toISOString().slice(0, 10), today);
  };

  const query = useQuery({
    queryKey: ['shift-history', range.from, range.to],
    enabled: isOnline,
    staleTime: 0,
    queryFn: async (): Promise<ShiftReportData> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { startIso, endIso } = rangeBounds(range.from, range.to);
      const { data: shifts, error } = await supabase
        .from('cash_shifts')
        .select('id, operator_name, start_time, end_time, starting_cash, expected_cash, actual_cash, status')
        .gte('start_time', startIso)
        .lt('start_time', endIso)
        .order('start_time', { ascending: false })
        .limit(SHIFT_LIMIT);
      if (error) throw error;
      const ids = (shifts || []).map((s) => s.id as string);
      if (ids.length === 0) return { shifts: [], transactions: [], movements: [] };

      const [transactions, movements] = await Promise.all([
        fetchAllPages<ShiftTransactionRow>((from, to) => supabase
          .from('transactions')
          .select('shift_id, payment_method, total_amount')
          .in('shift_id', ids)
          .eq('status', 'Done')
          .order('id')
          .range(from, to)),
        fetchAllPages<ShiftMovementRow>((from, to) => supabase
          .from('cash_movements')
          .select('shift_id, tipe, metode, amount')
          .in('shift_id', ids)
          .order('id')
          .range(from, to)),
      ]);
      return { shifts: shifts as ShiftRow[], transactions, movements };
    },
  });

  const entries = useMemo(
    () => (query.data ? buildShiftReport(query.data.shifts, query.data.transactions, query.data.movements) : []),
    [query.data],
  );
  const summary = summarizeShiftReport(entries);
  const closedCount = summary.shiftCount - summary.openCount;
  const rangeLabel = range.from === range.to ? formatDateKey(range.from) : `${formatDateKey(range.from)} – ${formatDateKey(range.to)}`;

  const handleDownload = () => downloadCsv(csvFileName('rekap-shift', range.from, range.to), buildShiftCsv(entries));

  return (
    <div className="flex-1 min-w-0 h-full font-sans" data-testid="shift-history-view">
      <div className="bg-white w-full h-full flex flex-col border border-line rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 bg-tint-soft">
          <Landmark className="w-5 h-5 text-secondary" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-primary truncate">Rekap Shift Kas</h3>
            <p className="text-[11px] text-zinc-500" data-testid="shift-history-count">{summary.shiftCount} shift · {rangeLabel}</p>
          </div>
          <button
            type="button"
            onClick={handleDownload}
            disabled={entries.length === 0}
            data-testid="shift-download-csv"
            className="min-h-12 px-4 rounded-full border border-line bg-white text-xs font-bold text-primary flex items-center gap-2 hover:bg-tint disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-4 h-4" /> Unduh CSV
          </button>
        </div>

        <div className="flex-1 overflow-auto [contain:inline-size]">
          <div className="p-4 border-b border-line space-y-3">
            {/* Filter rentang tanggal (tanggal buka shift) */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-2">
                {([['Hari ini', 1], ['7 hari', 7], ['30 hari', 30]] as const).map(([label, days]) => (
                  <button
                    key={label}
                    onClick={() => presetDays(days)}
                    aria-pressed={activePreset === days}
                    data-testid={`shift-preset-${days}`}
                    className={`${CHIP_CLASS} ${activePreset === days ? 'bg-primary border-primary text-white' : 'border-line text-ink-soft hover:bg-tint'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DateRangeInput
                  from={range.from}
                  to={range.to}
                  max={today}
                  maxDays={MAX_RANGE_DAYS}
                  onChange={updateRange}
                  testId="shift-date-range"
                />
                <span className="text-[11px] text-zinc-500">Maks. {MAX_RANGE_DAYS} hari</span>
              </div>
            </div>

            {/* Ringkasan */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" data-testid="shift-summary">
              {([
                ['Shift', String(summary.shiftCount), 'text-primary', summary.openCount ? `${closedCount} tutup · ${summary.openCount} masih buka` : `${closedCount} tutup`],
                ['Penjualan', rupiah(summary.cashSales + summary.nonCashSales), 'text-primary', `Tunai ${rupiah(summary.cashSales)}`],
                ['Total selisih', signedRupiah(summary.totalVariance), varianceTone(summary.totalVariance), 'shift yang sudah tutup'],
                ['Kas kurang', `${summary.shortCount} shift`, summary.shortCount ? 'text-rose-700' : 'text-primary', summary.shortCount ? signedRupiah(summary.shortTotal) : 'tidak ada'],
              ] as const).map(([label, value, tone, sub]) => (
                <div key={label} className="min-h-12 rounded-2xl border border-line bg-white px-4 py-3">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
                  <span className={`block text-xl font-bold ${tone}`}>{value}</span>
                  <span className="block text-xs font-semibold text-zinc-600">{sub}</span>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-zinc-500">
              Selisih = kas dihitung saat tutup shift − kas seharusnya (modal + penjualan tunai + tip tunai − kas keluar). Ketuk baris untuk rinciannya.
            </p>
            {!isOnline && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" /> Offline: data server terakhir yang tersimpan. Nota yang belum terkirim belum ikut terhitung.
              </p>
            )}
            {(query.data?.shifts.length ?? 0) >= SHIFT_LIMIT && (
              <p className="text-[11px] text-amber-700">Data terlalu banyak, hanya {SHIFT_LIMIT} shift terbaru yang tampil. Persempit rentang tanggal.</p>
            )}
          </div>

          <div>
            {query.isLoading && isOnline ? (
              <p className="p-6 text-center text-xs text-zinc-500">Memuat rekap shift...</p>
            ) : entries.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500">
                {query.isError
                  ? 'Gagal memuat rekap shift dari server.'
                  : !isOnline && query.data === undefined
                    ? 'Rentang ini belum pernah dimuat. Sambungkan internet untuk melihatnya.'
                    : 'Tidak ada shift di rentang tanggal ini.'}
              </p>
            ) : (
              <table className="w-full text-sm border-collapse" data-testid="shift-history-table">
                <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_var(--color-line)]">
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-zinc-500 bg-tint-soft">
                    <th className="px-4 py-3 font-bold">Shift</th>
                    <th className="px-4 py-3 font-bold text-right hidden lg:table-cell">Penjualan Tunai</th>
                    <th className="px-4 py-3 font-bold text-right hidden xl:table-cell">Non-Tunai</th>
                    <th className="px-4 py-3 font-bold text-right">Kas Seharusnya</th>
                    <th className="px-4 py-3 font-bold text-right hidden lg:table-cell">Kas Dihitung</th>
                    <th className="px-4 py-3 font-bold text-right">Selisih</th>
                    <th className="w-12" aria-hidden />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {entries.map((e) => {
                    const expanded = expandedId === e.id;
                    const toggle = () => setExpandedId(expanded ? null : e.id);
                    return (
                      <Fragment key={e.id}>
                        <tr
                          onClick={toggle}
                          onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } }}
                          tabIndex={0}
                          role="button"
                          aria-expanded={expanded}
                          data-testid="shift-history-row"
                          className={`h-14 cursor-pointer hover:bg-tint focus:outline-none focus:bg-tint ${expanded ? 'bg-tint-soft' : ''}`}
                        >
                          <td className="px-4 py-2">
                            <span className="block font-bold text-primary whitespace-nowrap">
                              {formatDay(e.startTime)} · {formatTime(e.startTime)}–{e.endTime ? formatTime(e.endTime) : '…'}
                            </span>
                            <span className="block text-[11px] text-zinc-500 truncate max-w-[220px]">
                              {e.operatorName || '-'} · {e.txCount} nota
                              {e.isOpen && <span className="ml-1 font-bold text-amber-700">· Masih buka</span>}
                            </span>
                          </td>
                          <td className="px-4 text-right whitespace-nowrap text-zinc-600 hidden lg:table-cell">{rupiah(e.cashSales)}</td>
                          <td className="px-4 text-right whitespace-nowrap text-zinc-600 hidden xl:table-cell">{rupiah(e.nonCashSales)}</td>
                          <td className="px-4 text-right whitespace-nowrap font-bold text-primary">{rupiah(e.expectedCash)}</td>
                          <td className="px-4 text-right whitespace-nowrap text-zinc-600 hidden lg:table-cell">{e.actualCash === null ? '-' : rupiah(e.actualCash)}</td>
                          <td className={`px-4 text-right whitespace-nowrap font-bold ${varianceTone(e.variance)}`} data-testid="shift-variance">
                            {e.variance === null ? '-' : signedRupiah(e.variance)}
                          </td>
                          <td className="pr-4 text-zinc-400">
                            <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-tint-soft" data-testid="shift-history-detail">
                            <td colSpan={7} className="px-4 pb-4">
                              <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2 text-xs">
                                {([
                                  ['Modal awal', rupiah(e.startingCash)],
                                  ['Penjualan tunai', rupiah(e.cashSales)],
                                  ['Penjualan non-tunai', rupiah(e.nonCashSales)],
                                  ['Tip tunai', rupiah(e.tipCash)],
                                  ['Tip QRIS/Transfer', rupiah(e.tipNonCash)],
                                  ['Kas keluar', e.expenses ? `−${rupiah(e.expenses)}` : rupiah(0)],
                                  ['Kas seharusnya', rupiah(e.expectedCash)],
                                  ['Kas dihitung', e.actualCash === null ? 'Shift masih buka' : rupiah(e.actualCash)],
                                ] as const).map(([label, value]) => (
                                  <div key={label} className="flex justify-between gap-3 border-b border-line py-1.5">
                                    <dt className="text-zinc-500">{label}</dt>
                                    <dd className="font-bold text-primary whitespace-nowrap">{value}</dd>
                                  </div>
                                ))}
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
