# Perubahan Skema Database per Perubahan

Ringkasan perubahan skema untuk tiap perubahan di `docs/changes/`. Skema lengkap ada di [schema.dbml](schema.dbml). Migration dijalankan satu per satu dengan `npx supabase db query --linked -f <file>`, urutannya sesuai nama file.

| # | Perubahan | Migration | Perubahan skema |
|---|---|---|---|
| 01 | Rebrand dan setup Supabase | Tidak ada migration baru | Hanya urutan setup DB kosong: `seed.sql` harus dijalankan sebelum `20260610_database_driven_auth`, dan `ALTER TABLE storage.objects` di `schema.sql` di-comment |
| 02 | Kas, total nota, login | `20261223000001`, `20261223000002` | Lihat [02](#02-kas-total-nota-login) |
| 03 | Kapster dan komisi | `20261223000003`, `20261223000004` | Lihat [03](#03-kapster-dan-komisi) |
| 04 | Antrean walk-in | `20261223000005` | Lihat [04](#04-antrean-walk-in) |
| 05 | Edit layanan dan durasi | Tidak ada | Perbaikan di client, kolom `duration_minutes` sudah ada |
| 06 | Booking, riwayat, void PIN | `20261228000006` | Lihat [06](#06-void-wajib-pin-owner) |
| 07 | Tampilan tablet | Tidak ada | Hanya tampilan |
| 08 | Produk, stok, kategori | `20261228000007`, `20261228000008` | Lihat [08](#08-produk-ritel-stok-dan-kategori) |
| 09 | Sinkron shift dan pelanggan offline | Tidak ada | Perbaikan di client (payload disesuaikan dengan kolom yang ada) |
| 10 | Struk WhatsApp | Tidak ada | Kolom `transactions.customer_phone` sudah ada, sekarang diisi saat checkout |
| 11 | Tip dan kas keluar | `20261229000009`, `20261229000010` | Lihat [11](#11-tip-dan-kas-keluar) |
| 12 | Unduh laporan CSV dan rekap shift | Tidak ada | Hanya membaca kolom yang sudah ada (`cash_shifts.expected_cash`/`actual_cash`, `transactions.shift_id`, `cash_movements.shift_id`) |

## 02. Kas, total nota, login

`20261223000001_fix_totals_and_shift_cash.sql`
- `transaction_items.quantity` (integer, default 1): kolom baru. Sebelumnya client sudah mengirim kolom ini, tapi kolomnya belum ada di database, jadi insert item ditolak.
- Unique `(transaction_id, service_id)` di `transaction_items`, supaya replay antrean tidak membuat item dobel.
- `cash_shifts.operator_name`: kolom baru untuk nama kasir.
- Index `idx_transactions_shift_id`.
- Trigger `fn_recalculate_and_validate_transaction_total`: total dihitung `SUM(harga_jual × quantity)`.

`20261223000002_fix_audit_terminal_uid.sql`
- Fungsi `fn_log_table_activity`: `performed_by` diisi `auth.uid()` hanya kalau id itu ada di `public.users`, selain itu `NULL`. Ini memperbaiki error FK yang membuat nota gagal jadi `Done`.

## 03. Kapster dan komisi

`20261223000003_rename_therapists_to_barbers.sql`
- Tabel `therapists` diganti nama menjadi `barbers`, dan `appointments.therapist_id` menjadi `barber_id`. Constraint, index, policy, dan fungsi `fn_prevent_appointment_overlap` ikut diganti nama.

`20261223000004_barber_commission.sql`
- `barbers.commission_rate` (0–100 persen).
- `transaction_items`: kolom baru `barber_id`, `commission_rate`, dan `commission_amount`. Unique key diganti dari `(transaction_id, service_id)` menjadi `(transaction_id, service_id, barber_id)`.
- Trigger `trg_calculate_item_commission`: menyalin persen komisi kapster ke item dan menghitung nominal komisinya.
- RPC `get_barber_commission_report(p_start, p_end)`.

## 04. Antrean walk-in

`20261223000005_walkin_queue.sql`
- Tabel baru `walkin_queue`:
  - `queue_date`, `queue_no` (unik per tanggal), `customer_name`, `service_id`, `preferred_barber_id`, `barber_id`, `transaction_id`;
  - `status`: `Waiting` / `Serving` / `Done` / `Cancelled`;
  - waktu dipanggil dan waktu selesai.
- RLS: Owner dan Kasir boleh mengelola tabel ini.
- `barbers.is_on_break`: kolom baru, diubah lewat RPC `set_barber_break` karena Kasir hanya boleh membaca `barbers`.

## 06. Void wajib PIN Owner

`20261228000006_void_owner_pin.sql`
- Tabel `owner_pins`: menyimpan hash bcrypt PIN Owner. RLS aktif tanpa policy, jadi tabel ini hanya bisa diakses lewat RPC.
- Tabel `void_pin_attempts`: catatan percobaan PIN, untuk membatasi tebakan.
- RPC `set_owner_pin`, `has_owner_pin`, dan `void_transaction(id, alasan, pin)`.
- Trigger `trg_guard_transaction_void`: menolak status `Voided` yang ditulis tanpa lewat RPC.

## 08. Produk ritel, stok, dan kategori

`20261228000007_retail_products_stock.sql`
- `services`: kolom baru `jenis` (`Jasa`/`Produk`), `stok`, dan `stok_minimum`.
- Tabel baru `stock_movements`:
  - `change`: jumlah, plus untuk masuk dan minus untuk keluar;
  - `reason`: `Sale` / `Void` / `Restock` / `Adjustment`;
  - `transaction_id` dan `note`.
- Trigger `trg_apply_stock_movement`: mengubah `services.stok` setiap ada catatan baru.
- Trigger `trg_sync_transaction_stock`: membuat catatan `Sale` saat nota `Done` dan `Void` saat nota dibatalkan.
- RLS: Owner dan Kasir boleh membaca. Hanya Owner yang boleh menambah `Restock`/`Adjustment`.

`20261228000008_service_categories.sql`
- Tabel baru `service_categories`: `nama` (unik di antara kategori aktif), `urutan`, `is_active`.
- Trigger `trg_service_category_guard`:
  - ganti nama kategori ikut mengganti `services.kategori`;
  - kategori tidak bisa dinonaktifkan kalau masih dipakai layanan aktif.
- RLS: Owner dan Kasir boleh membaca. Hanya Owner yang boleh mengubah.

## 11. Tip dan kas keluar

`20261229000009_cash_movements.sql`
- Tabel baru `cash_movements`:
  - `shift_id`, `tipe` (`Tip` / `Kas Keluar`), `amount` (> 0);
  - `metode`, `barber_id`, `transaction_id`, `keterangan`, `operator_name`.
- Aturan di database:
  - `Tip` wajib punya kapster.
  - `Kas Keluar` selalu tunai, tanpa kapster, dan wajib ada keterangan.
- RLS: Owner dan Kasir boleh membaca dan menambah. Catatan tidak bisa diubah atau dihapus.

`20261229000010_cash_movements_transfer.sql`
- `metode` sekarang boleh `Tunai` / `QRIS` / `Transfer`, mengikuti cara bayar nota.
- Unique index `uq_cash_movements_tip_transaction`: maksimal satu tip per nota.
