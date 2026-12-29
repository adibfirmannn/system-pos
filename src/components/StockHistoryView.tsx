import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, WifiOff, Search, Download } from 'lucide-react';
import type { Treatment } from '../types';
import { MAX_RANGE_DAYS, jakartaDateKey, normalizeRange, rangeBounds, rangeDays, receiptNumber } from '../utils/transactionHistory';
import DateRangeInput from './DateRangeInput';
import { STOCK_REASON_LABEL, StockMovementRow, StockReason, buildStockCsv, formatStockChange, summarizeStockMovements } from '../utils/stockHistory';
import { csvFileName, downloadCsv } from '../utils/csvExport';

const ROW_LIMIT = 500;

type ReasonFilter = StockReason | 'all';

const REASON_OPTIONS: { value: ReasonFilter; label: string }[] = [
  { value: 'all', label: 'Semua jenis' },
  { value: 'Sale', label: STOCK_REASON_LABEL.Sale },
  { value: 'Void', label: STOCK_REASON_LABEL.Void },
  { value: 'Restock', label: STOCK_REASON_LABEL.Restock },
  { value: 'Adjustment', label: STOCK_REASON_LABEL.Adjustment },
];

const SELECT_CLASS = 'flex-1 lg:flex-none h-12 pl-4 pr-8 bg-white border border-line rounded-full text-sm font-semibold text-ink-soft focus:outline-none focus:border-secondary cursor-pointer';
const CHIP_CLASS = 'min-h-12 px-4 rounded-full border text-xs font-bold cursor-pointer';

interface StockHistoryRow extends StockMovementRow {
  service_id: string;
}

interface StockHistoryViewProps {
  treatments: Treatment[];
  isOnline: boolean;
  /** Produk yang dipilih saat halaman dibuka dari kartu produk (null = semua produk). */
  initialProductId: string | null;
  /** Owner: tampilkan tombol Unduh CSV. */
  canExport?: boolean;
}

