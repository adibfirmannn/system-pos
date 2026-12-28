# 06 — Booking di papan antrean, zona waktu janji temu, riwayat transaksi, dan void dengan PIN Owner

- Commit: branch `feat/antrean-booking` (`feat: booking di papan antrean, riwayat transaksi, dan void PIN Owner`)

## Masalah

Antrean walk-in (04) dan janji temu berjalan sendiri-sendiri. Kartu kursi tetap "Tersedia" walaupun kapster punya booking 10 menit lagi, jadi kasir bisa memanggil tamu walk-in dan pelanggan booking menunggu. Pelanggan booking yang datang juga tidak terlihat di papan.

## Yang diperbaiki

**Jam janji temu bergeser 7 jam.** Booking disimpan sebagai `<tanggal UTC>T14:00:00Z`, jadi 14.00 WIB tercatat 14.00 UTC (21.00 WIB) dan tampil bergeser setelah data diambil ulang. Tanggalnya juga memakai tanggal UTC, sehingga booking sebelum pukul 07.00 WIB tercatat di hari kemarin.

- Simpan: `appointment_ts` ditulis `YYYY-MM-DDT14:00:00+07:00` dengan tanggal Asia/Jakarta (`appointmentTsFromSlot`).
- Baca: jam ditampilkan dengan `timeZone: 'Asia/Jakarta'`, dan `appointment_ts` ikut disimpan di objek janji temu (dulu dibuang, jadi tanggal booking tidak diketahui).
- Booking lama yang dibuat sebelum perbaikan ini tetap tersimpan salah. Buat ulang.

## Yang ditambahkan

Semua di kartu kursi pada halaman Antrean Walk-in:

1. **Booking berikutnya tampil di kartu.** "Booking 14:00 · Hadi · Man's Haircut · 25 menit lagi". Yang diambil: booking hari ini, status `Scheduled`, paling awal, termasuk yang telat sampai 15 menit. Kalau tinggal 30 menit atau kurang, kotaknya berwarna kuning.
2. **Peringatan saat memanggil walk-in.** Kalau durasi layanan tamu berikutnya (dari `duration_minutes`, atau 30 menit kalau belum pilih layanan) melewati jam booking, kartu menampilkan konfirmasi: "Andi ada booking 14:00. Layanan A002 sekitar 45 menit, bisa melewati jam booking. Tetap panggil?" dengan tombol **Tetap Panggil** dan **Batal**.
3. **Check-in pelanggan booking.** Tombol **Pelanggan Datang (nama)** muncul mulai 60 menit sebelum jam booking. Status janji temu jadi `In Progress`, kursi jadi **Sedang Cukur · Booking**, lalu **Selesai & Bayar** membuka kasir dengan layanan dan kapster dari booking. Setelah checkout, janji temu jadi `Done` (alur bayar booking yang sudah ada).

Tanpa migration dan tanpa tipe mutasi baru: check-in memakai `UPDATE_APPOINTMENT`. Tetap jalan offline karena janji temu dibaca dari cache IndexedDB.

Logika ada di fungsi murni `src/utils/walkinQueue.ts`: `nextBookingForBarber`, `activeBookingForBarber`, `bookingBlocksWalkin`, `minutesUntilBooking`, dan `chairStates` yang sekarang menerima daftar janji temu.

## Riwayat transaksi di Terminal POS

Sebelumnya kasir tidak bisa melihat nota yang sudah lewat. Nota hanya muncul sekali setelah checkout, jadi pelanggan yang minta struk ulang atau kasir yang ingin cek "tadi bayar pakai apa" tidak punya jalan.

