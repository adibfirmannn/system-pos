# 03 — Pilih kapster per layanan dan laporan komisi

- Commit: `eca6263` (`feat: pilih kapster per layanan, komisi, dan dokumentasi README`)
- Tanggal: 2026-12-23
- Gap acuan: G-03

## Tujuan

Setiap layanan di keranjang dikerjakan oleh satu kapster tertentu, dan Owner bisa melihat komisi tiap kapster per periode.

## Keputusan desain

- **Komisi per kapster** (satu persen per kapster), dihitung dari `harga_jual × qty` sebelum diskon nota.
- **Tabel `therapists` diganti nama menjadi `barbers`** (kolom `therapist_id` menjadi `barber_id`). Database ini dev lokal, bukan produksi. Di layar istilahnya **Kapster**.
- Persen komisi di-*snapshot* ke item saat transaksi ditulis. Mengubah persen kapster tidak mengubah transaksi lama.

## Yang ditambahkan

- Migration `20261223000003_rename_therapists_to_barbers.sql`: rename tabel, kolom, constraint, index, policy, dan fungsi `fn_prevent_appointment_overlap`.
- Migration `20261223000004_barber_commission.sql`:
  - `barbers.commission_rate` (0–100);
  - `transaction_items.barber_id`, `commission_rate`, `commission_amount`;
  - unique item menjadi (transaksi, layanan, kapster);
  - trigger `fn_calculate_item_commission`;
  - RPC `get_barber_commission_report(p_start, p_end)` (hanya `authenticated`).
- Keranjang: dropdown kapster di tiap baris. Layanan yang sama dengan kapster berbeda menjadi baris terpisah. Checkout dikunci sampai semua baris punya kapster. Nota menampilkan "Kapster: …".
- Kapster default (dipakai ulang untuk layanan berikutnya) di-reset setelah nota ditutup, agar komisi tidak salah orang.
- Janji temu "Selesaikan & Bayar di POS" membawa kapster ke keranjang.
- Menu Staf & Kapster: kolom dan input persen komisi.
- Dashboard (Owner saja): laporan komisi dengan periode Hari Ini, 7 Hari, Bulan Ini, atau rentang tanggal, total, dan unduh CSV.
- File baru: `src/utils/cartLines.ts`, `src/utils/commissionReport.ts`, `src/hooks/useBarberCommissionReport.ts`, `src/components/BarberCommissionReport.tsx`, beserta test unit.

## Yang diperbaiki sekalian

- Service worker tidak punya handler `CREATE_BARBER`/`UPDATE_BARBER` (dulu terapis), sehingga kapster yang dibuat saat service worker aktif tidak pernah sampai ke database. Handler ditambahkan di `src/sw.js`.
- Antrean lama bernama `CREATE_THERAPIST`/`UPDATE_THERAPIST` dan `therapist_id` dinormalisasi di `batchCoalesceMutations`.

## Hasil uji

- `npm run lint` bersih; `npx vitest run` 81 test lulus.
- Uji end-to-end di browser (online dan offline lalu sinkron): komisi 40% menghasilkan Rp60.000, Rp16.000, dan Rp26.250 sesuai hitungan; ubah persen tidak mengubah transaksi lama; laporan dan CSV sesuai.

## Belum teruji penuh

Reset kapster default setelah menutup nota hanya diperiksa lewat pembacaan kode.
