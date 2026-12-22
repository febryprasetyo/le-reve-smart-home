# Design Spec: Integrasi Pengaturan UI, SQLite (`le-reve.db`), Hybrid Frigate CCTV & Paket Template Siap Jual

- **Tanggal:** 2026-12-22
- **Proyek:** Le Rêve Smart Home Dashboard (`web/`)
- **Status:** Draft untuk Review & Persetujuan Pengguna (SDD Step 4)
- **Lingkup Dokumen:** Arsitektur data, kontrak API, keamanan, UX antarmuka, dan distribusi Docker Compose tanpa mengubah kode aplikasi pada tahap ini.

---

## 1. Summary & Problem Statement

Dashboard **Le Rêve** (`web/`, Next.js 16.5.3, React 19.3.1, Tailwind CSS v4, Node.js 24.19.0) saat ini dirancang untuk satu rumah pribadi dengan sebagian besar konfigurasi tertanam langsung di kode dan environment:

- Kredensial `HA_URL` dan `HA_TOKEN` hanya dibaca dari `process.env` di `src/lib/ha-server.ts`.
- Pemetaan entity (`ENTITIES`) bersifat statis di `src/lib/entities.ts`, termasuk `lights`, `ac` (hanya 1 unit), `cameras`, `person`, `humidity`, `power`, `energyToday`, `security`, `prayer`, `calendar`, `network`, `internetSpeed`, dan `wifiDevices`.
- Beberapa referensi entity dan label area masih ditulis langsung di komponen UI: `binary_sensor.ping_mikrotik` di `src/components/BottomCards.tsx` dan label `(Carport & Teras)` di `src/components/InfoCards.tsx`.
- Kode lokasi cuaca `BMKG_ADM4` dibaca dari `process.env` dengan nilai bawaan `32.16.01.2001` di `src/app/api/weather/route.ts`.
- Konfigurasi jadwal sholat `PRAYER_CITY_ID`, `PRAYER_FALLBACK_LAT`, dan `PRAYER_FALLBACK_LON` dibaca dari `process.env` dengan nilai bawaan Kabupaten Bekasi di `src/app/api/today/route.ts`.
- Halaman `src/components/pages/PengaturanPage.tsx` masih bersifat *read-only* dan mengarahkan pengguna untuk menyunting `.env.local` serta `src/lib/entities.ts` secara manual lalu menjalankan ulang server.
- Proxy kamera (`src/app/api/camera/[entity]/route.ts`) baru mendukung snapshot `/api/camera_proxy/{entity}` dari Home Assistant, belum mendukung mode stream MJPEG maupun integrasi langsung ke Frigate API untuk riwayat event deteksi, thumbnail, dan klip video.

Kondisi ini menghambat distribusi Le Rêve sebagai template siap jual karena pembeli harus menyunting source code TypeScript dan berkas `.env` berulang kali. Spesifikasi ini memindahkan seluruh konfigurasi runtime ke antarmuka web (Setup Wizard 3 langkah dan menu Pengaturan terkunci kata sandi) yang disimpan secara persisten di SQLite lokal (`data/le-reve.db`).

---

## 2. Goals & Non-Goals