function formatDateKey(key: string): string {
  return new Date(`${key}T00:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
}

/** Halaman riwayat keluar-masuk stok semua produk (tabel stock_movements). */
export default function StockHistoryView({ treatments, isOnline, initialProductId, canExport = false }: StockHistoryViewProps) {
  const today = jakartaDateKey(new Date());
  const products = useMemo(
    () => treatments.filter((t) => t.jenis === 'Produk').sort((a, b) => a.nama_layanan.localeCompare(b.nama_layanan, 'id')),
    [treatments],
  );
  const [productId, setProductId] = useState<string>(initialProductId ?? 'all');
  const [reason, setReason] = useState<ReasonFilter>('all');
  const [search, setSearch] = useState('');
  // Default 30 hari terakhir
  const [range, setRange] = useState(() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    return normalizeRange(d.toISOString().slice(0, 10), today, today);
  });
  const activePreset = range.to === today ? rangeDays(range.from, range.to) : null;

  const updateRange = (from: string, to: string) => setRange(normalizeRange(from, to, today));
  const presetDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (days - 1));
    updateRange(d.toISOString().slice(0, 10), today);
  };

  const query = useQuery({
    queryKey: ['stock-history', productId, reason, range.from, range.to],
    enabled: isOnline,
    staleTime: 0,
    queryFn: async (): Promise<StockHistoryRow[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { startIso, endIso } = rangeBounds(range.from, range.to);
      let q = supabase
        .from('stock_movements')
        .select('id, service_id, change, reason, note, transaction_id, created_at')
        .gte('created_at', startIso)
        .lt('created_at', endIso)
        .order('created_at', { ascending: false })
        .limit(ROW_LIMIT);
      if (productId !== 'all') q = q.eq('service_id', productId);
      if (reason !== 'all') q = q.eq('reason', reason);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as StockHistoryRow[];
    },
  });

  const productName = (id: string) => treatments.find((t) => t.id === id)?.nama_layanan ?? 'Produk dihapus';
  const allRows = query.data ?? [];
  // Cari nama produk, catatan, atau nomor nota
  const term = search.trim().toLowerCase();
  const rows = term
    ? allRows.filter((r) =>
        productName(r.service_id).toLowerCase().includes(term)
        || (r.note || '').toLowerCase().includes(term)
        || (r.transaction_id ? receiptNumber(r.transaction_id).toLowerCase().includes(term) : false))
    : allRows;
  const totals = summarizeStockMovements(rows);
  const selectedProduct = productId !== 'all' ? treatments.find((t) => t.id === productId) : undefined;
  const lowStock = products.filter((p) => (p.stok ?? 0) <= (p.stok_minimum ?? 0));
  const hasListFilter = Boolean(term) || productId !== 'all' || reason !== 'all';
  const countLabel = `${term ? `${rows.length} dari ` : ''}${allRows.length} catatan`;
  const rangeLabel = range.from === range.to ? formatDateKey(range.from) : `${formatDateKey(range.from)} – ${formatDateKey(range.to)}`;
  // CSV mengikuti daftar yang tampil (produk, jenis, dan pencarian yang aktif).
  const handleDownload = () => downloadCsv(csvFileName('riwayat-stok', range.from, range.to), buildStockCsv(rows, productName));

  // Struktur dan kelas sama dengan TransactionHistoryView supaya kedua tab Riwayat tampak identik.
  return (
    <div className="flex-1 min-w-0 h-full font-sans" data-testid="stock-history-view">
      <div className="bg-white w-full h-full flex flex-col border border-line rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 bg-tint-soft">
          <History className="w-5 h-5 text-secondary" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-primary truncate">Riwayat Stok</h3>
            <p className="text-[11px] text-zinc-500" data-testid="stock-history-count">{countLabel} · {rangeLabel}</p>
          </div>
          {canExport && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={rows.length === 0}
              data-testid="stock-download-csv"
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
                    data-testid={`stock-preset-${days}`}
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
                  testId="stock-date-range"
                />
                <span className="text-[11px] text-zinc-500">Maks. {MAX_RANGE_DAYS} hari</span>
              </div>
            </div>

            {/* Ringkasan */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" data-testid="stock-summary">
              {([
                ['Barang masuk', `+${totals.masuk}`, 'text-emerald-700', `${rows.filter(r => r.change > 0).length} catatan`],
                ['Barang keluar', `-${totals.keluar}`, 'text-rose-700', `${rows.filter(r => r.change < 0).length} catatan`],
                [selectedProduct ? 'Stok sekarang' : 'Jumlah produk', String(selectedProduct ? (selectedProduct.stok ?? 0) : products.length), 'text-primary', selectedProduct ? `Minimum ${selectedProduct.stok_minimum ?? 0}` : 'produk ritel'],
                ['Stok menipis', `${lowStock.length} produk`, lowStock.length > 0 ? 'text-amber-700' : 'text-primary', 'stok ≤ minimum'],
              ] as const).map(([label, value, tone, sub]) => (
                <div key={label} className="min-h-12 rounded-2xl border border-line bg-white px-4 py-3">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
                  <span className={`block text-xl font-bold ${tone}`}>{value}</span>
                  <span className="block text-xs font-semibold text-zinc-600">{sub}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative w-full lg:w-auto lg:flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-accent w-4 h-4" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari produk, catatan, atau nomor nota..."
                  className="w-full bg-white border border-line rounded-full h-12 pl-11 pr-4 text-sm font-semibold text-ink-soft placeholder-gray-300 focus:outline-none focus:border-secondary"
                />
              </div>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label="Filter produk" data-testid="stock-filter-product" className={SELECT_CLASS}>
                <option value="all">Semua produk</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.nama_layanan}</option>)}
              </select>
              <select value={reason} onChange={(e) => setReason(e.target.value as ReasonFilter)} aria-label="Filter jenis" data-testid="stock-filter-reason" className={SELECT_CLASS}>
                {REASON_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            {!isOnline && (
              <p className="mt-2 text-[11px] text-amber-700 flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" /> Offline: data server terakhir yang tersimpan. Perubahan stok yang belum terkirim belum masuk daftar.
              </p>
            )}
            {allRows.length >= ROW_LIMIT && (
              <p className="text-[11px] text-amber-700">Data terlalu banyak, hanya {ROW_LIMIT} catatan terbaru yang tampil. Persempit rentang tanggal.</p>
            )}
          </div>

          <div>
            {query.isLoading && isOnline ? (
              <p className="p-6 text-center text-xs text-zinc-500">Memuat riwayat stok...</p>
            ) : rows.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500">
                {query.isError
                  ? 'Gagal memuat riwayat stok dari server.'
                  : hasListFilter
                    ? 'Tidak ada catatan yang cocok dengan pencarian/filter.'
                    : !isOnline && query.data === undefined
                      ? 'Rentang ini belum pernah dimuat. Sambungkan internet untuk melihatnya.'
                      : 'Tidak ada pergerakan stok di rentang tanggal ini.'}
              </p>
            ) : (
              <table className="w-full text-sm border-collapse" data-testid="stock-history-table">
                <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_var(--color-line)]">
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-zinc-500 bg-tint-soft">
                    <th className="px-4 py-3 font-bold">Waktu</th>
                    <th className="px-4 py-3 font-bold">Produk</th>
                    <th className="px-4 py-3 font-bold hidden lg:table-cell">No. Nota</th>
                    <th className="px-4 py-3 font-bold hidden xl:table-cell">Catatan</th>
                    <th className="px-4 py-3 font-bold text-right">Jumlah</th>
                    <th className="px-4 py-3 font-bold">Jenis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id} className="h-14" data-testid="stock-history-row">
                      <td className="px-4 font-bold text-zinc-500 whitespace-nowrap">{formatDateTime(r.created_at)}</td>
                      <td className="px-4 max-w-[180px]">
                        <span className="block font-bold text-primary truncate">{productName(r.service_id)}</span>
                        {(r.transaction_id || r.note) && (
                          <span className="block lg:hidden font-mono text-[11px] text-zinc-500 truncate">
                            {r.transaction_id ? `#${receiptNumber(r.transaction_id)}` : r.note}
                          </span>
                        )}
                      </td>
                      <td className="px-4 font-mono text-xs text-zinc-600 whitespace-nowrap hidden lg:table-cell">{r.transaction_id ? `#${receiptNumber(r.transaction_id)}` : '-'}</td>
                      <td className="px-4 text-zinc-600 max-w-[200px] truncate hidden xl:table-cell">{r.note || '-'}</td>
                      <td className={`px-4 text-right font-bold whitespace-nowrap ${r.change > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatStockChange(r.change)}</td>
                      <td className="px-4"><ReasonBadge reason={r.reason} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const REASON_CLASS: Record<StockReason, string> = {
  Sale: 'bg-rose-50 text-rose-700 border-rose-200',
  Void: 'bg-amber-50 text-amber-700 border-amber-200',
  Restock: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Adjustment: 'bg-tint text-ink-soft border-line',
};

function ReasonBadge({ reason }: { reason: StockReason }) {
  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${REASON_CLASS[reason] ?? REASON_CLASS.Adjustment}`}>
      {STOCK_REASON_LABEL[reason] ?? reason}
    </span>
  );
}
