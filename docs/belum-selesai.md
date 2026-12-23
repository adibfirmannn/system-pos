# Yang belum selesai

## Fitur

- Cetak struk lewat Bluetooth (saat ini hanya pratinjau cetak browser).
- Tata letak penuh untuk tablet. Papan antrean sudah dicek di 768px dan 1280px, tetapi sidebar 260px masih tampil di portrait dan teks header patah dua baris. Belum diuji di tablet Android sungguhan.
- Stok produk dan produk ritel.
- Kategori layanan di katalog masih kategori salon dari AuraDesk.
- G-08: riwayat transaksi dan void dengan PIN Owner.
- Struk lewat WhatsApp.
- Antrean walk-in: tampilan untuk pelanggan (TV), estimasi waktu tunggu, dan sinkron antar-tablet.

## Masalah teknis yang diketahui

- Nomor antrean walk-in dibuat di tablet, jadi aman untuk satu tablet saja. Dua tablet yang offline bersamaan bisa membuat nomor kembar; salah satunya ditolak server dan masuk karantina.
- `src/sw.js` belum menangani semua tipe mutasi (mis. `CREATE_CASH_SHIFT`, `CLOSE_CASH_SHIFT`, `UPDATE_CUSTOMER`). Saat service worker aktif, tipe itu diam di antrean.
- Jam janji temu kemungkinan tersimpan tanpa zona waktu (booking 16:00 tercatat 16:00 UTC).
- RPC diagnostik `check_*` mengembalikan 400, dan `users?id=eq.<id tidak valid>` mengembalikan 406.
- Laporan komisi hanya bisa dibuka saat online (membaca langsung dari RPC, tanpa cache offline).
- Tulis data kapster hanya lewat antrean mutasi, tanpa jalur online langsung (pola yang sudah ada sebelumnya).

## Data uji di database dev

Kapster Andi dan Budi, beberapa transaksi dan shift kas uji, satu janji temu, dan 4 antrean walk-in uji. Bersihkan sebelum dipakai nyata.
