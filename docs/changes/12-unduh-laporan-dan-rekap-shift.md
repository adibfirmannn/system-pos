# 12 — Unduh laporan CSV dan rekap shift lama

- Commit: branch `feat/laporan-shift-csv`
- Acuan: "Unduh laporan (CSV/Excel) dan rekap shift lama" di `docs/acuan/04-recommendation-improvement.md`, sebagian G-12 (Riwayat Kas Shift & Selisih, unduh file laporan) di `docs/acuan/03-gap-analysis.md`.

## Kenapa

Owner butuh data untuk tutup buku dan menghitung gaji kapster. Sebelumnya data hanya bisa dilihat di layar, kecuali laporan komisi. Shift yang sudah tutup juga tidak bisa dilihat lagi, jadi Owner tidak tahu kasir mana yang kasnya sering kurang.

## Perubahan

- **Tab Riwayat > Shift** (Owner saja, `ShiftHistoryView`):
  - Filter tanggal buka shift: Hari ini, 7 hari, 30 hari, atau kalender (maks. 31 hari).
  - Satu baris per shift: tanggal dan jam buka–tutup, kasir, jumlah nota, kas seharusnya, dan selisih. Di layar lebar juga tampil penjualan tunai, non-tunai, dan kas dihitung.
  - Ketuk baris untuk rincian: modal, penjualan tunai dan non-tunai, tip tunai dan QRIS/Transfer, kas keluar, kas seharusnya, dan kas dihitung.
  - Ringkasan: jumlah shift, penjualan, total selisih, dan jumlah shift yang kasnya kurang.
  - Selisih = kas dihitung − kas seharusnya. Merah kalau kurang, hijau kalau lebih.
  - Shift yang sudah tutup memakai kas seharusnya yang tersimpan saat tutup shift, yaitu angka yang dilihat kasir. Shift yang masih buka dihitung dari data server saat ini, tanpa selisih.
  - Data dari `cash_shifts`, `transactions` (status `Done`) dan `cash_movements`. Nota dan pergerakan kas diambil per halaman 1.000 baris, supaya rentang 31 hari tidak terpotong.
- **Tombol Unduh CSV** (Owner saja) di tab Transaksi, Stok, Tip & Kas Keluar, dan Shift. Isi file mengikuti daftar yang tampil, termasuk pencarian dan filter yang aktif.
  - Transaksi: satu baris per nota, berisi layanan beserta kapsternya, metode, subtotal, diskon, total, status, kasir, dan alasan batal.
  - Stok: satu baris per pergerakan (waktu, produk, jenis, perubahan bertanda, keterangan, nomor nota). Stok sesudah pergerakan tidak ikut, karena tidak disimpan per baris.
  - Tip & kas keluar: kas keluar ditulis negatif, jadi kolom Jumlah bisa langsung dijumlah.
  - Shift: semua angka rincian di atas.
- **Format CSV bersama** (`src/utils/csvExport.ts`, dipakai semua laporan termasuk komisi):
  - Pemisah kolom koma (`,`), format standar. Catatan: Excel dengan format regional Indonesia memakai titik koma, sehingga di sana file bisa terbuka dalam satu kolom (pisahkan lewat Data > Text to Columns). Pemisah bisa diganti di `CSV_SEPARATOR`.
  - BOM UTF-8 di awal file, supaya huruf tidak rusak.
  - Waktu dalam Asia/Jakarta (`2026-12-29 10:46`).
  - Angka tanpa pemisah ribuan, supaya bisa dijumlah di Excel.
  - Teks yang diawali `=`, `+`, `-`, atau `@` diberi kutip tunggal. Tujuannya supaya keterangan yang diketik kasir tidak dijalankan Excel sebagai rumus.
- **CSV komisi kapster** di Dashboard ikut memakai helper yang sama.
- Excel (`.xlsx`) tidak dibuat terpisah, karena butuh library baru. File `.csv` langsung terbuka di Excel.

Tidak ada perubahan skema.

File:
- baru: `src/utils/csvExport.ts`, `src/utils/shiftReport.ts`, `src/components/ShiftHistoryView.tsx`, `src/utils/csvExport.test.ts`, `src/utils/shiftReport.test.ts`;
- diubah: `src/components/HistoryView.tsx`, `src/components/StockHistoryView.tsx`, `src/utils/stockHistory.ts`, `src/components/pos/TransactionHistoryView.tsx`, `src/components/CashMovementHistoryView.tsx`, `src/components/BarberCommissionReport.tsx`, `src/utils/transactionHistory.ts`, `src/utils/cashMovements.ts`, `src/utils/commissionReport.ts`, `src/utils/accessControl.ts`, `src/App.tsx`.

## Test

- `csvExport.test.ts`:
  - pemisah koma dan sel yang dikutip;
  - teks mirip rumus diberi kutip tunggal, angka negatif tidak;
  - waktu Jakarta dan nama file;
  - CSV transaksi dan tip & kas keluar.
- `shiftReport.test.ts`:
  - pengelompokan per shift;
  - selisih shift tutup;
  - kas seharusnya shift buka;
  - ringkasan dan CSV.
- `commissionReport.test.ts`: CSV komisi.
- `stockHistory.test.ts`: CSV stok.

## Hasil uji

- `npm run lint` bersih. `npx vitest run` 187/187 lolos.
- Browser sebagai Kasir: tab Shift dan tombol Unduh CSV tidak tampil.
- Browser sebagai Owner, data 7 hari:
  - Shift tutup (modal Rp 100.000, penjualan tunai Rp 210.000, tip tunai Rp 15.000, kas keluar Rp 20.000): kas seharusnya Rp 305.000, dihitung Rp 305.000, selisih Rp 0.
  - Shift buka (modal Rp 100.000, penjualan tunai Rp 60.000, tip tunai Rp 5.000): kas seharusnya Rp 165.000.
  - Semua angka sama dengan query langsung ke database. Semua request 200.
  - Empat file CSV terunduh dengan BOM; isinya sama dengan layar (stok: 1 penjualan Coba Pomade Update −1, nota 6E3DF51B).
- Tampilan 768px dan 1280px: tidak ada yang tergeser ke samping, dan semua tombol minimal 48px.

## Belum

- Rekap shift hanya membaca data server. Nota yang belum terkirim saat offline belum ikut terhitung, dan ada pesan untuk itu di layar.
- Tab Shift hanya disembunyikan dari Kasir di tampilan. RLS `cash_shifts` tetap mengizinkan Kasir membaca shift, karena dibutuhkan untuk shift aktif.
- Laporan jam sibuk, unduh PDF, dan cetak rekap belum ada (sisa G-12).
