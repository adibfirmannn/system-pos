import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Wallet, WifiOff, Search, Download } from 'lucide-react';
import type { Barber } from '../types';
import { MAX_RANGE_DAYS, jakartaDateKey, normalizeRange, rangeBounds, rangeDays, receiptNumber } from '../utils/transactionHistory';
import { CashMovement, CashMovementQueueItem, CashMovementType, buildCashMovementCsv, mergeRangeCashMovements, summarizeCashMovements } from '../utils/cashMovements';
import { csvFileName, downloadCsv } from '../utils/csvExport';
import DateRangeInput from './DateRangeInput';

const ROW_LIMIT = 1000;

type TypeFilter = CashMovementType | 'all';

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Tip & kas keluar' },
  { value: 'Tip', label: 'Tip saja' },
  { value: 'Kas Keluar', label: 'Kas keluar saja' },
];

const SELECT_CLASS = 'flex-1 lg:flex-none h-12 pl-4 pr-8 bg-white border border-line rounded-full text-sm font-semibold text-ink-soft focus:outline-none focus:border-secondary cursor-pointer';
const CHIP_CLASS = 'min-h-12 px-4 rounded-full border text-xs font-bold cursor-pointer';

interface CashMovementHistoryViewProps {
  barbers: Barber[];
  isOnline: boolean;
  /** Antrean offline (metadata CREATE_CASH_MOVEMENT), supaya catatan yang belum terkirim ikut tampil. */
  offlineQueue: CashMovementQueueItem[];
  /** Owner: tampilkan tombol Unduh CSV. */
  canExport?: boolean;
}

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

