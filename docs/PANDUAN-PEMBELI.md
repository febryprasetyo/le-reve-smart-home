# Panduan Pembeli: Le Rêve Smart Home Dashboard

Panduan ini menjelaskan cara memasang, menghubungkan, mengelola, dan mencadangkan dashboard **Le Rêve** dari nol tanpa menyunting kode sumber.

## Daftar Isi

1. [Persyaratan Sistem](#1-persyaratan-sistem)
2. [Keamanan Zero-Env (Tanpa File `.env`)](#2-keamanan-zero-env-tanpa-file-env)
3. [Instalasi A: Docker Compose (Disarankan)](#3-instalasi-a-docker-compose-disarankan)
4. [Instalasi B: Node.js 24 Lokal](#4-instalasi-b-nodejs-24-lokal)
5. [Membuat Long-Lived Access Token di Home Assistant](#5-membuat-long-lived-access-token-di-home-assistant)
6. [Setup Wizard 3 Langkah (`/setup`)](#6-setup-wizard-3-langkah-setup)
7. [Mengaktifkan Hybrid Frigate CCTV (Opsional)](#7-mengaktifkan-hybrid-frigate-cctv-opsional)
8. [Penggunaan Harian: `/perangkat` dan `/pengaturan`](#8-penggunaan-harian-perangkat-dan-pengaturan)
9. [Backup dan Restore](#9-backup-dan-restore)
10. [Akses Jarak Jauh yang Aman](#10-akses-jarak-jauh-yang-aman)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Persyaratan Sistem

- Server rumah atau mini PC (Windows, Linux x64, macOS, atau Raspberry Pi ARM64).
- **Home Assistant** yang sudah berjalan dan dapat dijangkau melalui jaringan lokal (LAN).
- Pilih salah satu runtime:
  - **Docker Engine + Docker Compose v2** (disarankan untuk pemakaian 24 jam).
  - **Node.js 24.x** (diperlukan karena database lokal memakai modul bawaan `node:sqlite`).
- **Opsional:** Frigate NVR apabila Anda ingin mengaktifkan stream langsung Frigate dan riwayat event deteksi di halaman CCTV.

---

## 2. Keamanan Zero-Env (Tanpa File `.env`)

Le Rêve berjalan **Zero-Env secara default**: Anda **tidak perlu** membuat atau menyunting file `.env` untuk instalasi baru.

- **Kunci Enkripsi (`data/.secret`):** Dibuat otomatis saat server pertama kali dijalankan (32 byte acak kriptografis, izin `0600`) untuk menandatangani cookie sesi serta mengenkripsi token Home Assistant dan kredensial Frigate di SQLite (AES-256-GCM).
- **Kata Sandi Admin:** Dibuat langsung lewat browser di **Langkah 0 Setup Wizard (`/setup`)** khusus dari jaringan lokal (LAN). Disimpan sebagai hash `scrypt` ber-salt di `data/le-reve.db`. Akses dari luar rumah (tunnel/domain) tetap ditolak sebelum kata sandi ini dibuat.

> **Peringatan penting tentang `data/.secret` / `AUTH_SECRET`:**
> Jangan hapus `data/.secret` (atau mengubah env `AUTH_SECRET` jika Anda mengaturnya manual) setelah Setup Wizard selesai. Mengubah kunci ini membuat token Home Assistant dan kredensial Frigate di `le-reve.db` tidak dapat didekripsi sehingga harus dimasukkan ulang.
>
> **Opsi Override / Pemulihan Darurat (`.env`):** Jika Anda ingin memaksa kata sandi lewat environment atau lupa kata sandi admin, isi `DASHBOARD_PASSWORD` di `.env` lalu restart container/server. Nilai env akan mengalahkan kata sandi SQLite sementara.

Jika Anda tetap ingin membuat `AUTH_SECRET` sendiri secara manual (opsional):

```bash
# Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# OpenSSL (Linux / macOS)
openssl rand -base64 32
```

```powershell
# Windows PowerShell
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

---

## 3. Instalasi A: Docker Compose (Disarankan)

1. Ekstrak atau clone paket Le Rêve ke server Anda. Pastikan Anda berada di folder root yang berisi `docker-compose.yml` dan subfolder `web/`.
2. Khusus **Linux / Raspberry Pi**, buat folder `data` terlebih dahulu dan berikan izin kepada user non-root container (`1001:1001`):

   ```bash
   mkdir -p data
   sudo chown -R 1001:1001 data
   ```

3. *(Opsional)* Jika Anda memakai Linux atau Raspberry Pi dan ingin mengakses Home Assistant memakai hostname mDNS seperti `http://homeassistant.local:8123`, buka `docker-compose.yml`, aktifkan baris `network_mode: host`, lalu beri tanda komentar (`#`) pada blok `ports:`.

4. Bangun dan jalankan container (tanpa perlu file `.env`):

   ```bash
   docker compose up -d --build
   ```

5. Periksa status container dan healthcheck:

   ```bash
   docker compose ps
   docker compose logs -f lereve
   ```

   Status sehat akan muncul setelah endpoint `http://127.0.0.1:3000/api/health` merespons `{ "ok": true, "db": "ok", ... }`.

6. Buka browser ke `http://<IP-SERVER>:3000` (atau `http://localhost:3000`) dari jaringan lokal. Instalasi baru otomatis diarahkan ke `/setup`.

### Memperbarui ke Versi Baru

Data konfigurasi tersimpan di volume `./data:/app/data`. Untuk memperbarui aplikasi tanpa kehilangan data:

```bash
docker compose down
# Salin file versi baru (jangan timpa folder ./data dan file .env)
docker compose up -d --build
```

---

## 4. Instalasi B: Node.js 24 Lokal

1. Pastikan Node.js versi 24 sudah terpasang (`node -v`).
2. Masuk ke folder `web/`:

   ```bash
   cd web
   ```

3. *(Opsional)* Tidak perlu membuat `.env.local`. Database otomatis dibuat di `web/data/le-reve.db` dan kunci enkripsi dibuat otomatis di `web/data/.secret`. Jika ingin memindahkan lokasi DB atau mengatur override darurat, salin `.env.example` menjadi `.env.local`.
4. Pasang dependensi dan jalankan build produksi:

   ```bash
   npm install
   npm run build
   npm start
   ```

   Untuk mencoba mode pengembangan:

   ```bash
   npm run dev
   ```

5. Buka `http://localhost:3000` di browser.

### Catatan Upgrade dari Versi Lama (`.env.local`)

Jika sebelumnya Anda sudah mengisi `HA_URL` dan `HA_TOKEN` di `.env.local`, aplikasi tidak menyalinnya secara otomatis ke database demi keamanan. Saat Setup Wizard belum selesai, Langkah 1 akan menampilkan tombol **Impor dari .env** agar Anda dapat memindahkan koneksi dalam satu klik.

---

## 5. Membuat Long-Lived Access Token di Home Assistant

1. Buka antarmuka Home Assistant Anda.
2. Klik nama **Profil** Anda di pojok kiri bawah sidebar.
3. Pilih tab **Security** (Keamanan).
4. Gulir ke bagian **Long-lived access tokens**, lalu klik **Create token**.
5. Beri nama token (contoh: `Le Reve Dashboard`) dan klik **OK**.
6. Salin token yang tampil di layar. Home Assistant hanya menampilkan token ini satu kali.

Jaga kerahasiaan token ini. Setelah disimpan lewat Le Rêve, token dienkripsi dengan AES-256-GCM di server dan tidak pernah dikirim ke browser.

---

## 6. Setup Wizard 3 Langkah (`/setup`)

Saat pertama kali dibuka, dashboard menampilkan halaman Setup Wizard.

### Gerbang Awal: Buat atau Verifikasi Kata Sandi Admin

- **Instalasi baru (belum ada kata sandi):** Jika dibuka dari jaringan lokal (LAN), layar menampilkan form **Buat Kata Sandi Admin** (minimal 8 karakter + konfirmasi). Kata sandi ini langsung mengamankan halaman Pengaturan dan akses jarak jauh tanpa perlu mengedit `.env`.
- **Instalasi lama / Setup ulang:** Masukkan kata sandi admin yang sudah dibuat sebelumnya (atau `DASHBOARD_PASSWORD` bila memakai override `.env`).

### Langkah 1: Koneksi Home Assistant & Frigate (Opsional)

1. Isi **HA URL** (contoh: `http://192.168.1.10:8123` tanpa garis miring di akhir).
2. Tempel **Long-Lived Access Token**.
3. Klik **Tes Koneksi**. Pastikan muncul versi Home Assistant, jumlah entity yang terdeteksi, dan latensi.
4. Jika terdeteksi konfigurasi `.env` lama, Anda dapat menekan **Impor dari .env**.
5. Bila memakai Frigate, buka bagian **Frigate Direct API (Opsional)**, isi URL Frigate (contoh: `http://192.168.1.20:5000`) beserta kredensial bila aktif, lalu klik **Tes Frigate**. Daftar kamera Frigate akan terdeteksi otomatis.

### Langkah 2: Perangkat & Pemetaan Entity

1. Daftar entity dari Home Assistant dimuat otomatis lewat fitur **Auto-Discovery**.
2. Tambahkan perangkat sesuai kebutuhan rumah Anda: lampu (`light.*`), AC (`climate.*`), kamera (`camera.*`), switch custom (`switch.*`), script otomatisasi (`script.*`), sensor custom (`sensor.*`), dan pemantauan jaringan (`binary_sensor.*`).
3. Anda juga dapat mengisi slot bawaan untuk kartu ringkasan: deteksi orang (`person`), kelembapan ruangan (`humidity`), daya listrik watt (`power`), energi harian (`energy_today`), alarm (`security`), kalender (`calendar`), trafik WAN MikroTik, perangkat Wi-Fi, ping MikroTik, dan jadwal sholat fallback.
4. Setiap pemilih entity mendukung pencarian berdasarkan nama/ID serta input manual.

### Langkah 3: Rumah, Lokasi & Modul Aktif

1. Atur **Nama Dashboard** (bawaan: `Le Rêve`) dan subtitle opsional.
2. Masukkan kode wilayah **BMKG `adm4`** (contoh format: `32.16.01.2001`), lalu klik cek wilayah untuk memastikan nama kelurahan, kecamatan, dan kota sesuai. Kode dapat dicari di [data.bmkg.go.id/prakiraan-cuaca](https://data.bmkg.go.id/prakiraan-cuaca/).
3. Atur **Label Area Peringatan Hujan** (contoh: `Carport & Teras` atau `Area luar`).
4. Cari dan pilih **Kota Jadwal Sholat Kemenag** (via MyQuran).
5. Masukkan kapasitas daya listrik rumah (**VA**, contoh `2200`) dan tarif PLN (**Rp/kWh**).
6. Pilih modul kartu yang ingin ditampilkan di beranda (Jadwal Sholat, MikroTik, Watt Meter, Kualitas Udara, Keamanan, Kalender, Riwayat Event Frigate).
7. Klik **Simpan & Mulai Dashboard**.

---

## 7. Mengaktifkan Hybrid Frigate CCTV (Opsional)

Secara default, semua kamera berjalan lewat proxy Home Assistant (`/api/camera/[entity]`). Jika Anda memiliki server Frigate di jaringan lokal, integrasi langsung memberikan dua keunggulan: stream lebih responsif dan riwayat event deteksi lengkap.

1. Buka **Pengaturan** (`/pengaturan`), klik **Buka Kunci Pengaturan**, dan buka tab **Koneksi**.
2. Aktifkan **Frigate Direct API**, isi URL Frigate (misal `http://192.168.1.20:5000` atau `http://frigate:5000` jika satu jaringan Docker).
3. Jika Frigate Anda memakai autentikasi, isi username/password atau token. Kosongkan jika Frigate berjalan tanpa autentikasi di LAN.
4. Klik **Tes Frigate** untuk memastikan koneksi berhasil dan memuat daftar kamera.
5. Di tab **Perangkat & Entity**, atur tiap kamera:
   - **Frigate Camera:** pilih nama kamera sesuai konfigurasi Frigate (misal `carport`).
   - **Sumber Stream:**
     - `auto` (disarankan): memakai Frigate secara utama, dan otomatis berpindah ke Home Assistant bila Frigate timeout atau tidak terjangkau.
     - `ha`: selalu mengambil gambar/stream dari Home Assistant.
     - `frigate`: selalu mengambil langsung dari Frigate.
   - **Mode Default:** `Snapshot` (refresh tiap 2 detik, hemat bandwidth) atau `Live MJPEG` (stream kontinu via proxy server-side).
6. Simpan perubahan.

Di halaman **`/cctv`**, setiap kamera menampilkan indikator sumber aktif (`HA` atau `Frigate`), tombol ganti `Snapshot` / `Live`, fullscreen, dan unduh snapshot. Panel **Riwayat Event Deteksi Frigate** menyediakan filter kamera dan label (`person`, `car`, `motorcycle`, `package`), preview snapshot berlabel, serta pemutaran klip video `clip.mp4`.

---

## 8. Penggunaan Harian: `/perangkat` dan `/pengaturan`

- **Beranda (`/`):** Menampilkan ringkasan kartu aktif sesuai modul yang diaktifkan. Jika kamera atau AC lebih dari satu, Anda dapat berpindah unit langsung dari tab di header kartu.
- **Perangkat (`/perangkat`):** Menampilkan seluruh lampu, AC, switch, tombol jalankan script, dan sensor custom lengkap dengan filter kategori serta kolom pencarian.
- **Pengaturan (`/pengaturan`):** Secara bawaan dalam mode baca. Klik **Buka Kunci Pengaturan** dan masukkan `DASHBOARD_PASSWORD`. Kunci admin disimpan pada cookie terpisah (`lereve_admin`) selama 30 menit dan dapat dikunci kembali kapan saja. Perubahan ditahan sebagai draf sampai Anda menekan **Simpan Perubahan**.

---

## 9. Backup dan Restore

### Opsi 1: Backup Konfigurasi JSON (Lewat Browser)

1. Buka `/pengaturan`, buka kunci, lalu masuk ke tab **Backup & Keamanan**.
2. Klik **Unduh Backup JSON**. File `le-reve-backup-YYYY-MM-DD.json` berisi seluruh nama rumah, lokasi, modul, perangkat, dan slot entity.
3. Demi keamanan, file JSON **tidak memuat** token Home Assistant, password/token Frigate, maupun log IP audit.
4. Untuk memulihkan konfigurasi di instalasi baru atau setelah reset, unggah kembali file JSON di tab yang sama. Restore JSON tidak menimpa token terenkripsi yang sudah tersimpan di server.

### Opsi 2: Backup Fisik Database SQLite

Untuk mencadangkan seluruh konfigurasi beserta secret terenkripsi:

- **Docker Compose:**
  ```bash
  docker compose stop lereve
  cp -r ./data ./backup-data-$(date +%Y-%m-%d)
  docker compose start lereve
  ```
- **Node.js lokal:** hentikan server, lalu salin isi folder `web/data/` (terutama `le-reve.db` beserta file `-wal` dan `-shm` bila ada).

Ingat: saat memindahkan backup fisik `le-reve.db` ke server lain, ikut pindahkan file `data/.secret` (atau gunakan nilai `AUTH_SECRET` yang sama persis) agar secret di dalamnya tetap dapat didekripsi.

---

## 10. Akses Jarak Jauh yang Aman

Jangan membuka port `3000` langsung melalui port-forwarding router ke internet publik. Gunakan salah satu metode aman berikut:

### Opsi A: Tailscale (Paling Praktis)

1. Pasang Tailscale di server Le Rêve dan di ponsel Anda.
2. Akses dashboard lewat IP Tailscale server (contoh: `http://100.x.y.z:3000`).
3. Lalu lintas terenkripsi end-to-end tanpa perlu membuka port router atau memiliki domain.

### Opsi B: Cloudflare Tunnel (Domain HTTPS)

1. Jalankan `cloudflared` di jaringan rumah dan arahkan hostname (contoh: `rumah.domainanda.com`) ke `http://127.0.0.1:3000`.
2. Le Rêve otomatis mendeteksi header Cloudflare dan mewajibkan login dengan `DASHBOARD_PASSWORD` melalui cookie `lereve_session` untuk semua akses dari luar LAN.
3. Untuk perlindungan tambahan, Anda juga dapat mengaktifkan **Cloudflare Access** (email OTP) di depan tunnel tersebut.

---

## 11. Troubleshooting

### Muncul error `503` atau "Kata sandi admin belum dibuat" saat membuka kunci
Buka halaman `/setup` dari jaringan lokal (LAN), misalnya `http://localhost:3000/setup` atau alamat IP LAN server Anda, lalu buat kata sandi admin. Pembuatan kata sandi awal tidak diizinkan melalui Cloudflare Tunnel/domain publik demi keamanan.

### Gagal terhubung ke `http://homeassistant.local:8123` dari Docker
Di dalam container Docker mode bridge (default), alamat mDNS `.local` biasanya tidak diteruskan oleh sistem operasi. Ada dua solusi:
- Gunakan alamat IP LAN langsung (contoh: `http://192.168.1.10:8123`).
- Khusus Linux / Raspberry Pi, aktifkan `network_mode: host` di `docker-compose.yml` dan beri komentar pada blok `ports:`.

### Error "URL tidak diizinkan" saat tes koneksi HA atau Frigate
Demi mencegah serangan SSRF, Le Rêve hanya mengizinkan protokol `http://` atau `https://` tanpa username/password di dalam URL (format `http://user:pass@host` ditolak). Gunakan kolom username/password khusus pada form Frigate. Alamat metadata cloud seperti `169.254.169.254` juga ditolak.

### Koneksi HA/Frigate tiba-tiba gagal setelah mengubah `.env`
Jika `AUTH_SECRET` ikut berubah, token terenkripsi yang ada di `le-reve.db` tidak dapat didekripsi. Kembalikan `AUTH_SECRET` ke nilai sebelumnya, atau masuk ke **Pengaturan > Koneksi** dan simpan ulang token Home Assistant serta kredensial Frigate.

### Lupa Kata Sandi Admin
1. Tambahkan sementara `DASHBOARD_PASSWORD=kata-sandi-darurat` di file `.env` (root untuk Docker Compose, atau `web/.env.local` untuk Node.js lokal) lalu restart server/container.
2. Masuk ke `/pengaturan` menggunakan kata sandi darurat tersebut.
3. Untuk mengganti permanen di SQLite, hapus kembali `DASHBOARD_PASSWORD` dari `.env` (atau gunakan opsi reset DB jika ingin mulai ulang). Token Home Assistant dan pengaturan lain di SQLite tetap aman selama `data/.secret` / `AUTH_SECRET` tidak berubah.

### `permission denied` atau `SQLITE_READONLY` di Linux / Raspberry Pi
Container berjalan sebagai user non-root UID `1001`. Jalankan perintah berikut di folder root proyek lalu restart container:

```bash
mkdir -p data
sudo chown -R 1001:1001 data
docker compose restart lereve
```

### Kamera menampilkan status fallback ke HA atau event Frigate kosong
1. Pastikan URL Frigate dapat dijangkau dari server Le Rêve (bukan dari browser ponsel).
2. Periksa kecocokan nama kamera di kolom **Frigate Camera** dengan nama yang muncul saat menekan **Tes Frigate**.
3. Pastikan modul **Riwayat Event Frigate** aktif di **Pengaturan > Modul & Branding**.

### Port `3000` sudah digunakan aplikasi lain
Di `docker-compose.yml`, ubah pemetaan port menjadi misalnya `"3005:3000"`, lalu jalankan `docker compose up -d` dan akses lewat `http://localhost:3005`.

### Ingin mengulang Setup Wizard dari awal
Masuk ke **Pengaturan > Backup & Keamanan**, lalu klik **Jalankan Ulang Setup Wizard**. Pengaturan lama tetap tersimpan sampai Anda menyimpan konfigurasi baru.