### Goals
1. **Konfigurasi Zero-Code untuk Pembeli:** Pembeli cukup menyiapkan `DASHBOARD_PASSWORD` dan `AUTH_SECRET` di `.env` (atau `docker-compose.yml`). Seluruh integrasi HA, Frigate, perangkat, lokasi, tarif listrik, modul, dan branding diatur dari browser.
2. **Penyimpanan Persisten SQLite (`data/le-reve.db`):** Memakai modul bawaan Node 24 `node:sqlite` (`DatabaseSync`) sehingga tidak memerlukan kompilasi dependency native C++ (aman untuk Windows, Linux x64, Raspberry Pi ARM64, dan Docker Alpine/Debian).
3. **Keamanan Kredensial & Akses Terkontrol:** Token HA dan kredensial Frigate dienkripsi dengan AES-256-GCM sebelum masuk ke SQLite, tidak pernah dikirim ke browser, dan semua mutasi pengaturan maupun pengujian koneksi wajib membuka kunci menggunakan `DASHBOARD_PASSWORD`.
4. **Arsitektur CCTV Hybrid (HA + Opsional Frigate Langsung):** Secara default semua kamera di HA berjalan melalui proxy `/api/camera/[entity]`. Bila URL Frigate dikonfigurasi, fitur tambahan aktif secara otomatis: sumber stream pilihan (`auto`, `ha`, `frigate`), toggle Snapshot / Live MJPEG via proxy server-side, serta riwayat event deteksi lengkap dengan thumbnail, snapshot berlabel, dan pemutaran klip MP4.
5. **Multi-Perangkat Dinamis & Halaman `/perangkat`:** Mendukung 1..N lampu, AC, kamera, dan entitas custom bebas (`switch`, `sensor`, `script`, `network`) dengan Auto-Discovery entity langsung dari Home Assistant.
6. **Lokalisasi Indonesia & Personalisasi Template:** Pencarian kode wilayah `BMKG_ADM4`, pencarian kota Jadwal Sholat Kemenag (MyQuran), label area peringatan hujan yang dapat diedit, kapasitas daya (VA) dan tarif listrik (Rp/kWh), toggle tampil/sembunyi modul (`MikroTik`, `Jadwal Sholat`, `Watt Meter`, `Kualitas Udara`), nama rumah/dashboard (default **Le Rêve**), serta ekspor/impor backup JSON tanpa secret.
7. **First-Run Setup Wizard (`/setup`):** Instalasi baru yang belum memiliki `setup.completed = true` langsung diarahkan ke alur 3 langkah terpandu setelah verifikasi `DASHBOARD_PASSWORD`.
8. **Paket Distribusi Siap Jual:** Menyertakan `Dockerfile` multi-stage (Next.js standalone), `docker-compose.yml`, `.env.example` ringkas, dan panduan pembeli (`docs/PANDUAN-PEMBELI.md`).

### Non-Goals
1. Hosting cloud multi-tenant atau mode demo publik di internet (fokus penuh pada self-hosted LAN).
2. Koneksi WebRTC / go2rtc langsung dari browser atau pembukaan port kamera/Frigate ke publik.
3. Sistem akun multi-user dengan peran (RBAC) berbeda; autentikasi tetap memakai satu `DASHBOARD_PASSWORD` lingkungan yang sudah ada di `src/lib/auth.ts`.
4. Penyimpanan riwayat tagihan/grafik energi jangka panjang di SQLite lokal (riwayat jangka panjang tetap menjadi tanggung jawab Home Assistant Energy Dashboard).
5. Publikasi repositori Home Assistant Add-on resmi pada versi v1 (struktur Docker disiapkan rapi agar kompatibel bila diadaptasi ke add-on di iterasi berikutnya).

---

## 3. Data Model & SQLite Schema (`data/le-reve.db`)

### 3.1 Konfigurasi Engine
- **Driver:** Modul bawaan Node.js 24+ `node:sqlite` (`DatabaseSync`).
- **Lokasi File:** Variabel environment `LE_REVE_DB_PATH`, default `./data/le-reve.db` (relatif terhadap root aplikasi `web/`, atau `/app/data/le-reve.db` di Docker). Direktori induk dibuat otomatis bila belum ada.
- **Pragma saat Inisialisasi:**
  ```sql
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  PRAGMA synchronous = NORMAL;
  ```
- **Migrasi Idempoten:** Memakai `PRAGMA user_version` (`0 -> 1`). Skema awal dijalankan di dalam transaksi `BEGIN IMMEDIATE ... COMMIT` saat koneksi database pertama dibuka di proses server.

### 3.2 DDL Skema Awal (`user_version = 1`)

```sql
-- Konfigurasi non-rahasia berbasis key-value JSON
CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Rahasia terenkripsi AES-256-GCM (ha_token, frigate_password, frigate_token)
CREATE TABLE IF NOT EXISTS secrets (
  key TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Daftar perangkat & entity dinamis (multi-lampu, multi-AC, multi-kamera, custom)
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('light', 'ac', 'camera', 'switch', 'sensor', 'script', 'network')),
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL,
  icon TEXT,
  area TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_devices_kind_sort
  ON devices (kind, enabled, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_devices_entity_id
  ON devices (entity_id);

-- Slot tunggal untuk kartu bawaan (person, humidity, power, energy_today, security, calendar, dll.)
CREATE TABLE IF NOT EXISTS entity_slots (
  slot_key TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  label TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

-- Jejak audit perubahan konfigurasi (tanpa pernah menyimpan token/password)
CREATE TABLE IF NOT EXISTS settings_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  client_ip TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_settings_audit_created
  ON settings_audit (created_at DESC);
```

### 3.3 Konvensi Key `app_config` dan `entity_slots`

