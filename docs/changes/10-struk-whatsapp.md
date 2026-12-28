# 10 — Kirim struk lewat WhatsApp

- Commit: branch `feat/struk-whatsapp`
- Acuan: Tahap 1 di `docs/acuan/04-recommendation-improvement.md` ("Cetak struk Bluetooth dan kirim WA"), bagian kirim WA. Cetak Bluetooth belum.

## Kenapa

Pelanggan sering minta bukti bayar, tapi barbershop belum punya printer thermal yang tersambung ke tablet. Struk lewat WhatsApp tidak butuh perangkat tambahan, dan pelanggan menyimpan buktinya di HP sendiri.

## Pendekatan

Dipilih tautan `wa.me` berisi ringkasan nota. Tombol membuka aplikasi WhatsApp (atau WhatsApp Web) dengan pesan yang sudah terisi, lalu kasir menekan kirim.

Opsi yang tidak dipilih: WhatsApp Business API. Pesan bisa terkirim otomatis, tapi butuh akun bisnis terverifikasi, server, dan biaya per pesan.

## Perubahan

- **Tombol "Kirim Struk WA"** di modal struk, baik setelah checkout maupun cetak ulang dari Riwayat.
  - Tombol membuka isian nomor WhatsApp. Kalau pelanggan nota punya nomor HP valid, isian langsung terisi, dan kasir tetap bisa mengubahnya.
  - Tombol **Buka WA** membuka `wa.me` dengan teks struk.
  - Nomor yang tidak valid ditolak dengan pesan "Nomor WhatsApp tidak valid. Contoh: 081234567890."
  - Nota yang dibatalkan tidak punya tombol WA.
- **Isi pesan:** nama toko, nomor nota, tanggal dan jam, kasir, pelanggan, item (jumlah, kapster, harga), subtotal, diskon (kalau ada), total, metode bayar, dan catatan penutup dari `SHOP_PROFILE`.
- **Format nomor** (`normalizeWhatsAppNumber`): `0812…`, `812…`, `+62 812…`, dan `62812…` diubah ke `62812…`. Nomor yang bukan nomor HP Indonesia ditolak, termasuk nomor pelanggan tamu `000000000000`.
- **Nomor HP disimpan di nota.** Checkout sekarang mengisi `transactions.customer_phone` dari pelanggan terpilih, hanya kalau nomornya valid. Sebelumnya kolom ini selalu `null`. Kolom ini sudah dikirim oleh ketiga jalur tulis (online, `syncEngine.js`, `sw.js`), jadi tidak ada perubahan antrean.
- **Riwayat** membaca `customer_phone`, jadi cetak ulang juga terisi nomornya.
- **Offline:** fitur ini tidak menulis data apa pun, jadi tidak butuh antrean. Kalau tablet offline, aplikasi WhatsApp menyimpan pesan dan mengirimnya saat online.

File: `src/utils/whatsappReceipt.ts` (baru), `src/components/pos/ReceiptModal.tsx`, `src/components/POSTerminalView.tsx`, `src/components/HistoryView.tsx`, `src/utils/transactionHistory.ts`, `src/hooks/useTransactionHistory.ts`.

## Test

- `whatsappReceipt.test.ts`: format nomor (lokal ke `62`, tolak nomor pendek, nomor rumah, dan terlalu panjang), isi teks struk (kapster, diskon hanya kalau ada, baris kosong dilewati), dan encode tautan.

## Hasil uji

- `npm run lint` bersih, `npx vitest run` 156/156 lolos, `tests/touch-targets.spec.ts` lolos di 768px dan 1280px.
- Browser (kasir):
  - checkout layanan Rp 60.000 untuk pelanggan Budi: isian WA langsung terisi `083324990751`;
  - nomor `0812` ditolak dengan pesan;
  - **Buka WA** membuka WhatsApp ke `6283324990751` dengan teks struk lengkap (nota, kasir, pelanggan, kapster, total, metode bayar);
  - DB: nota tersimpan dengan `customer_phone` `083324990751`;
  - cetak ulang dari Riwayat: isian WA ikut terisi; tombol dan isian setinggi 48px di 768px.
