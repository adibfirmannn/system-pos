import { describe, it, expect } from 'vitest';
import { selectShiftSummary } from './dashboardSelectors';

const shift = { id: 'shift-1', starting_cash: 100000, status: 'Open', operator_name: 'Budi', start_time: new Date().toISOString() };

describe('selectShiftSummary — kas ekspektasi per shift', () => {
  it('modal awal + tunai online milik shift ini saja', () => {
    const online = [
      { id: 'a', total_amount: 50000, payment_method: 'Cash' as const, shift_id: 'shift-1' },
      { id: 'b', total_amount: 70000, payment_method: 'QRIS' as const, shift_id: 'shift-1' },
      { id: 'c', total_amount: 90000, payment_method: 'Cash' as const, shift_id: 'shift-lain' },
      { id: 'd', total_amount: 30000, payment_method: 'Cash' as const, shift_id: null },
    ];
    expect(selectShiftSummary(shift, online).expectedCash).toBe(150000);
  });

  it('ikut menghitung transaksi tunai di antrean offline milik shift ini', () => {
    const queue = [
      { id: 'q1', type: 'CREATE_TRANSACTION', metadata: { total_amount: 40000, payment_method: 'Cash', shift_id: 'shift-1' } },
      { id: 'q2', type: 'CREATE_TRANSACTION', metadata: { total_amount: 25000, payment_method: 'Bank Transfer', shift_id: 'shift-1' } },
      { id: 'q3', type: 'CREATE_TRANSACTION', metadata: { total_amount: 60000, payment_method: 'Cash', shift_id: 'shift-lain' } },
      { id: 'q4', type: 'CREATE_CASH_SHIFT', metadata: { starting_cash: 999 } },
    ];
    expect(selectShiftSummary(shift, [], queue).expectedCash).toBe(140000);
  });

  it('tidak menghitung ganda transaksi yang sudah ada di online dan masih di antrean', () => {
    const online = [{ id: 'x', total_amount: 50000, payment_method: 'Cash' as const, shift_id: 'shift-1' }];
    const queue = [{ id: 'x', type: 'CREATE_TRANSACTION', metadata: { total_amount: 50000, payment_method: 'Cash', shift_id: 'shift-1' } }];
    expect(selectShiftSummary(shift, online, queue).expectedCash).toBe(150000);
  });

  it('tanpa shift aktif mengembalikan nol', () => {
    expect(selectShiftSummary(null, []).expectedCash).toBe(0);
  });
});
