import { describe, it, expect } from 'vitest';
import { buildWhatsAppReceiptText, buildWhatsAppUrl, normalizeWhatsAppNumber } from './whatsappReceipt';

describe('normalizeWhatsAppNumber', () => {
  it('mengubah format lokal ke kode negara 62', () => {
    expect(normalizeWhatsAppNumber('081234567890')).toBe('6281234567890');
    expect(normalizeWhatsAppNumber('81234567890')).toBe('6281234567890');
    expect(normalizeWhatsAppNumber('+62 812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsAppNumber('6281234567890')).toBe('6281234567890');
  });

  it('menolak nomor kosong, terlalu pendek, atau bukan nomor HP', () => {
    expect(normalizeWhatsAppNumber('')).toBeNull();
    expect(normalizeWhatsAppNumber(null)).toBeNull();
    expect(normalizeWhatsAppNumber('0812')).toBeNull();
    expect(normalizeWhatsAppNumber('0215551234')).toBeNull();
    expect(normalizeWhatsAppNumber('0812345678901234')).toBeNull();
  });
});

describe('buildWhatsAppReceiptText', () => {
  const base = {
    shopName: 'Black Barber',
    receiptNumber: 'AB12CD34',
    date: '28/12/2026',
    time: '16:21',
    cashierName: 'Kasir Utama',
    customerName: 'Budi',
    lines: [
      { name: 'Cukur Rambut', quantity: 1, price: 50000, barberName: 'Adib' },
      { name: 'Pomade', quantity: 2, price: 60000 },
    ],
    subtotal: 170000,
    discountAmount: 0,
    grandTotal: 170000,
    paymentLabel: 'Tunai',
    footerNote: 'Terima kasih',
  };

  it('berisi nomor nota, item, kapster, total, dan metode bayar', () => {
    const text = buildWhatsAppReceiptText(base);
    expect(text).toContain('*Black Barber*');
    expect(text).toContain('Nota #AB12CD34');
    expect(text).toContain('Cukur Rambut x1\n  Kapster: Adib\n  Rp 50.000');
    expect(text).toContain('Pomade x2\n  Rp 120.000');
    expect(text).toContain('*Total: Rp 170.000*');
    expect(text).toContain('Bayar: Tunai');
    expect(text).not.toContain('Diskon');
  });

  it('menampilkan diskon hanya kalau ada', () => {
    const text = buildWhatsAppReceiptText({ ...base, discountAmount: 10000, discountLabel: 'Member', grandTotal: 160000 });
    expect(text).toContain('Diskon (Member): -Rp 10.000');
    expect(text).toContain('*Total: Rp 160.000*');
  });

  it('melewati baris kasir dan pelanggan yang kosong', () => {
    const text = buildWhatsAppReceiptText({ ...base, cashierName: null, customerName: '' });
    expect(text).not.toContain('Kasir:');
    expect(text).not.toContain('Pelanggan:');
  });
});

describe('buildWhatsAppUrl', () => {
  it('meng-encode teks ke tautan wa.me', () => {
    expect(buildWhatsAppUrl('6281234567890', 'Total: Rp 50.000\n*OK*')).toBe(
      'https://wa.me/6281234567890?text=Total%3A%20Rp%2050.000%0A*OK*',
    );
  });

  it('tip tampil terpisah dari total, plus jumlah dibayar', () => {
    const text = buildWhatsAppReceiptText({
      shopName: 'Black Barber', receiptNumber: 'AB12', date: '29/12/2026', time: '10:00',
      lines: [{ name: 'Cukur', quantity: 1, price: 60000 }], subtotal: 60000, discountAmount: 0,
      grandTotal: 60000, tipAmount: 10000, tipBarberName: 'Adib', paymentLabel: 'Tunai',
    });
    expect(text).toContain('*Total: Rp 60.000*');
    expect(text).toContain('Tip Adib: Rp 10.000');
    expect(text).toContain('Dibayar: Rp 70.000');
  });
});
