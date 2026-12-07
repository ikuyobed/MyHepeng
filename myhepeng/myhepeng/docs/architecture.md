# MyHepeng — Arsitektur

## 1. Gambaran

```
 Next.js (web)          Expo React Native (Android)
      \                        /
       '--- @myhepeng/api-client (tipe + Zod) ---'
                       |
            Supabase Edge Function `api`  (router /api/v1/*)
                       |
     .-----------------+------------------.
     |                 |                  |
 Supabase Auth   PostgreSQL (RLS)   Storage (bucket privat)
                       ^
                       |  service role (hanya server)
     jadwal: refresh kurs · sync · webhook provider resmi
```

Pihak eksternal: Currency Exchange API (lewat adapter), API resmi wallet/bank **jika terbukti tersedia**, file CSV dari pengguna.

## 2. Keputusan arsitektur

| Keputusan | Alasan | Konsekuensi |
|---|---|---|
| Satu Edge Function bernama `api` (router Hono) | Endpoint `/api/v1/*` konsisten, middleware auth/validasi dipakai bersama | URL: `/functions/v1/api/v1/...`. `verify_jwt=false` di gateway karena preflight CORS tidak membawa token; JWT diverifikasi middleware `requireAuth` |
| Login/registrasi lewat `supabase-js` langsung | Supabase Auth sudah menangani sesi & refresh; membungkusnya menambah risiko tanpa nilai | `/auth/*` di spesifikasi hanya dibuat bila ada kebutuhan (mis. `/auth/me`) |
| Edge Function memakai klien Supabase **dengan JWT pengguna** | RLS tetap berlaku sebagai lapis pertahanan kedua | `service_role` dibatasi: kurs, webhook, sync, referensi token |
| Uang `bigint` minor unit, kurs `numeric(30,12)` | Tidak ada galat floating point | Konversi/pembulatan berpusat di `convert_minor` (SQL) dan `packages/domain` |
| Saldo wallet = view (`wallet_balances`) | Selalu bisa direkonsiliasi dengan riwayat | Tidak ada kolom saldo yang bisa "melenceng" |
| Transfer = **satu baris** transaksi | Atomik tanpa transaksi multi-baris | Saldo kedua wallet berubah bersamaan |
| Snapshot kurs per transaksi | Laporan lama tidak berubah saat kurs berubah | `base_amount_minor`, `exchange_rate`, `exchange_rate_timestamp` tidak dihitung ulang |
| Signup ditutup setelah akun pemilik dibuat | Aplikasi single-user | Atur `enable_signup=false`; RLS per `user_id` tetap berlaku |
| Status koneksi hanya ditulis server | Klien tidak boleh "mengklaim" terhubung | Tabel `wallet_connections` read-only untuk klien |

Kompromi yang diketahui: karena klien boleh menulis `transactions` (di bawah RLS), pengguna yang memanipulasi PostgREST langsung dapat menulis snapshot kurs sendiri. Dampaknya hanya pada data miliknya. Constraint dan trigger tetap menjaga invarian inti (tanda nominal, bentuk transfer, mata uang wallet, kepemilikan lintas-tabel). Pengetatan opsional: cabut `insert/update` pada `transactions` dari `authenticated` dan paksa lewat Edge Function.

## 3. Alur penting

**Membuat transaksi.** Klien → `POST /transactions` (+ header `Idempotency-Key`) → validasi Zod → ambil kurs terakhir bila mata uang ≠ IDR → insert dengan snapshot → Realtime memicu invalidasi cache di perangkat lain.

**Kurs.** Permintaan selalu lewat backend. Ambil dari cache tabel `exchange_rates` bila `expires_at` belum lewat; bila tidak, panggil adapter provider. Gagal → pakai kurs valid terakhir dan kembalikan `status: "STALE"` + `fetched_at`. UI wajib menampilkan STALE.

**Impor CSV.** `preview` (parse, mapping kolom, deteksi duplikat, tanpa menulis transaksi) → pengguna konfirmasi → `confirm` (insert transaksi + `import_batches`, hash file mencegah impor ulang).

**Sinkron antar-platform.** Supabase Realtime pada `transactions` dan `wallets` → TanStack Query `invalidateQueries`. Fallback: refetch saat aplikasi kembali aktif dan saat pull-to-refresh.

## 4. Batas kepercayaan

- Klien: anon key + JWT pengguna. Tidak ada secret.
- Edge Function: memverifikasi JWT, memvalidasi input, kepemilikan dicek ganda (kode + RLS).
- Service role: hanya di Edge Function terjadwal/webhook; webhook memverifikasi signature, timestamp, dan idempotensi sebelum memproses.
- Token provider: disimpan di secret store; tabel hanya menyimpan referensi (`encrypted_token_reference`).
- Tidak pernah menyimpan PIN, OTP, atau password bank/wallet.

## 5. Kode bersama

`packages/domain` (logika murni, diuji `node --test`) dan `packages/shared` (skema Zod + tipe) adalah satu sumber kebenaran untuk web, Android, dan Edge Functions. Karena Edge Functions (Deno) tidak membaca workspace pnpm, `scripts/sync-edge-shared.mjs` menyalin keduanya ke `supabase/functions/_shared/` (dihasilkan; jangan diedit) sebelum `functions:serve`/`functions:deploy`.

## 6. Aturan dependensi monorepo

`apps/*` → `packages/*`. `packages/*` tidak mengimpor `apps/*`. `packages/domain` bebas dari I/O dan framework. UI web dan Android tidak berbagi komponen; yang dibagi adalah tipe, skema, domain, dan api-client.

## 7. Belum diputuskan

- Hosting web (mis. Vercel) dan pipeline build Android (EAS Build vs build lokal Gradle) untuk APK/AAB.
- Konfirmasi provider kurs (Frankfurter) terhadap API langsung: bentuk respons v2 dan cakupan 8 mata uang.
