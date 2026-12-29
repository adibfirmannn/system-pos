import { describe, it, expect } from 'vitest';
import { mergeShiftCashMovements, mergeRangeCashMovements, summarizeCashMovements, validateCashMovementInput, tipBarberCandidates, tipMethodFromPayment, parseTipAmount, type CashMovement } from './cashMovements';
import { buildCashMovementRow, batchCoalesceMutations } from './syncEngine';
import { selectShiftSummary } from './dashboardSelectors';

const tip = (id: string, amount: number, extra: Partial<CashMovement> = {}): CashMovement => ({
  id, shift_id: 'shift-1', tipe: 'Tip', amount, metode: 'Tunai', barber_id: 'barber-a', keterangan: null,
  created_at: '2026-12-29T03:00:00.000Z', ...extra,
});
const expense = (id: string, amount: number, extra: Partial<CashMovement> = {}): CashMovement => ({
  id, shift_id: 'shift-1', tipe: 'Kas Keluar', amount, metode: 'Tunai', barber_id: null, keterangan: 'Beli galon',
  created_at: '2026-12-29T04:00:00.000Z', ...extra,
});

describe('mergeShiftCashMovements', () => {
  it('gabung data server dan antrean offline milik shift ini, tanpa dobel', () => {
    const online = [tip('t1', 10000), expense('e1', 20000, { shift_id: 'shift-lain' })];
    const queue = [
      { id: 't1', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 'shift-1', tipe: 'Tip', amount: 10000, barber_id: 'barber-a' } },
      { id: 'e2', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 'shift-1', tipe: 'Kas Keluar', amount: 15000, keterangan: 'Sabun', created_at: '2026-12-29T05:00:00.000Z' } },
      { id: 'x', type: 'CREATE_TRANSACTION', metadata: {} },
    ];
    const merged = mergeShiftCashMovements(online, queue, 'shift-1');
    expect(merged.map((m) => m.id)).toEqual(['t1', 'e2']);
    expect(merged[1]).toMatchObject({ tipe: 'Kas Keluar', amount: 15000, isPending: true });
  });

  it('tanpa shift mengembalikan kosong', () => {
    expect(mergeShiftCashMovements([tip('t1', 1000)], [], undefined)).toEqual([]);
  });
});

describe('summarizeCashMovements', () => {
  it('tip tunai menambah laci, tip QRIS tidak, kas keluar mengurangi', () => {
    const s = summarizeCashMovements([
      tip('t1', 10000),
      tip('t2', 5000, { metode: 'QRIS', barber_id: 'barber-b' }),
      tip('t3', 2000),
      expense('e1', 12000),
    ]);
    expect(s).toMatchObject({ tipCash: 12000, tipNonCash: 5000, expenses: 12000, drawerDelta: 0 });
    expect(s.tipsByBarber).toEqual({ 'barber-a': 12000, 'barber-b': 5000 });
  });
});

describe('validateCashMovementInput', () => {
  it('tolak jumlah nol, tip tanpa kapster, kas keluar tanpa keterangan', () => {
    expect(validateCashMovementInput({ tipe: 'Tip', amount: 0, barber_id: 'b' })).toMatch(/lebih dari 0/);
    expect(validateCashMovementInput({ tipe: 'Tip', amount: 5000 })).toMatch(/kapster/);
    expect(validateCashMovementInput({ tipe: 'Kas Keluar', amount: 5000, keterangan: '  ' })).toMatch(/keterangan/);
    expect(validateCashMovementInput({ tipe: 'Kas Keluar', amount: 5000, keterangan: 'Galon' })).toBeNull();
  });
});

describe('buildCashMovementRow', () => {
  it('kas keluar selalu tunai tanpa kapster, tip membawa kapster dan metode', () => {
    expect(buildCashMovementRow({ id: 'e', shift_id: 's', tipe: 'Kas Keluar', amount: 1500.4, metode: 'QRIS', barber_id: 'b', keterangan: ' Galon ' }))
      .toMatchObject({ tipe: 'Kas Keluar', amount: 1500, metode: 'Tunai', barber_id: null, keterangan: 'Galon' });
    expect(buildCashMovementRow({ id: 't', shift_id: 's', tipe: 'Tip', amount: 5000, metode: 'QRIS', barber_id: 'b' }))
      .toMatchObject({ tipe: 'Tip', metode: 'QRIS', barber_id: 'b', keterangan: null, transaction_id: null });
  });
});

describe('urutan replay', () => {
  it('buka shift dulu, lalu tip/kas keluar, tutup shift terakhir', () => {
    const sorted = batchCoalesceMutations([
      { type: 'CLOSE_CASH_SHIFT', payload: { id: 's' }, created_at: '2026-12-29T01:00:00Z' },
      { type: 'CREATE_CASH_MOVEMENT', payload: { id: 'm', shift_id: 's' }, created_at: '2026-12-29T02:00:00Z' },
      { type: 'CREATE_CASH_SHIFT', payload: { id: 's' }, created_at: '2026-12-29T03:00:00Z' },
    ]);
    expect(sorted.map((m: { type: string }) => m.type)).toEqual(['CREATE_CASH_SHIFT', 'CREATE_CASH_MOVEMENT', 'CLOSE_CASH_SHIFT']);
  });
});

