# 07 — Tampilan responsif tablet & HP: tombol 48px, menu samping, tabel

- Commit: branch `fix/tampilan-responsif` (`fix: rapikan tampilan responsif tablet dan HP`)

## Masalah

Aturan proyek menetapkan tombol sentuh minimal 48px (ukuran nyaman jari di tablet Android), tetapi banyak tombol warisan AuraDesk lebih kecil. Audit di browser (768px dan 1280px) menemukan 10–18 elemen di bawah 48px di setiap tab, misalnya menu samping 37px, tombol metode bayar 40px (catatan F-10), chip kategori 32px, ikon tutup dan panah tanggal 22–24px, dan tombol periode dashboard 23px.

## Yang diperbaiki

- Menu samping: tombol Pemesanan POS Cepat, item navigasi, dan Sistem Keluar jadi 48px.
- Header: lonceng notifikasi 48×48px; tombol "Sembunyikan" di banner notifikasi diberi area ketuk 48px dengan margin negatif, jadi tinggi banner tidak berubah.
- Login: input email/password 48px, tombol lihat password 48×48px (dengan `aria-label`).
- Terminal POS: kotak cari, Tutup Shift, form Buka Shift, pilih pelanggan, hapus item keranjang, metode bayar, dan Checkout.
- Basis Data Pelanggan, Katalog Layanan, Matriks Janji Temu, Pengaturan, Dashboard, dan Manajemen Pengguna: tombol tambah, tab, chip, filter, kotak cari, tombol paginasi, panah tanggal, dan tombol tutup panel.
- Ikon kecil tetap terlihat kecil; yang diperbesar area ketuknya (`w-12 h-12` + `flex` di tengah, kadang margin negatif supaya tata letak tidak bergeser).

## Menu samping ringkas di tablet

Sebelumnya menu samping selalu 260px. Di tablet portrait (768px) konten tinggal sekitar 508px, katalog layanan terpotong, dan teks header patah dua baris.

- **768–1023px**: menu samping jadi rel ikon 72px (logo, tombol +, ikon menu, avatar, ikon keluar). Nama menu tetap terbaca lewat `aria-label` dan `title`. Lebar konten di 768px naik dari ~508px ke ~696px.
- **≥1024px**: menu samping penuh 260px seperti sebelumnya.
- **HP (<768px)**: navigasi bawah dan laci "Lainnya" dihapus. Menu samping yang sama dipakai sebagai laci 260px lewat tombol di header; saat tertutup menu hilang total (tanpa rel ikon) supaya konten tetap selebar layar. Badge nama/role di header disembunyikan di HP karena sudah ada di menu samping.
- **Terminal POS di HP**: `isMobile` ternyata tidak pernah dikirim dari `App.tsx` ke `POSTerminalView`, jadi di HP tetap memakai tata letak desktop (keranjang 300px menutupi katalog). Sekarang katalog selebar layar, keranjang dibuka lewat tombol "Tinjau Keranjang" yang melayang di bawah (muncul kalau keranjang berisi) dan tampil sebagai bottom sheet. Tombol tutup bottom sheet jadi 48px. Di bottom sheet panel keranjang (`CartPanel inSheet`) ikut tinggi isinya dan yang digulir sheet-nya; sebelumnya daftar item terjepit (~115px) di antara bagian pelanggan, subtotal, dan checkout. Judul katalog dan tombol Riwayat/Tutup Shift turun ke baris baru kalau tidak muat. Teks keranjang kosong tidak lagi menyebut "di sebelah kiri".
- **Pengaturan & Sinkronisasi (Queue Inspector)**: tab Active Buffer / DLQ Quarantine / Telemetry Latency tidak lagi patah baris dan terpotong; di layar sempit tab bisa digeser ke samping. Padding panel dikecilkan di HP.
- **Tombol buka/tutup** (ikon panel) di kiri header untuk mengganti menu samping antara penuh 260px dan rel ikon 72px. Awalnya penuh di ≥1024px dan rel di 768–1023px. Di ≥1024px konten ikut bergeser; di 768–1023px menu yang dibuka menimpa konten dengan latar gelap, dan tertutup lagi saat menu dipilih atau latar diketuk. Pilihan tidak disimpan (kembali ke awal setelah reload).
- Header dipadatkan di bawah 1024px: label "Console View" disembunyikan, status jadi "Online", teks tidak patah baris. Padding konten 16px (32px di ≥1024px).
- Terminal POS: di 768px keranjang (300px) sekarang di samping katalog, bukan di bawahnya, jadi katalog tidak terpotong. Lebar keranjang 320px di ≥1024px dan 400px di ≥1280px (sebelumnya 380/420px), supaya katalog di 1024px tidak terlalu sempit.
- Tombol di banner darurat (hard failure dan karantina) ikut jadi 48px.

## Tabel tidak melebar

- Area konten (`main`) diberi `min-w-0`. Sebelumnya tabel lebar (mis. Akun Staff System, ~960px) mendorong seluruh area konten melebar keluar layar, padahal pembungkus tabel sudah `overflow-x-auto`. Sekarang tabel yang terlalu lebar hanya bisa digeser di dalam kartunya.
- Tabel Akun Staff System: di bawah 1280px kolom Username dan Email disembunyikan dan ditampilkan di bawah nama, jadi tabel muat tanpa digeser. Padding sel dikecilkan dari 24px ke 20px supaya di 1280px dengan menu samping terbuka tabel tetap muat.
- Basis Data Pelanggan: menu titik-3 di baris paling bawah terpotong oleh pembungkus tabel (`overflow-x-auto`), jadi tidak bisa diklik. Menu sekarang `fixed` mengikuti posisi tombol dan membuka ke atas kalau ruang di bawah kurang. Tombol titik-3 dan item menu jadi 48px; menu tertutup saat area lain diketuk atau digulir.

## Tes otomatis

`tests/touch-targets.spec.ts` (Playwright) login ke Supabase dev, membuka setiap tab di menu samping di lebar 768px dan 1280px, lalu gagal kalau ada tombol, tautan, input, atau select yang terlihat dan lebih kecil dari 48×48px (checkbox/radio dikecualikan). Tes hanya membaca data.

```bash
npx playwright test tests/touch-targets.spec.ts                                   # akun Kasir (default)
E2E_USER=owner@fenina.com E2E_PASSWORD=ownerpassword npx playwright test tests/touch-targets.spec.ts
```

Belum dicakup tes: isi modal dan form yang dibuka dari tombol (mis. form booking, tambah pelanggan, nota).

## Pengujian

- `npm run lint` bersih.
- Tes touch target lolos untuk akun Kasir dan Owner, di 768px dan 1280px (sebelum perbaikan: gagal dengan daftar elemen di atas).
- Cek visual di 768px: Terminal POS dan Matriks Janji Temu tidak rusak tata letaknya.
- Menu samping: lebar 72px di 768px dan 260px di 1024/1280px. Semua tab di 768px dan 1024px tidak melebar ke samping (halaman maupun area konten). Header tetap satu baris (tinggi 64px).
- Semua tabel (Dashboard, Pelanggan, Akun Staff, Daftar Kapster) diukur di 768/1024/1280px dengan menu samping terbuka dan tertutup: lebar tabel tidak melebihi kartunya.
