// Helper murni papan antrean walk-in dan status kursi (G-02).
// Satu kursi = satu kapster. "Sedang Cukur" diturunkan dari antrean berstatus
// Serving atau booking In Progress, "Istirahat" dari barbers.is_on_break.

import type { Appointment, Barber, WalkinQueueEntry } from '../types';
import { jakartaYmd } from './commissionReport';

/** Booking yang telat sampai sekian menit masih dianggap akan datang. */
export const BOOKING_LATE_GRACE_MIN = 15;
/** Kartu kursi diberi tanda kalau booking tinggal sekian menit. */
export const BOOKING_SOON_MIN = 30;
/** Tombol "Pelanggan Datang" muncul mulai sekian menit sebelum jam booking. */
export const BOOKING_CHECKIN_WINDOW_MIN = 60;
/** Durasi anggapan kalau tamu walk-in belum memilih layanan. */
export const DEFAULT_WALKIN_DURATION_MIN = 30;

export type ChairStatus = 'available' | 'serving' | 'break';

export interface ChairState {
  barber: Barber;
  status: ChairStatus;
  /** Tamu walk-in yang sedang dicukur. */
  serving: WalkinQueueEntry | null;
  /** Pelanggan booking yang sedang dicukur (status In Progress). */
  booking: Appointment | null;
  /** Booking Scheduled berikutnya hari ini. */
  nextBooking: Appointment | null;
}

const ts = (value?: string | null) => (value ? new Date(value).getTime() : 0);

/**
 * Gabungkan data server dengan perubahan lokal yang belum tentu sudah tersinkron.
 * Per id dipilih versi dengan updated_at paling baru, jadi perubahan offline
 * tetap tampil sampai server punya versi yang sama atau lebih baru.
 */
export function mergeQueueRows(
  serverRows: WalkinQueueEntry[],
  localRows: WalkinQueueEntry[],
): WalkinQueueEntry[] {
  const byId = new Map<string, WalkinQueueEntry>();
  for (const row of serverRows) byId.set(row.id, row);
  for (const row of localRows) {
    const server = byId.get(row.id);
    if (!server || ts(row.updated_at) > ts(server.updated_at)) byId.set(row.id, row);
  }
  return [...byId.values()].sort((a, b) => a.queue_no - b.queue_no);
}

/** Baris lokal yang masih lebih baru dari server; sisanya boleh dibuang. */
export function pruneLocalRows(
  serverRows: WalkinQueueEntry[],
  localRows: WalkinQueueEntry[],
): WalkinQueueEntry[] {
  const server = new Map(serverRows.map((r) => [r.id, r]));
  return localRows.filter((row) => {
    const s = server.get(row.id);
    return !s || ts(row.updated_at) > ts(s.updated_at);
  });
}

export function nextQueueNo(rows: WalkinQueueEntry[], queueDate: string): number {
  return rows
    .filter((r) => r.queue_date === queueDate)
    .reduce((max, r) => Math.max(max, r.queue_no), 0) + 1;
}

export function waitingRows(rows: WalkinQueueEntry[]): WalkinQueueEntry[] {
  return rows
    .filter((r) => r.status === 'Waiting')
    .sort((a, b) => a.queue_no - b.queue_no);
}

