# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

POS kasir offline-first (PWA) yang sedang dikembangkan dari **AuraDesk** (POS salon & refleksi, upstream `lan090/system-pos`) menjadi **POS Barbershop untuk tablet Android**. Ada dua role: **Owner/Manager** (dashboard, katalog layanan, user, pengaturan, laporan) dan **Kasir/Front Desk** (transaksi, shift kas, pelanggan, jadwal). Satu repo: frontend React + Vite, backend sepenuhnya Supabase (Postgres + RLS, Auth, Edge Functions). Acuan pengembangan di `docs/acuan/`, skema DB di `docs/database/schema.dbml`.

## Commands

```bash
npm run dev          # Dev server Vite di http://localhost:3000 (host 0.0.0.0, bisa dibuka dari tablet satu Wi-Fi)
npm run build        # Production build + service worker PWA
npm run lint         # tsc --noEmit (type check — repo tidak punya ESLint)
npx vitest run       # Unit test (*.test.ts di src/)
npm run test:e2e     # Playwright (tests/*.spec.ts)
```

Supabase lewat CLI, **tanpa Docker** (project cloud sudah di-link):

```bash
npx supabase db query --linked --read-only "select ..."   # baca data/skema
npx supabase db query --linked -f <file.sql>              # jalankan SQL ke DB remote
npx supabase functions deploy --use-api                   # deploy Edge Function
npx supabase secrets set NAMA=nilai                       # secret Edge Function
```

## Stack

- **UI**: React 19, Tailwind v4 (`@tailwindcss/vite`, token di `src/index.css`), ikon `lucide-react`, animasi `motion`. Tidak ada library komponen — semua ditulis sendiri.
- **Build**: Vite 6 + `vite-plugin-pwa` (`injectManifest`, service worker di `src/sw.js`)
- **Backend**: Supabase — client tunggal di `src/lib/supabaseClient.ts`
- **Server state**: TanStack Query v5 + `PersistQueryClientProvider` (`networkMode: offlineFirst`), setup di `src/main.tsx`
- **Offline storage**: IndexedDB via `idb` — `src/utils/storageEngine.js`
- **Sinkronisasi**: `src/utils/syncEngine.js`
- **Client state lintas komponen**: Zustand — hanya `src/hooks/usePWAOrchestrator.js`
- **Routing**: tidak ada router — state `currentTab` di `App.tsx`
- **Test**: Vitest (+ `fake-indexeddb`), Playwright

## Supabase gotchas

- **`supabase db push` tidak bisa dipakai**: `migrations/` berisi file `.applied`, file kosong, dan file tanpa timestamp. Jalankan migration satu per satu dengan `db query --linked -f`.
- **`BEGIN ... ROLLBACK` lewat `db query` tidak aman untuk uji coba** — terbukti perubahan tetap tersimpan sebagian.
- **`ALTER` tabel milik Supabase** (`storage.objects`, `auth.*`) ditolak di cloud (`must be owner`). Hapus baris `storage.buckets` juga ditolak.
- **PostgREST cache skema**: setelah tambah kolom/fungsi, akhiri migration dengan `NOTIFY pgrst, 'reload schema';`, kalau tidak request baru dapat `PGRST204`/`PGRST202`.
- Edge Function deploy wajib `--use-api` (default-nya butuh Docker untuk bundling).

## Aturan state

Aturan mutlak: **setiap tulis data wajib punya jalur offline.**

Urutan pilihan:

1. **TanStack Query** → data dari Supabase untuk dibaca (dashboard, daftar). Baru dipakai di `useDashboardData` dan sebagian `App.tsx`; fitur baru ikuti pola ini.
2. **IndexedDB (`storageEngine`)** → cache lokal katalog/pelanggan/terapis dan **antrean mutasi offline** (`OFFLINE_MUTATION_QUEUE`, terenkripsi AES-GCM).
3. **Zustand** → HANYA status PWA/sync lintas komponen (`usePWAOrchestrator`). Jangan tambah store baru.
4. **`useState` lokal** → keranjang, modal, form, step UI.

Pola tulis data:

