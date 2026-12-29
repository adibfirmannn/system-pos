import { useMemo, useState } from 'react';
import { Search, History, ChevronLeft, Printer, WifiOff, ShoppingBag, Download } from 'lucide-react';
import { Barber, Treatment } from '../../types';
import { PAYMENT_METHOD_LABEL } from '../../config/shopProfile';
import { useTransactionHistory } from '../../hooks/useTransactionHistory';
import VoidWithPinForm from './VoidWithPinForm';
import DateRangeInput from '../DateRangeInput';
import { csvFileName, downloadCsv } from '../../utils/csvExport';
import {
  HistoryEntry,
  HistoryFilter,
  HistoryStatus,
  MAX_RANGE_DAYS,
  PaymentFilter,
  StatusFilter,
  buildTransactionCsv,
  filterByMethodStatus,
  filterHistory,
  historySubtotal,
  jakartaDateKey,
  normalizeRange,
  rangeDays,
  receiptNumber,
  summarizeHistory,
} from '../../utils/transactionHistory';

function hasListFilterValue(search: string, method: PaymentFilter, status: StatusFilter): boolean {
  return Boolean(search.trim()) || method !== 'all' || status !== 'all';
}

const METHOD_OPTIONS: { value: PaymentFilter; label: string }[] = [
  { value: 'all', label: 'Semua metode' },
  { value: 'Cash', label: PAYMENT_METHOD_LABEL.Cash },
  { value: 'QRIS', label: PAYMENT_METHOD_LABEL.QRIS },
  { value: 'Bank Transfer', label: PAYMENT_METHOD_LABEL['Bank Transfer'] },
];

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'Done', label: 'Selesai' },
  { value: 'Voided', label: 'Dibatalkan' },
  { value: 'Pending', label: 'Belum terkirim' },
];

const SUMMARY_CARDS: { status: StatusFilter; label: string; tone: string; active: string }[] = [
  { status: 'all', label: 'Total transaksi', tone: 'text-primary', active: 'border-line' },
  { status: 'Voided', label: 'Dibatalkan', tone: 'text-rose-700', active: 'border-rose-500 ring-1 ring-rose-500' },
  { status: 'Pending', label: 'Belum terkirim', tone: 'text-amber-700', active: 'border-amber-500 ring-1 ring-amber-500' },
];

const SELECT_CLASS = 'flex-1 lg:flex-none h-12 pl-4 pr-8 bg-white border border-line rounded-full text-sm font-semibold text-ink-soft focus:outline-none focus:border-secondary cursor-pointer';

interface TransactionHistoryViewProps {
  isOpen: boolean;
  onClose: () => void;
  operatorName: string;
  isOnline: boolean;
  treatments: Treatment[];
  barbers: Barber[];
  onReprint: (entry: HistoryEntry) => void;
  /** Owner: tampilkan tombol Unduh CSV. */
  canExport?: boolean;
}

const STATUS_LABEL: Record<HistoryStatus, string> = {
  Done: 'Selesai',
  Voided: 'Dibatalkan',
  Pending: 'Belum terkirim',
};

const STATUS_CLASS: Record<HistoryStatus, string> = {
  Done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Voided: 'bg-rose-50 text-rose-700 border-rose-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).replace('.', ':');
}

function formatDateTime(iso: string): string {
  const date = new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta' });
  return `${date} ${formatTime(iso)}`;
}