- Tombol **Riwayat** di samping **Tutup Shift** mengganti katalog dan keranjang dengan tabel "Riwayat Shift · nama kasir" langsung di halaman (bukan modal). Tombol **Kembali ke Kasir** mengembalikan tampilan kasir; isi keranjang tetap.
- Isinya tabel nota **shift aktif**, terbaru di atas. Kolom: Jam, No. Nota (`#` + 8 karakter id), Pelanggan, Layanan, Metode, Total, Status (**Selesai** / **Dibatalkan** / **Belum terkirim**). Di layar sempit (768px) kolom Layanan dan Metode disembunyikan, dan nomor nota pindah ke bawah nama pelanggan.
- **Filter**: **Shift ini** (bawaan) atau **Rentang tanggal**. Rentang tanggal punya pilihan cepat Hari ini / 7 hari / 30 hari (yang sedang dipakai berwarna hitam) dan input Dari–Sampai. Tanggal mengikuti WIB, tidak bisa melewati hari ini, maksimal 31 hari (tanggal awal digeser otomatis), dan kalau terbalik ditukar. Rentang lebih dari sehari menampilkan tanggal + jam di kolom pertama. Di mode ini kasir di detail diambil dari shift nota (`cash_shifts.operator_name`). Filter dan tanggal ada dalam satu baris, dan filter ikut tergulir bersama tabel (judul kolom tetap menempel di atas), jadi tabel memakai tinggi penuh di layar yang pendek.
- Kotak cari menerima nomor nota (dengan atau tanpa `#`) atau nama pelanggan.
- Filter **metode** (Semua / Tunai / QRIS / Transfer Bank) dan **status** (Semua / Selesai / Dibatalkan / Belum terkirim) di samping kotak cari. Menyaring data yang sudah dimuat (tanpa query baru), bisa digabung dengan cari dan rentang tanggal. Jumlah di judul jadi "x dari n nota" saat ada filter.
- Ketuk nota untuk melihat detail: layanan, kapster, harga saat transaksi, diskon, total, metode, kasir.
- **Cetak Ulang** membuka nota yang sama dengan tanda "NOTA KASIR (SALINAN)", tanpa input uang diterima dan tanpa tombol void. Nota yang dibatalkan diberi cap **DIBATALKAN**. Uang diterima tidak disimpan, jadi salinan menampilkan pembayaran sebesar total tanpa kembalian.

Sumber data:

- Server: `transactions` dengan `shift_id` shift aktif, atau `created_at` di antara awal hari `Dari` dan awal hari setelah `Sampai` (offset `+07:00`, maksimal 1.000 nota), beserta `transaction_items`, nama layanan, dan nama kasir shift. Lewat TanStack Query (`['pos-history', 'shift:<id>' | 'range:<dari>:<sampai>']`), jadi rentang yang pernah dibuka tetap terbaca saat offline. Rentang yang belum pernah dibuka menampilkan pesan minta sambung internet.
- Antrean offline: `CREATE_TRANSACTION` milik shift ini (atau yang tanggal WIB-nya masuk rentang) didekripsi dari IndexedDB dan ditandai **Belum terkirim**. Hasil dekripsi hanya disimpan di state, tidak masuk cache query.
- Nota yang ada di keduanya memakai data server.

Riwayat sendiri hanya membaca data. Nota hari sebelumnya bisa dilihat dan dicetak ulang, tapi tidak bisa di-void (detail menampilkan "Void hanya untuk nota hari ini.").

Ikut diperbaiki: di layar 768px, nota (checkout maupun cetak ulang) tertutup sidebar karena dirender di dalam konten utama. Sekarang nota dirender ke `document.body` lewat `createPortal`.

File: `src/utils/transactionHistory.ts` (fungsi murni gabung, cari, ubah ke keranjang), `src/hooks/useTransactionHistory.ts`, `src/components/pos/TransactionHistoryView.tsx`, mode `reprintStatus` di `ReceiptModal`.

## Void wajib PIN Owner (G-08)

Sebelumnya kasir bisa membatalkan nota sendiri tanpa persetujuan siapa pun, dan aturan database juga membolehkannya. Ini rawan kecurangan: nota tunai dibatalkan setelah pelanggan pulang.

- **Owner mengatur PIN** 6 digit di menu Pengaturan (kotak "PIN Owner untuk Void", hanya tampil untuk Owner). PIN disimpan sebagai hash bcrypt (`pgcrypto`) di tabel `owner_pins`. RLS tabel itu aktif tanpa policy, jadi client tidak bisa membaca hash. Ganti PIN yang sudah ada wajib PIN lama: semua Owner berbagi satu akun Auth terminal, jadi server tidak bisa membedakan Owner dari sesi; PIN lama mencegah sesi Owner yang terbuka mengganti PIN Owner lain. PIN lupa direset lewat SQL (`delete from owner_pins where user_id = ...`).
- **Void** di layar nota setelah checkout dan di detail nota pada Riwayat: isi alasan dan PIN Owner, lalu **Konfirmasi Void**. Nota di Riwayat langsung berubah jadi **Dibatalkan** dan alasannya tampil di detail.
- **Cek di server** lewat RPC `void_transaction(id, alasan, pin)`:
  - hanya nota `Done` dari hari ini (WIB);
  - `voided_by` diisi Owner pemilik PIN;
  - PIN salah 5 kali dalam 15 menit mengunci void selama 15 menit;
  - hasil: `ok` / `wrong_pin` / `locked` / `no_pin`.