function formatDateKey(key: string): string {
  return new Date(`${key}T00:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
}

/** Riwayat tip kapster dan kas keluar semua shift per rentang tanggal (tabel cash_movements). Hanya baca. */
export default function CashMovementHistoryView({ barbers, isOnline, offlineQueue, canExport = false }: CashMovementHistoryViewProps) {
  const today = jakartaDateKey(new Date());
  const [range, setRange] = useState({ from: today, to: today });
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [barberId, setBarberId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const activePreset = range.to === today ? rangeDays(range.from, range.to) : null;

  const updateRange = (from: string, to: string) => setRange(normalizeRange(from, to, today));
  const presetDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (days - 1));
    updateRange(d.toISOString().slice(0, 10), today);
  };

  const query = useQuery({
    queryKey: ['cash-movement-history', range.from, range.to],
    enabled: isOnline,
    staleTime: 0,
    queryFn: async (): Promise<CashMovement[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { startIso, endIso } = rangeBounds(range.from, range.to);
      const { data, error } = await supabase
        .from('cash_movements')
        .select('id, shift_id, tipe, amount, metode, barber_id, transaction_id, keterangan, operator_name, created_at')
        .gte('created_at', startIso)
        .lt('created_at', endIso)
        .order('created_at', { ascending: false })
        .limit(ROW_LIMIT);
      if (error) throw error;
      return (data || []).map((r) => ({ ...r, amount: Number(r.amount) })) as CashMovement[];
    },
  });

  const allRows = useMemo(
    () => mergeRangeCashMovements(query.data, offlineQueue, range.from, range.to),
    [query.data, offlineQueue, range.from, range.to],
  );

  const barberName = (id: string | null) => (id ? barbers.find((b) => b.id === id)?.nama ?? 'Kapster nonaktif' : '-');
  const term = search.trim().toLowerCase();
  // Filter kapster + pencarian dipakai ringkasan; filter jenis hanya untuk daftar.
  const scoped = allRows.filter((m) => {
    if (barberId !== 'all' && m.barber_id !== barberId) return false;
    if (!term) return true;
    return (m.keterangan || '').toLowerCase().includes(term)
      || (m.tipe === 'Tip' && barberName(m.barber_id).toLowerCase().includes(term))
      || (m.operator_name || '').toLowerCase().includes(term)
      || (m.transaction_id ? receiptNumber(m.transaction_id).toLowerCase().includes(term) : false);
  });
  const rows = typeFilter === 'all' ? scoped : scoped.filter((m) => m.tipe === typeFilter);
  const summary = summarizeCashMovements(scoped);
  const tipCount = scoped.filter((m) => m.tipe === 'Tip').length;
  const expenseCount = scoped.length - tipCount;
  const tipsByBarber = Object.entries(summary.tipsByBarber).sort((a, b) => b[1] - a[1]);
  const pendingCount = allRows.filter((m) => m.isPending).length;

  const hasListFilter = Boolean(term) || barberId !== 'all' || typeFilter !== 'all';
  const countLabel = `${hasListFilter ? `${rows.length} dari ` : ''}${allRows.length} catatan`;
  const rangeLabel = range.from === range.to ? formatDateKey(range.from) : `${formatDateKey(range.from)} – ${formatDateKey(range.to)}`;
  // CSV mengikuti daftar yang tampil (semua filter aktif).
  const handleDownload = () => downloadCsv(csvFileName('tip-kas-keluar', range.from, range.to), buildCashMovementCsv(rows, barberName));
  const tipBarbers = useMemo(() => [...barbers].sort((a, b) => a.nama.localeCompare(b.nama, 'id')), [barbers]);

  // Struktur dan kelas sama dengan TransactionHistoryView/StockHistoryView supaya tab Riwayat tampak identik.
  return (
    <div className="flex-1 min-w-0 h-full font-sans" data-testid="cash-history-view">
      <div className="bg-white w-full h-full flex flex-col border border-line rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 bg-tint-soft">
          <Wallet className="w-5 h-5 text-secondary" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-primary truncate">Riwayat Tip & Kas Keluar</h3>
            <p className="text-[11px] text-zinc-500" data-testid="cash-history-count">{countLabel} · {rangeLabel}</p>
          </div>
          {canExport && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={rows.length === 0}
              data-testid="cash-download-csv"
              className="min-h-12 px-4 rounded-full border border-line bg-white text-xs font-bold text-primary flex items-center gap-2 hover:bg-tint disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="w-4 h-4" /> Unduh CSV
            </button>
          )}
        </div>

        <div className="flex-1 overflow-auto [contain:inline-size]">
          <div className="p-4 border-b border-line space-y-3">
            {/* Filter rentang tanggal */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-2">
                {([['Hari ini', 1], ['7 hari', 7], ['30 hari', 30]] as const).map(([label, days]) => (
                  <button
                    key={label}
                    onClick={() => presetDays(days)}
                    aria-pressed={activePreset === days}
                    data-testid={`cash-preset-${days}`}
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
                  testId="cash-date-range"
                />
                <span className="text-[11px] text-zinc-500">Maks. {MAX_RANGE_DAYS} hari</span>
              </div>
            </div>

            {/* Ringkasan */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" data-testid="cash-summary">
              {([
                ['Total tip', rupiah(summary.tipCash + summary.tipNonCash), 'text-emerald-700', `${tipCount} catatan`],
                ['Tip tunai', rupiah(summary.tipCash), 'text-primary', 'masuk laci kas'],
                ['Tip QRIS/Transfer', rupiah(summary.tipNonCash), 'text-primary', 'tidak masuk laci'],
                ['Kas keluar', rupiah(summary.expenses), 'text-rose-700', `${expenseCount} catatan`],
              ] as const).map(([label, value, tone, sub]) => (
                <div key={label} className="min-h-12 rounded-2xl border border-line bg-white px-4 py-3">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
                  <span className={`block text-xl font-bold ${tone}`}>{value}</span>
                  <span className="block text-xs font-semibold text-zinc-600">{sub}</span>
                </div>
              ))}
            </div>

            {/* Tip per kapster: dasar menyerahkan tip ke masing-masing kapster */}
            {tipsByBarber.length > 0 && (
              <div className="rounded-2xl border border-line bg-white px-4 py-3" data-testid="cash-tips-by-barber">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">Tip per kapster</span>
                <div className="flex flex-wrap gap-2">
                  {tipsByBarber.map(([id, amount]) => (
                    <span key={id} className="min-h-10 px-3 rounded-full bg-tint text-xs font-bold text-ink-soft flex items-center gap-2">
                      {barberName(id)}
                      <span className="text-emerald-700">{rupiah(amount)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <div className="relative w-full lg:w-auto lg:flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-accent w-4 h-4" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari keterangan, kapster, kasir, atau nomor nota..."
                  className="w-full bg-white border border-line rounded-full h-12 pl-11 pr-4 text-sm font-semibold text-ink-soft placeholder-gray-300 focus:outline-none focus:border-secondary"
                />
              </div>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as TypeFilter)} aria-label="Filter jenis" data-testid="cash-filter-type" className={SELECT_CLASS}>
                {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <select value={barberId} onChange={(e) => setBarberId(e.target.value)} aria-label="Filter kapster" data-testid="cash-filter-barber" className={SELECT_CLASS}>
                <option value="all">Semua kapster</option>
                {tipBarbers.map((b) => <option key={b.id} value={b.id}>{b.nama}</option>)}
              </select>
            </div>
            {!isOnline && (
              <p className="mt-2 text-[11px] text-amber-700 flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" /> Offline: data server terakhir yang tersimpan, ditambah catatan yang belum terkirim.
              </p>
            )}
            {pendingCount > 0 && (
              <p className="text-[11px] text-amber-700" data-testid="cash-pending-note">{pendingCount} catatan belum terkirim ke server, akan terkirim otomatis saat online.</p>
            )}
            {(query.data?.length ?? 0) >= ROW_LIMIT && (
              <p className="text-[11px] text-amber-700">Data terlalu banyak, hanya {ROW_LIMIT} catatan terbaru yang tampil. Persempit rentang tanggal.</p>
            )}
          </div>

          <div>
            {query.isLoading && isOnline ? (
              <p className="p-6 text-center text-xs text-zinc-500">Memuat riwayat tip & kas keluar...</p>
            ) : rows.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500">
                {query.isError
                  ? 'Gagal memuat riwayat tip & kas keluar dari server.'
                  : hasListFilter
                    ? 'Tidak ada catatan yang cocok dengan pencarian/filter.'
                    : !isOnline && query.data === undefined
                      ? 'Rentang ini belum pernah dimuat. Sambungkan internet untuk melihatnya.'
                      : 'Tidak ada tip atau kas keluar di rentang tanggal ini.'}
              </p>
            ) : (
              <table className="w-full text-sm border-collapse" data-testid="cash-history-table">
                <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_var(--color-line)]">
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-zinc-500 bg-tint-soft">
                    <th className="px-4 py-3 font-bold">Waktu</th>
                    <th className="px-4 py-3 font-bold">Jenis</th>
                    <th className="px-4 py-3 font-bold">Kapster / Keterangan</th>
                    <th className="px-4 py-3 font-bold hidden lg:table-cell">Kasir</th>
                    <th className="px-4 py-3 font-bold hidden xl:table-cell">No. Nota</th>
                    <th className="px-4 py-3 font-bold text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((m) => {
                    const isTip = m.tipe === 'Tip';
                    return (
                      <tr key={m.id} className="h-14" data-testid="cash-history-row">
                        <td className="px-4 font-bold text-zinc-500 whitespace-nowrap">{formatDateTime(m.created_at)}</td>
                        <td className="px-4">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${isTip ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                            {isTip ? 'Tip' : 'Kas Keluar'}
                          </span>
                          {m.isPending && (
                            <span className="block mt-1 text-[10px] font-bold text-amber-700 whitespace-nowrap">Belum terkirim</span>
                          )}
                        </td>
                        <td className="px-4 max-w-[220px]">
                          <span className="block font-bold text-primary truncate">{isTip ? barberName(m.barber_id) : (m.keterangan || '-')}</span>
                          <span className="block text-[11px] text-zinc-500 truncate">
                            {isTip ? `Tip ${m.metode}` : 'Tunai dari laci'}
                            {m.transaction_id && <span className="xl:hidden font-mono"> · #{receiptNumber(m.transaction_id)}</span>}
                            {m.operator_name && <span className="lg:hidden"> · {m.operator_name}</span>}
                          </span>
                        </td>
                        <td className="px-4 text-zinc-600 max-w-[160px] truncate hidden lg:table-cell">{m.operator_name || '-'}</td>
                        <td className="px-4 font-mono text-xs text-zinc-600 whitespace-nowrap hidden xl:table-cell">{m.transaction_id ? `#${receiptNumber(m.transaction_id)}` : '-'}</td>
                        <td className={`px-4 text-right font-bold whitespace-nowrap ${isTip ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {isTip ? '+' : '−'}{rupiah(m.amount)}
                        </td>
                      </tr>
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
