# MyHepeng — Integrasi Eksternal

## 1. Prinsip

Hanya baca-saja. Tidak ada scraping, endpoint tidak resmi, atau pengumpulan PIN/OTP/password. Tidak ada klaim "terhubung" sebelum benar-benar diuji. Integrasi tidak tersedia → status **MANUAL ONLY** (CSV atau input manual). Server mengembalikan `NOT_SUPPORTED` untuk `connections/:provider/start` dan `sync` selama belum ada adapter resmi yang terverifikasi.

## 2. Status kemampuan provider wallet/bank

Belum ada provider yang diverifikasi; semua berstatus **MANUAL ONLY**.

| Provider | API resmi untuk transaksi pribadi | Format ekspor CSV | Status |
|---|---|---|---|
| GoPay, DANA, OVO, ShopeePay | Belum diperiksa | Belum diperiksa | MANUAL ONLY |
| BCA, BRI, Mandiri, BNI | Belum diperiksa | Perlu contoh statement dari pengguna | MANUAL ONLY |

Sebelum membuat adapter API (Phase 7), periksa dokumentasi resmi: jenis akses, apakah transaksi **pribadi** (bukan merchant) dapat dibaca, mekanisme OAuth/partner, syarat persetujuan. Catat hasil, tanggal, dan sumber di tabel ini.

## 3. Kurs mata uang

Antarmuka adapter: `RateProvider.fetchRates(base, quotes) → { QUOTE: "desimal" }` (`supabase/functions/_shared/server/rates.ts`).

**Provider saat ini: Frankfurter** (`https://api.frankfurter.dev`, tanpa API key, dapat di-host sendiri lewat `EXCHANGE_RATE_BASE_URL`).

- Data berupa **kurs referensi** yang diperbarui berkala (bukan kuotasi pasar per detik). "Live" di MyHepeng berarti kurs terbaru yang tersedia dari provider dan belum melewati `expires_at`.
- Permintaan: `GET /v2/rates?base=USD&quotes=IDR,EUR,…`. Bentuk respons v2 (array baris `{date, base, quote, rate}`) **disimpulkan dari dokumentasi publik dan belum diuji terhadap API langsung** dari lingkungan pembuatan. Parser (`parseFrankfurter`, diuji unit) menerima bentuk v2 dan v1 (`{rates:{…}}`) dan gagal keras bila kurs yang diminta tidak ada, sehingga sistem jatuh ke kurs tersimpan berstatus **STALE**.
- Cakupan 8 mata uang proyek (IDR, USD, EUR, SGD, JPY, GBP, AUD, MYR) belum dikonfirmasi terhadap daftar mata uang provider — uji pada panggilan pertama.
- Pivot **USD**: hanya pasangan USD→X yang diambil; pasangan lain dihitung (langsung, kebalikan, atau silang) oleh `resolveRate`.
- Cache: tabel `exchange_rates`, TTL `EXCHANGE_RATE_TTL_SECONDS` (default 3600). Segar otomatis saat dibutuhkan (lazy) dan terjadwal lewat function `refresh-rates` (header `x-cron-secret`).
- Kurs tidak berubah → baris terakhir hanya diperpanjang (`fetched_at`, `expires_at`); baris baru hanya saat kurs berubah, jadi histori berisi titik perubahan.
- Gagal ambil → pakai kurs valid terakhir; respons `status: "STALE"`; UI menandai STALE. Tidak ada kurs sama sekali → `503 RATE_UNAVAILABLE` (transaksi non-IDR tidak dibuat dengan kurs karangan).
- Mengganti provider = menambah satu kelas adapter; tidak ada perubahan skema.

Penjadwalan (contoh, setelah deploy): jadwalkan `POST /functions/v1/refresh-rates` tiap jam dengan header `x-cron-secret` memakai Supabase Cron/pg_cron + pg_net.

## 4. Pipeline impor CSV

1. Unggah (maks 5 MB teks), hitung `sha256` file; file yang sama tidak bisa diimpor dua kali ke wallet yang sama.
2. Pemetaan kolom dari pengguna (`CsvMapping`): kolom tanggal + format, deskripsi, nominal (bertanda / debit-kredit / nominal+penanda arah), ID transaksi opsional, pemisah desimal, baris pembuka. Format bank **tidak ditebak**; dibuat dari statement sah milik pengguna.
3. Pratinjau: baris baru, duplikat yang dilewati, dan laporan error per baris.
4. Duplikat: `external_transaction_id` dari file bila ada; bila tidak, `csvhash:` + sha256 dari `tanggal|nominal|deskripsi#urutan-kemunculan`.
5. Konfirmasi: insert per potongan 200 baris (tiap potongan atomik), kurs snapshot satu kali per batch, hasil dicatat di `import_batches`. Potongan gagal dilaporkan di `error_report`, potongan lain tetap masuk.

Transaksi hasil impor bertipe income/expense menurut tanda nominal; transfer antar-wallet perlu dikoreksi manual.

## 5. Webhook provider resmi (bila ada kelak)

Verifikasi signature → cek timestamp (jendela toleransi) → cek idempotensi (event id) → proses → tulis `sync_logs`. Gagal verifikasi → tolak tanpa detail. Endpoint sekarang `501`.

## 6. Status koneksi

`manual_only` (default) · `not_supported` · `pending_authorization` → `connected` ⇄ `syncing` → `sync_failed` · `disconnected`. Hanya server yang menulis `wallet_connections`/`sync_logs`.