1. Online → tulis langsung ke Supabase.
2. Offline **atau** tulis online gagal → `safeAddToQueue({ type, payload })`.
3. `syncEngine` replay antrean saat online dengan urutan dependensi (shift/pelanggan/layanan dulu, transaksi, tutup shift terakhir). Gagal ≥5x atau ditolak server → **karantina**.

Tipe mutasi: `CREATE_TRANSACTION`, `UPDATE_TRANSACTION`, `CREATE_CASH_SHIFT`, `CLOSE_CASH_SHIFT`, `CREATE_CUSTOMER`, `UPDATE_CUSTOMER`, `DELETE_CUSTOMER`, `ADD_CUSTOMER_VISIT`, `CREATE_SERVICE`, `UPDATE_SERVICE`, `CREATE_BARBER`, `UPDATE_BARBER`, `SET_BARBER_BREAK`, `CREATE_APPOINTMENT`, `UPDATE_APPOINTMENT`, `CREATE_QUEUE_ENTRY`, `UPDATE_QUEUE_ENTRY`, `CREATE_STOCK_MOVEMENT`, `CREATE_CASH_MOVEMENT`, `CREATE_CATEGORY`, `UPDATE_CATEGORY`. Nama lama `CREATE_THERAPIST`/`UPDATE_THERAPIST` dan `therapist_id` di antrean lama dinormalisasi di `batchCoalesceMutations`. Catatan: `sw.js` menangani shift, pelanggan, transaksi, dan tip/kas keluar dengan karantina; tipe lain di `sw.js` yang ditolak server belum dikarantina. Tipe baru wajib ditangani di **tiga tempat** dengan payload yang sama: jalur online di komponen, replay di `syncEngine.js` (supabase-js), dan replay background sync di `src/sw.js` (REST langsung). Replay `CREATE_TRANSACTION` idempotent: upsert `Draft` (`ignoreDuplicates`) → upsert item (`on_conflict=transaction_id,service_id,barber_id`) → update ke `Done` hanya jika masih `Draft`.

Aturan antrean (lihat doc 09):

- **Kunci antrean** dibuat `queueRecordKey` (`utils/queueKey.js`): `CREATE_*` = id data (replay idempoten), tipe lain = `TIPE:id:uuid`. Jangan pakai id data sebagai kunci untuk tipe selain `CREATE_*`; tutup shift dulu menimpa buka shift karena ini.
- **HTTP 409** hanya dianggap "sudah ada" kalau kodenya `23505` (`isDuplicateConflict`). `23503` (relasi belum ada) juga 409 dan harus masuk karantina.
- **`PATCH`/`update` yang tidak mengenai baris tetap 200/204.** Kalau baris wajib ada (mis. tutup shift), minta baris balik (`.select()` / `Prefer: return=representation`) dan anggap gagal kalau kosong.
- **Payload replay** dibuat fungsi bersama di `syncEngine.js` (`buildCashShiftRow`, `buildCustomerRow`, dst.) dan dipakai di komponen, `syncEngine.js`, dan `sw.js`.
- **Di transaksi IndexedDB jangan `await` selain operasi IDB** (telemetry, fetch). Transaksi tertutup otomatis (`TransactionInactiveError`).

Akibatnya **error tulis online sering tidak terlihat** — payload yang ditolak Supabase diam-diam masuk antrean lalu gagal terus. Saat menguji fitur tulis, cek network/console, jangan cuma lihat UI.

## Struktur folder

```
src/
  App.tsx                  # Shell utama (~1.900 baris): auth, navigasi tab, sidebar, sync, data global
  main.tsx                 # QueryClient + persister, migrasi IndexedDB, service worker
  sw.js                    # Service worker (injectManifest)
  types.ts                 # Semua tipe domain (Treatment, CartItem, Customer, CashShift, ...)
  components/
    *View.tsx              # Satu file per tab: POSTerminalView, DashboardView, CustomerDBView, ...
    pos/                   # ProductCatalog, CartPanel, PaymentSelector, ReceiptModal, CustomerSelector
  hooks/                   # useAuth, useDashboardData, usePWA*
  lib/                     # supabaseClient.ts, imageCompressor.ts
  utils/
    storageEngine.js       # IndexedDB, antrean mutasi, enkripsi
    syncEngine.js          # Replay antrean, karantina
    dashboardSelectors.ts  # Fungsi murni angka dashboard (online + antrean offline)
    accessControl.ts       # Helper izin per role
    featureFlags.js        # Feature flag (mis. CHECKOUT_V2_ENABLED)
    crypto.ts              # PBKDF2 hash password
    telemetry/             # Pipeline telemetry + test
api/v1/telemetry.js        # Vercel serverless, tulis telemetry pakai service role key
supabase/
  schema.sql               # Skema dasar
  migrations/              # Migration bertimestamp
  seed.sql, seed_services.sql
  functions/               # Edge Functions (Deno): authenticate, sync_transactions
tests/                     # Playwright e2e
docs/
  acuan/                   # Alur bisnis, function list, gap analysis (G-01..G-13), prioritas
  database/schema.dbml     # Skema DB terbaru (dari database live)
```

