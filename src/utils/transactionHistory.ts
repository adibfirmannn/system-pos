import { CartItem, Treatment } from '../types';
import { PAYMENT_METHOD_LABEL } from '../config/shopProfile';
import { buildCsv, csvDateTime } from './csvExport';

/** Status nota di layar riwayat. Pending = masih di antrean offline (belum terkirim). */
export type HistoryStatus = 'Done' | 'Voided' | 'Pending';

export interface HistoryItem {
  serviceId: string;
  name: string;
  quantity: number;
  price: number;
  barberId: string | null;
}

export interface HistoryEntry {
  id: string;
  createdAt: string;
  status: HistoryStatus;
  total: number;
  discountAmount: number;
  paymentMethod: 'Cash' | 'QRIS' | 'Bank Transfer';
  customerName: string;
  /** Nomor HP pelanggan di nota (untuk kirim struk WA); bisa kosong. */
  customerPhone?: string | null;
  /** Alasan pembatalan (hanya nota Voided). */
  voidReason?: string | null;
  /** Nama kasir dari shift nota (cash_shifts.operator_name); kosong untuk nota di antrean. */
  operatorName?: string | null;
  items: HistoryItem[];
}

/** Filter riwayat: nota shift aktif, atau rentang tanggal (YYYY-MM-DD, zona Asia/Jakarta). */
export type HistoryFilter =
  | { kind: 'shift'; shiftId: string | null | undefined }
  | { kind: 'range'; from: string; to: string };

/** Rentang tanggal maksimum (hari) supaya query tetap ringan di tablet. */
export const MAX_RANGE_DAYS = 31;

/** Tanggal YYYY-MM-DD menurut Asia/Jakarta. */
export function jakartaDateKey(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  // en-CA menghasilkan format YYYY-MM-DD.
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function addDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Jumlah hari dalam rentang (inklusif). */
export function rangeDays(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000) + 1;
}

/**
 * Rapikan input rentang: tukar kalau terbalik, batasi sampai hari ini, dan maksimal MAX_RANGE_DAYS hari
 * (tanggal awal ikut digeser).
 */
export function normalizeRange(from: string, to: string, today: string): { from: string; to: string } {
  let a = from || today;
  let b = to || today;
  if (a > b) [a, b] = [b, a];
  if (b > today) b = today;
  if (a > b) a = b;
  if (rangeDays(a, b) > MAX_RANGE_DAYS) a = addDays(b, -(MAX_RANGE_DAYS - 1));
  return { from: a, to: b };
}

/** Batas query created_at: [awal hari `from`, awal hari setelah `to`) di Asia/Jakarta (+07:00). */
export function rangeBounds(from: string, to: string): { startIso: string; endIso: string } {
  return { startIso: `${from}T00:00:00+07:00`, endIso: `${addDays(to, 1)}T00:00:00+07:00` };
}

export function isInRange(iso: string, from: string, to: string): boolean {
  const key = jakartaDateKey(iso);
  return key >= from && key <= to;
}

/** Baris `transactions` + `transaction_items(services(nama_layanan))` dari Supabase. */
export interface ServerTransactionRow {
  id: string;
  created_at: string;
  status: string;
  total_amount: number | string | null;
  discount_amount: number | string | null;
  payment_method: string | null;
  customer_name: string | null;
  customer_phone?: string | null;
  void_reason?: string | null;
  cash_shifts?: { operator_name: string | null } | null;
  transaction_items?: {
    service_id: string;
    quantity: number | null;
    price_at_sale: number | string | null;
    barber_id: string | null;
    services?: { nama_layanan: string } | null;
  }[] | null;
}

/** Payload CREATE_TRANSACTION yang sudah didekripsi dari antrean offline. */
export interface QueuedTransactionPayload {
  id: string;
  created_at: string;
  total_amount: number;
  discount_amount?: number;
  payment_method: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  items?: { service_id: string; price_at_sale: number; quantity: number; barber_id: string | null }[];
}

const GUEST_NAME = 'Walk-in Guest';

function toPaymentMethod(value: string | null | undefined): HistoryEntry['paymentMethod'] {
  return value === 'QRIS' || value === 'Bank Transfer' ? value : 'Cash';
}

function serviceName(serviceId: string, treatments: Treatment[], fallback?: string | null): string {
  return fallback || treatments.find((t) => t.id === serviceId)?.nama_layanan || 'Layanan dihapus';
}

export function fromServerRow(row: ServerTransactionRow, treatments: Treatment[] = []): HistoryEntry {
  return {
    id: row.id,
    createdAt: row.created_at,
    status: row.status === 'Voided' ? 'Voided' : 'Done',
    total: Math.round(Number(row.total_amount) || 0),
    discountAmount: Math.round(Number(row.discount_amount) || 0),
    paymentMethod: toPaymentMethod(row.payment_method),
    customerName: row.customer_name || GUEST_NAME,
    customerPhone: row.customer_phone ?? null,
    voidReason: row.void_reason ?? null,
    operatorName: row.cash_shifts?.operator_name ?? null,
    items: (row.transaction_items || []).map((it) => ({
      serviceId: it.service_id,
      name: serviceName(it.service_id, treatments, it.services?.nama_layanan),
      quantity: Number(it.quantity) || 1,
      price: Math.round(Number(it.price_at_sale) || 0),
      barberId: it.barber_id,
    })),
  };
}

