import { describe, it, expect } from 'vitest';
import {
  fromServerRow,
  fromQueuedPayload,
  mergeHistory,
  filterHistory,
  historyToCart,
  historySubtotal,
  receiptNumber,
  ServerTransactionRow,
  HistoryEntry,
  jakartaDateKey,
  rangeBounds,
  normalizeRange,
  rangeDays,
  isInRange,
  MAX_RANGE_DAYS,
  filterByMethodStatus,
  summarizeHistory,
} from './transactionHistory';
import { Treatment } from '../types';

const treatments: Treatment[] = [{ id: 's1', nama_layanan: 'Potong Rambut', kategori: 'Hair', harga_jual: 80000 }];

const serverRow: ServerTransactionRow = {
  id: 'abcd1234-0000-0000-0000-000000000001',
  created_at: '2026-12-28T03:00:00.000Z',
  status: 'Done',
  total_amount: '70000',
  discount_amount: '0',
  payment_method: 'QRIS',
  customer_name: 'Budi',
  transaction_items: [
    { service_id: 's1', quantity: 1, price_at_sale: '70000', barber_id: 'b1', services: { nama_layanan: 'Potong Rambut' } },
  ],
};

describe('transactionHistory', () => {
  it('fromServerRow memetakan angka, status, dan nama layanan', () => {
    const e = fromServerRow(serverRow);
    expect(e.total).toBe(70000);
    expect(e.status).toBe('Done');
    expect(e.paymentMethod).toBe('QRIS');
    expect(e.items[0]).toEqual({ serviceId: 's1', name: 'Potong Rambut', quantity: 1, price: 70000, barberId: 'b1' });
    expect(fromServerRow({ ...serverRow, status: 'Voided', customer_name: null }).status).toBe('Voided');
    expect(fromServerRow({ ...serverRow, customer_name: null }).customerName).toBe('Walk-in Guest');
  });

  it('fromQueuedPayload menandai Pending dan ambil nama dari katalog', () => {
    const e = fromQueuedPayload(
      { id: 'q1', created_at: '2026-12-28T04:00:00.000Z', total_amount: 80000, payment_method: 'Cash', items: [{ service_id: 's1', price_at_sale: 80000, quantity: 1, barber_id: null }] },
      treatments,
    );
    expect(e.status).toBe('Pending');
    expect(e.items[0].name).toBe('Potong Rambut');
    expect(fromQueuedPayload({ id: 'q2', created_at: 'x', total_amount: 1, payment_method: 'Cash', items: [{ service_id: 'zz', price_at_sale: 1, quantity: 1, barber_id: null }] }).items[0].name).toBe('Layanan dihapus');
  });

  it('mergeHistory: server menang untuk id sama, urut terbaru di atas', () => {
    const server = fromServerRow(serverRow);
    const pendingSame = { ...server, status: 'Pending' as const };
    const pendingNew = { ...server, id: 'q1', createdAt: '2026-12-28T05:00:00.000Z', status: 'Pending' as const };
    const merged = mergeHistory([server], [pendingSame, pendingNew]);
    expect(merged.map((e) => e.id)).toEqual(['q1', server.id]);
    expect(merged[1].status).toBe('Done');
  });

  it('filterHistory cari nomor nota (dengan/tanpa #) atau nama pelanggan', () => {
    const list = [fromServerRow(serverRow), { ...fromServerRow(serverRow), id: 'ffff0000', customerName: 'Andi' }];
    expect(filterHistory(list, '')).toHaveLength(2);
    expect(filterHistory(list, '#ABCD').map((e) => e.customerName)).toEqual(['Budi']);
    expect(filterHistory(list, 'andi').map((e) => e.id)).toEqual(['ffff0000']);
  });

  it('historyToCart pakai harga saat transaksi, bukan harga katalog sekarang', () => {
    const cart = historyToCart(fromServerRow(serverRow), treatments);
    expect(cart[0].treatment.harga_jual).toBe(70000);
    expect(cart[0].barberId).toBe('b1');
    expect(historySubtotal(fromServerRow(serverRow))).toBe(70000);
    expect(receiptNumber(serverRow.id)).toBe('ABCD1234');
  });
});

