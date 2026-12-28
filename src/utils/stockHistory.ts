export type StockReason = 'Sale' | 'Void' | 'Restock' | 'Adjustment';

export interface StockMovementRow {
  id: string;
  change: number;
  reason: StockReason;
  note: string | null;
  transaction_id: string | null;
  created_at: string;
}

export const STOCK_REASON_LABEL: Record<StockReason, string> = {
  Sale: 'Terjual',
  Void: 'Nota dibatalkan',
  Restock: 'Barang masuk',
  Adjustment: 'Koreksi stok',
};

/** Perubahan stok dengan tanda: "+5", "-2". */
export function formatStockChange(change: number): string {
  return change > 0 ? `+${change}` : String(change);
}

/** Total barang masuk dan keluar dari daftar pergerakan. */
export function summarizeStockMovements(rows: StockMovementRow[]): { masuk: number; keluar: number } {
  return rows.reduce(
    (acc, r) => (r.change > 0 ? { ...acc, masuk: acc.masuk + r.change } : { ...acc, keluar: acc.keluar - r.change }),
    { masuk: 0, keluar: 0 },
  );
}
