# 02 — Perbaikan kas laci, total belanja, nota, login, dan pemasangan logo

- Commit: `5d718c1` (`fix: perbaiki kas laci, total belanja, nota, dan login; pasang logo`)
- Tanggal: 2026-12-23
- Gap acuan: G-06 (shift kas dan laci)

## Yang diperbaiki

| Masalah | Penyebab | Perbaikan |
|---|---|---|
| Login macet di "Memverifikasi" | `onAuthStateChange` menunggu IndexedDB saat supabase-js memegang auth lock, sehingga deadlock | Pekerjaan di dalam callback ditunda dengan `setTimeout` |
| Semua request jalan sebagai `anon`, tulis ditolak RLS (42501) | Token dari Edge Function `authenticate` tidak pernah dipasang ke client | Edge Function sekarang juga mengembalikan `refresh_token`; client memanggil `supabase.auth.setSession`. Logout memakai `signOut({ scope: 'local' })` |
| Update transaksi ke `Done` ditolak (409) | Trigger audit mengisi `performed_by` dengan `auth.uid()` akun terminal, yang bukan id di `public.users` (FK gagal) | Migration `20261223000002`: kolom diisi `NULL` bila id tidak ada di `public.users` |
| Total belanja salah | Total tidak dihitung ulang di server | Migration `20261223000001`: trigger `fn_recalculate_and_validate_transaction_total` menghitung `SUM(harga_jual × qty)` dikurangi diskon saat status `Done` |
| Kas yang diharapkan di laci salah | Transaksi tidak terhubung ke shift | `shift_id` ikut dikirim saat checkout; ringkasan shift dihitung di `selectShiftSummary` (kas awal + penjualan tunai) |
| Dobel klik bayar membuat transaksi ganda | Tombol checkout tidak dikunci | `isProcessing` mengunci tombol |
| Nota: baris "Metode" selalu "Cash" | Label pembayaran tidak dipakai | Memakai `paymentLabel`; nomor nota diambil dari id transaksi; profil toko dipindah ke `src/config/shopProfile.ts`; perbaikan urutan hooks |
| Replay antrean offline bisa menggandakan data | Replay tidak idempotent | Urutan Draft → item → Done, upsert dengan `on_conflict`, di `syncEngine.js` dan `sw.js` |

## Yang ditambahkan

- Logo Black Barber: `public/brand/logo.png` (penuh) dan `logo-mark.png` (ikon bulat). Dipakai di sidebar, halaman login, favicon, `apple-touch-icon`, dan ikon PWA (any dan maskable).
- Token warna `brand-black` (`#111111`) di `src/index.css`.
- Test unit `src/utils/shiftSummary.test.ts`.
- Pembaruan `docs/database/schema.dbml` dan `CLAUDE.md`.

## Cara memverifikasi

`npm run lint`, `npx vitest run`, lalu di browser: buka shift, checkout tunai, cek total di nota dan di dashboard.