/** Tamu berikutnya untuk kapster ini: yang memilih dia, atau "siapa saja". */
export function pickNextForBarber(
  rows: WalkinQueueEntry[],
  barberId: string,
): WalkinQueueEntry | null {
  return (
    waitingRows(rows).find(
      (r) => r.preferred_barber_id === null || r.preferred_barber_id === barberId,
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Booking (janji temu) di papan antrean
// ---------------------------------------------------------------------------

/**
 * "14:00" + tanggal booking (Asia/Jakarta) -> "2026-12-28T14:00:00+07:00".
 * Tanpa `ymd`, tanggalnya hari ini.
 */
export function appointmentTsFromSlot(slot: string, now: Date = new Date(), ymd: string = jakartaYmd(now)): string {
  return `${ymd}T${slot}:00+07:00`;
}

/** Tanggal booking (YYYY-MM-DD, Asia/Jakarta); null kalau appointment_ts kosong/tidak valid. */
export function bookingDateKey(a: Appointment): string | null {
  if (!a.appointment_ts) return null;
  const ms = Date.parse(a.appointment_ts);
  return Number.isNaN(ms) ? null : jakartaYmd(new Date(ms));
}

/** Label tanggal di halaman Booking: "Hari ini, 29 Des 2026", "Besok, ...", "Kemarin, ...", atau "Kam, 31 Des 2026". */
export function bookingDateLabel(ymd: string, today: string): string {
  const date = new Date(`${ymd}T12:00:00+07:00`);
  const full = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const diff = Math.round((Date.parse(`${ymd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (diff === 0) return `Hari ini, ${full}`;
  if (diff === 1) return `Besok, ${full}`;
  if (diff === -1) return `Kemarin, ${full}`;
  const weekday = date.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'Asia/Jakarta' });
  return `${weekday}, ${full}`;
}

function bookingStartMs(a: Appointment): number | null {
  if (!a.appointment_ts) return null;
  const ms = Date.parse(a.appointment_ts);
  return Number.isNaN(ms) ? null : ms;
}

function isTodayFor(a: Appointment, barberId: string, now: Date): boolean {
  const start = bookingStartMs(a);
  return a.barber_id === barberId && start !== null && jakartaYmd(new Date(start)) === jakartaYmd(now);
}

/** Menit sampai jam booking (negatif = sudah lewat). */
export function minutesUntilBooking(a: Appointment, now: Date = new Date()): number {
  const start = bookingStartMs(a);
  return start === null ? 0 : Math.round((start - now.getTime()) / 60000);
}

export function nextBookingForBarber(
  appointments: Appointment[],
  barberId: string,
  now: Date = new Date(),
): Appointment | null {
  const earliest = now.getTime() - BOOKING_LATE_GRACE_MIN * 60000;
  return (
    appointments
      .filter((a) => (a.status ?? 'Scheduled') === 'Scheduled' && isTodayFor(a, barberId, now))
      .filter((a) => (bookingStartMs(a) as number) >= earliest)
      .sort((a, b) => (bookingStartMs(a) as number) - (bookingStartMs(b) as number))[0] ?? null
  );
}

export function activeBookingForBarber(
  appointments: Appointment[],
  barberId: string,
  now: Date = new Date(),
): Appointment | null {
  return appointments.find((a) => a.status === 'In Progress' && isTodayFor(a, barberId, now)) ?? null;
}

/** True kalau layanan walk-in berdurasi `durationMin` mulai sekarang belum selesai saat jam booking. */
export function bookingBlocksWalkin(
  booking: Appointment | null,
  durationMin: number,
  now: Date = new Date(),
): boolean {
  if (!booking) return false;
  const start = bookingStartMs(booking);
  return start !== null && now.getTime() + durationMin * 60000 > start;
}

export function chairStates(
  barbers: Barber[],
  rows: WalkinQueueEntry[],
  appointments: Appointment[] = [],
  now: Date = new Date(),
): ChairState[] {
  return barbers.map((barber) => {
    const serving = rows.find((r) => r.status === 'Serving' && r.barber_id === barber.id) ?? null;
    const booking = serving ? null : activeBookingForBarber(appointments, barber.id, now);
    const nextBooking = nextBookingForBarber(appointments, barber.id, now);
    const status: ChairStatus = serving || booking ? 'serving' : barber.is_on_break ? 'break' : 'available';
    return { barber, status, serving, booking, nextBooking };
  });
}

export function waitMinutes(entry: WalkinQueueEntry, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - ts(entry.created_at)) / 60000));
}

export function formatQueueNo(no: number): string {
  return `A${String(no).padStart(3, '0')}`;
}
