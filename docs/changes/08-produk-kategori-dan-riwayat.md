# 08 — Produk ritel, stok, kategori layanan, dan menu Riwayat

- Commit: branch `feat/produk-kategori` (`feat: produk ritel, stok, kategori layanan, dan ringkasan riwayat`)
- Acuan: G-04 (bagian produk ritel & stok; tip kapster belum), F-17

## Masalah

- POS hanya bisa menjual jasa. Barang fisik (pomade, hair powder, minyak jenggot, minuman) tidak bisa dijual dan stoknya tidak terpantau.
- Tombol hapus di Katalog Layanan langsung menonaktifkan layanan tanpa konfirmasi, jadi mudah terpencet tidak sengaja.
- Kategori layanan tertulis langsung di kode (Hair Care, Reflexology, Body Massage), sisa dari aplikasi salon. Owner tidak bisa menambah, mengganti nama, atau menghapus kategori.
- Riwayat transaksi tidak punya ringkasan angka. Untuk tahu jumlah nota atau omzet, kasir harus menghitung sendiri dari tabel.
- Riwayat punya dua mode ("Shift ini" dan "Rentang tanggal") yang hampir selalu menampilkan isi yang sama, jadi membingungkan.

## Produk ritel dan stok

### Pendekatan

Dipilih opsi "produk di tabel `services` + catatan stok":

- Produk disimpan di `services` dengan `jenis = 'Produk'`. Katalog POS, keranjang, antrean offline, dan trigger total nota di server tetap dipakai tanpa jalur checkout baru.
- Setiap perubahan stok dicatat di tabel baru `stock_movements`. Kolom `services.stok` diperbarui otomatis oleh trigger dari catatan itu, jadi stok selalu bisa ditelusuri.

Opsi lain yang tidak dipilih: tabel `products` terpisah (paling rapi tapi butuh jalur checkout dan tipe mutasi baru, risiko bug di checkout), dan kolom stok tanpa catatan (cepat tapi tidak ada riwayat).

### Database (`20261228000007_retail_products_stock.sql`)

- `services`: kolom baru `jenis` (`Jasa`/`Produk`), `stok`, `stok_minimum`.
- Tabel `stock_movements`: `change` (+ masuk, − keluar), `reason` (`Sale`, `Void`, `Restock`, `Adjustment`), `transaction_id` untuk Sale/Void, `note`.
- Trigger `trg_apply_stock_movement`: setiap catatan baru menambah `change` ke `services.stok`.
- Trigger `trg_sync_transaction_stock` di `transactions`:
  - nota menjadi `Done` → catatan `Sale` (−jumlah) untuk setiap produk di nota;
  - nota `Done` → `Voided` → catatan `Void` (+jumlah), stok kembali.
- Indeks unik `(transaction_id, service_id, reason)`: replay sinkron offline tidak mengurangi stok dua kali.
- RLS: Owner dan Kasir boleh membaca; tambah stok/koreksi manual hanya Owner, dan hanya `Restock`/`Adjustment`. `Sale`/`Void` hanya dibuat trigger.
- **Stok boleh minus.** Penjualan offline baru mengurangi stok saat sinkron; kalau server menolak, transaksi yang sudah dibayar justru masuk karantina. Jadi stok minus cukup diberi tanda.

### Aplikasi

- **Katalog Layanan**:
  - Katalog dipisah jadi dua bagian, **Layanan** dan **Produk**, masing-masing dengan tombol tambah sendiri (Tambah Layanan / Tambah Produk). Jenis item ditentukan dari bagian yang sedang dibuka, jadi form tidak punya pilihan jenis. Untuk produk: kategori otomatis "Produk Ritel", durasi disembunyikan, ada isian stok awal (dicatat sebagai `Restock` "Stok awal") dan **Stok minimum** (batas peringatan stok menipis).
  - Kartu produk menampilkan stok (kuning kalau menipis). Bagian Produk diberi titik kuning kalau ada stok menipis, dan banner berisi daftar produk yang stoknya ≤ stok minimum.
  - Tombol "Tambah stok" (barang masuk) dan "Koreksi" (isi stok hasil hitung fisik, selisihnya dicatat sebagai `Adjustment`). Hanya untuk Owner.
  - Tombol riwayat di kartu produk membuka tab Stok di menu Riwayat dengan produk itu sudah terpilih.
  - **Hapus layanan sekarang lewat dialog konfirmasi** ("Hapus layanan ini?" dengan Batal / Ya, hapus). Hapus tetap berarti nonaktif (`is_active = false`); riwayat transaksi tidak hilang.
