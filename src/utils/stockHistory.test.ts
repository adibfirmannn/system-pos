import { describe, it, expect } from 'vitest';
import { buildStockCsv, formatStockChange, summarizeStockMovements, StockMovementRow } from './stockHistory';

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

  it('CSV: perubahan bertanda, jenis dalam bahasa Indonesia, nomor nota', () => {
    const lines = buildStockCsv([
      { ...row(-2, 'Sale'), service_id: 'p1', transaction_id: 'abcdef12-0000-0000-0000-000000000000' },
      { ...row(10, 'Restock'), service_id: 'p1', note: 'dari supplier' },
    ], () => 'Pomade').split('\n');
    expect(lines[0]).toBe('Waktu,Produk,Jenis,Perubahan,Keterangan,No. Nota');
    expect(lines[1]).toBe('2026-12-28 10:00,Pomade,Terjual,-2,,ABCDEF12');
    expect(lines[2]).toBe('2026-12-28 10:00,Pomade,Barang masuk,10,dari supplier,');
  });
});
