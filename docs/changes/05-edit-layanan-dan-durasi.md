# 05 — Edit layanan dan perbaikan durasi

- Commit: branch `fix/layanan-durasi-edit` (`fix: durasi layanan tersimpan dan tambah edit layanan`)

## Yang diperbaiki

**Durasi layanan selalu tersimpan 60 menit.** Form "Tambah Layanan Baru" punya input durasi, tetapi nilainya tidak pernah dikirim. Kolom `duration_minutes` tertinggal di empat tempat:

- `ServiceCatalogView.tsx`: objek layanan yang dikirim tidak membawa `duration`.
- `App.tsx` (`handleAddTreatment`): payload insert tanpa `duration_minutes`.
- `syncEngine.js` dan `sw.js` (`CREATE_SERVICE`): payload replay offline juga tanpa kolom itu.

Akibatnya database memakai nilai default `60`, berapa pun durasi yang diketik. Sekarang payload dibuat oleh satu fungsi, `buildServiceRow`, yang dipakai syncEngine dan service worker, jadi kolomnya tidak bisa tertinggal di salah satu jalur.

**Hapus layanan saat offline tidak pernah sampai ke server.** Layanan hanya dihapus dari cache tablet. Sekarang perubahan itu masuk antrean offline sebagai `UPDATE_SERVICE` dengan `is_active: false`.

Data lama yang sudah terlanjur tersimpan 60 menit tidak diubah otomatis. Ubah lewat tombol Edit.

## Yang ditambahkan

- Tombol **Edit** (ikon pensil) di setiap kartu layanan, khusus Owner. Form yang sama terbuka dengan judul "Edit Layanan" dan tombol "Simpan Perubahan".
- Yang bisa diubah: nama, kategori, harga, durasi, deskripsi.
- Durasi wajib diisi dan harus lebih dari 0 menit. Tombol simpan nonaktif kalau tidak valid (sesuai constraint `chk_positive_duration`).
- Kartu layanan sekarang menampilkan durasi ("45 menit").
- Tombol edit dan nonaktifkan selalu terlihat (dulu hanya muncul saat mouse diarahkan, tidak bisa di tablet) dan berukuran 48px (target sentuh tablet).
- Tipe mutasi baru `UPDATE_SERVICE`, ditangani di jalur online (`App.tsx`), `syncEngine.js`, dan `sw.js`. Kolom yang boleh diubah dibatasi oleh `buildServiceUpdate`.

Penegakan izin tetap di RLS: hanya Owner/Manager yang boleh mengubah `services`. Kasir hanya bisa membaca.

## Pengujian

- `npm run lint` bersih, `npx vitest run` 92/92 (4 tes baru di `src/utils/servicePayload.test.ts`).
- Browser (login Owner):
  - Tambah layanan durasi 45 menit: request `POST` membawa `duration_minutes: 45`, status 201.
  - Edit nama, harga 80.000, durasi 30: `PATCH` status 200. Durasi 0 membuat tombol simpan nonaktif.
  - Edit saat offline ke 25 menit, lalu online: antrean `UPDATE_SERVICE` tersinkron, database berisi 25.