describe('selectShiftSummary dengan tip dan kas keluar', () => {
  it('kas seharusnya = modal + penjualan tunai + tip tunai - kas keluar', () => {
    const shift = { id: 'shift-1', starting_cash: 100000, status: 'Open' };
    const online = [{ id: 'a', total_amount: 60000, payment_method: 'Cash' as const, shift_id: 'shift-1' }];
    const summary = selectShiftSummary(shift, online, [], [
      tip('t1', 10000),
      tip('t2', 5000, { metode: 'QRIS' }),
      expense('e1', 20000),
      expense('e2', 99999, { shift_id: 'shift-lain' }),
    ]);
    expect(summary).toMatchObject({ cashSales: 60000, tipCash: 10000, expenses: 20000, expectedCash: 150000 });
  });
});

describe('tip saat checkout', () => {
  const barbers = [{ id: 'a', nama: 'Adib' }, { id: 'b', nama: 'Bima' }, { id: 'c', nama: 'Candra' }];

  it('kapster tip diambil dari keranjang tanpa dobel; keranjang tanpa kapster -> semua kapster', () => {
    expect(tipBarberCandidates(['b', 'b', null], barbers).map((x) => x.id)).toEqual(['b']);
    expect(tipBarberCandidates(['c', 'a', 'c'], barbers).map((x) => x.id)).toEqual(['c', 'a']);
    expect(tipBarberCandidates([null], barbers)).toHaveLength(3);
  });

  it('metode tip mengikuti cara bayar nota', () => {
    expect(tipMethodFromPayment('Cash')).toBe('Tunai');
    expect(tipMethodFromPayment('QRIS')).toBe('QRIS');
    expect(tipMethodFromPayment('Bank Transfer')).toBe('Transfer');
  });

  it('isian tip kosong/negatif/tidak valid = 0, dibulatkan', () => {
    expect(parseTipAmount('')).toBe(0);
    expect(parseTipAmount('-5000')).toBe(0);
    expect(parseTipAmount('abc')).toBe(0);
    expect(parseTipAmount('10000.4')).toBe(10000);
  });

  it('tip Transfer tidak masuk laci dan payload membawa nota asal', () => {
    expect(summarizeCashMovements([tip('t', 5000, { metode: 'Transfer' })])).toMatchObject({ tipCash: 0, tipNonCash: 5000, drawerDelta: 0 });
    expect(buildCashMovementRow({ id: 't', shift_id: 's', tipe: 'Tip', amount: 5000, metode: 'Transfer', barber_id: 'a', transaction_id: 'tx-1' }))
      .toMatchObject({ metode: 'Transfer', transaction_id: 'tx-1' });
  });

  it('urutan replay: nota dulu, baru tip yang merujuk nota', () => {
    const sorted = batchCoalesceMutations([
      { type: 'CREATE_CASH_MOVEMENT', payload: { id: 'm', shift_id: 's', transaction_id: 'tx' }, created_at: '2026-12-29T01:00:00Z' },
      { type: 'CREATE_TRANSACTION', payload: { id: 'tx', shift_id: 's', cart: [] }, created_at: '2026-12-29T02:00:00Z' },
    ]);
    expect(sorted.map((m: { type: string }) => m.type)).toEqual(['CREATE_TRANSACTION', 'CREATE_CASH_MOVEMENT']);
  });
});

describe('mergeRangeCashMovements', () => {
  it('ambil data server dan antrean offline di rentang tanggal Jakarta, terbaru dulu, tanpa dobel', () => {
    const online = [
      tip('t1', 10000, { created_at: '2026-12-28T17:30:00.000Z' }), // 29 Des 00.30 WIB
      expense('e1', 20000, { created_at: '2026-12-29T04:00:00.000Z' }),
    ];
    const queue = [
      { id: 't1', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 'shift-1', tipe: 'Tip', amount: 10000, barber_id: 'barber-a', created_at: '2026-12-28T17:30:00.000Z' } },
      { id: 't2', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 'shift-2', tipe: 'Tip', amount: 5000, metode: 'QRIS', barber_id: 'barber-b', created_at: '2026-12-29T06:00:00.000Z' } },
      { id: 'lama', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 'shift-0', tipe: 'Kas Keluar', amount: 7000, keterangan: 'Es', created_at: '2026-12-28T16:59:00.000Z' } }, // 28 Des 23.59 WIB
      { id: 'x', type: 'CREATE_TRANSACTION', metadata: {} },
    ];
    const merged = mergeRangeCashMovements(online, queue, '2026-12-29', '2026-12-29');
    expect(merged.map((m) => m.id)).toEqual(['t2', 'e1', 't1']);
    expect(merged[0]).toMatchObject({ tipe: 'Tip', metode: 'QRIS', barber_id: 'barber-b', shift_id: 'shift-2', isPending: true });
    expect(merged[2].isPending).toBeUndefined();
  });

  it('antrean tanpa tanggal tidak ditampilkan di rentang mana pun', () => {
    const queue = [{ id: 'q', type: 'CREATE_CASH_MOVEMENT', metadata: { shift_id: 's', tipe: 'Tip', amount: 1000, barber_id: 'b' } }];
    expect(mergeRangeCashMovements([], queue, '2026-12-29', '2026-12-29')).toEqual([]);
  });
});