function formatDateKey(key: string): string {
  return new Date(`${key}T00:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function rupiah(n: number): string {
  return `Rp ${n.toLocaleString('id-ID')}`;
}

function StatusBadge({ status }: { status: HistoryStatus }) {
  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${STATUS_CLASS[status]}`} data-testid="history-status">
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Riwayat nota (shift aktif atau rentang tanggal), tampil langsung di halaman Terminal POS (menggantikan katalog + keranjang). */
export default function TransactionHistoryView({
  isOpen,
  onClose,
  operatorName,
  isOnline,
  treatments,
  barbers,
  onReprint,
  canExport = false,
}: TransactionHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const today = jakartaDateKey(new Date());
  const [range, setRange] = useState({ from: today, to: today });

  const filter: HistoryFilter = { kind: 'range', from: range.from, to: range.to };
  const { entries, isLoading, isError, noCache, reachedLimit, refetch } = useTransactionHistory(filter, isOnline, isOpen, treatments);
  const multiDay = range.from !== range.to;
  // Pilihan cepat yang aktif: rentang berakhir hari ini dan panjangnya sama.
  const activePreset = range.to === today ? rangeDays(range.from, range.to) : null;

  const updateRange = (next: { from: string; to: string }) => {
    setRange(normalizeRange(next.from, next.to, today));
    setSelectedId(null);
  };
  const presetDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (days - 1));
    updateRange({ from: d.toISOString().slice(0, 10), to: today });
  };

  const [methodFilter, setMethodFilter] = useState<PaymentFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const visible = useMemo(
    () => filterByMethodStatus(filterHistory(entries, search), methodFilter, statusFilter),
    [entries, search, methodFilter, statusFilter],
  );
  // Kartu ringkasan ikut pencarian + metode, tapi tidak ikut filter status (kartu dipakai untuk memilih status).
  const summary = useMemo(
    () => summarizeHistory(filterByMethodStatus(filterHistory(entries, search), methodFilter, 'all')),
    [entries, search, methodFilter],
  );
  const countLabel = `${hasListFilterValue(search, methodFilter, statusFilter) ? `${visible.length} dari ` : ''}${entries.length} nota`;
  const hasListFilter = hasListFilterValue(search, methodFilter, statusFilter);
  const selected = entries.find((e) => e.id === selectedId) || null;

  if (!isOpen) return null;

  const close = () => {
    setSelectedId(null);
    setSearch('');
    setMethodFilter('all');
    setStatusFilter('all');
    setRange({ from: today, to: today });
    onClose();
  };

  const barberName = (id: string | null) => (id ? barbers.find((b) => b.id === id)?.nama ?? '-' : '-');
  // CSV mengikuti daftar yang tampil (pencarian, metode, dan status yang aktif).
  const handleDownload = () => downloadCsv(csvFileName('riwayat-transaksi', range.from, range.to), buildTransactionCsv(visible, barberName));

  return (
    <div className="flex-1 min-w-0 h-full font-sans" data-testid="history-view">
      <div className="bg-white w-full h-full flex flex-col border border-line rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 bg-tint-soft">
          {selected ? (
            <button
              onClick={() => setSelectedId(null)}
              aria-label="Kembali ke daftar"
              className="w-12 h-12 -ml-2 rounded-full flex items-center justify-center text-ink-soft hover:bg-tint cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          ) : (
            <History className="w-5 h-5 text-secondary" />
          )}
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-primary truncate">
              {selected
                ? `Nota #${receiptNumber(selected.id)}`
                : 'Riwayat Transaksi'}
            </h3>
            {!selected && (
              <p className="text-[11px] text-zinc-500" data-testid="history-count">
                {`${countLabel} · ${range.from === range.to ? formatDateKey(range.from) : `${formatDateKey(range.from)} – ${formatDateKey(range.to)}`}`}
              </p>
            )}
          </div>
          {canExport && !selected && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={visible.length === 0}
              data-testid="history-download-csv"
              className="min-h-12 px-4 rounded-full border border-line bg-white text-xs font-bold text-primary flex items-center gap-2 hover:bg-tint disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="w-4 h-4" /><span><span className="hidden sm:inline">Unduh </span>CSV</span>
            </button>
          )}
          <button
            onClick={close}
            data-testid="history-back-to-pos"
            className="min-h-12 px-4 rounded-full flex items-center gap-1.5 bg-secondary text-white font-bold text-[10px] uppercase tracking-wider hover:bg-primary cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Kembali ke Kasir
          </button>
        </div>

        {!selected ? (
          /* Satu area gulir untuk filter + tabel: saat digulir, filter ikut naik dan tabel memakai tinggi penuh.
             contain inline-size: lebar tabel tidak ikut melebarkan halaman; kalau sempit, tabel digeser horizontal */
          <div className="flex-1 overflow-auto [contain:inline-size]" data-testid="history-scroll">
            <div className="p-4 border-b border-line space-y-3">
              {/* Filter rentang tanggal (default hari ini) */}
              <div className="flex flex-wrap items-center gap-2" data-testid="history-filter">
                <div className="flex flex-wrap gap-2">
                  {([['Hari ini', 1], ['7 hari', 7], ['30 hari', 30]] as const).map(([label, days]) => (
                    <button
                      key={label}
                      onClick={() => presetDays(days)}
                      aria-pressed={activePreset === days}
                      data-testid={`history-preset-${days}`}
                      className={`min-h-12 px-4 rounded-full border text-xs font-bold cursor-pointer ${activePreset === days ? 'bg-primary border-primary text-white' : 'border-line text-ink-soft hover:bg-tint'}`}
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
                    onChange={(from, to) => updateRange({ from, to })}
                    testId="history-date-range"
                  />
                  <span className="text-[11px] text-zinc-500">Maks. {MAX_RANGE_DAYS} hari</span>
                </div>
              </div>
              {/* Ringkasan: ketuk kartu untuk menyaring status (kartu rata-rata hanya info) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" data-testid="history-summary">
                {SUMMARY_CARDS.map((c, idx) => {
                  const data = c.status === 'all' ? summary : summary.byStatus[c.status];
                  // Default (semua status) tidak diberi sorotan supaya semua kartu tampak sama.
                  const isActive = statusFilter === c.status;
                  const card = (
                    <button
                      key={c.status}
                      onClick={() => { setStatusFilter(c.status); setSelectedId(null); }}
                      aria-pressed={isActive}
                      data-testid={`history-summary-${c.status}`}
                      className={`min-h-12 text-left rounded-2xl border bg-white px-4 py-3 cursor-pointer hover:bg-tint-soft ${isActive ? c.active : 'border-line'}`}
                    >
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">{c.label}</span>
                      <span className={`block text-xl font-bold ${c.tone}`} data-testid="history-summary-count">{data.count}</span>
                      <span className={`block text-xs font-semibold ${c.status === 'Voided' ? 'line-through text-zinc-400' : 'text-zinc-600'}`}>
                        {rupiah(data.amount)}
                      </span>
                    </button>
                  );
                  if (idx !== 0) return card;
                  return [
                    card,
                    <div key="average" className="rounded-2xl border border-line bg-white px-4 py-3" data-testid="history-summary-average">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Rata-rata per nota</span>
                      <span className="block text-xl font-bold text-primary">{rupiah(summary.average)}</span>
                    </div>,
                  ];
                })}
              </div>
              <div className="flex flex-wrap gap-2">
              <div className="relative w-full lg:w-auto lg:flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-accent w-4 h-4" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nomor nota atau nama pelanggan..."
                  className="w-full bg-white border border-line rounded-full h-12 pl-11 pr-4 text-sm font-semibold text-ink-soft placeholder-gray-300 focus:outline-none focus:border-secondary"
                />
              </div>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as PaymentFilter)}
                aria-label="Filter metode bayar"
                data-testid="history-filter-method"
                className={SELECT_CLASS}
              >
                {METHOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                aria-label="Filter status"
                data-testid="history-filter-status"
                className={SELECT_CLASS}
              >
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              </div>
              {!isOnline && (
                <p className="mt-2 text-[11px] text-amber-700 flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5" /> Offline: data server terakhir yang tersimpan + nota yang belum terkirim.
                </p>
              )}
              {reachedLimit && (
                <p className="text-[11px] text-amber-700">Data terlalu banyak, hanya 1.000 nota terbaru yang tampil. Persempit rentang tanggal.</p>
              )}
            </div>

            <div>
              {isLoading ? (
                <p className="p-6 text-center text-xs text-zinc-500">Memuat riwayat...</p>
              ) : visible.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-500">
                  {isError
                    ? 'Gagal memuat riwayat dari server.'
                    : hasListFilter
                      ? 'Tidak ada nota yang cocok dengan pencarian/filter.'
                      : noCache
                        ? 'Rentang ini belum pernah dimuat. Sambungkan internet untuk melihatnya.'
                        : 'Tidak ada transaksi di rentang tanggal ini.'}
                </p>
              ) : (
                <table className="w-full text-sm border-collapse" data-testid="history-table">
                  <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_var(--color-line)]">
                    <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-zinc-500 bg-tint-soft">
                      <th className="px-4 py-3 font-bold">{multiDay ? 'Waktu' : 'Jam'}</th>
                      <th className="px-4 py-3 font-bold hidden lg:table-cell">No. Nota</th>
                      <th className="px-4 py-3 font-bold">Pelanggan</th>
                      <th className="px-4 py-3 font-bold hidden xl:table-cell">Layanan</th>
                      <th className="px-4 py-3 font-bold hidden lg:table-cell">Metode</th>
                      <th className="px-4 py-3 font-bold text-right">Total</th>
                      <th className="px-4 py-3 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((e) => (
                      <tr
                        key={e.id}
                        onClick={() => setSelectedId(e.id)}
                        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSelectedId(e.id); } }}
                        tabIndex={0}
                        role="button"
                        aria-label={`Lihat nota ${receiptNumber(e.id)}`}
                        data-testid="history-row"
                        className="h-14 hover:bg-tint cursor-pointer focus:outline-none focus:bg-tint"
                      >
                        <td className="px-4 font-bold text-zinc-500 whitespace-nowrap">{multiDay ? formatDateTime(e.createdAt) : formatTime(e.createdAt)}</td>
                        <td className="px-4 font-mono text-xs text-zinc-600 whitespace-nowrap hidden lg:table-cell">#{receiptNumber(e.id)}</td>
                        <td className="px-4 max-w-[180px]">
                          <span className="block font-bold text-primary truncate">{e.customerName}</span>
                          <span className="block lg:hidden font-mono text-[11px] text-zinc-500">#{receiptNumber(e.id)}</span>
                        </td>
                        <td className="px-4 text-zinc-600 max-w-[200px] truncate hidden xl:table-cell">{e.items.map((it) => it.name).join(', ') || '-'}</td>
                        <td className="px-4 text-zinc-600 whitespace-nowrap hidden lg:table-cell">{PAYMENT_METHOD_LABEL[e.paymentMethod] || e.paymentMethod}</td>
                        <td className={`px-4 text-right font-bold whitespace-nowrap ${e.status === 'Voided' ? 'line-through text-zinc-400' : 'text-primary'}`}>{rupiah(e.total)}</td>
                        <td className="px-4"><StatusBadge status={e.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4 w-full max-w-xl mx-auto" data-testid="history-detail">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">
                {new Date(selected.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}
              </span>
              <StatusBadge status={selected.status} />
            </div>

            <div className="text-sm space-y-1">
              <div className="flex justify-between"><span className="text-zinc-500">Pelanggan</span><span className="font-bold text-primary">{selected.customerName}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Kasir</span><span className="font-bold text-primary">{selected.operatorName || (selected.status === 'Pending' ? operatorName : '-')}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Metode</span><span className="font-bold text-primary">{PAYMENT_METHOD_LABEL[selected.paymentMethod] || selected.paymentMethod}</span></div>
            </div>

            <ul className="border border-line rounded-2xl divide-y divide-line">
              {selected.items.map((it, idx) => (
                <li key={`${it.serviceId}-${it.barberId}-${idx}`} className="px-4 py-3 flex justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-bold text-primary">{it.name}</span>
                    <span className="block text-[11px] text-zinc-500">Kapster: {barberName(it.barberId)} · {it.quantity} × {rupiah(it.price)}</span>
                  </span>
                  <span className="font-bold text-primary shrink-0">{rupiah(it.price * it.quantity)}</span>
                </li>
              ))}
            </ul>

            <div className="text-sm space-y-1">
              <div className="flex justify-between"><span className="text-zinc-500">Subtotal</span><span>{rupiah(historySubtotal(selected))}</span></div>
              {selected.discountAmount > 0 && (
                <div className="flex justify-between"><span className="text-zinc-500">Diskon</span><span>- {rupiah(selected.discountAmount)}</span></div>
              )}
              <div className="flex justify-between text-base font-bold text-primary pt-1 border-t border-line"><span>Total</span><span>{rupiah(selected.total)}</span></div>
            </div>

            {selected.status === 'Voided' && (
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3" data-testid="history-void-reason">
                Dibatalkan{selected.voidReason ? `: ${selected.voidReason}` : '.'}
              </p>
            )}

            {selected.status === 'Pending' && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Nota ini masih tersimpan di tablet dan akan dikirim otomatis saat online. Void bisa dilakukan setelah nota terkirim.
              </p>
            )}

            <button
              onClick={() => onReprint(selected)}
              className="w-full h-12 bg-secondary text-white font-bold uppercase tracking-wider text-xs rounded-xl hover:bg-primary flex justify-center items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Cetak Ulang
            </button>

            {selected.status === 'Done' && jakartaDateKey(selected.createdAt) !== today && (
              <p className="text-[11px] text-zinc-500 bg-tint-soft border border-line rounded-xl p-3" data-testid="history-void-not-today">
                Void hanya untuk nota hari ini.
              </p>
            )}

            {selected.status === 'Done' && jakartaDateKey(selected.createdAt) === today && (
              <VoidWithPinForm transactionId={selected.id} isOnline={isOnline} onVoided={() => { refetch(); }} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
