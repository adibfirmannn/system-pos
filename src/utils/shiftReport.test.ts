import { describe, expect, it } from 'vitest';
import { buildShiftCsv, buildShiftReport, ShiftRow, summarizeShiftReport } from './shiftReport';

const shifts: ShiftRow[] = [
  { id: 'closed', operator_name: 'Sari', start_time: '2026-12-28T01:00:00Z', end_time: '2026-12-28T10:00:00Z', starting_cash: '100000.00', expected_cash: '215000.00', actual_cash: '210000.00', status: 'Closed' },
  { id: 'open', operator_name: null, start_time: '2026-12-29T01:00:00Z', end_time: null, starting_cash: 50000, expected_cash: 50000, actual_cash: null, status: 'Open' },
];

const transactions = [
  { shift_id: 'closed', payment_method: 'Cash', total_amount: '120000' },
  { shift_id: 'closed', payment_method: 'QRIS', total_amount: 80000 },
  { shift_id: 'open', payment_method: 'Cash', total_amount: 40000 },
  { shift_id: 'lain', payment_method: 'Cash', total_amount: 999 },
];

const movements = [
  { shift_id: 'closed', tipe: 'Tip', metode: 'Tunai', amount: 15000 },
  { shift_id: 'closed', tipe: 'Tip', metode: 'QRIS', amount: 5000 },
  { shift_id: 'closed', tipe: 'Kas Keluar', metode: 'Tunai', amount: 20000 },
  { shift_id: 'open', tipe: 'Kas Keluar', metode: 'Tunai', amount: 10000 },
];

describe('buildShiftReport', () => {
  const report = buildShiftReport(shifts, transactions, movements);

  it('mengelompokkan penjualan, tip, dan kas keluar per shift, terbaru dulu', () => {
    expect(report.map((e) => e.id)).toEqual(['open', 'closed']);
    const closed = report[1];
    expect(closed).toMatchObject({ txCount: 2, cashSales: 120000, nonCashSales: 80000, tipCash: 15000, tipNonCash: 5000, expenses: 20000 });
  });

  it('shift tutup memakai kas seharusnya yang tersimpan, selisih = dihitung − seharusnya', () => {
    expect(report[1]).toMatchObject({ isOpen: false, expectedCash: 215000, actualCash: 210000, variance: -5000 });
  });

  it('shift buka menghitung kas seharusnya, tanpa selisih', () => {
    expect(report[0]).toMatchObject({ isOpen: true, operatorName: '', expectedCash: 80000, actualCash: null, variance: null });
  });

  it('ringkasan hanya menghitung selisih shift yang sudah tutup', () => {
    expect(summarizeShiftReport(report)).toEqual({
      shiftCount: 2, openCount: 1, cashSales: 160000, nonCashSales: 80000,
      totalVariance: -5000, shortCount: 1, shortTotal: -5000, overCount: 0,
    });
  });

  it('CSV satu baris per shift, kolom kosong untuk shift yang masih buka', () => {
    const lines = buildShiftCsv(report).split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2026-12-29 08:00,,,Masih buka,50000,1,40000,0,0,0,10000,80000,,');
    expect(lines[2]).toBe('2026-12-28 08:00,2026-12-28 17:00,Sari,Tutup,100000,2,120000,80000,15000,5000,20000,215000,210000,-5000');
  });
});
