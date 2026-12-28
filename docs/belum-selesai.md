# Yang belum selesai

## Fitur

- Cetak struk lewat Bluetooth (saat ini hanya pratinjau cetak browser).
- Tampilan tablet: tombol minimal 48px dan menu samping ringkas sudah ada (doc 07). Sisa: isi modal/form belum dicek 48px, dan belum diuji di tablet Android sungguhan.
- Produk ritel, stok, dan riwayat keluar-masuk stok sudah ada (doc 08). Sisa: tip kapster (bagian lain G-04), dan stok yang tampil di tablet baru diperbarui setelah sinkron saat offline.
- Kategori layanan di katalog masih kategori salon dari AuraDesk.
- G-08 sisa: refund (pengembalian dana) untuk nota hari sebelumnya. Void hanya untuk nota hari ini dan wajib online.
- Struk lewat WhatsApp.
- Antrean walk-in: tampilan untuk pelanggan (TV), estimasi waktu tunggu, dan sinkron antar-tablet.
- Booking: status "Tidak Datang" (no-show) belum ada; booking yang tidak datang tetap `Scheduled` dan hilang dari kartu kursi 15 menit setelah jamnya.

## Masalah teknis yang diketahui

- Nomor antrean walk-in dibuat di tablet, jadi aman untuk satu tablet saja. Dua tablet yang offline bersamaan bisa membuat nomor kembar; salah satunya ditolak server dan masuk karantina.
- `src/sw.js` belum menangani semua tipe mutasi (mis. `CREATE_CASH_SHIFT`, `CLOSE_CASH_SHIFT`, `UPDATE_CUSTOMER`). Saat service worker aktif, tipe itu diam di antrean.
- Booking yang dibuat sebelum perbaikan 06 tersimpan 7 jam terlalu lambat (09:00 tercatat 09:00 UTC = 16:00 WIB). Booking baru sudah benar; data lama perlu dibuat ulang.
- Kalender Matriks Janji Temu menampilkan semua booking tanpa saring tanggal, dan pengecekan bentrok ikut menghitung booking yang sudah `Done`.
- Setelah Clear site data lalu login, daftar kapster di papan antrean kadang kosong sampai halaman di-reload (data diambil sebelum sesi login siap).
- RPC diagnostik `check_*` mengembalikan 400, dan `users?id=eq.<id tidak valid>` mengembalikan 406.
- Laporan komisi hanya bisa dibuka saat online (membaca langsung dari RPC, tanpa cache offline).
- Tulis data kapster hanya lewat antrean mutasi, tanpa jalur online langsung (pola yang sudah ada sebelumnya).

## Data uji di database dev

Database sudah dibersihkan ke kondisi awal (7 user seed, pelanggan tamu, shift seed) dan katalog layanan dikosongkan. Data yang ada sekarang hasil uji manual.