- **Terminal POS**: kartu produk menampilkan stok ("Stok habis" merah kalau ≤ 0, tetap bisa dijual). Di keranjang, produk tidak punya pilihan kapster dan tidak memblokir checkout. Setelah checkout online, stok di layar diambil ulang dari server.
- **Offline**: tambah stok/koreksi saat offline masuk antrean sebagai tipe mutasi baru `CREATE_STOCK_MOVEMENT`, ditangani di komponen, `syncEngine.js`, dan `src/sw.js` dengan payload yang sama (`buildStockMovementRow`). Replay idempoten lewat id dari client.

## Kategori layanan

### Pendekatan

Dipilih tabel kategori baru, sementara `services.kategori` tetap berupa teks nama kategori. Data lama tidak perlu dimigrasi, dan payload layanan di jalur online, antrean offline, dan service worker tidak berubah.

Opsi yang tidak dipilih: kolom `category_id` (relasi id) di `services`. Hasilnya lebih rapi, tapi butuh migrasi data dan perubahan payload layanan di tiga jalur sekaligus.

### Database (`20261228000008_service_categories.sql`)

- Tabel `service_categories`: `nama`, `urutan`, `is_active`. Nama unik tanpa beda huruf besar/kecil di antara kategori aktif.
- Trigger `trg_service_category_guard` (BEFORE UPDATE):
  - Saat nama diganti, `services.kategori` layanan jasa ikut diganti.
  - Saat dihapus (`is_active = false`), ditolak dengan error `P0001` kalau kategori masih dipakai layanan jasa aktif.
- RLS: Owner dan Kasir boleh membaca. Hanya Owner yang boleh menambah dan mengubah.
- Isi awal: kategori yang dipakai layanan jasa aktif, ditambah "Hair Care".
- Produk ritel tetap memakai kategori tetap "Produk Ritel" dan tidak masuk tabel ini.

### Aplikasi

- Tombol **Kelola Kategori** (khusus Owner, di bagian Layanan) membuka dialog untuk:
  - menambah kategori;
  - mengganti nama kategori (layanannya ikut pindah ke nama baru);
  - menghapus kategori. Kategori yang masih dipakai ditolak dengan pesan "masih dipakai N layanan". Kategori kosong dihapus setelah konfirmasi.
- Tab kategori di katalog dan pilihan kategori di form layanan sekarang diambil dari tabel. Kalau daftar kategori belum pernah dimuat (offline sejak awal), kategori diambil dari layanan yang ada.
- Hook `useServiceCategories` (TanStack Query, cache ikut tersimpan di IndexedDB):
  - Online: tulis langsung ke Supabase.
  - Offline atau gagal jaringan: tulis lewat antrean mutasi baru `CREATE_CATEGORY` dan `UPDATE_CATEGORY`, ditangani di `syncEngine.js` dan `sw.js`.
  - Penolakan server (nama dobel, masih dipakai, bukan Owner) ditampilkan ke user dan tidak dimasukkan ke antrean.
- Saat ganti nama dilakukan offline, kategori layanan di cache lokal ikut diganti.

## Menu Riwayat

Menu baru **Riwayat** di sidebar (Owner dan Kasir) dengan dua tab yang tampilannya sama: **Transaksi** dan **Stok**. Riwayat transaksi sebelumnya ada di dalam Terminal POS; tombol Riwayat di Terminal POS sekarang membuka tab Transaksi.

### Tab Transaksi

- Isi sama seperti sebelumnya: daftar nota, void (PIN Owner), dan cetak ulang. Tombol **Kembali ke Kasir** kembali ke Terminal POS.
- Empat kartu ringkasan di atas tabel:
  - **Total transaksi**: jumlah semua nota. Nominalnya hanya dari nota selesai dan belum terkirim.
  - **Rata-rata per nota**: omzet dibagi jumlah nota yang tidak dibatalkan.
  - **Dibatalkan** dan **Belum terkirim**: jumlah dan nominal.
