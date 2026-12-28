import { describe, it, expect } from 'vitest';
import { formatStockChange, summarizeStockMovements, StockMovementRow } from './stockHistory';

const row = (change: number, reason: StockMovementRow['reason']): StockMovementRow => ({
  id: String(Math.random()), change, reason, note: null, transaction_id: null, created_at: '2026-12-28T03:00:00Z',
});

describe('riwayat stok', () => {
  it('format perubahan dengan tanda', () => {
    expect(formatStockChange(5)).toBe('+5');
    expect(formatStockChange(-2)).toBe('-2');
  });

  it('total masuk dan keluar', () => {
    expect(summarizeStockMovements([row(10, 'Restock'), row(-2, 'Sale'), row(2, 'Void'), row(-3, 'Adjustment')]))
      .toEqual({ masuk: 12, keluar: 5 });
    expect(summarizeStockMovements([])).toEqual({ masuk: 0, keluar: 0 });
  });
});
