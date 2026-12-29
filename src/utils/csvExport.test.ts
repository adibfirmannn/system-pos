import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell, csvDateTime, csvFileName } from './csvExport';
import { buildTransactionCsv, HistoryEntry } from './transactionHistory';
import { buildCashMovementCsv, CashMovement } from './cashMovements';

describe('csvExport', () => {
  it('memakai koma dan mengutip sel yang berisi pemisah, kutip, atau baris baru', () => {
    expect(buildCsv(['A', 'B'], [['x,y', 'kata "kutip"'], ['baris\nbaru', 5]])).toBe(
      'A,B\n"x,y","kata ""kutip"""\n"baris\nbaru",5',
    );
  });

  it('teks yang mirip rumus Excel diberi kutip tunggal, angka negatif tidak', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-beli es')).toBe("'-beli es");
    expect(csvCell(-5000)).toBe('-5000');
    expect(csvCell(null)).toBe('');
  });

  it('waktu Asia/Jakarta dan nama file per periode', () => {
    expect(csvDateTime('2026-12-28T17:30:00Z')).toBe('2026-12-29 00:30');
    expect(csvDateTime(null)).toBe('');
    expect(csvFileName('shift', '2026-12-29', '2026-12-29')).toBe('shift_2026-12-29.csv');
    expect(csvFileName('shift', '2026-12-01', '2026-12-29')).toBe('shift_2026-12-01_2026-12-29.csv');
  });
});

describe('CSV riwayat', () => {
  const names = (id: string | null) => (id === 'b1' ? 'Andi' : '-');

  it('transaksi: satu baris per nota, layanan beserta kapster', () => {
    const entry: HistoryEntry = {
      id: 'abcdef12-0000-0000-0000-000000000000',
      createdAt: '2026-12-29T03:00:00Z',
      status: 'Voided',
      total: 90000,
      discountAmount: 10000,
      paymentMethod: 'Cash',
      customerName: 'Budi',
      voidReason: 'salah input',
      operatorName: 'Sari',
      items: [
        { serviceId: 's1', name: 'Potong', quantity: 2, price: 40000, barberId: 'b1' },
        { serviceId: 's2', name: 'Pomade', quantity: 1, price: 20000, barberId: null },
      ],
    };
    const lines = buildTransactionCsv([entry], names).split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('2026-12-29 10:00,');
    expect(lines[1]).toContain(',"Potong x2 (Andi), Pomade",');
    expect(lines[1]).toContain(',Tunai,100000,10000,90000,Dibatalkan,Sari,salah input');
  });

  it('tip positif, kas keluar negatif', () => {
    const rows: CashMovement[] = [
      { id: 't1', shift_id: 's', tipe: 'Tip', amount: 10000, metode: 'QRIS', barber_id: 'b1', keterangan: null, created_at: '2026-12-29T03:00:00Z' },
      { id: 'e1', shift_id: 's', tipe: 'Kas Keluar', amount: 20000, metode: 'Tunai', barber_id: null, keterangan: 'parkir', created_at: '2026-12-29T04:00:00Z', isPending: true },
    ];
    const lines = buildCashMovementCsv(rows, names).split('\n');
    expect(lines[1]).toBe('2026-12-29 10:00,Tip,Andi,QRIS,,,,10000,Terkirim');
    expect(lines[2]).toBe('2026-12-29 11:00,Kas Keluar,,Tunai,parkir,,,-20000,Belum terkirim');
  });
});
