// Struk lewat WhatsApp: teks ringkasan nota + tautan wa.me.
// Tidak menulis data apa pun, jadi tidak butuh jalur antrean offline. Kalau tablet
// sedang offline, aplikasi WhatsApp menyimpan pesan dan mengirimnya saat online.

export interface WhatsAppReceiptLine {
  name: string;
  quantity: number;
  price: number;
  barberName?: string | null;
}

export interface WhatsAppReceiptInput {
  shopName: string;
  receiptNumber: string;
  date: string;
  time: string;
  cashierName?: string | null;
  customerName?: string | null;
  lines: WhatsAppReceiptLine[];
  subtotal: number;
  discountAmount: number;
  discountLabel?: string | null;
  grandTotal: number;
  /** Tip kapster (di luar total nota), 0/kosong = tidak ditampilkan */
  tipAmount?: number;
  tipBarberName?: string | null;
  paymentLabel: string;
  footerNote?: string | null;
}

const rupiah = (value: number) => `Rp ${Math.round(value).toLocaleString('id-ID')}`;

/**
 * Ubah nomor yang diketik kasir ke format wa.me (kode negara tanpa "+").
 * 0812…, 812…, +62 812…, dan 62812… menjadi 62812…. Nomor yang bukan
 * nomor HP Indonesia dianggap tidak valid (null).
 */
export function normalizeWhatsAppNumber(input: string | null | undefined): string | null {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  return /^628\d{7,11}$/.test(digits) ? digits : null;
}

/** Teks struk untuk WhatsApp (*tebal* memakai format WhatsApp). */
export function buildWhatsAppReceiptText(r: WhatsAppReceiptInput): string {
  const head = [
    `*${r.shopName}*`,
    `Nota #${r.receiptNumber}`,
    `${r.date} ${r.time}`,
    r.cashierName ? `Kasir: ${r.cashierName}` : null,
    r.customerName ? `Pelanggan: ${r.customerName}` : null,
  ];

  const items = r.lines.flatMap((line) => [
    `${line.name} x${line.quantity}`,
    line.barberName ? `  Kapster: ${line.barberName}` : null,
    `  ${rupiah(line.price * line.quantity)}`,
  ]);

  const totals = [
    `Subtotal: ${rupiah(r.subtotal)}`,
    r.discountAmount > 0
      ? `Diskon${r.discountLabel ? ` (${r.discountLabel})` : ''}: -${rupiah(r.discountAmount)}`
      : null,
    `*Total: ${rupiah(r.grandTotal)}*`,
    ...(r.tipAmount && r.tipAmount > 0
      ? [`Tip${r.tipBarberName ? ` ${r.tipBarberName}` : ''}: ${rupiah(r.tipAmount)}`, `Dibayar: ${rupiah(r.grandTotal + r.tipAmount)}`]
      : []),
    `Bayar: ${r.paymentLabel}`,
  ];

  const blocks = [head, items, totals, r.footerNote ? [r.footerNote] : []]
    .map((block) => block.filter((row): row is string => Boolean(row)).join('\n'))
    .filter(Boolean);
  return blocks.join('\n\n');
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