export function fromQueuedPayload(p: QueuedTransactionPayload, treatments: Treatment[] = []): HistoryEntry {
  return {
    id: p.id,
    createdAt: p.created_at,
    status: 'Pending',
    total: Math.round(Number(p.total_amount) || 0),
    discountAmount: Math.round(Number(p.discount_amount) || 0),
    paymentMethod: toPaymentMethod(p.payment_method),
    customerName: p.customer_name || GUEST_NAME,
    customerPhone: p.customer_phone ?? null,
    items: (p.items || []).map((it) => ({
      serviceId: it.service_id,
      name: serviceName(it.service_id, treatments),
      quantity: Number(it.quantity) || 1,
      price: Math.round(Number(it.price_at_sale) || 0),
      barberId: it.barber_id,
    })),
  };
}

/** Gabung nota server + antrean offline. Id sama: data server menang. Terbaru di atas. */
export function mergeHistory(server: HistoryEntry[], pending: HistoryEntry[]): HistoryEntry[] {
  const byId = new Map<string, HistoryEntry>();
  for (const e of pending) byId.set(e.id, e);
  for (const e of server) byId.set(e.id, e);
  return [...byId.values()].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** Nomor nota = 8 karakter pertama id, huruf besar (sama dengan di struk). */
export function receiptNumber(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

/** Cari berdasarkan nomor nota atau nama pelanggan (tidak peka huruf besar/kecil). */
export function filterHistory(entries: HistoryEntry[], term: string): HistoryEntry[] {
  const q = term.trim().toLowerCase().replace(/^#/, '');
  if (!q) return entries;
  return entries.filter((e) => e.id.toLowerCase().startsWith(q) || e.customerName.toLowerCase().includes(q));
}

export type PaymentFilter = HistoryEntry['paymentMethod'] | 'all';
export type StatusFilter = HistoryStatus | 'all';

/** Saring berdasarkan metode bayar dan status ('all' = semua). */
export function filterByMethodStatus(entries: HistoryEntry[], method: PaymentFilter, status: StatusFilter): HistoryEntry[] {
  return entries.filter((e) => (method === 'all' || e.paymentMethod === method) && (status === 'all' || e.status === status));
}

export interface HistorySummary {
  /** Semua nota (termasuk dibatalkan). */
  count: number;
  /** Omzet = nota selesai + belum terkirim (tanpa yang dibatalkan). */
  amount: number;
  /** Omzet dibagi jumlah nota yang tidak dibatalkan (0 kalau belum ada). */
  average: number;
  byStatus: Record<HistoryStatus, { count: number; amount: number }>;
}

/** Ringkasan jumlah nota dan nominal per status untuk kartu di atas tabel riwayat. */
export function summarizeHistory(entries: HistoryEntry[]): HistorySummary {
  const byStatus: HistorySummary['byStatus'] = {
    Done: { count: 0, amount: 0 },
    Voided: { count: 0, amount: 0 },
    Pending: { count: 0, amount: 0 },
  };
  for (const e of entries) {
    byStatus[e.status].count += 1;
    byStatus[e.status].amount += Math.round(e.total);
  }
  const amount = byStatus.Done.amount + byStatus.Pending.amount;
  const paidCount = byStatus.Done.count + byStatus.Pending.count;
  return {
    count: entries.length,
    amount,
    average: paidCount ? Math.round(amount / paidCount) : 0,
    byStatus,
  };
}

export function historySubtotal(entry: HistoryEntry): number {
  return entry.items.reduce((sum, it) => sum + it.price * it.quantity, 0);
}

/** Ubah item nota ke CartItem supaya bisa dicetak ulang lewat ReceiptModal (harga = harga saat transaksi). */
export function historyToCart(entry: HistoryEntry, treatments: Treatment[] = []): CartItem[] {
  return entry.items.map((it) => {
    const base = treatments.find((t) => t.id === it.serviceId);
    const treatment: Treatment = base
      ? { ...base, nama_layanan: it.name, harga_jual: it.price }
      : { id: it.serviceId, nama_layanan: it.name, kategori: '-', harga_jual: it.price };
    return { treatment, quantity: it.quantity, barberId: it.barberId };
  });
}

const STATUS_CSV_LABEL: Record<HistoryStatus, string> = {
  Done: 'Selesai',
  Voided: 'Dibatalkan',
  Pending: 'Belum terkirim',
};

/**
 * CSV riwayat nota (satu baris per nota) untuk tutup buku Owner.
 * barberName dipakai untuk kolom layanan: "Potong Rambut x2 (Andi)".
 */
export function buildTransactionCsv(entries: HistoryEntry[], barberName: (id: string | null) => string): string {
  const header = ['Waktu', 'No. Nota', 'Pelanggan', 'Layanan (Kapster)', 'Metode', 'Subtotal (Rp)', 'Diskon (Rp)', 'Total (Rp)', 'Status', 'Kasir', 'Alasan Batal'];
  return buildCsv(header, entries.map((e) => [
    csvDateTime(e.createdAt),
    receiptNumber(e.id),
    e.customerName,
    e.items.map((it) => `${it.name}${it.quantity > 1 ? ` x${it.quantity}` : ''}${it.barberId ? ` (${barberName(it.barberId)})` : ''}`).join(', '),
    PAYMENT_METHOD_LABEL[e.paymentMethod] || e.paymentMethod,
    Math.round(historySubtotal(e)),
    Math.round(e.discountAmount),
    Math.round(e.total),
    STATUS_CSV_LABEL[e.status],
    e.operatorName || '',
    e.status === 'Voided' ? e.voidReason || '' : '',
  ]));
}