| Tabel | Key / Slot Key | Isi / Nilai |
|---|---|---|
| `app_config` | `setup` | `{ completed: boolean, completedAt?: string, version: number }` |
| `app_config` | `ha` | `{ url: string }` |
| `app_config` | `frigate` | `{ enabled: boolean, url: string, username?: string, defaultMode: "snapshot" \| "mjpeg" }` |
| `app_config` | `location` | `{ bmkgAdm4: string, bmkgLabel?: string, prayerCityId: string, prayerCityLabel?: string, fallbackLat: number, fallbackLon: number, rainAlertArea: string, timezone: string }` |
| `app_config` | `energy` | `{ capacityVa: number, tariffPerKwh: number }` |
| `app_config` | `branding` | `{ appName: string, subtitle?: string }` |
| `app_config` | `modules` | `{ prayer: boolean, mikrotik: boolean, power: boolean, airQuality: boolean, security: boolean, calendar: boolean, frigateEvents: boolean }` |
| `entity_slots` | `person` | Sensor deteksi orang (`binary_sensor.*`), `meta_json`: `{ area: string }` |
| `entity_slots` | `humidity` | Sensor kelembapan ruangan (`sensor.*`), `label`: `"RH · Kamar Utama"` |
| `entity_slots` | `power` | Sensor daya listrik W (`sensor.*`) |
| `entity_slots` | `energy_today` | Sensor energi harian kWh (`sensor.*`) |
| `entity_slots` | `security` | Panel alarm (`alarm_control_panel.*`) |
| `entity_slots` | `calendar` | Kalender keluarga (`calendar.*`) |
| `entity_slots` | `wan_download` | Sensor download WAN MikroTik (`sensor.*`) |
| `entity_slots` | `wan_upload` | Sensor upload WAN MikroTik (`sensor.*`) |
| `entity_slots` | `wifi_devices` | Sensor jumlah perangkat Wi-Fi aktif (`sensor.*`) |
| `entity_slots` | `mikrotik_ping` | Sensor status online MikroTik (`binary_sensor.*`) menggantikan hardcode di `BottomCards.tsx` |
| `entity_slots` | `prayer_subuh` .. `prayer_isya` | Fallback sensor sholat HA (`sensor.*_prayer`) |

Untuk `devices.meta_json` khusus `kind = 'camera'`:
```json
{
  "source": "auto",
  "frigateCamera": "carport",
  "defaultMode": "snapshot",
  "showOnHome": true
}
```
Nilai `source`: `"auto"` (pakai Frigate bila Frigate aktif dan `frigateCamera` terisi, jika gagal otomatis fallback ke HA), `"ha"` (selalu lewat HA), atau `"frigate"` (langsung lewat Frigate).

### 3.4 Enkripsi Secret & Rotasi Password
- Kunci enkripsi 32-byte diturunkan secara deterministik dari `AUTH_SECRET` menggunakan:
  `crypto.scryptSync(AUTH_SECRET, "le-reve-secrets-v1", 32)`
- Algoritma: **AES-256-GCM** dengan IV acak 12-byte per penyimpanan dan penyimpanan terpisah `ciphertext`, `iv`, serta `auth_tag` (Base64url).
- Keuntungan desain ini: mengganti `DASHBOARD_PASSWORD` tidak merusak secret di `data/le-reve.db` selama `AUTH_SECRET` tetap sama. Jika `AUTH_SECRET` berubah dan dekripsi gagal, server tidak crash: status koneksi menandai secret perlu diisi ulang.

### 3.5 Kompatibilitas Upgrade dari Konfigurasi Lama (`.env`)
- Saat `setup.completed` masih `false` dan variabel lama `HA_URL` / `HA_TOKEN` terdeteksi di `process.env`, server **tidak** menyalin secret secara diam-diam.
- Sebagai gantinya, `GET /api/settings` (setelah unlock admin) mengirim flag `legacyEnvDetected: { haUrl?: string, hasHaToken: boolean }`, lalu Langkah 1 Setup Wizard menampilkan tombol eksplisit **"Impor dari .env"** agar pembeli/pengguna lama dapat memindahkan koneksi dalam satu klik.

---

## 4. API Specifications

Semua route handler Next.js 16 yang dinamis wajib memanggil `await connection()` (karena `cacheComponents: true` aktif di `next.config.ts`). Semua payload divalidasi dengan **Zod** sebelum diproses.

### 4.1 Endpoint Publik (Read-Only, Tanpa Secret)