- Ketuk kartu untuk menyaring status. Angka kartu mengikuti pencarian dan filter metode bayar, tapi tidak berubah oleh filter status.
- Mode "Shift ini" dihapus. Riwayat langsung terbuka di "Hari ini". Tombol pilihan tanggal satu gaya (Hari ini / 7 hari / 30 hari).

### Tab Stok

Tabel keluar-masuk barang dari `stock_movements`:

- Filter: rentang tanggal (Hari ini / 7 hari / 30 hari / tanggal, default 30 hari, maks. 31 hari), pencarian (produk, catatan, nomor nota), produk, dan jenis (Terjual, Nota dibatalkan, Barang masuk, Koreksi stok).
- Kartu ringkasan: barang masuk, barang keluar, stok sekarang (kalau satu produk dipilih) atau jumlah produk, dan jumlah produk yang stoknya menipis.
- Kolom tabel: waktu, produk, nomor nota, catatan, jumlah (+/−), jenis. Maksimal 500 baris terbaru.
- Offline: menampilkan data terakhir yang tersimpan.

## Test

- `servicePayload.test.ts`: `jenis`/`stok_minimum` ikut dikirim, `stok` tidak bisa diubah lewat update layanan, baris `stock_movements` dibulatkan.
- `cartLines.test.ts`: produk masuk keranjang tanpa kapster dan tidak dihitung sebagai baris yang belum punya kapster.
- `serviceCategories.test.ts`: daftar aktif dan urutan, validasi nama (kosong, dobel, "Produk Ritel"), jumlah layanan per kategori, payload sync.
- `stockHistory.test.ts`: label jumlah (+/−) dan ringkasan barang masuk/keluar.
- `transactionHistory.test.ts`: `summarizeHistory` (jumlah, nominal per status, rata-rata).

## Hasil uji

- `npm run lint` bersih, `npx vitest run` 130/130 lolos.
- Kedua migration dijalankan ke Supabase dev; trigger dan policy terverifikasi lewat query `--read-only`.
- Browser, produk dan stok (Owner, 1280px):
  - dialog hapus muncul, Batal tidak menghapus apa pun;
  - tambah produk "Pomade Tes" stok awal 10 → catatan `Restock` "Stok awal", kartu menampilkan Stok 10;
  - Tambah stok +5 → 15, Koreksi ke 12 → catatan `Adjustment` −3 (request 201);
  - checkout 2 pomade tanpa kapster → nota `Done` total Rp 170.000, catatan `Sale` −2, stok 10, label POS ikut jadi Stok 10. Semua request 2xx.
- Browser, kategori (Owner, 1280px):
  - tambah "Coloring Tes" berhasil;
  - "hair care" ditolak karena sudah ada;
  - hapus "Hair Care" ditolak karena dipakai 1 layanan;
  - ganti nama "Hair Care" menjadi "Potong Rambut" ikut mengganti label layanan "Cukur + Cuci";
  - hapus kategori kosong berhasil;
  - nama dikembalikan ke "Hair Care".
  - Semua request `service_categories` berstatus 204/200. Update langsung lewat API untuk menghapus kategori yang masih dipakai ditolak server (`P0001`).
- Browser, Riwayat:
  - tab Transaksi: kartu cocok dengan data (17 nota, Rp 1.090.000, 1 dibatalkan), ketuk kartu menyaring tabel, cetak ulang nota berhasil;
  - tab Stok: riwayat Pomade Tes cocok dengan stok (+10 stok awal, +5 masuk, −3 koreksi, −2 terjual nota #C8BC283D, sehingga stok 10); filter jenis Terjual menyisakan 1 baris;
  - kedua tab tidak melebar di 390, 768, maupun 1280px, dan tinggi kartu ringkasan sama.
- Tes touch target 48px lolos untuk Kasir dan Owner.
- Belum diuji: void nota produk (stok kembali lewat catatan `Void`, butuh PIN Owner), dan tambah atau ganti nama kategori saat offline.