describe('filter rentang tanggal riwayat', () => {
  it('jakartaDateKey memakai zona Asia/Jakarta', () => {
    // 17:30 UTC = 00:30 WIB hari berikutnya
    expect(jakartaDateKey('2026-12-27T17:30:00Z')).toBe('2026-12-28');
    expect(jakartaDateKey('2026-12-27T16:59:00Z')).toBe('2026-12-27');
  });

  it('rangeBounds memakai offset +07:00 dan akhir eksklusif', () => {
    expect(rangeBounds('2026-12-01', '2026-12-31')).toEqual({
      startIso: '2026-12-01T00:00:00+07:00',
      endIso: '2027-01-01T00:00:00+07:00',
    });
  });

  it('normalizeRange menukar urutan, membatasi sampai hari ini, dan maksimal 31 hari', () => {
    const today = '2026-12-28';
    expect(normalizeRange('2026-12-20', '2026-12-10', today)).toEqual({ from: '2026-12-10', to: '2026-12-20' });
    expect(normalizeRange('2026-12-25', '2027-01-05', today)).toEqual({ from: '2026-12-25', to: today });
    expect(normalizeRange('2026-10-01', '2026-12-28', today)).toEqual({ from: '2026-11-28', to: today });
    expect(rangeDays('2026-11-28', '2026-12-28')).toBe(MAX_RANGE_DAYS);
    expect(normalizeRange('', '', today)).toEqual({ from: today, to: today });
  });

  it('isInRange mencocokkan tanggal WIB nota di antrean', () => {
    expect(isInRange('2026-12-27T17:30:00Z', '2026-12-28', '2026-12-28')).toBe(true);
    expect(isInRange('2026-12-27T16:59:00Z', '2026-12-28', '2026-12-28')).toBe(false);
  });

  it('fromServerRow membawa nama kasir dari shift', () => {
    const row = { id: 'x', created_at: '2026-12-28T03:00:00Z', status: 'Done', total_amount: 1, discount_amount: 0, payment_method: 'Cash', customer_name: null, cash_shifts: { operator_name: 'Andi' } };
    expect(fromServerRow(row).operatorName).toBe('Andi');
  });
});

describe('filter metode dan status riwayat', () => {
  const base = { createdAt: '2026-12-28T03:00:00Z', total: 1, discountAmount: 0, customerName: 'A', items: [] };
  const list: HistoryEntry[] = [
    { ...base, id: 'a', status: 'Done', paymentMethod: 'Cash' },
    { ...base, id: 'b', status: 'Voided', paymentMethod: 'QRIS' },
    { ...base, id: 'c', status: 'Pending', paymentMethod: 'Cash' },
  ];

  it('all = tidak menyaring', () => {
    expect(filterByMethodStatus(list, 'all', 'all')).toHaveLength(3);
  });

  it('menyaring metode, status, dan gabungan keduanya', () => {
    expect(filterByMethodStatus(list, 'Cash', 'all').map((e) => e.id)).toEqual(['a', 'c']);
    expect(filterByMethodStatus(list, 'all', 'Voided').map((e) => e.id)).toEqual(['b']);
    expect(filterByMethodStatus(list, 'Cash', 'Pending').map((e) => e.id)).toEqual(['c']);
    expect(filterByMethodStatus(list, 'Bank Transfer', 'all')).toHaveLength(0);
  });
});

describe('ringkasan riwayat', () => {
  const base = { createdAt: '2026-12-28T03:00:00Z', discountAmount: 0, customerName: 'A', items: [], paymentMethod: 'Cash' as const };
  it('menghitung jumlah dan nominal per status, omzet tanpa nota dibatalkan', () => {
    const s = summarizeHistory([
      { ...base, id: 'a', status: 'Done', total: 50000 },
      { ...base, id: 'b', status: 'Done', total: 30000 },
      { ...base, id: 'c', status: 'Voided', total: 70000 },
      { ...base, id: 'd', status: 'Pending', total: 20000 },
    ]);
    expect(s.count).toBe(4);
    expect(s.amount).toBe(100000);
    expect(s.average).toBe(33333);
    expect(s.byStatus.Done).toEqual({ count: 2, amount: 80000 });
    expect(s.byStatus.Voided).toEqual({ count: 1, amount: 70000 });
    expect(s.byStatus.Pending).toEqual({ count: 1, amount: 20000 });
  });

  it('daftar kosong = semua nol', () => {
    const s = summarizeHistory([]);
    expect(s.count).toBe(0);
    expect(s.amount).toBe(0);
    expect(s.average).toBe(0);
    expect(s.byStatus.Pending.count).toBe(0);
  });
});