## Konvensi kode

- **Bahasa**: teks UI, pesan error, dan dokumen dalam Bahasa Indonesia. Nama kolom DB campuran Indonesia (`nama_layanan`, `harga_jual`, `nama_lengkap`) — ikuti yang ada, jangan diterjemahkan.
- **Naming**: komponen dan file komponen PascalCase, default export. Util/hook camelCase.
- **Supabase client**: import dinamis `const { supabase } = await import('../lib/supabaseClient')` di handler. Jangan bikin client kedua.
- **Payload insert/update**: cocokkan dengan `docs/database/schema.dbml` — DB live adalah sumber kebenaran, bukan tipe di `types.ts`.
- **Uang**: Rupiah bulat (`Math.round`), tampilan `toLocaleString('id-ID')`.
- **Zona waktu**: laporan harian pakai Asia/Jakarta (`getAsiaJakartaStartOfDay` di `App.tsx`).
- **Selector dashboard**: fungsi murni di `dashboardSelectors.ts` yang menggabungkan data online **dan** antrean offline.
- **Feature flag**: lewat `getFlag()`/`setFlag()` di `featureFlags.js`, jangan akses `localStorage` langsung.
- **Brand**: nama **Black Barber**. Logo di `public/brand/` (`logo.png` penuh, `logo-mark.png` ikon bulat; latar `#111111` = token `brand-black`). Ikon PWA/favicon diturunkan dari `logo-mark.png`. Palet hitam–putih–abu-abu, font **Poppins**. Font Poppins dimuat dari Google Fonts (`@import` di `src/index.css`) — butuh internet saat pertama kali, setelah itu di-cache browser.
- **Styling**: Tailwind inline dengan kelas token (`bg-secondary`, `text-ink-soft`, `border-line`, `bg-tint`, ...). Jangan tulis hex baru di komponen; kalau butuh warna baru, tambah token di `@theme` di `src/index.css`. Pengecualian yang disengaja: warna semantik (hijau sukses, merah danger, emas, ungu status janji temu).
- **Target perangkat**: tablet Android 8–11 inci, landscape & portrait. Tombol sentuh minimal 48px. Cek di 768px dan 1280px.
- **Env vars** (`.env.local`, di-ignore git): client-side wajib prefix `VITE_` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_AUTH_SESSION_SECRET`). `SUPABASE_SERVICE_ROLE_KEY` hanya untuk `api/v1/telemetry.js`, **tanpa** prefix `VITE_`.

## Integrasi eksternal

**Supabase Auth (database-driven + akun terminal bersama)**:

- Client ambil salt lewat RPC `get_user_salt`, hitung PBKDF2-SHA256 100.000 iterasi (`utils/crypto.ts`), lalu RPC `verify_user_credentials` mencocokkan hash dengan `public.users`.
- Edge Function `authenticate` login ke salah satu dari 2 akun Supabase Auth bersama (`cashier-terminal@fenina.com` / `owner-terminal@fenina.com`) memakai secret `TERMINAL_PASSWORD`, lalu mengembalikan access token.
- Client wajib memanggil `supabase.auth.setSession({ access_token, refresh_token })` dengan token dari Edge Function — tanpa itu semua request berjalan sebagai `anon` (tulis ditolak RLS 42501, baca kosong).
- Callback `onAuthStateChange` jalan saat supabase-js memegang auth lock: **jangan `await` apa pun di dalamnya** (deadlock, login macet di "Memverifikasi"). Tunda kerjaan dengan `setTimeout`.
- `auth.uid()` = id akun terminal di `auth.users`, **bukan** id di `public.users`. Jangan dipakai untuk kolom FK ke `users` (lihat `fn_log_table_activity`).
- RLS membaca role dari `user_metadata.role` di JWT (`get_current_user_role()`), bukan `auth.uid()`. Semua kasir berbagi satu identitas Auth — identitas kasir sebenarnya di `transactions.processed_by` dan `cash_shifts.cashier_id`.
- Login offline: kredensial di-cache terenkripsi di IndexedDB (30 hari), di-salt dengan `VITE_AUTH_SESSION_SECRET`.
- Pengecekan izin di UI lewat `accessControl.ts`; penegakan sebenarnya di RLS.

**Edge Functions**: `authenticate` (login) dan `sync_transactions` (sync batch). Secret `TERMINAL_PASSWORD` lewat `supabase secrets set`, tidak pernah di file env.

**Vercel serverless** (`api/v1/telemetry.js`): menerima telemetry dari client, tulis ke `telemetry_logs` pakai service role key.

## Database

Skema lengkap di `docs/database/schema.dbml` (18 tabel). Cek di sana sebelum menulis payload, jangan diduplikasi di sini.

| Key | Value |
|-----|-------|
| Project | Supabase cloud, di-link lewat `npx supabase link` |
| Auth | JWT Supabase dari akun terminal bersama, role di `user_metadata.role` |
| Kasir | `kasir` / `kasirpassword` (input login masih `type=email` → pakai `kasir@fenina.com`) |
| Owner | `owner` / `ownerpassword` (atau `owner@fenina.com`) |

**Urutan setup DB kosong:** `schema.sql` → migration bertimestamp sebelum `20260610` → `seed.sql` → sisa migration → `seed_services.sql`. `seed.sql` harus sebelum `20260610_database_driven_auth` karena migration itu mengisi kredensial user seed. Setelah itu buat 2 akun terminal di Supabase Auth (dengan `user_metadata.role`) dan set secret `TERMINAL_PASSWORD`.

**Migration baru:** nama `YYYYMMDDHHMMSS_deskripsi.sql`, bungkus `BEGIN; ... COMMIT;`, idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`). RPC baru: tentukan `SECURITY INVOKER`/`DEFINER` dengan sengaja, set `search_path`, `GRANT EXECUTE` ke `authenticated` saja. Setelah skema berubah, perbarui `docs/database/schema.dbml`.