| Method & Path | Fungsi | Response `200` | Error |
|---|---|---|---|
| `GET /api/health` | Liveness & pengecekan keterbacaan SQLite untuk Docker healthcheck | `{ ok: true, db: "ok", setupCompleted: boolean }` | `503` jika DB gagal diakses |
| `GET /api/config` | Mengirim konfigurasi publik tersanitasi ke browser (`PublicAppConfig`) | Branding, modul aktif, daftar perangkat `enabled`, `entity_slots`, info lokasi non-rahasia, flag `haConfigured`, `frigateConfigured`, `setupCompleted` | `500` bila error internal (pesan disanitasi) |

Catatan keamanan: `GET /api/config` tidak pernah memuat `ha.url`, `frigate.url`, username, password, token, maupun hint secret.

### 4.2 Autentikasi Pengaturan (Cookie Admin Terpisah)

Reuses `checkPassword`, `AUTH_SECRET`, dan `clientIp` dari `src/lib/auth.ts`, dengan cookie baru terpisah `lereve_admin` (berbeda dari `lereve_session` agar perangkat LAN yang tidak login tunnel tetap terkunci saat hendak mengubah Pengaturan).

- **Cookie:** `lereve_admin`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` bila request HTTPS/di balik proxy HTTPS, masa berlaku **30 menit**.
- **Format Token:** `<exp_ms>.<hmac_sha256_base64url>` menggunakan domain prefix `"admin:"` agar token `lereve_session` tidak bisa dipakai ulang sebagai `lereve_admin`.
- **Fail-Closed:** Jika `DASHBOARD_PASSWORD` kosong atau `AUTH_SECRET` kurang dari 32 karakter, endpoint unlock menolak dengan `503 Service Unavailable`.

| Method & Path | Request | Response `200` | Error |
|---|---|---|---|
| `GET /api/settings/status` | - | `{ unlocked: boolean, authConfigured: boolean, setupCompleted: boolean }` | - |
| `POST /api/settings/unlock` | `{ password: string }` | `{ ok: true, expiresAt: string }` + `Set-Cookie: lereve_admin` | `400` body invalid, `401` password salah, `429` terlalu banyak percobaan (5x / 15 menit per IP), `503` auth belum dikonfigurasi |
| `POST /api/settings/lock` | - | `{ ok: true }` + hapus `lereve_admin` | - |

### 4.3 Endpoint Admin Pengaturan & Auto-Discovery (Wajib `lereve_admin`)

Seluruh endpoint di bawah ini mengembalikan `401` bila cookie `lereve_admin` tidak valid atau kedaluwarsa, dan `503` bila `authConfigured === false`.

| Method & Path | Request / Query | Response `200` | Validasi & Catatan |
|---|---|---|---|
| `GET /api/settings` | - | `{ config, secrets: { hasHaToken, haTokenHint, hasFrigatePassword, hasFrigateToken }, legacyEnvDetected, audit }` | `haTokenHint` hanya 4 karakter terakhir (mis. `"...9f2a"`). Token asli tidak pernah dikirim. |
| `PUT /api/settings` | `SettingsUpdatePayload` (Zod) | `{ ok: true, config }` | Menyimpan `app_config`, `secrets` (hanya key yang dikirim non-kosong; field `clearHaToken`/`clearFrigateAuth` eksplisit untuk menghapus), `devices`, dan `entity_slots` dalam satu transaksi `BEGIN IMMEDIATE`. Memicu invalidasi cache HA/Frigate/BMKG/Today dan mencatat entri di `settings_audit`. |
| `POST /api/settings/test-ha` | `{ url: string, token?: string }` | `{ ok: boolean, version?: string, entityCount?: number, latencyMs?: number, error?: string }` | Melewati URL guard (anti-SSRF). Jika `token` dikosongkan, memakai token tersimpan di DB bila URL sama dengan yang tersimpan. |
| `POST /api/settings/discover-ha` | `{ url?: string, token?: string, domain?: string }` | `{ entities: DiscoveredEntity[] }` | Mengambil `/api/states` dari HA, menormalkan `{ entity_id, domain, friendly_name, state, device_class, unit_of_measurement }`, diurutkan per domain & nama. |
| `POST /api/settings/test-frigate` | `{ url: string, username?: string, password?: string, token?: string }` | `{ ok: boolean, version?: string, cameras: string[], latencyMs?: number, error?: string }` | Melewati URL guard. Memanggil `/api/version` dan `/api/config` pada Frigate untuk mengembalikan daftar nama kamera otomatis. |
| `GET /api/settings/locations/bmkg?adm4=...` | Query `adm4` sesuai `/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/` | `{ ok: true, adm4, desa, kecamatan, kotkab, provinsi, lat, lon }` | Validasi langsung ke API publik BMKG agar pembeli melihat nama kelurahan/kecamatan sebelum menyimpan. |
| `GET /api/settings/locations/prayer?q=...` | Query `q` (min 2 karakter, max 60 karakter) | `{ cities: { id: string, lokasi: string }[] }` | Proxy pencarian kota ke `https://api.myquran.com/v2/sholat/kota/cari/{q}`. |
| `GET /api/settings/export` | - | File JSON `le-reve-backup-YYYY-MM-DD.json` (`BackupPayload`) | Tanpa `secrets`, tanpa IP audit. Header `Content-Disposition: attachment`. |
| `POST /api/settings/import` | `BackupPayload` (Zod) | `{ ok: true, config }` | Memvalidasi versi skema backup (`schemaVersion: 1`), memulihkan konfigurasi, perangkat, dan slot secara atomik tanpa menimpa token terenkripsi yang sudah ada. |

