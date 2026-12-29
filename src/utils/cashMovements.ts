// Tip kapster dan kas keluar (petty cash) per shift — fungsi murni.
// Data online (tabel cash_movements) digabung dengan antrean offline (metadata
// CREATE_CASH_MOVEMENT), sama seperti selector dashboard lain.

import { isInRange, receiptNumber } from './transactionHistory';
import { buildCsv, csvDateTime } from './csvExport';

export type CashMovementType = 'Tip' | 'Kas Keluar';
export type CashMovementMethod = 'Tunai' | 'QRIS' | 'Transfer';

export interface CashMovement {
  id: string;
  shift_id: string;
  tipe: CashMovementType;
  amount: number;
  metode: CashMovementMethod;
  barber_id: string | null;
  keterangan: string | null;
  created_at: string;
  /** Nota asal tip (tip saat checkout) */
  transaction_id?: string | null;
  /** Kasir shift saat dicatat */
  operator_name?: string | null;
  /** true = masih di antrean offline, belum sampai server */
  isPending?: boolean;
}

export interface CashMovementQueueItem {
  id: string;
  type: string;
  created_at?: string;
  metadata?: {
    shift_id?: string | null;
    tipe?: string | null;
    amount?: number;
    metode?: string | null;
    barber_id?: string | null;
    keterangan?: string | null;
    transaction_id?: string | null;
    operator_name?: string | null;
    created_at?: string | null;
  };
}

export interface CashMovementSummary {
  tipCash: number;
  /** Tip lewat QRIS/Transfer: hak kapster, tapi uangnya tidak di laci */
  tipNonCash: number;
  expenses: number;
  /** Pengaruh ke laci: tip tunai masuk, kas keluar keluar */
  drawerDelta: number;
  tipsByBarber: Record<string, number>;
}

export function normalizeTipMethod(metode: string | null | undefined): CashMovementMethod {
  return metode === 'QRIS' || metode === 'Transfer' ? metode : 'Tunai';
}

/** Metode tip saat checkout mengikuti cara bayar nota. */
export function tipMethodFromPayment(paymentMethod: string): CashMovementMethod {
  if (paymentMethod === 'QRIS') return 'QRIS';
  if (paymentMethod === 'Bank Transfer') return 'Transfer';
  return 'Tunai';
}

/**
 * Kapster yang bisa menerima tip di checkout: kapster di keranjang (urutan pertama muncul, tanpa dobel).
 * Keranjang tanpa kapster (mis. hanya produk) -> semua kapster aktif.
 */
export function tipBarberCandidates<T extends { id: string }>(cartBarberIds: Array<string | null | undefined>, activeBarbers: T[]): T[] {
  const ids = Array.from(new Set(cartBarberIds.filter((id): id is string => Boolean(id))));
  const fromCart = ids.map((id) => activeBarbers.find((b) => b.id === id)).filter((b): b is T => Boolean(b));
  return fromCart.length > 0 ? fromCart : activeBarbers;
}