- **Trigger `trg_guard_transaction_void`** menolak status `Voided` yang tidak lewat RPC: update langsung, insert, dan replay antrean. Nota yang sudah dibatalkan juga tidak bisa diaktifkan lagi.
- **Wajib online.** PIN dicek di server dan tidak disimpan di tablet. Pengecualian yang disengaja dari aturan "setiap tulis punya jalur offline" (void memang sudah online-only sebelumnya). Nota yang belum terkirim baru bisa di-void setelah tersinkron.

Migration: `supabase/migrations/20261228000006_void_owner_pin.sql` (tabel `owner_pins`, `void_pin_attempts`; RPC `set_owner_pin`, `has_owner_pin`, `void_transaction`). File client: `src/utils/voidTransaction.ts`, `src/components/pos/VoidWithPinForm.tsx`, `src/components/OwnerPinSettings.tsx`.

## Pengujian

- `npm run lint` bersih, `npx vitest run` 101/101 (9 tes baru di `src/utils/walkinBooking.test.ts`).
- Browser (login Kasir), dengan kapster, layanan 45 menit, dan booking 30 menit lagi:
  - Kartu menampilkan booking dengan jam WIB yang benar.
  - Panggil walk-in berlayanan 45 menit memunculkan konfirmasi; Batal membiarkan kursi Tersedia.
  - Pelanggan Datang: kursi jadi Sedang Cukur · Booking, status di database `In Progress`.
  - Selesai & Bayar: kasir terisi layanan dan kapster dari booking, checkout Rp70.000, janji temu jadi `Done`.
  - Booking baru jam 15:00 dari form tersimpan `08:00 UTC` (= 15:00 WIB) dan tetap tampil 15:00 setelah reload.
- Data uji sudah dihapus dari database.

Riwayat transaksi:

- `npm run lint` bersih, `npx vitest run` 106/106 (5 tes baru di `src/utils/transactionHistory.test.ts`).
- Browser (Owner, shift aktif berisi 10 nota), di 1280px dan 768px:
  - Tabel tampil langsung di halaman, terbaru di atas. Di 768px lebar halaman tidak bertambah dan kolom Status tetap terlihat.
  - Cari "budi" memberi 2 nota, cari "#c8b5" memberi 1 nota.
  - Detail dan Cetak Ulang: nota salinan dengan kapster dan harga benar, tanpa input uang dan tanpa void.
  - Offline: nota di antrean tampil paling atas dengan status Belum terkirim, salinannya berstatus TERCATAT LOKAL. Nota uji dihapus dari antrean sebelum online, tidak masuk database.

Filter metode dan status:

- `npx vitest run` 115/115 (2 tes baru). Browser: shift berisi 14 nota; QRIS 1 nota, Dibatalkan 1 nota, Selesai 13 nota, judul menampilkan "x dari 14 nota". Di 768px kotak cari satu baris penuh, dua filter di baris bawahnya, halaman tidak melebar.

Filter rentang tanggal:

- `npm run lint` bersih, `npx vitest run` 113/113 (5 tes baru: tanggal WIB, batas query, rapikan rentang, cocok antrean, nama kasir).
- Browser (Kasir): Shift ini 12 nota; Hari ini 12 nota; 7 hari memakai query `created_at >= 2026-12-22T00:00:00+07:00` dan `< 2026-12-29T00:00:00+07:00`, kolom pertama jadi "28 Des 10:39". Input Sampai diisi lebih awal dari Dari: tanggal ditukar otomatis. Semua request 200. Detail menampilkan kasir dari shift. Di 768px halaman tidak melebar.

Void dengan PIN Owner:

- `npx vitest run` 108/108 (2 tes baru di `src/utils/voidTransaction.test.ts`).
- Owner di Pengaturan: PIN tidak sama menonaktifkan tombol; simpan PIN mengubah status jadi "PIN sudah diatur".
- Login Kasir: kotak PIN tidak tampil di Pengaturan.
- Kasir mencoba update langsung `status = 'Voided'` lewat supabase-js: ditolak "Void nota wajib lewat PIN Owner."
- Riwayat, nota uji: PIN salah memunculkan "PIN Owner salah."; PIN benar mengubah nota jadi Dibatalkan dengan alasannya. Di database `voided_by` = id Owner, dan total pelanggan tamu kembali ke angka sebelum nota uji.
- SQL dengan role Kasir: setelah 5 PIN salah, `void_transaction` mengembalikan `locked`; `set_owner_pin` ditolak "Hanya Owner yang boleh mengatur PIN." Dengan role Owner: ganti PIN tanpa PIN lama atau PIN lama salah ditolak "PIN lama salah.", dengan PIN lama benar berhasil.
- Nota uji, catatan percobaan PIN, dan PIN uji sudah dihapus. **PIN Owner belum diatur**: atur dulu di Pengaturan sebelum void.