### 4.4 Endpoint Runtime & Hybrid CCTV

| Method & Path | Perubahan / Kontrak | Catatan Error & Fallback |
|---|---|---|
| `GET /api/states` | Mengambil whitelist entity dinamis dari SQLite (`devices` aktif + `entity_slots`), bukan lagi `ENTITIES` statis. Jika `setup.completed === false` atau HA belum dikonfigurasi, mengembalikan `{ mode: "unconfigured", haOnline: false, states: {} }` (tanpa data demo). | `502` jika HA tidak dapat dihubungi. |
| `POST /api/services/[domain]/[service]` | Daftar putih layanan diperluas: `light` (`turn_on`, `turn_off`, `toggle`), `climate` (`set_temperature`, `set_hvac_mode`, `set_fan_mode`, `turn_on`, `turn_off`), `switch` (`turn_on`, `turn_off`, `toggle`), `script` (`turn_on`). Validasi `entity_id` terhadap tabel `devices` aktif. | `403` layanan terlarang, `400` entity tidak terdaftar/disabled, `502` HA error. |
| `GET /api/camera/[entity]?mode=snapshot\|mjpeg&source=auto\|ha\|frigate` | Lookup device `kind = 'camera'` di SQLite. Mode `snapshot`: Frigate `/api/{frigateCam}/latest.jpg` atau HA `/api/camera_proxy/{entity}`. Mode `mjpeg`: Frigate `/api/{frigateCam}` atau HA `/api/camera_proxy_stream/{entity}`. Bila `source = auto` dan Frigate gagal/timeout, otomatis fallback ke HA. Meneruskan `req.signal` ke `fetch` agar koneksi upstream langsung terputus saat browser menutup halaman. | `404` kamera tidak terdaftar, `502` upstream tidak terjangkau, `Cache-Control: no-store`. |
| `GET /api/frigate/events?camera=...&label=...&limit=20` | Proxy Frigate `/api/events`. `limit` dibatasi `1..50`. Menormalkan payload `FrigateEvent[]` dengan URL aset lokal `/api/frigate/events/{id}/{asset}` (tidak pernah membocorkan URL Frigate internal). | `404` bila Frigate belum diaktifkan, `502` bila Frigate gagal. |
| `GET /api/frigate/events/[id]/[asset]` | Whitelist ketat `asset`: `thumbnail.jpg`, `snapshot.jpg`, `clip.mp4`. Validasi ketat `id`: `/^[a-zA-Z0-9._-]+$/`. Untuk `clip.mp4`, meneruskan header HTTP `Range` dan merespons `206 Partial Content` agar video dapat di-seek di browser. | `400` ID/aset tidak valid, `404` Frigate nonaktif atau event tidak ditemukan, `502` gagal stream. |
| `GET /api/weather` | Membaca `location.bmkgAdm4` dari SQLite (fallback `32.16.01.2001`). Cache in-memory diberi key berdasarkan `adm4` dan dibersihkan otomatis saat `PUT /api/settings` atau `POST /api/settings/import` dipanggil. | Mengembalikan cache terakhir dengan `stale: true` jika upstream gagal sementara. |
| `GET /api/today` | Membaca `location.prayerCityId`, `fallbackLat`, `fallbackLon`, dan `timezone` dari SQLite. Cache diberi key `${date}:${cityId}`. | Cadangan otomatis ke Aladhan (metode 20 Kemenag) bila MyQuran gagal. |

---

## 5. Frontend, Mobile UX & Standar `antislop` (DURING)

