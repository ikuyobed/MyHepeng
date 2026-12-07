# MyHepeng — Database

Migrasi: `supabase/migrations/` (urut: core schema → security/RLS → views & fungsi → realtime). PostgreSQL 15+.

## 1. Konvensi

- PK `uuid`. Setiap tabel keuangan punya `user_id`.
- Uang `bigint` minor unit. Minor unit mengikuti ISO 4217: **IDR = 2**, JPY = 0, lainnya 2. Jadi Rp1.600.000 disimpan `160000000`. UI boleh menyembunyikan desimal Rupiah.
- Kurs `numeric(30,12)`, arti: 1 `base` = `rate` `quote`.
- Timestamp `timestamptz` (UTC); konversi zona waktu dilakukan di tampilan.
- Pembulatan konversi: half away from zero (`convert_minor`).
- Enum diganti `text + CHECK` agar migrasi lebih mudah.

## 2. Semantik transaksi

| Tipe | Efek saldo | Masuk laporan pemasukan/pengeluaran? |
|---|---|---|
| income | + `amount` di source wallet | Ya (pemasukan) |
| expense | − `amount` di source wallet | Ya (pengeluaran) |
| transfer | − `amount` di source, + `destination_amount` di destination | **Tidak** |
| adjustment | `amount` bertanda (+/−) di source wallet | **Tidak** |

Saldo: `current = opening_balance + Σ delta` (view `wallet_balances`).

## 3. Invarian dan tempat penegakannya

| Invarian | Penegak |
|---|---|
| Nominal > 0 (kecuali adjustment ≠ 0) | CHECK `tx_amount_sign` |
| Transfer punya tujuan ≠ sumber, tanpa kategori | CHECK `tx_transfer_shape` |
| Wallet/kategori/batch milik user yang sama | FK komposit `(id, user_id)` |
| Mata uang transaksi = mata uang wallet; transfer satu mata uang → nominal sama | Trigger `validate_transaction` |
| Tipe kategori = tipe transaksi | Trigger `validate_transaction` |
| Mata uang wallet tidak berubah bila sudah ada transaksi | Trigger `guard_wallet_update` |
| Tidak ada duplikat impor/sync | Unique `(user_id, source_wallet_id, external_transaction_id)` |
| Retry klien tidak menggandakan | Unique `(user_id, idempotency_key)` |
| File CSV sama tidak diimpor dua kali | Unique parsial `import_batches` (status completed) |
| Wallet bertransaksi tidak bisa dihapus | FK `on delete restrict` → arsipkan (`is_active=false`) |

## 4. Matriks RLS

| Tabel | Pemilik dapat |
|---|---|
| wallets, categories, budgets, transactions, import_batches, transaction_attachments | CRUD |
| user_profiles | select, update |
| notifications | select, update, delete (insert oleh server) |
| wallet_connections, sync_logs, audit_logs | select saja (ditulis server/trigger) |
| currencies, exchange_rates | select saja |
| `anon` | tidak ada akses |

Storage: bucket privat `attachments`, path `{user_id}/{transaction_id}/{file}`, maks 5 MB, JPEG/PNG/WebP/PDF.

## 5. Penyimpangan dari spesifikasi awal

Ditambahkan karena dibutuhkan fitur yang diminta: `transactions.idempotency_key`; `budgets.is_archived`; `import_batches.skipped_rows` dan `error_report`; `notifications.dedupe_key`; tabel `audit_logs`; unique `wallet_connections(wallet_id)`; default `connection_status = 'manual_only'` (tidak mengklaim terhubung).

## 6. Ditunda

- `recurring_rules` (transaksi berulang).
- Lampiran bukti transaksi: bucket Storage dan tabel sudah ada, UI/endpoint unggah belum.
- Tes pgTAP tambahan: skenario hapus akun (cascade tidak boleh gagal oleh trigger audit) dan RLS per tabel. Pemakaian budget dihitung di API (`computeUsage`), bukan view SQL.
- Seed DEMO — setelah Phase 3.

## 7. Status verifikasi

Migrasi dan tes `supabase/tests/invariants.test.sql` (15 asersi pgTAP) **belum dijalankan** terhadap PostgreSQL. Langkah pertama: `supabase start && supabase db reset && supabase test db`; perbaiki error bila ada.
