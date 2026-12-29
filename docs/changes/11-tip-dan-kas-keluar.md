# 11 — Catatan tip kapster dan kas keluar

- Commit: branch `feat/tip-kas-keluar`
- Acuan: Tahap 2 di `docs/acuan/04-recommendation-improvement.md` ("Catatan tip kapster dan kas keluar (*petty cash*)"), sisa G-04 (tip) dan sebagian G-12 (kas keluar) di `docs/acuan/03-gap-analysis.md`.

## Kenapa

Sebelumnya uang tip bercampur dengan uang laci. Pengeluaran kecil seperti galon atau parkir juga tidak tercatat. Akibatnya, saat tutup shift isi laci selalu "selisih", padahal tidak ada uang hilang. Kasir dan Owner jadi tidak bisa membedakan selisih karena tip/pengeluaran dengan uang yang benar-benar kurang. Kapster juga tidak punya catatan tip yang menjadi haknya.

## Pendekatan

Dipilih **satu tabel pergerakan kas** (`cash_movements`) untuk tip dan kas keluar.

- Tip tidak masuk total nota, jadi omset dan trigger total nota di server tidak berubah.
- Cukup satu tipe mutasi offline (`CREATE_CASH_MOVEMENT`).
- Laporan kas keluar dan tip per kapster nanti cukup membaca satu tabel.

Opsi yang tidak dipilih:
- **Kolom tip di nota:** satu nota hanya bisa memberi tip ke satu kapster, dan tip di luar transaksi tidak bisa dicatat.
- **Catatan lokal saja:** Owner tidak bisa melihatnya, dan data hilang kalau tablet di-reset.

## Perubahan

- **Tabel `cash_movements`** (migration `20261229000009_cash_movements.sql`): shift, tipe (`Tip` / `Kas Keluar`), jumlah, metode (`Tunai` / `QRIS`), kapster, keterangan, dan nama kasir.
  - Aturan di database:
    - tip wajib punya kapster;
    - kas keluar selalu tunai dan wajib punya keterangan;
    - jumlah harus lebih dari 0.
  - RLS: Kasir dan Owner boleh baca dan tambah. Tidak ada ubah atau hapus, karena catatan uang tidak diubah (sama seperti nota).
- **Tombol "Kas Keluar"** di katalog POS membuka modal: isi jumlah dan keterangan. Di bawahnya ada total dan daftar kas keluar shift ini. Catatan yang belum sampai server diberi tanda "belum terkirim". (Versi awal modal ini juga punya tab Tip; dihapus karena tip sekarang diisi saat checkout, supaya kasir hanya punya satu cara.)
- **Tip saat checkout** (satu-satunya cara mencatat tip). Di panel keranjang, di bawah Grand Total, ada bagian **Tip kapster**: tombol cepat 5.000 / 10.000 / 20.000 dan isian "Lainnya" untuk nominal lain. Tap tombol yang aktif sekali lagi untuk membatalkan tip.
  - Kapster terisi otomatis kalau di keranjang hanya ada satu kapster. Kalau ada lebih dari satu, kasir memilih kapster penerima. Kalau keranjang tanpa kapster (misalnya hanya produk), semua kapster aktif bisa dipilih.
  - Metode tip mengikuti cara bayar nota (Tunai/QRIS/Transfer). Karena itu metode `Transfer` ditambahkan ke database (migration `20261229000010_cash_movements_transfer.sql`).
  - Tampil "Dibayar pelanggan" = total nota + tip. Total nota dan omset tidak berubah.
  - Tip disimpan setelah nota, dengan `transaction_id` nota itu. Satu nota maksimal satu tip (indeks unik). Kalau tip gagal disimpan, nota tetap tersimpan dan struk menampilkan peringatan supaya kasir memberi tahu Owner.
  - Struk thermal dan struk WA menampilkan baris Tip (nama kapster) dan Dibayar. Uang diterima dan kembalian dihitung dari jumlah dibayar.
- **Kas seharusnya** = modal awal + penjualan tunai + tip tunai − kas keluar. Tip QRIS/Transfer tidak masuk laci, jadi tidak dihitung. Modal Tutup Shift sekarang menampilkan rincian ini. Tutup shift di Dashboard Owner otomatis memakai angka yang sama.
- **Offline:** jalur tulis mengikuti aturan di `CLAUDE.md`:
  - online, langsung insert ke Supabase;
  - offline atau gagal jaringan, masuk antrean `CREATE_CASH_MOVEMENT`;
  - ditolak server (izin, data tidak valid), tampil sebagai pesan ke kasir dan tidak diantre.
  - Replay di `syncEngine.js` dan `sw.js` memakai payload yang sama (`buildCashMovementRow`) dengan upsert `ignoreDuplicates`. Kiriman ulang tidak membuat catatan dobel.
  - Urutan replay: buka shift, transaksi, tip/kas keluar, lalu tutup shift.
  - Di `sw.js`, catatan yang ditolak server masuk karantina.