**Istilah:** di DB `barbers` / `barber_id` = **Kapster** di layar. Store IndexedDB tetap bernama `LOCAL_THERAPIST_CACHE` (sengaja tidak di-rename, butuh upgrade versi IDB).

**Business rules:**
- Total transaksi dihitung ulang di server oleh trigger `fn_recalculate_and_validate_transaction_total` (harga dari `services`) saat status jadi `Done`. Pola checkout online: insert `Draft` → insert `transaction_items` → update `Done`.
- Komisi kapster (G-03): setiap item layanan wajib punya kapster sebelum checkout. Trigger `fn_calculate_item_commission` meng-snapshot `barbers.commission_rate` ke item saat ditulis dan menghitung `commission_amount` = `harga_jual × quantity × rate / 100` (sebelum diskon nota). Ubah persen kapster tidak mengubah transaksi lama. Satu item unik per (transaksi, layanan, kapster).
- Antrean walk-in (G-02): tabel `walkin_queue`, satu kursi = satu kapster. Status kursi: Sedang Cukur (antrean `Serving` milik kapster itu), Istirahat (`barbers.is_on_break`, diubah lewat RPC `set_barber_break` karena Kasir hanya boleh baca `barbers`), selain itu Tersedia. Nomor urut harian dibuat di tablet (asumsi satu tablet). `useWalkinQueue` menggabungkan data server dengan perubahan lokal (cache query `walkin-queue-local`) berdasarkan `updated_at`, jadi tetap tampil saat offline. Checkout dari antrean menutup antrean dengan `transaction_id`.
- Booking di papan antrean: kartu kursi membaca janji temu hari ini (helper di `walkinQueue.ts`). Booking `In Progress` juga membuat kursi Sedang Cukur; tombol "Pelanggan Datang" mengubah status ke `In Progress` lewat `UPDATE_APPOINTMENT`. `appointment_ts` wajib ditulis dengan offset `+07:00` (`appointmentTsFromSlot`), jam tampil pakai `timeZone: 'Asia/Jakarta'`. Halaman Booking per tanggal: hanya booking pada tanggal yang dibuka yang tampil dan dicek bentroknya (`bookingDateKey`), booking baru memakai tanggal itu (`appointmentTsFromSlot(slot, now, ymd)`), tanggal lewat hanya bisa dilihat.
- Produk ritel (G-04): baris `services` dengan `jenis = 'Produk'`, ikut katalog POS dan trigger total. Item produk tanpa kapster (komisi 0). Stok hanya berubah lewat `stock_movements`: trigger membuat `Sale` saat nota `Done` dan `Void` saat dibatalkan; tambah stok/koreksi (`Restock`/`Adjustment`) oleh Owner lewat `CREATE_STOCK_MOVEMENT`. Stok boleh minus (penjualan offline baru mengurangi stok saat sinkron).
- Tip kapster dan kas keluar (doc 11): tabel `cash_movements` per shift (`Tip` wajib kapster, Tunai/QRIS/Transfer; `Kas Keluar` selalu tunai + keterangan), dicatat Kasir/Owner lewat `CREATE_CASH_MOVEMENT`, tanpa ubah/hapus. Tip utama diisi saat checkout dan disimpan setelah nota dengan `transaction_id` (maks. satu tip per nota). Tip tidak masuk total nota. Kas seharusnya = modal + penjualan tunai + tip tunai − kas keluar (`selectShiftSummary` + `mergeShiftCashMovements`).
- Kategori layanan: tabel `service_categories`, dikelola Owner lewat dialog Kelola Kategori (`useServiceCategories`). `services.kategori` tetap teks berisi nama kategori; ganti nama kategori ikut mengganti `services.kategori` lewat trigger. Hapus = `is_active=false`, ditolak server kalau masih dipakai layanan jasa aktif.
- Transaksi tidak pernah dihapus — pembatalan lewat status `Voided` (+ `voided_by`, `voided_at`, `void_reason`). Void wajib PIN Owner lewat RPC `void_transaction` (online saja, nota hari ini); trigger `trg_guard_transaction_void` menolak status `Voided` yang ditulis langsung. PIN diatur Owner lewat `set_owner_pin`, hash di `owner_pins` (tanpa policy RLS).
- Idempotency: transaksi dari antrean offline di-upsert berdasarkan id dari client (last-write-wins), supaya replay tidak menggandakan.

