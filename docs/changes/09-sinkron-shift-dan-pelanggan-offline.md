# 09 — Sinkron shift dan pelanggan saat offline

- Commit: branch `fix/sinkron-shift-offline`
- Tugas mentor: antrean shift di service worker. Syarat selesai: shift yang dibuka dan ditutup saat offline masuk ke database sekali saja, dengan urutan yang benar, dan ada tesnya.

## Kenapa penting

Kasir membuka shift, mencatat nota, dan menutup shift. Kalau internet putus di tengah hari, ketiganya menunggu di antrean offline. Uji manual dan uji Playwright menunjukkan data itu bisa hilang atau tertolak saat dikirim ulang:

- **Kasir** melihat antrean kosong, seolah semua sudah terkirim, padahal nota tidak ada di database.
- **Owner** melihat omzet dan setoran kas yang tidak cocok dengan uang di laci, tanpa tahu sebabnya.

Masalah di bawah diurutkan dari risiko terbesar: data yang hilang tanpa tanda lebih dulu, lalu data yang tertahan.

## Masalah dan perbaikan

### 1. Tutup shift menimpa buka shift di antrean (data hilang)

- **Masalah:** kunci antrean sama dengan id data. Buka dan tutup shift memakai id shift yang sama, jadi `CLOSE_CASH_SHIFT` menimpa `CREATE_CASH_SHIFT`. Shift tidak pernah dibuat di server, dan nota di shift itu ditolak (`23503`, shift tidak ada).
- **Perbaikan:** `utils/queueKey.js`. Mutasi `CREATE_*` tetap berkunci id data (replay tetap idempoten). Mutasi lain berkunci `TIPE:id:uuid`, jadi tidak pernah menimpa.

### 2. `syncEngine` menganggap semua `409` sebagai "data sudah ada" (data hilang)

- **Masalah:** PostgREST mengirim error duplikat (`23505`) dan error relasi (`23503`) sama-sama sebagai HTTP 409. `syncEngine` menghapus mutasi dari antrean untuk semua 409, jadi nota yang ditolak karena shift-nya belum ada ikut dibuang.
- **Perbaikan:** `isDuplicateConflict` hanya menganggap 409 dengan kode `23505` sebagai sudah ada. Kode lain masuk karantina. Aturan yang sama dipakai di `sw.js`.

### 3. Karantina dan hitungan percobaan tidak pernah tersimpan

- **Masalah:** `handleMutationFailure` menunggu telemetry (bukan operasi IndexedDB) di tengah transaksi IndexedDB, sehingga transaksi tertutup otomatis (`TransactionInactiveError`). Mutasi yang gagal tidak pernah masuk karantina dan dicoba terus.
- **Perbaikan:** telemetry dikirim setelah transaksi selesai.

### 4. Tutup shift dianggap berhasil padahal shift belum ada

- **Masalah:** `PATCH` yang tidak mengenai baris apa pun tetap dibalas 200/204.
- **Perbaikan:** tutup shift meminta baris yang diubah (`.select()` / `return=representation`). Kalau kosong, mutasi dicoba lagi (`SHIFT_NOT_FOUND`), lalu masuk karantina setelah 5 kali.

### 5. Service worker tidak menangani shift

- **Masalah:** `sw.js` tidak punya cabang `CREATE_CASH_SHIFT` dan `CLOSE_CASH_SHIFT`, dan nota yang ditolak server tidak pernah masuk karantina.
- **Perbaikan:**
  - Buka shift: `POST cash_shifts?on_conflict=id` dengan `ignore-duplicates`, jadi kiriman ulang tidak membuka shift yang sudah ditutup.
  - Tutup shift: `PATCH` dengan pengecekan baris seperti poin 4.
  - `CREATE_TRANSACTION` tidak lagi berhenti di error. Item dan finalisasi hanya dikirim kalau langkah sebelumnya berhasil, dan penolakan server masuk karantina.
- Payload shift dibuat oleh fungsi bersama `buildCashShiftRow` dan `buildCashShiftClose`, dipakai di Terminal POS (online), `syncEngine.js`, dan `sw.js`.
- Urutan kirim tetap dari `batchCoalesceMutations`: buka shift, nota, lalu tutup shift.

