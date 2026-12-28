import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { batchCoalesceMutations, buildCashShiftClose, buildCashShiftRow } from './syncEngine';

const SHIFT = '11111111-1111-4111-8111-111111111111';

describe('payload shift untuk replay antrean (syncEngine dan sw.js)', () => {
  it('buka shift: kolom cash_shifts, uang dibulatkan, status Open', () => {
    const row = buildCashShiftRow({
      id: SHIFT, cashier_id: 'u1', operator_name: 'Kasir', starting_cash: 100000.4,
      expected_cash: 100000.4, start_time: '2026-12-28T08:00:00.000Z', extra: 'x'
    });
    expect(row).toEqual({
      id: SHIFT, cashier_id: 'u1', operator_name: 'Kasir', starting_cash: 100000,
      expected_cash: 100000, status: 'Open', start_time: '2026-12-28T08:00:00.000Z'
    });
  });

  it('tutup shift: hanya kolom penutupan, status Closed', () => {
    expect(buildCashShiftClose({
      id: SHIFT, actual_cash: 160000, expected_cash: 160000, end_time: '2026-12-28T10:00:00.000Z', status: 'Open'
    })).toEqual({ actual_cash: 160000, expected_cash: 160000, status: 'Closed', end_time: '2026-12-28T10:00:00.000Z' });
  });
});

describe('urutan replay shift', () => {
  it('buka shift, lalu nota, tutup shift paling akhir', () => {
    const t = (type: string, at: string, id = SHIFT) => ({ type, payload: { id }, created_at: at });
    const sorted = batchCoalesceMutations([
      t('CLOSE_CASH_SHIFT', '2026-12-28T10:00:00Z'),
      t('CREATE_TRANSACTION', '2026-12-28T09:00:00Z', 'tx-1'),
      t('CREATE_CASH_SHIFT', '2026-12-28T08:00:00Z')
    ]);
    expect(sorted.map((m: { type: string }) => m.type)).toEqual(['CREATE_CASH_SHIFT', 'CREATE_TRANSACTION', 'CLOSE_CASH_SHIFT']);
  });
});
