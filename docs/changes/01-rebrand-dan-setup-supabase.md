# 01 — Rebrand ke Black Barber dan perbaikan setup Supabase

- Commit: `48b69ba` (`feat: rebrand ke Black Barber dan perbaiki setup Supabase`)
- Tanggal: 2026-12-23

## Tujuan

Fork AuraDesk (POS salon & refleksi) agar jalan di project Supabase sendiri, lalu mengubah tampilannya menjadi POS barbershop bernama **Black Barber**.

## Yang diperbaiki

| Masalah | Penyebab | Perbaikan |
|---|---|---|
| Migration gagal di database kosong | Migration `20260610_database_driven_auth` menambah kolom `NOT NULL`, padahal baris user seed belum punya username, salt, dan hash | Baris seed diisi dulu dengan placeholder yang tidak bisa dipakai login, baru `NOT NULL` dipasang |
| `schema.sql` ditolak Supabase cloud | `ALTER TABLE storage.objects` butuh kepemilikan tabel (`must be owner`) | Baris itu di-comment. RLS di `storage.objects` memang sudah aktif secara bawaan |
| Ikon PWA tidak ada | `pwa-192x192.png` dan `pwa-512x512.png` dirujuk manifest tapi file tidak ada | Ikon dibuat dan ditambahkan |
| Sisa teks AuraDesk dan Fenina | Nama lama tersebar di UI, `index.html`, dan manifest | Diganti ke Black Barber |

## Yang ditambahkan

- Rebrand menyeluruh: nama aplikasi, manifest PWA, `theme-color`, palet hitam–putih–abu-abu, font Poppins.
- Dokumen acuan pengembangan di `docs/acuan/` (alur bisnis, daftar fungsi, gap analysis G-01..G-13, rekomendasi prioritas).
- Skema DB terbaru di `docs/database/schema.dbml`, diambil dari database live.
- `CLAUDE.md`: panduan repo untuk asisten AI (perintah, aturan state offline, gotcha Supabase).

## Catatan

Perintah yang dipakai untuk setup database ada di [`../cara-menjalankan.md`](../cara-menjalankan.md).
