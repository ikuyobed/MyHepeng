# MyHepeng — API `/api/v1`

Dilayani oleh Edge Function `api` (Hono). URL: `https://<project>.supabase.co/functions/v1/api/v1/...`.
Semua endpoint kecuali `/health` dan `/webhooks/*` wajib `Authorization: Bearer <access token Supabase>`.
Klien Supabase di dalam function memakai JWT pengguna, sehingga RLS berlaku; service role hanya untuk kurs, notifikasi, koneksi, dan hapus akun.

## Konvensi

```jsonc
// sukses
{ "data": { }, "meta": { "total": 120, "limit": 50, "offset": 0 } }
// gagal
{ "error": { "code": "VALIDATION_FAILED", "message": "…", "details": [ { "path": "amount_minor", "message": "…" } ] } }
```

- Nominal selalu `amount_minor` (integer, minor unit) + `currency_code`. Kurs dikirim sebagai **string** desimal.
- `POST /transactions` dan `/transactions/transfer` menerima header `Idempotency-Key` (8–100 karakter); retry dengan kunci sama mengembalikan transaksi yang sama (`meta.idempotent_replay`).
- Daftar memakai `limit` (maks 200) dan `offset`; `meta.total` = jumlah total.
- Kode galat utama: `UNAUTHENTICATED` 401, `VALIDATION_FAILED` 422, `NOT_FOUND` 404, `DUPLICATE`/`REFERENCE_CONFLICT` 409, `WALLET_HAS_TRANSACTIONS` 409, `RATE_UNAVAILABLE` 503, `NOT_SUPPORTED` 409/501.
- Mata uang transaksi ditentukan server dari wallet; snapshot kurs ke mata uang dasar dihitung server dan disimpan pada transaksi.

## Endpoint

| Grup | Endpoint | Catatan |
|---|---|---|
| Publik | `GET /health`, `POST /webhooks/:provider` | webhook → `501 NOT_SUPPORTED` (belum ada provider resmi terverifikasi) |
| Akun | `GET /auth/me`, `PATCH /profile`, `DELETE /account` | Register/login/logout/refresh memakai `supabase-js`. Mata uang dasar terkunci setelah ada transaksi (`409 BASE_CURRENCY_LOCKED`). `DELETE /account` butuh body `{"confirm":"HAPUS"}` |
| Referensi | `GET /currencies`, `GET/POST /categories`, `PATCH /categories/:id` | |
| Wallet | `GET/POST /wallets`, `GET/PATCH/DELETE /wallets/:id`, `GET /wallets/:id/balance`, `GET /wallets/:id/transactions`, `POST /wallets/:id/reconcile` | `DELETE` → `409 WALLET_HAS_TRANSACTIONS` bila sudah bertransaksi (arsipkan dengan `is_active=false`) |
| Transaksi | `GET/POST /transactions`, `GET/PATCH/DELETE /transactions/:id`, `POST /transactions/transfer` | Transfer lintas mata uang wajib `destination_amount_minor`. Transaksi `adjustment` tidak bisa diubah nominalnya |
| Impor | `POST /imports/csv/preview`, `POST /imports/csv/confirm` (alias `POST /transactions/import`), `GET /imports/history` | Stateless: klien mengirim CSV + mapping pada kedua langkah |
| Dashboard | `GET /dashboard`, `/dashboard/summary`, `/dashboard/statistics` | Query: `range=today|this_week|this_month|last_month|this_year` atau `from`+`to` (ISO); `bucket=day|month` |
| Kurs | `GET /exchange-rates`, `GET /exchange-rates/history`, `POST /exchange-rates/convert` | Respons memuat `status: LIVE|STALE`, `fetched_at`, `provider` |
| Budget | `GET/POST /budgets`, `PATCH/DELETE /budgets/:id` | Anggaran harus dalam mata uang dasar; `PATCH is_archived=true` untuk mengarsipkan |
| Koneksi | `GET /connections`, `GET /connections/:id/status`, `GET /connections/:id/logs`, `DELETE /connections/:id` | `POST /connections/:provider/start` dan `/:id/sync` → `409 NOT_SUPPORTED` |
| Ekspor | `GET /exports/transactions`, `GET /exports/reports` | CSV (sel diawali `= + - @` diberi apostrof) |

## Definisi angka dashboard

- **Total Balance** = jumlah saldo wallet aktif, dikonversi ke mata uang dasar dengan kurs terbaru; `balance_complete=false` bila ada wallet tanpa kurs.
- **Available Balance** = sama dengan Total Balance (belum ada konsep saldo tertahan).
- **Total Income / Expenses** = periode terpilih (default bulan ini, zona waktu pengguna), memakai snapshot kurs transaksi; transfer dan penyesuaian tidak dihitung.
- **Financial Savings** = Income − Expenses periode itu.
- **Monthly Budget** = anggaran total (tanpa kategori) pertama yang tidak diarsipkan, beserta sisa dan persentase.