## Sebelum menyatakan selesai

- Jalankan `npm run lint` (type check) dan pastikan bersih.
- Jalankan `npx vitest run` kalau menyentuh `utils/`, `hooks/`, atau file yang punya test.
- Untuk alur tulis data: uji di browser, pastikan request ke Supabase tidak 4xx dan antrean offline tidak bertambah.
- Untuk perubahan skema: jalankan migration, verifikasi dengan query `--read-only`, perbarui `schema.dbml`.
- Jangan bilang "sudah selesai" untuk kode yang belum di-type-check atau dicoba.

## Jangan

- Jangan commit `.env*`, key Supabase, atau `TERMINAL_PASSWORD`.
- Jangan pakai prefix `VITE_` untuk service role key.
- Jangan pakai `supabase db push` atau `supabase start` — pakai `db query --linked -f`.
- Jangan tulis ke Supabase tanpa jalur fallback antrean offline.
- Jangan tambah tipe mutasi tanpa menangani replay-nya di `syncEngine.js`.
- Jangan percaya total dari client — total final dari trigger server.
- Jangan cek izin hanya di UI — penegakan wajib di RLS.
- Jangan hard-delete transaksi — pakai status `Voided`.
- Jangan tambah fitur diagnostik teknis ke layar kasir (G-13).
- Jangan bikin router atau store Zustand baru — ikuti pola `currentTab` dan TanStack Query.
- Jangan install library baru tanpa konfirmasi.
- Jangan pakai `any`. Kalau tipe belum jelas, tanya.
