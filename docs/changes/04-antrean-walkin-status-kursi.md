# 04 — Papan antrean walk-in dan status kursi

- Commit: branch `feat/antrean-walkin` (`feat: papan antrean walk-in dan status kursi`)
- Tanggal: 2026-12-23
- Gap acuan: G-02 (Critical)

## Tujuan

Sebagian besar tamu barbershop datang langsung tanpa booking. Kasir butuh satu layar untuk memberi nomor antrean, melihat kursi mana yang kosong, memanggil tamu berikutnya, lalu langsung membayar di kasir.

## Keputusan desain

- **Satu tablet dulu (opsi A).** Papan hanya dilihat kasir. Data tetap disimpan di server supaya nanti bisa dikembangkan ke beberapa tablet atau tampilan TV.
- **Satu kursi = satu kapster.** Tidak ada tabel kursi terpisah.
  - **Sedang Cukur**: kapster punya antrean berstatus `Serving`.
  - **Istirahat**: `barbers.is_on_break`.
  - Selain itu **Tersedia**.
- **Nomor antrean harian** (A001, A002, ...) zona Asia/Jakarta, dibuat di tablet supaya tetap jalan saat offline.
- **"Siapa saja"**: tamu yang tidak memilih kapster bisa dipanggil oleh kapster mana pun. Kapster memanggil nomor paling awal yang memilih dia atau "siapa saja".

## Yang ditambahkan

- Migration `20261223000005_walkin_queue.sql`:
  - tabel `walkin_queue` dengan RLS untuk Owner dan Kasir;
  - kolom `barbers.is_on_break`;
  - RPC `set_barber_break`. Kasir hanya boleh membaca `barbers`, jadi status istirahat diubah lewat RPC yang hanya menyentuh kolom itu.
- Menu **Antrean Walk-in** (sidebar dan navigasi bawah di layar kecil):
  - form tamu datang: nama (opsional), layanan (opsional), kapster atau siapa saja;
  - daftar tunggu dengan urutan dan lama menunggu, plus tombol batal;
  - kartu kursi per kapster: Panggil Berikutnya, Istirahat / Kembali, Selesai & Bayar.
- **Selesai & Bayar** membuka kasir dengan layanan dan kapster terisi. Setelah dibayar, antrean ditandai Selesai dan terhubung ke `transaction_id`.
- Jalur offline: mutasi `CREATE_QUEUE_ENTRY`, `UPDATE_QUEUE_ENTRY`, `SET_BARBER_BREAK` di `syncEngine.js` dan `sw.js`. Saat offline papan tetap tampil dari cache dan perubahan dikirim saat online.
- File baru: `src/utils/walkinQueue.ts` (+ test), `src/hooks/useWalkinQueue.ts`, `src/components/WalkinQueueView.tsx`.

## Hasil uji

- `npm run lint` bersih; `npx vitest run` 88 test lulus (7 test baru).
- Uji browser (Owner):
  - 3 tamu masuk antrean;
  - Andi memanggil A001 (memilih Andi);
  - Budi istirahat, tombol panggil terkunci, lalu kembali;
  - Budi memanggil A002 ("siapa saja");
  - Selesai & Bayar: keranjang terisi layanan dan kapster Budi, checkout tunai, nota "Kapster: Budi", dan di database A002 = Done dengan transaksi Done.
- Uji offline:
  - tambah A004, batalkan A003, dan Budi istirahat saat offline;
  - semuanya tampil di papan dan sampai ke server setelah online, tanpa karantina.
- Uji Kasir:
  - status istirahat lewat RPC dan panggil antrean diterima server (izin RLS benar).

## Batasan

- Nomor urut dibuat di tablet: aman untuk satu tablet saja.
- Belum ada estimasi waktu tunggu dan tampilan TV untuk pelanggan.