### 5.1 Arah Visual & Kepatuhan `antislop`
- **Identitas Visual:** Mempertahankan sepenuhnya **Palet Paris** di `src/app/globals.css` (ivory/greige, tinta biru-arang, aksen emas sampanye, latar `paris-day.jpg` dan `paris-night.jpg`, tipografi `Plus Jakarta Sans` + `Cormorant Garamond` untuk wordmark).
- **Tema & Kontras (R-25, R-34):** Semua komponen baru (`/setup`, `/pengaturan`, `/perangkat`, drawer event Frigate, modal unlock) memakai token CSS (`--ink`, `--ink-soft`, `--ink-muted`, `--chip`, `--track`, `.glass`, `.menu-panel`) dan diverifikasi di mode terang serta mode gelap dengan kontras WCAG 2.2 AA (4.5:1 teks normal, 3:1 teks besar).
- **Aksesibilitas & Mobile (R-03, R-32, R-39):**
  - Semua kontrol memakai elemen native (`<button>`, `<a href>`, `<input>`, `<select>`, `<label>`), fokus terlihat (`:focus-visible`), `cursor: pointer` untuk aktif dan `cursor: not-allowed` untuk nonaktif.
  - Semua dialog/modal (unlock password, konfirmasi hapus/reset, preview klip Frigate) dapat ditutup dengan tombol `Escape` dan memulihkan fokus ke pemicunya.
  - Area sentuh minimum 44px pada ponsel/tablet, tanpa overflow horizontal di 375px.
- **State Lengkap (R-27):** Setiap daftar, combobox Auto-Discovery, preview lokasi, dan riwayat event memiliki state `loading`, `empty`, `error` (dengan pesan jelas dan tombol coba lagi), serta `success`.
- **Copywriting (R-02):** Bahasa Indonesia alami, ringkas, dan tidak menggunakan karakter em dash di teks antarmuka maupun dokumentasi.
- **Disiplin Efek (R-10):** Efek `backdrop-filter` liquid glass tetap dibatasi pada kartu utama yang sudah ada; panel form Pengaturan dan tabel perangkat memakai permukaan `.glass` standar agar kontras form input tetap tinggi dan ringan di tablet.

### 5.2 Alur First-Run Setup Wizard (`/setup`)
Saat `setupCompleted === false` (dan pengguna membuka `/` atau halaman dashboard lain), aplikasi mengarahkan pengguna ke `/setup` (dengan pengecualian `/login` untuk akses remote dan `/api/*`).
1. **Gerbang Verifikasi:** Jika belum terbuka (`unlocked === false`), tampilkan kartu verifikasi `DASHBOARD_PASSWORD`. Jika `authConfigured === false`, tampilkan instruksi jelas cara mengisi `DASHBOARD_PASSWORD` dan `AUTH_SECRET` di `.env` / `docker-compose.yml` lalu restart container.
2. **Langkah 1: Koneksi Home Assistant & Frigate (Opsional):**
   - Form `HA URL` (contoh placeholder `http://192.168.1.10:8123`) & `Long-Lived Access Token`.
   - Tombol **"Tes Koneksi"** menampilkan versi HA, jumlah entity ditemukan, dan latensi.
   - Jika `legacyEnvDetected` benar, muncul tombol **"Impor dari .env"**.
   - Bagian lipat opsional: **Frigate Direct API** (`url`, `username`/`password` atau `token`) dengan tombol **"Tes Frigate"** yang otomatis menampilkan daftar kamera Frigate.
3. **Langkah 2: Perangkat & Pemetaan Entity:**
   - Otomatis memuat hasil **Auto-Discovery** dari HA.
   - Pengguna memilih lampu, AC, kamera (plus mapping `frigateCamera` bila terdeteksi), entitas custom tambahan (`switch`, `sensor`, `script`), dan slot opsional (sensor kelembapan, watt meter, energi hari ini, alarm, kalender, jaringan MikroTik).
   - Setiap baris memakai komponen `EntityPicker` (combobox dengan pencarian nama/ID + opsi ketik ID manual).
4. **Langkah 3: Rumah, Lokasi & Modul Aktif:**
   - Nama rumah/dashboard (default `Le Rêve`) dan subtitle opsional.
   - Input `BMKG_ADM4` + tombol cek wilayah (menampilkan desa/kecamatan/kota langsung), input label area peringatan hujan (default `Area luar`), pencarian kota Jadwal Sholat Kemenag.
   - Kapasitas daya listrik (VA) & tarif PLN (Rp/kWh).
   - Toggle aktif/nonaktif modul kartu dashboard.
   - Tombol **"Simpan & Mulai Dashboard"** menandai `setup.completed = true` dan mengarahkan ke `/`.

