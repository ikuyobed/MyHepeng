# MyHepeng

**Personal Finance Management System — _Your Money, Your Control._**

Aplikasi keuangan pribadi (satu pengguna) untuk **Web** (Next.js) dan **Android** (Expo) dengan satu backend Supabase.

## Status kode

| Bagian | Isi | Verifikasi di lingkungan pembuatan |
|---|---|---|
| `packages/domain` | uang (bigint), saldo/ledger, ringkasan, deret waktu, anggaran, kurs, parser & dedupe CSV | **42 tes lulus**, `tsc --strict` bersih |
| `packages/shared`, `packages/api-client` | skema Zod, tipe API, klien API | hanya cek sintaks (Zod tidak terpasang) |
| `supabase/migrations`, `supabase/tests` | skema, RLS, view/fungsi, realtime, 15 asersi pgTAP | **belum dijalankan** (tanpa PostgreSQL) |
| `supabase/functions/api`, `refresh-rates` | REST API `/api/v1`, adapter kurs | cek sintaks + impor/ekspor antar-modul; **belum dijalankan** (tanpa Deno/jaringan) |
| `apps/web`, `apps/mobile` | UI web (8 menu) dan Android (5 tab + tombol cepat) | hanya cek sintaks; **belum di-build** |

Tidak ada integrasi wallet/bank yang diklaim berfungsi: semua **MANUAL ONLY** (impor CSV / input manual). Kurs memakai Frankfurter dan bentuk respons API-nya belum diuji langsung.

### Belum ada
Unggah bukti transaksi (UI), transaksi berulang, pengiriman notifikasi ke perangkat (notifikasi anggaran dibuat di tabel `notifications`, belum ditampilkan di UI), impor CSV/anggaran di Android, integrasi API resmi wallet/bank (Phase 7), build APK/AAB dan deployment (Phase 10), tes integrasi/e2e.

## Prasyarat
Node.js ≥ 20, pnpm ≥ 9, Docker, Supabase CLI.

## Menjalankan
```bash
pnpm install
cp .env.example apps/web/.env.local      # isi NEXT_PUBLIC_*; salin juga ke apps/mobile/.env sebagai EXPO_PUBLIC_*
supabase start                           # Postgres + Auth + Storage + Realtime lokal
pnpm db:reset                            # terapkan migrasi
pnpm db:test                             # tes pgTAP
pnpm test:domain                         # tes logika domain
# supabase/.env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (dari `supabase status`), CRON_SECRET
pnpm functions:serve                     # API di http://127.0.0.1:54321/functions/v1/api/v1
pnpm --filter @myhepeng/web dev
pnpm --filter @myhepeng/mobile android
```
Akun pemilik dibuat lewat halaman Daftar; setelah itu set `enable_signup = false` di `supabase/config.toml`.

## Struktur
```
apps/web, apps/mobile     UI terpisah
packages/domain           logika murni (diuji)
packages/shared           skema Zod + tipe
packages/api-client       klien API bertipe
supabase/                 migrasi, functions (api, refresh-rates), tests, seed
scripts/                  sync-edge-shared.mjs
docs/                     architecture, database, api, integration
```
Dokumentasi: [architecture](docs/architecture.md) · [database](docs/database.md) · [api](docs/api.md) · [integration](docs/integration.md)

## Aturan emas
1. Uang = `bigint` minor unit; kurs = `numeric`. Tidak ada floating point untuk uang.
2. Saldo wallet **diturunkan** dari saldo awal + transaksi.
3. Transfer dan penyesuaian saldo bukan pemasukan/pengeluaran.
4. Tidak ada scraping, PIN, OTP, atau kredensial pengguna. Integrasi tidak tersedia → `MANUAL ONLY`.
5. Kurs kedaluwarsa ditandai `STALE`, tidak pernah disajikan sebagai live.