### 6. Tambah dan edit pelanggan offline ditolak server

- **Masalah:**
  - `syncEngine` mengirim kolom `email` dan `customer_type` yang tidak ada di tabel `customers`, sehingga ditolak (`PGRST204`).
  - `sw.js` tidak menangani `UPDATE_CUSTOMER` dan `DELETE_CUSTOMER`.
  - Edit memakai upsert, sehingga pelanggan yang sudah dihapus bisa dibuat lagi.
- **Perbaikan:**
  - Fungsi bersama `buildCustomerRow` dan `buildCustomerUpdate` hanya berisi kolom yang ada. Edit hanya mengubah isian form, tidak menimpa total kunjungan dan omzet.
  - Tambah pelanggan memakai upsert dengan `ignoreDuplicates`. Edit memakai `update`.
  - `sw.js` sekarang menangani edit dan hapus. Hapus yang ditolak server (pelanggan masih punya nota) masuk karantina.
  - Saat pelanggan dihapus, edit-nya yang masih di antrean ikut dibatalkan.

### 7. Pelanggan yang sudah dihapus muncul lagi

- **Masalah:** `fetchCustomers` menyimpan setiap pelanggan yang ada di cache tablet tapi tidak ada di server, karena menganggapnya pelanggan baru yang belum terkirim. Pelanggan yang sudah dihapus di server juga ikut tersimpan dan tidak pernah hilang. Kasir bisa memilihnya untuk nota baru, lalu nota itu ditolak server (`23503`) dan masuk karantina.
- **Perbaikan:** `utils/customerCache.ts`. Pelanggan yang tidak ada di server hanya dipertahankan kalau `CREATE_CUSTOMER`-nya masih di antrean.

## Test

- `queueKey.test.ts`: buka dan tutup shift yang sama berbeda kunci, `CREATE_*` tetap berkunci id, dua edit data yang sama tidak saling menimpa.
- `syncConflict.test.ts`: hanya `409` + `23505` dianggap duplikat; tutup shift tanpa baris dianggap belum berhasil.
- `cashShiftSync.test.ts`: payload buka dan tutup shift (dibulatkan), urutan buka shift, nota, lalu tutup shift.
- `customerSync.test.ts`: payload pelanggan tanpa `email`/`customer_type`, edit hanya isian form, telepon kosong jadi `null`.
- `customerCache.test.ts`: pelanggan yang dihapus dibuang, pelanggan baru di antrean dipertahankan.

## Hasil uji

- `npm run lint` bersih, `npx vitest run` 150/150 lolos.
- Browser (Playwright), offline: buka shift Rp 100.000, satu nota Rp 60.000, tutup shift Rp 160.000, lalu online.
  - Antrean berisi 3 mutasi (sebelum perbaikan hanya 2: buka shift tertimpa).
  - Request: `POST cash_shifts` 201, `POST transactions` 201, `PATCH transactions` 204, `PATCH cash_shifts` 200.
  - Database: 1 shift `Closed` (100.000 / 160.000 / 160.000) dan 1 nota `Done` Rp 60.000.
- Hanya jalur service worker (syncEngine dibuat mengira masih offline): shift Rp 50.000, nota Rp 60.000, tutup Rp 110.000. Database: 1 shift `Closed` 50.000 / 110.000 / 110.000 dengan 1 nota.
- Kiriman ulang buka shift untuk shift yang sudah ditutup: dibalas 201, shift tetap `Closed`, jumlah shift tidak bertambah.
- Nota dengan shift yang tidak ada: masuk karantina dengan error `23503` (lewat `syncEngine` maupun service worker).
- Tutup shift untuk shift yang tidak ada: dicoba 4 kali, lalu masuk karantina `SHIFT_NOT_FOUND`.
- Pelanggan offline: tambah lalu edit (tier Gold, catatan baru), lalu hapus. Ketiganya sampai ke database lewat service worker maupun `syncEngine`, dan antrean serta karantina kosong. Pelanggan yang dihapus tidak muncul lagi setelah reload.
- Belum diuji di browser: hapus pelanggan yang masih punya nota saat offline (seharusnya masuk karantina). Satu-satunya pelanggan dengan nota di database dev adalah pelanggan tamu.
