# Le Rêve: Dashboard Home Assistant (Next.js)

Dashboard rumah pintar self-hosted untuk Home Assistant dengan konfigurasi penuh lewat browser (Setup Wizard 3 langkah dan menu Pengaturan terkunci kata sandi). Data konfigurasi disimpan secara persisten di SQLite lokal (`data/le-reve.db`) menggunakan modul bawaan Node.js 24 `node:sqlite`, dengan token terenkripsi AES-256-GCM.

Panduan instalasi lengkap untuk pembeli tersedia di [`../docs/PANDUAN-PEMBELI.md`](../docs/PANDUAN-PEMBELI.md).

## Fitur Utama

- **Setup Wizard (`/setup`)**: Alur 3 langkah untuk menghubungkan Home Assistant, melakukan Auto-Discovery perangkat, dan mengatur lokasi cuaca BMKG, jadwal sholat Kemenag, tarif listrik, serta modul aktif tanpa menyunting kode.
- **Pengaturan Terkunci (`/pengaturan`)**: 5 tab pengaturan (Koneksi, Perangkat & Entity, Lokasi & Energi, Modul & Branding, Backup & Keamanan) dilindungi kata sandi admin.
- **Multi-Perangkat (`/perangkat`)**: Mendukung 1..N lampu, AC, kamera, switch, script, sensor custom, dan status jaringan MikroTik.
- **Hybrid CCTV (`/cctv`)**: Mendukung proxy kamera Home Assistant dan opsional Frigate Direct API (mode `Snapshot` atau `Live MJPEG`, fallback otomatis `auto`, serta riwayat event deteksi, snapshot berlabel, dan klip MP4).
- **Integrasi Lokal Indonesia**: Prakiraan cuaca BMKG (`adm4`), kualitas udara Open-Meteo, jadwal sholat Kemenag via MyQuran (dengan cadangan Aladhan), serta perhitungan estimasi biaya listrik (VA dan Rp/kWh).

## Mulai Cepat (Zero-Env, Tanpa Edit `.env`)

Anda tidak perlu membuat atau menyunting file `.env` untuk memulai:

- Kunci enkripsi `AUTH_SECRET` dibuat otomatis di `data/.secret` (izin `0600`) saat pertama kali server berjalan.
- Kata sandi admin dibuat langsung melalui browser di Langkah 0 Setup Wizard (`/setup`) khusus dari jaringan lokal (LAN), disimpan sebagai hash `scrypt` di `data/le-reve.db`.
- Variabel `DASHBOARD_PASSWORD` dan `AUTH_SECRET` di `.env` tetap tersedia secara opsional (misalnya untuk pemulihan darurat bila lupa kata sandi).

## Menjalankan dengan Docker Compose (Disarankan)

1. Di Linux atau Raspberry Pi, siapkan izin folder data:
   ```bash
   mkdir -p data && sudo chown -R 1001:1001 data
   ```
2. Jalankan container:
   ```bash
   docker compose up -d --build
   ```
3. Buka `http://localhost:3000` dari jaringan lokal. Anda otomatis diarahkan ke `/setup` untuk membuat kata sandi admin dan menghubungkan Home Assistant.

## Menjalankan dengan Node.js 24 Lokal

1. Masuk ke folder `web/`:
   ```bash
   cd web
   npm install
   npm run dev        # http://localhost:3000
   ```
   Untuk build produksi:
   ```bash
   npm run build
   npm start
   ```
2. Buka `http://localhost:3000` lalu ikuti Setup Wizard.

Jika Anda melakukan upgrade dari versi lama yang memiliki `HA_URL` dan `HA_TOKEN` di `.env.local`, tombol **Impor dari .env** akan muncul di Langkah 1 Setup Wizard.

## Keamanan

- Token Home Assistant dan kredensial Frigate dienkripsi dengan AES-256-GCM sebelum disimpan ke SQLite dan tidak pernah dikirim ke browser.
- Jangan ekspos port `3000` langsung ke internet publik. Untuk akses dari luar rumah, gunakan VPN (Tailscale / WireGuard) atau Cloudflare Tunnel.

## Struktur Singkat

```text
web/
  src/app/setup/                  # First-run Setup Wizard (3 langkah)
  src/app/(dashboard)/perangkat/  # Kontrol seluruh perangkat & entity custom
  src/app/(dashboard)/pengaturan/ # Panel pengaturan 5 tab terkunci password
  src/app/(dashboard)/cctv/       # Hybrid CCTV (HA & opsional Frigate)
  src/app/api/                    # Route handler API & proxy server-side
  src/lib/                        # SQLite repo, kriptografi, URL guard, client HA/Frigate
  Dockerfile                      # Multi-stage build Next.js standalone (node:24-slim)
docker-compose.yml                # Deployment Docker Compose di root repositori
docs/PANDUAN-PEMBELI.md           # Panduan lengkap bahasa Indonesia
```

## Verifikasi Pengembangan

Dari folder `web/`:

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```