### 5.3 Halaman Pengaturan (`/pengaturan`)
- **Mode Baca (Default):** Menampilkan ringkasan status koneksi HA, status Frigate, jumlah entity aktif, status keamanan (`Terkunci` / `Terbuka`), serta tombol **"Buka Kunci Pengaturan"** yang membuka `PasswordUnlockDialog`.
- **Mode Edit (Setelah Unlock):** 5 tab navigasi responsif:
  1. **Koneksi:** HA URL/Token + Tes Koneksi + Sinkronisasi Ulang Discovery; Frigate Direct toggle/URL/Auth + mode stream default (`Snapshot` / `Live MJPEG`) + Tes Frigate.
  2. **Perangkat & Entity:** Manajemen CRUD + urut naik/turun untuk Lampu, AC, Kamera (beserta pilihan `source`: `auto` / `ha` / `frigate` dan nama kamera Frigate), Custom Switch, Custom Script, Custom Sensor, dan Network Ping; serta slot tunggal bawaan.
  3. **Lokasi & Energi:** BMKG `adm4` + preview lokasi, kota Sholat MyQuran, label area peringatan hujan, kapasitas VA, tarif Rp/kWh.
  4. **Modul & Branding:** Nama dashboard, subtitle, toggle tampil/sembunyi setiap modul kartu.
  5. **Backup & Reset:** Unduh JSON Backup (tanpa secret), unggah/restore JSON Backup dengan pratinjau validasi, tombol **"Jalankan Ulang Setup Wizard"**, dan riwayat 20 entri `settings_audit` terakhir.
- Perubahan ditahan sebagai *draft* di state lokal sampai pengguna menekan **"Simpan Perubahan"**, disertai indikator perubahan belum disimpan dan tombol **"Batalkan"**.

### 5.4 Multi-Perangkat di Beranda & Halaman `/perangkat`
- **Beranda (`/`):**
  - Tetap mempertahankan tata letak satu layar desktop (`fit` breakpoint) dengan `TopBar` menampilkan nama rumah dinamis dari `useConfig().branding.appName`.
  - Modul yang dimatikan di Pengaturan disembunyikan rapi dan grid menyesuaikan lebar tanpa celah kosong.
  - `CameraCard`: bila kamera lebih dari 1, tampilkan pemilih tab unit cepat di header kartu + tombol toggle `Snapshot` / `Live`.
  - `AcCard`: bila AC lebih dari 1, tampilkan pemilih unit cepat di header kartu.
  - `LightsCard`: menampilkan lampu sesuai urutan di Pengaturan (bila lebih dari 3 lampu, tampil ringkasan jumlah aktif + tautan cepat ke `/perangkat`).
  - `WeatherCard`: memakai `location.rainAlertArea` dari config (tidak lagi hardcode `Carport & Teras`).
  - `MikrotikCard`: memakai `entity_slots.mikrotik_ping` (tidak lagi hardcode `binary_sensor.ping_mikrotik`).
- **Halaman `/perangkat`:**
  - Ditambahkan ke navigasi `Sidebar.tsx` (desktop dan mobile tab bar) menggunakan ikon yang relevan (`SlidersHorizontal` atau `LayoutGrid`).
  - Menampilkan seluruh Lampu, semua unit AC, Custom Switch, tombol eksekusi Custom Script, serta grid Custom Sensor (baca saja) lengkap dengan filter kategori dan pencarian nama.

### 5.5 Upgrade Halaman CCTV (`/cctv`)
- Menampilkan seluruh kamera aktif dari SQLite dalam grid responsif.
- Setiap kartu kamera memiliki:
  - Toggle **Snapshot** (refresh 2 detik, hemat bandwidth) vs **Live MJPEG** (streaming kontinu via proxy).
  - Indikator sumber aktif (`HA` atau `Frigate`, dan peringatan halus bila `source = auto` sedang fallback ke HA).
  - Tombol Fullscreen dan Unduh Snapshot.
- Bila Frigate dikonfigurasi dan modul `frigateEvents` aktif, tampilkan panel **Riwayat Event Deteksi Frigate**:
  - Filter kamera dan label (`all`, `person`, `car`, `motorcycle`, `package`, dsb.).
  - Daftar thumbnail event + waktu relatif + skor confidence.
  - Klik event membuka modal preview (snapshot berlabel dan tab pemutaran `clip.mp4` dengan dukungan HTTP Range; tombol `Escape` menutup modal).

---

## 6. Security, SSRF & Integrity