File:
- baru: `src/utils/cashMovements.ts`, `src/hooks/useCashMovements.ts`, `src/components/pos/CashMovementModal.tsx`;
- diubah: `src/components/pos/CartPanel.tsx`, `src/components/pos/ReceiptModal.tsx`, `src/utils/whatsappReceipt.ts`, `src/utils/syncEngine.js`, `src/sw.js`, `src/utils/storageEngine.js`, `src/utils/dashboardSelectors.ts`, `src/App.tsx`, `src/components/POSTerminalView.tsx`, `src/components/pos/ProductCatalog.tsx`.

## Test

`cashMovements.test.ts`:
- menggabungkan data server dan antrean tanpa dobel;
- tip tunai menambah laci, tip QRIS tidak, kas keluar mengurangi;
- validasi form;
- payload replay;
- urutan replay (buka shift → tip/kas keluar → tutup shift);
- kas seharusnya di `selectShiftSummary`;
- tip checkout: kapster dari keranjang tanpa dobel, metode mengikuti cara bayar, isian tip tidak valid = 0, tip Transfer tidak masuk laci, urutan replay nota sebelum tip.

`whatsappReceipt.test.ts`: tip dan jumlah dibayar tampil terpisah dari total.

## Hasil uji

- `npm run lint` bersih. `npx vitest run` 169/169 lolos. `tests/touch-targets.spec.ts` lolos di 768px dan 1280px.
- Browser (kasir, shift dengan modal Rp 100.000 dan penjualan tunai Rp 60.000):
  - Validasi: jumlah kosong ditolak, dan kas keluar tanpa keterangan ditolak.
  - Online: tip Rp 10.000 tunai untuk Adib dan kas keluar Rp 5.000 "Beli galon" masuk database.
  - Modal Tutup Shift menampilkan rincian dan kas seharusnya Rp 165.000.
  - Offline: tip Rp 7.000 QRIS masuk antrean dan tampil "belum terkirim". Kas seharusnya tidak berubah. Setelah online, antrean kosong dan baris masuk database.
  - Lewat service worker saja: kas keluar Rp 3.000 "Parkir SW" tersinkron, dan antrean serta karantina kosong.
  - Database: 4 baris, tidak ada yang dobel.
- Tip saat checkout (setelah data di-reset, shift baru modal Rp 100.000):
  - Online: Cukur + Cuci Rp 60.000 Tunai + tip Rp 10.000. Kapster otomatis, tampil "Dibayar pelanggan Rp 70.000". Struk: TOTAL Rp 60.000, TIP Rp 10.000, DIBAYAR Rp 70.000. Database: nota Rp 60.000 dan tip Rp 10.000 Tunai yang terhubung ke nota.
  - Offline: Rp 60.000 Transfer + tip Rp 5.000. Nota dan tip masuk antrean, kas seharusnya Rp 170.000 (tip Transfer tidak dihitung). Setelah online, antrean kosong, tanpa karantina, dan tip tersimpan dengan metode Transfer.
- Tampilan 768px: tombol dan isian modal serta isian tip setinggi 48px.

## Riwayat Tip & Kas Keluar

Tab ketiga di halaman Riwayat (`CashMovementHistoryView`), bisa dibuka Kasir dan Owner, hanya baca.

- Filter rentang tanggal sama dengan Riwayat Transaksi (Hari ini, 7 hari, 30 hari, kalender, maks. 31 hari), plus filter jenis (tip/kas keluar), filter kapster, dan pencarian keterangan, kapster, kasir, atau nomor nota.
- Ringkasan: total tip, tip tunai (masuk laci), tip QRIS/Transfer, kas keluar, dan tip per kapster sebagai dasar menyerahkan tip.
- Data server (`cash_movements` per rentang, selalu diambil ulang saat dibuka) digabung dengan antrean offline lewat `mergeRangeCashMovements`; catatan yang belum terkirim diberi tanda "Belum terkirim". Metadata antrean `CREATE_CASH_MOVEMENT` sekarang ikut menyimpan `transaction_id` dan `operator_name`.
- Diuji di browser sebagai kasir dengan data hari ini (2 tip Rp 15.000, 1 kas keluar Rp 20.000): ringkasan dan daftar cocok dengan database, filter jenis berjalan, tidak ada yang terpotong di 768px dan 1280px.

## Belum

- Cetak ulang dari Riwayat belum menampilkan tip nota.
- Salah catat belum bisa dibatalkan di aplikasi.
- Laporan tip per kapster per periode untuk Owner sudah bisa dilihat di Riwayat (tab Tip & Kas Keluar) dan diunduh sebagai CSV (doc 12); cetak rekap belum ada.
- Pembayaran tip ke kapster terjadi di luar aplikasi.