/** Jumlah tip dari isian kasir (kosong/tidak valid = 0). */
export function parseTipAmount(input: string): number {
  const value = Math.round(Number(input));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Catatan CREATE_CASH_MOVEMENT di antrean offline sebagai CashMovement (isPending). */
function fromQueueItem(item: CashMovementQueueItem): CashMovement | null {
  const meta = item.metadata;
  if (item.type !== 'CREATE_CASH_MOVEMENT' || !meta || !meta.shift_id) return null;
  const isTip = meta.tipe === 'Tip';
  return {
    id: item.id,
    shift_id: meta.shift_id,
    tipe: isTip ? 'Tip' : 'Kas Keluar',
    amount: Math.round(Number(meta.amount) || 0),
    metode: isTip ? normalizeTipMethod(meta.metode) : 'Tunai',
    barber_id: isTip ? meta.barber_id || null : null,
    keterangan: meta.keterangan || null,
    transaction_id: meta.transaction_id || null,
    operator_name: meta.operator_name || null,
    created_at: meta.created_at || item.created_at || new Date(0).toISOString(),
    isPending: true,
  };
}

/** Gabung data server + antrean offline untuk satu shift. Kunci antrean CREATE_* = id data, jadi dedupe per id. */
export function mergeShiftCashMovements(
  online: CashMovement[] | undefined,
  queue: CashMovementQueueItem[] | undefined,
  shiftId: string | undefined,
): CashMovement[] {
  if (!shiftId) return [];
  const rows = (online ?? []).filter((m) => m.shift_id === shiftId);
  const seen = new Set(rows.map((m) => m.id));

  for (const item of queue ?? []) {
    const pending = fromQueueItem(item);
    if (!pending || pending.shift_id !== shiftId || seen.has(pending.id)) continue;
    rows.push(pending);
    seen.add(pending.id);
  }

  return rows.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

/**
 * Riwayat tip & kas keluar per rentang tanggal (Asia/Jakarta, inklusif): data server
 * (sudah difilter tanggal oleh query) + antrean offline di rentang itu. Terbaru dulu.
 */
export function mergeRangeCashMovements(
  online: CashMovement[] | undefined,
  queue: CashMovementQueueItem[] | undefined,
  from: string,
  to: string,
): CashMovement[] {
  const rows = [...(online ?? [])];
  const seen = new Set(rows.map((m) => m.id));

  for (const item of queue ?? []) {
    // Tanpa tanggal tidak bisa ditaruh di rentang mana pun
    if (!item.metadata?.created_at && !item.created_at) continue;
    const pending = fromQueueItem(item);
    if (!pending || seen.has(pending.id) || !isInRange(pending.created_at, from, to)) continue;
    rows.push(pending);
    seen.add(pending.id);
  }

  return rows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function summarizeCashMovements(movements: CashMovement[]): CashMovementSummary {
  const summary: CashMovementSummary = { tipCash: 0, tipNonCash: 0, expenses: 0, drawerDelta: 0, tipsByBarber: {} };
  for (const m of movements) {
    const amount = Math.round(Number(m.amount) || 0);
    if (m.tipe === 'Tip') {
      if (m.metode === 'Tunai') summary.tipCash += amount;
      else summary.tipNonCash += amount;
      if (m.barber_id) summary.tipsByBarber[m.barber_id] = (summary.tipsByBarber[m.barber_id] || 0) + amount;
    } else {
      summary.expenses += amount;
    }
  }
  summary.drawerDelta = summary.tipCash - summary.expenses;
  return summary;
}

/** Validasi form sebelum disimpan. Pesan error untuk kasir, null = valid. */
export function validateCashMovementInput(input: {
  tipe: CashMovementType;
  amount: number;
  barber_id?: string | null;
  keterangan?: string | null;
}): string | null {
  if (!Number.isFinite(input.amount) || Math.round(input.amount) <= 0) return 'Jumlah harus lebih dari 0.';
  if (input.tipe === 'Tip' && !input.barber_id) return 'Pilih kapster penerima tip.';
  if (input.tipe === 'Kas Keluar' && !String(input.keterangan || '').trim()) return 'Isi keterangan kas keluar.';
  return null;
}

/** CSV riwayat tip & kas keluar. Kas keluar ditulis negatif supaya kolom Jumlah bisa langsung dijumlah. */
export function buildCashMovementCsv(movements: CashMovement[], barberName: (id: string | null) => string): string {
  const header = ['Waktu', 'Jenis', 'Kapster', 'Metode', 'Keterangan', 'Kasir', 'No. Nota', 'Jumlah (Rp)', 'Status'];
  return buildCsv(header, movements.map((m) => {
    const amount = Math.round(Number(m.amount) || 0);
    return [
      csvDateTime(m.created_at),
      m.tipe,
      m.tipe === 'Tip' ? barberName(m.barber_id) : '',
      m.metode,
      m.keterangan || '',
      m.operator_name || '',
      m.transaction_id ? receiptNumber(m.transaction_id) : '',
      m.tipe === 'Tip' ? amount : -amount,
      m.isPending ? 'Belum terkirim' : 'Terkirim',
    ];
  }));
}
