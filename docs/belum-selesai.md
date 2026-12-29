# Yang belum selesai

## Fitur

- Cetak struk lewat Bluetooth (saat ini hanya pratinjau cetak browser).
- Tampilan tablet: tombol minimal 48px dan menu samping ringkas sudah ada (doc 07). Sisa: isi modal/form belum dicek 48px, dan belum diuji di tablet Android sungguhan.
- Produk ritel, stok, dan riwayat keluar-masuk stok sudah ada (doc 08). Sisa: stok yang tampil di tablet baru diperbarui setelah sinkron saat offline.
- Tip kapster dan kas keluar sudah tercatat per shift (doc 11). Riwayatnya bisa dilihat di tab Riwayat > Tip & Kas Keluar. Sisa: tip belum tampil di cetak ulang Riwayat, dan catatan yang salah belum bisa dibatalkan.
- Laporan Owner (doc 12): rekap shift lama dan unduh CSV sudah ada. Sisa G-12: laporan jam sibuk, unduh PDF, dan cetak rekap. Rekap shift belum menghitung nota yang belum terkirim saat offline.
- Kategori layanan di katalog masih kategori salon dari AuraDesk.
- G-08 sisa: refund (pengembalian dana) untuk nota hari sebelumnya. Void hanya untuk nota hari ini dan wajib online.
- Struk WhatsApp sudah ada lewat tautan `wa.me` (doc 10). Sisa: kasir masih harus menekan kirim di WhatsApp; kirim otomatis butuh WhatsApp Business API. Struk masih berupa teks. Rencana berikutnya: teks + tautan ke struk digital (halaman atau file struk), sehingga nomor tetap terisi otomatis. Butuh tempat menyimpan struk di server dan aturan akses supaya struk satu pelanggan tidak bisa dibuka orang lain; tautan hanya bisa dibuat saat online.
- Antrean walk-in: tampilan untuk pelanggan (TV), estimasi waktu tunggu, dan sinkron antar-tablet.
- Booking: status "Tidak Datang" (no-show) belum ada; booking yang tidak datang tetap `Scheduled` dan hilang dari kartu kursi 15 menit setelah jamnya.
- Booking: tampilan "Agenda Minggu" (jadwal seminggu) belum ada; tombolnya disembunyikan. Halaman Booking sekarang per hari (pindah tanggal lewat ‹ › atau kalender).

## Masalah teknis yang diketahui

- Nomor antrean walk-in dibuat di tablet, jadi aman untuk satu tablet saja. Dua tablet yang offline bersamaan bisa membuat nomor kembar; salah satunya ditolak server dan masuk karantina.
- `src/sw.js` sudah menangani shift, pelanggan, dan nota (doc 09). Sisa: tipe lain (layanan, kapster, janji temu, antrean walk-in, stok, kategori) yang ditolak server tidak masuk karantina dan dicoba terus.
- Service worker dan `syncEngine` bisa mengirim antrean yang sama bersamaan (tanpa kunci). Aman karena kiriman ulang idempoten, tapi request jadi dobel.
- Hapus pelanggan yang masih punya nota saat offline belum diuji di browser (seharusnya masuk karantina).
- Booking yang dibuat sebelum perbaikan 06 tersimpan 7 jam terlalu lambat (09:00 tercatat 09:00 UTC = 16:00 WIB). Booking baru sudah benar; data lama perlu dibuat ulang.
- Kalender Matriks Janji Temu menampilkan semua booking tanpa saring tanggal, dan pengecekan bentrok ikut menghitung booking yang sudah `Done`.
- Setelah Clear site data lalu login, daftar kapster di papan antrean kadang kosong sampai halaman di-reload (data diambil sebelum sesi login siap).
- RPC diagnostik `check_*` mengembalikan 400, dan `users?id=eq.<id tidak valid>` mengembalikan 406.
- Laporan komisi hanya bisa dibuka saat online (membaca langsung dari RPC, tanpa cache offline).
- Tab Shift (rekap shift lama) hanya disembunyikan dari Kasir di tampilan; RLS `cash_shifts` tetap mengizinkan Kasir membaca semua shift karena dibutuhkan untuk shift aktif.
- Tulis data kapster hanya lewat antrean mutasi, tanpa jalur online langsung (pola yang sudah ada sebelumnya).

## Data uji di database dev

Database sudah dibersihkan ke kondisi awal (7 user seed, pelanggan tamu, shift seed) dan katalog layanan dikosongkan. Data yang ada sekarang hasil uji manual.
