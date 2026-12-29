# Black Barber — POS Barbershop (PWA offline-first)

POS kasir untuk barbershop yang jalan di tablet Android. Dikembangkan dari fork [AuraDesk](https://github.com/lan090/system-pos) (POS salon), dengan backend Supabase sendiri.

Ada dua role: **Owner/Manager** (dashboard, katalog layanan, kapster, laporan komisi) dan **Kasir/Front Desk** (transaksi, shift kas, antrean walk-in, pelanggan, jadwal). Aplikasi tetap bisa dipakai saat offline; data masuk antrean dan disinkronkan saat internet kembali.

**Stack:** React 19, TypeScript, Vite 6, Tailwind v4, TanStack Query, IndexedDB, Supabase (Postgres + RLS, Auth, Edge Functions).

## Mulai cepat

```bash
npm install
# buat .env.local (lihat docs/cara-menjalankan.md), lalu:
npm run dev        # http://localhost:3000
```

Setup database Supabase, akun terminal, dan Edge Function ada di [docs/cara-menjalankan.md](docs/cara-menjalankan.md). File `.env*` dan key Supabase tidak pernah di-commit.

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [docs/cara-menjalankan.md](docs/cara-menjalankan.md) | Cara menjalankan dari nol: env, database, Edge Function, perintah uji |
| [docs/changes/](docs/changes/) | Satu file per commit: apa yang diperbaiki dan ditambahkan |
| [docs/belum-selesai.md](docs/belum-selesai.md) | Fitur dan masalah teknis yang belum selesai |
| [docs/acuan/](docs/acuan/) | Alur bisnis, daftar fungsi, gap analysis (G-01..G-13), rekomendasi |
| [docs/database/schema.dbml](docs/database/schema.dbml) | Skema database terbaru |
| [docs/database/perubahan-skema.md](docs/database/perubahan-skema.md) | Ringkasan perubahan skema per perubahan (migration, tabel, kolom, trigger) |
| [CLAUDE.md](CLAUDE.md) | Panduan teknis repo: aturan state offline, konvensi, gotcha Supabase |

### Riwayat perubahan per commit

| # | Commit | Ringkasan | Dokumen |
|---|---|---|---|
| 01 | `48b69ba` | Rebrand ke Black Barber, perbaikan setup Supabase | [01-rebrand-dan-setup-supabase.md](docs/changes/01-rebrand-dan-setup-supabase.md) |
| 02 | `5d718c1` | Perbaikan kas laci, total belanja, nota, login; pasang logo | [02-fix-kas-total-nota-login-logo.md](docs/changes/02-fix-kas-total-nota-login-logo.md) |
| 03 | `eca6263` | Pilih kapster per layanan dan laporan komisi (G-03) | [03-kapster-dan-komisi.md](docs/changes/03-kapster-dan-komisi.md) |
| 04 | `feat/antrean-walkin` | Papan antrean walk-in dan status kursi (G-02) | [04-antrean-walkin-status-kursi.md](docs/changes/04-antrean-walkin-status-kursi.md) |
| 05 | `fix/layanan-durasi-edit` | Durasi layanan tersimpan benar dan tombol edit layanan | [05-edit-layanan-dan-durasi.md](docs/changes/05-edit-layanan-dan-durasi.md) |
| 06 | `feat/antrean-booking` | Booking tampil di papan antrean, check-in, perbaikan zona waktu janji temu, riwayat transaksi di Terminal POS, dan void wajib PIN Owner | [06-booking-riwayat-dan-void-pin.md](docs/changes/06-booking-riwayat-dan-void-pin.md) |
| 07 | `fix/tampilan-responsif` | Tampilan responsif: tombol sentuh minimal 48px (dijaga tes Playwright), menu samping bisa dibuka/tutup (rel ikon di tablet, laci di HP, navigasi bawah dihapus), tabel tidak melebar, Terminal POS dan Pengaturan rapi di HP | [07-tampilan-tablet.md](docs/changes/07-tampilan-tablet.md) |
| 08 | `feat/produk-kategori` | Produk ritel dan stok barang (G-04): bagian Layanan/Produk di katalog, stok berkurang otomatis saat nota selesai dan kembali saat void, tambah stok/koreksi oleh Owner, peringatan stok menipis; dialog konfirmasi hapus layanan; kelola kategori layanan oleh Owner; menu Riwayat (tab Transaksi dengan kartu ringkasan, tab Stok) | [08-produk-kategori-dan-riwayat.md](docs/changes/08-produk-kategori-dan-riwayat.md) |
| 09 | `fix/sinkron-shift-offline` | Sinkron offline: buka dan tutup shift masuk database sekali dengan urutan benar (juga lewat service worker), penolakan server masuk karantina, tambah/edit/hapus pelanggan offline tidak lagi ditolak, pelanggan yang dihapus tidak muncul lagi | [09-sinkron-shift-dan-pelanggan-offline.md](docs/changes/09-sinkron-shift-dan-pelanggan-offline.md) |
| 10 | `feat/struk-whatsapp` | Kirim struk lewat WhatsApp (tautan `wa.me`) dari modal struk dan cetak ulang Riwayat; nomor HP pelanggan tersimpan di nota | [10-struk-whatsapp.md](docs/changes/10-struk-whatsapp.md) |
| 11 | `feat/tip-kas-keluar` | Tip kapster langsung saat checkout (ikut cara bayar, tampil di struk) dan kas keluar per shift, terpisah dari omset; kas seharusnya saat tutup shift ikut menghitungnya, termasuk saat offline | [11-tip-dan-kas-keluar.md](docs/changes/11-tip-dan-kas-keluar.md) |
| 12 | `feat/laporan-shift-csv` | Rekap shift lama untuk Owner (penjualan, tip, kas keluar, selisih kas per shift) dan tombol Unduh CSV di Riwayat Transaksi, Stok, Tip & Kas Keluar, dan Shift | [12-unduh-laporan-dan-rekap-shift.md](docs/changes/12-unduh-laporan-dan-rekap-shift.md) |

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Dev server di port 3000 |
| `npm run build` | Build produksi + service worker |
| `npm run lint` | Type check (`tsc --noEmit`) |
| `npx vitest run` | Unit test |
| `npm run test:e2e` | Test end-to-end Playwright |

## Lisensi

MIT, lihat [LICENSE](LICENSE).
