# Cara menjalankan

## Prasyarat

- Node.js 18+ dan npm
- Project Supabase sendiri (cloud) dan Supabase CLI (`npx supabase`). Docker tidak diperlukan.

## 1. Pasang dependensi

```bash
npm install
```

## 2. Environment

Buat `.env.local` di root (sudah di-ignore git, **jangan di-commit**):

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
VITE_AUTH_SESSION_SECRET=<string acak panjang>
```

Service role key tidak boleh memakai prefix `VITE_`. Password akun terminal hanya disimpan sebagai secret Supabase.

## 3. Siapkan database

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
```

`supabase db push` tidak dipakai karena folder `supabase/migrations/` berisi file non-migration. Jalankan satu per satu:

```bash
npx supabase db query --linked -f supabase/schema.sql
# migration bertimestamp sebelum 20260610, urut nama file
npx supabase db query --linked -f supabase/seed.sql
# sisa migration, urut nama file (termasuk 20261223000001 sampai 20261223000005)
npx supabase db query --linked -f supabase/seed_services.sql
```

Urutan lengkap dan alasannya ada di bagian Database di [`CLAUDE.md`](../CLAUDE.md). Untuk perintah yang mengubah database, CLI di mode agen meminta konfirmasi; tambahkan `--yes` bila Anda sendiri yang menjalankannya.

## 4. Akun terminal dan Edge Function

1. Di Supabase Auth buat dua akun: `cashier-terminal@fenina.com` dengan `user_metadata.role = "Kasir/Front Desk"`, dan `owner-terminal@fenina.com` dengan `user_metadata.role = "Owner/Manager"`.
2. Set secret lalu deploy:

```bash
npx supabase secrets set TERMINAL_PASSWORD=<password akun terminal>
npx supabase functions deploy authenticate --use-api
npx supabase functions deploy sync_transactions --use-api
```

## 5. Jalankan

```bash
npm run dev      # http://localhost:3000, bisa dibuka dari tablet satu Wi-Fi
```

Login memakai data seed: kasir `kasir@fenina.com` / `kasirpassword`, owner `owner@fenina.com` / `ownerpassword`. Ganti password ini untuk penggunaan nyata.

## Pemeriksaan

```bash
npm run lint       # type check
npx vitest run     # unit test
npm run test:e2e   # Playwright
npm run build      # build produksi + service worker
```