1. **Perlindungan Akses Berlapis:**
   - `src/proxy.ts` tetap mempertahankan kebijakan eksisting: akses LAN tidak wajib login untuk dashboard harian, akses remote (Cloudflare Tunnel/domain) wajib `lereve_session`.
   - Seluruh operasi baca/tulis sensitif `/api/settings/*` (selain `status`, `unlock`, `lock`) **selalu** mewajibkan cookie `lereve_admin` yang valid baik dari LAN maupun remote.
2. **Enkripsi & Nol Kebocoran Token:**
   - Secret dienkripsi AES-256-GCM sebelum ditulis ke SQLite.
   - Browser tidak pernah menerima token HA, password/token Frigate, URL internal HA/Frigate pada `/api/config`, maupun nilai raw secret di `GET /api/settings`.
3. **Anti-SSRF (`src/lib/url-guard.ts`):**
   - Karena target HA dan Frigate memang berada di jaringan lokal rumah, alamat RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), `.local`, `localhost`, `127.0.0.1`, dan hostname layanan Docker (`http://homeassistant:8123`, `http://frigate:5000`) **diizinkan**.
   - **Ditolak keras:** skema selain `http:` / `https:`, URL dengan userinfo (`http://user:pass@host`), IP link-local cloud metadata (`169.254.0.0/16`, `fd00:ec2::254`, `metadata.google.internal`), port tidak valid, serta karakter kontrol.
   - Request proxy menonaktifkan `redirect: "follow"` untuk endpoint HA/Frigate guna mencegah bypass SSRF lewat redirect HTTP 30x.
4. **Anti-Injection & Path Traversal:**
   - Semua query SQLite memakai *prepared statements* berparameter (`?`).
   - Whitelist `entity_id` dan `domain/service` diperiksa ulang di server dari database sebelum diteruskan ke HA.
   - Parameter `id` event Frigate divalidasi dengan regex ketat `/^[a-zA-Z0-9._-]+$/` dan `asset` hanya boleh berasal dari himpunan tetap `thumbnail.jpg`, `snapshot.jpg`, `clip.mp4`.
5. **Batas Transaksi & Pemulihan Error:**
   - Penulisan multi-tabel (`PUT /api/settings` dan `POST /api/settings/import`) dibungkus `BEGIN IMMEDIATE ... COMMIT` dengan `ROLLBACK` otomatis bila ada satu langkah pun gagal.
   - Pesan error ke client selalu disanitasi tanpa stack trace, path filesystem server, atau potongan token.
6. **File Permission Docker & Volume:**
   - Container berjalan sebagai user non-root (`nextjs`), direktori `/app/data` menjadi satu-satunya volume persisten (`./data:/app/data`), dan file backup/DB dikecualikan di `.gitignore` dan `.dockerignore`.

---

## 7. Packaging & Distribusi Template

1. **`web/next.config.ts`:** Tambahkan `output: "standalone"` agar image Docker ringan dan hanya membawa runtime yang diperlukan.
2. **`web/Dockerfile`:** Multi-stage build berbasis `node:24-slim` (`deps` -> `builder` -> `runner`), menyalin `.next/standalone`, `.next/static`, dan `public`, membuat direktori `/app/data` dengan kepemilikan non-root, `EXPOSE 3000`, serta `HEALTHCHECK` ke `http://127.0.0.1:3000/api/health`.
3. **`docker-compose.yml` (di root repo):**
   - Service `lereve` membangun `./web`, memetakan port `3000:3000`, memasang volume `./data:/app/data`, membaca `DASHBOARD_PASSWORD` & `AUTH_SECRET` dari `.env`, `LE_REVE_DB_PATH=/app/data/le-reve.db`, `restart: unless-stopped`.
   - Menambahkan opsi komentar `network_mode: host` bagi pembeli yang ingin mDNS `.local` bekerja langsung di Linux/Raspberry Pi.
4. **`web/.env.example`:** Disederhanakan sehingga hanya 2 variabel wajib yang disorot (`DASHBOARD_PASSWORD`, `AUTH_SECRET`), plus variabel opsional (`LE_REVE_DB_PATH`, komentar legacy `HA_URL`/`HA_TOKEN`).
5. **`docs/PANDUAN-PEMBELI.md`:** Panduan langkah demi langkah berbahasa Indonesia: membuat `AUTH_SECRET`, menjalankan Docker Compose atau Node.js lokal, membuat Long-Lived Access Token di Home Assistant, mengisi Setup Wizard 3 langkah, mengaktifkan Frigate Hybrid (opsional), cara backup/restore, serta pemecahan masalah umum (HTTPS tunnel, firewall LAN, lupa password).
