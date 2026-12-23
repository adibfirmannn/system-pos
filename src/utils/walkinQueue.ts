// Helper murni papan antrean walk-in dan status kursi (G-02).
// Satu kursi = satu kapster. "Sedang Cukur" diturunkan dari antrean berstatus
// Serving, "Istirahat" dari barbers.is_on_break.

import type { Barber, WalkinQueueEntry } from '../types';

export type ChairStatus = 'available' | 'serving' | 'break';

export interface ChairState {
  barber: Barber;
  status: ChairStatus;
  serving: WalkinQueueEntry | null;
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

export function chairStates(barbers: Barber[], rows: WalkinQueueEntry[]): ChairState[] {
  return barbers.map((barber) => {
    const serving = rows.find((r) => r.status === 'Serving' && r.barber_id === barber.id) ?? null;
    const status: ChairStatus = serving ? 'serving' : barber.is_on_break ? 'break' : 'available';
    return { barber, status, serving };
  });
}

export function waitMinutes(entry: WalkinQueueEntry, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - ts(entry.created_at)) / 60000));
}

export function formatQueueNo(no: number): string {
  return `A${String(no).padStart(3, '0')}`;
}
