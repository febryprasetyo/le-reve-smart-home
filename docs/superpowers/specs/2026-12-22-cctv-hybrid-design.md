# SDD — Halaman CCTV Hybrid (Frigate + Home Assistant)

- **Tanggal:** 2026-12-22
- **Status:** Draf, menunggu review
- **Proyek:** Le Rêve (`D:\Codes\HA\web`, Next.js 16, React 19, Tailwind v4)
- **Ringkasan awal:** `docs/rencana-cctv.md`

## 1. Tujuan

Halaman `/cctv` menjadi satu-satunya tempat mengelola CCTV: live view, review event, playback rekaman, ekspor, saklar kamera, PTZ, bicara dua arah, dan kesehatan sistem. Halaman ini harus jalan di jaringan rumah dan lewat Cloudflare Tunnel (setelah login).

## 2. Bukan tujuan (v1)

- Mengubah file konfigurasi Frigate (`config.yml`), zona, atau mask.
- Pencarian semantik dan pengenalan wajah.
- Playback beberapa kamera tersinkron.
- Peran pengguna (Penonton vs Admin). Semua yang sudah login punya akses penuh.
- Notifikasi push ke HP.

## 3. Keputusan utama

| # | Keputusan | Alasan |
|---|---|---|
| D1 | **Hybrid dengan pembagian tugas tetap:** media dan data (snapshot, live, review, rekaman, ekspor, statistik) dari **Frigate langsung**; aksi kendali (saklar detect/record/snapshots/motion, PTZ) lewat **service Home Assistant**. | HA sudah punya entity `switch.*` dan service `frigate.ptz`, jadi tidak perlu klien MQTT di server. Media hanya tersedia lengkap di Frigate. |
| D2 | **Fallback otomatis:** bila Frigate tidak terjangkau, halaman turun ke mode HA (snapshot `camera_proxy` + saklar). Tab yang butuh Frigate menampilkan status "Frigate tidak terhubung". | Rumah tetap bisa dipantau saat Frigate mati. |
| D3 | **Semua lalu lintas lewat server Next.js.** Browser tidak pernah tahu alamat, port, atau kredensial Frigate/go2rtc/HA. | Satu pintu, dilindungi `proxy.ts` (login saat lewat domain). |
| D4 | **Proxy Frigate memakai allowlist pola path**, hanya GET, dan nama kamera harus terdaftar. Aksi yang mengubah data punya route khusus masing-masing. | Mencegah proxy terbuka ke seluruh API Frigate. |
| D5 | **Transport live:** di jaringan rumah **WebRTC** (signalling HTTP lewat `/api/cctv/webrtc`, media UDP langsung ke go2rtc di LAN). Lewat domain **HLS** dari go2rtc lewat `/api/cctv/hls`. Bila keduanya gagal → snapshot tiap 2 detik. | Route Handler Next.js tidak mendukung WebSocket upgrade, jadi MSE-over-WS tidak dipakai. WebRTC UDP tidak tembus tunnel. HLS tembus tunnel dan jalan di iOS. |
| D6 | **Bicara dua arah hanya di jaringan rumah** (butuh WebRTC dan izin mikrofon). | Lewat domain tidak ada WebRTC. |
| D7 | Satu dependensi baru: **`hls.js`** (playback HLS di Chrome/Firefox; Safari memakai HLS bawaan). | Tidak ada pemutar HLS bawaan di Chrome desktop. |
| D8 | **Tes unit dengan `node --test`** (Node 24, TypeScript type-stripping) untuk modul murni di `src/lib/cctv/`. Modul murni tidak boleh memakai alias `@/` dan wajib impor relatif berakhiran `.ts`. | Proyek belum punya framework tes; tidak menambah dependensi. |

## 4. Asumsi lingkungan (diverifikasi di Task 1)

- Frigate 0.14 atau lebih baru (model *review* Alerts/Detections).
- Frigate API dapat dijangkau server Next.js di port internal 5000 tanpa auth. Bila hanya port 8971 (auth), isi `FRIGATE_USER`/`FRIGATE_PASSWORD`; server login sekali dan menyimpan token di memori.
- go2rtc bawaan Frigate di port 1984 (API) dan 8555 (WebRTC), nama stream sama dengan nama kamera Frigate.
- Integrasi Frigate di HA terpasang, sehingga ada `switch.<cam>_detect`, `switch.<cam>_recordings`, `switch.<cam>_snapshots`, `switch.<cam>_motion`, dan service `frigate.ptz`.

## 5. Konfigurasi — dari menu Pengaturan

URL dan kredensial HA dan Frigate **diisi lewat menu Pengaturan** (dibuat agen Antigravity), bukan di `.env.local`. Saat SDD ini ditulis, `PengaturanPage.tsx` masih baca-saja dan `src/lib/ha-server.ts` masih membaca `HA_URL`/`HA_TOKEN` dari env. Halaman CCTV hanya bergantung pada **kontrak penyimpanan** di bawah ini, sehingga bisa dikerjakan paralel dengan menu Pengaturan.

### 5.1 Kontrak penyimpanan pengaturan

- **Lokasi:** file JSON di server `web/data/settings.json` (di luar `public/`, masuk `.gitignore`), ditulis atomik (tulis file sementara lalu rename). Hanya server yang membaca dan menulis.
- **Skema** (`src/lib/settings/schema.ts`):

```ts
type AppSettings = {
  ha: { url: string; token: string } | null;
  frigate: { url: string; go2rtcUrl: string; user: string | null; password: string | null } | null;
  cameras: { name: string; label: string; haPrefix: string }[];
};
```

- **Akses server:** `getSettings(): Promise<AppSettings>` (cache di memori, di-reset saat disimpan) dan `saveSettings(patch: SettingsPatch): Promise<void>` di `src/lib/settings/store.ts` (`server-only`).
- **Fallback env:** bila field kosong di file, pakai `HA_URL`, `HA_TOKEN`, `FRIGATE_URL`, `GO2RTC_URL`, `FRIGATE_USER`, `FRIGATE_PASSWORD`, `CCTV_CAMERAS` (format `carport:Carport,teras:Teras`). Ini menjaga instalasi lama tetap jalan.
- **API untuk menu Pengaturan:**
  - `GET /api/settings` → nilai **tanpa rahasia**: token dan password diganti `{ set: boolean }`.
  - `PUT /api/settings` → simpan patch. Rahasia kosong/tidak dikirim = tidak diubah; `null` = hapus.
  - `POST /api/settings/test` body `{ target: "ha" | "frigate" }` → uji koneksi memakai nilai tersimpan, balas `{ ok, version?, error? }`.
  - Ketiganya hanya untuk **akses lokal atau sesi login**, dan `PUT`/`test` ditolak (403) bila diakses lewat domain, supaya URL internal tidak bisa diganti dari internet.
- **Validasi:** URL harus `http:`/`https:`, tanpa path/query/kredensial di URL; nama kamera `^[a-z0-9_]{1,32}# SDD — Halaman CCTV Hybrid (Frigate + Home Assistant)

- **Tanggal:** 2026-12-22
- **Status:** Draf, menunggu review
- **Proyek:** Le Rêve (`D:\Codes\HA\web`, Next.js 16, React 19, Tailwind v4)
- **Ringkasan awal:** `docs/rencana-cctv.md`

## 1. Tujuan

Halaman `/cctv` menjadi satu-satunya tempat mengelola CCTV: live view, review event, playback rekaman, ekspor, saklar kamera, PTZ, bicara dua arah, dan kesehatan sistem. Halaman ini harus jalan di jaringan rumah dan lewat Cloudflare Tunnel (setelah login).

## 2. Bukan tujuan (v1)

- Mengubah file konfigurasi Frigate (`config.yml`), zona, atau mask.
- Pencarian semantik dan pengenalan wajah.
- Playback beberapa kamera tersinkron.
- Peran pengguna (Penonton vs Admin). Semua yang sudah login punya akses penuh.
- Notifikasi push ke HP.

## 3. Keputusan utama

| # | Keputusan | Alasan |
|---|---|---|
| D1 | **Hybrid dengan pembagian tugas tetap:** media dan data (snapshot, live, review, rekaman, ekspor, statistik) dari **Frigate langsung**; aksi kendali (saklar detect/record/snapshots/motion, PTZ) lewat **service Home Assistant**. | HA sudah punya entity `switch.*` dan service `frigate.ptz`, jadi tidak perlu klien MQTT di server. Media hanya tersedia lengkap di Frigate. |
| D2 | **Fallback otomatis:** bila Frigate tidak terjangkau, halaman turun ke mode HA (snapshot `camera_proxy` + saklar). Tab yang butuh Frigate menampilkan status "Frigate tidak terhubung". | Rumah tetap bisa dipantau saat Frigate mati. |
| D3 | **Semua lalu lintas lewat server Next.js.** Browser tidak pernah tahu alamat, port, atau kredensial Frigate/go2rtc/HA. | Satu pintu, dilindungi `proxy.ts` (login saat lewat domain). |
| D4 | **Proxy Frigate memakai allowlist pola path**, hanya GET, dan nama kamera harus terdaftar. Aksi yang mengubah data punya route khusus masing-masing. | Mencegah proxy terbuka ke seluruh API Frigate. |
| D5 | **Transport live:** di jaringan rumah **WebRTC** (signalling HTTP lewat `/api/cctv/webrtc`, media UDP langsung ke go2rtc di LAN). Lewat domain **HLS** dari go2rtc lewat `/api/cctv/hls`. Bila keduanya gagal → snapshot tiap 2 detik. | Route Handler Next.js tidak mendukung WebSocket upgrade, jadi MSE-over-WS tidak dipakai. WebRTC UDP tidak tembus tunnel. HLS tembus tunnel dan jalan di iOS. |
| D6 | **Bicara dua arah hanya di jaringan rumah** (butuh WebRTC dan izin mikrofon). | Lewat domain tidak ada WebRTC. |
| D7 | Satu dependensi baru: **`hls.js`** (playback HLS di Chrome/Firefox; Safari memakai HLS bawaan). | Tidak ada pemutar HLS bawaan di Chrome desktop. |
| D8 | **Tes unit dengan `node --test`** (Node 24, TypeScript type-stripping) untuk modul murni di `src/lib/cctv/`. Modul murni tidak boleh memakai alias `@/` dan wajib impor relatif berakhiran `.ts`. | Proyek belum punya framework tes; tidak menambah dependensi. |

## 4. Asumsi lingkungan (diverifikasi di Task 1)

- Frigate 0.14 atau lebih baru (model *review* Alerts/Detections).
- Frigate API dapat dijangkau server Next.js di port internal 5000 tanpa auth. Bila hanya port 8971 (auth), isi `FRIGATE_USER`/`FRIGATE_PASSWORD`; server login sekali dan menyimpan token di memori.
- go2rtc bawaan Frigate di port 1984 (API) dan 8555 (WebRTC), nama stream sama dengan nama kamera Frigate.
- Integrasi Frigate di HA terpasang, sehingga ada `switch.<cam>_detect`, `switch.<cam>_recordings`, `switch.<cam>_snapshots`, `switch.<cam>_motion`, dan service `frigate.ptz`.

, label 1–40 karakter, maks 16 kamera.
- **Kepemilikan:** bila menu Pengaturan Antigravity sudah punya penyimpanan sendiri, adapter `getSettings()` disesuaikan ke penyimpanan itu; kode CCTV tidak berubah.

Kamera di `AppSettings.cameras` adalah satu-satunya kamera yang boleh diakses route mana pun.

## 6. Arsitektur

```
Browser ─► /api/cctv/*  (Next.js Route Handlers, dijaga proxy.ts)
              ├─ frigate/[...path]  GET, allowlist ─► Frigate :5000
              ├─ review/viewed, events/[id], exports/*  (aksi khusus) ─► Frigate
              ├─ webrtc (POST SDP) ─► go2rtc :1984/api/webrtc
              ├─ hls/[...path] ─► go2rtc :1984/api/stream.m3u8 + segmen
              ├─ control (POST) ─► HA /api/services/switch|frigate
              └─ status (GET) ─► mode, kemampuan per kamera, remote/lokal
```

Modul:

- `src/lib/cctv/config.ts` — mengubah `AppSettings` (+ fallback env) menjadi `CctvConfig` tervalidasi (murni).
- `src/lib/settings/*` — skema, penyimpanan, dan route `/api/settings` (§5.1).
- `src/lib/cctv/allowlist.ts` — validasi path proxy Frigate (murni).
- `src/lib/cctv/types.ts` — tipe bersama UI dan server.
- `src/lib/cctv/map.ts` — memetakan JSON Frigate ke tipe internal (murni).
- `src/lib/cctv/timeline.ts` — matematika timeline dan rentang ekspor (murni).
- `src/lib/cctv/live.ts` — pemilihan transport live (murni).
- `src/lib/cctv/frigate-server.ts` — klien HTTP Frigate/go2rtc di server (`server-only`).
- `src/components/cctv/*` — komponen UI per tab.

## 7. Halaman dan perilaku

Tab dipilih lewat `?tab=live|review|playback|export|settings|system` (default `live`).

1. **Live** — grid 1/4/9 (pilihan tersimpan di localStorage `lereve-cctv-grid`), klik kamera → tampilan tunggal layar penuh. Kontrol: audio on/off, snapshot (unduh JPG), bicara dua arah (tahan tombol, lokal saja), PTZ joystick + preset (kamera yang mendukung). Overlay: nama, jam, titik REC, label objek aktif.
2. **Review** — dua daftar: *Alerts* dan *Detections* 24 jam terakhir (bisa diubah 1/3/7 hari), filter kamera dan label. Kartu: thumbnail, waktu, durasi, label, zona. Aksi: putar klip, tandai dilihat (satu/semua tampil), unduh klip, hapus event (dialog konfirmasi). Jumlah alert belum dilihat tampil di menu notifikasi header.
3. **Playback** — pilih kamera dan tanggal; timeline 24 jam berisi blok rekaman, penanda review, dan intensitas gerakan; klik timeline → putar dari detik itu; kecepatan 0.5×, 1×, 2×, 4×, 8×; tombol event sebelumnya/berikutnya; pilih rentang → Ekspor.
4. **Ekspor** — daftar ekspor (nama, kamera, waktu, status `in_progress`/selesai), putar, unduh MP4, ganti nama, hapus (konfirmasi). Batas satu ekspor: **maks 60 menit**, waktu mulai < selesai, tidak di masa depan.
5. **Pengaturan kamera** — per kamera saklar Deteksi, Rekam, Snapshot, Motion (lewat HA). Baca saja: retensi rekaman, objek yang dilacak, kemampuan PTZ/audio.
6. **Sistem** — versi Frigate, uptime, inferensi detector (ms), FPS kamera/deteksi per kamera, penggunaan disk rekaman.

## 8. Keamanan

- Semua route `/api/cctv/*` berada di belakang `proxy.ts`; lewat domain tanpa sesi → 401.
- Allowlist proxy Frigate (GET saja), path dinormalisasi; tolak `..`, `%2e`, `%2f`, backslash, dan kamera tak terdaftar.
- Aksi menghapus hanya lewat route khusus dengan `DELETE` dan id tervalidasi `^[0-9.]+-[a-z0-9]+$`.
- Respons media: `Cache-Control: no-store`.
- Kredensial Frigate/HA hanya di server; error ke browser tidak memuat URL internal.
- Ekspor dibatasi 60 menit; maksimum 2 ekspor berjalan bersamaan (cek daftar ekspor `in_progress`).

## 9. Penanganan kegagalan

| Kondisi | Perilaku |
|---|---|
| Pengaturan Frigate kosong | Mode demo (data contoh) bila HA juga kosong; mode HA bila HA ada. |
| Frigate mati saat halaman terbuka | `status` dicek ulang tiap 30 detik; tab Frigate-only menampilkan banner dan tombol "Coba lagi"; live turun ke snapshot HA. |
| WebRTC gagal tersambung dalam 5 detik | Coba HLS, lalu snapshot. |
| Kamera offline (FPS 0) | Kotak kamera menampilkan "Kamera offline" dan waktu frame terakhir. |
| Ekspor gagal | Pesan error dari Frigate diteruskan dalam bahasa Indonesia ringkas. |

## 10. Pengujian

- Unit (`node --test`): config, allowlist, map, timeline, live.
- Route: `curl` dengan header tunnel simulasi (pola yang sama dengan uji login).
- Browser: setiap tab di desktop 1440×900 dan HP 375×812, tema terang dan gelap.
- Tanpa Frigate sungguhan, verifikasi memakai mode demo; uji ke Frigate asli dilakukan pemilik rumah.

## 11. Pertanyaan terbuka

1. Versi Frigate dan apakah auth (8971) aktif.
4. Apakah menu Pengaturan Antigravity sudah punya penyimpanan sendiri (lihat §5.1 Kepemilikan).
2. Kamera mana yang punya audio, speaker, atau PTZ.
3. Retensi rekaman yang berlaku (untuk batas pilihan tanggal di Playback).

## 12. Revisi 2 — menyesuaikan fondasi Antigravity (2026-12-22)

Bagian ini menggantikan bagian di atas bila bertentangan.

- **Pengaturan (§5 diganti):** koneksi Frigate dan HA dibaca dari SQLite `data/le-reve.db` lewat `config-repo.ts` (`getFrigateConnectionConfig()`, `getHaConnectionConfig()`), diisi menu Pengaturan/Setup Wizard. Tidak ada `settings.json`, `CCTV_CAMERAS`, atau `GO2RTC_URL`.
- **Kamera:** perangkat `kind: "camera"` yang aktif. Nama Frigate dari `meta.frigateCamera`; prefix entity HA dari `entityId` (`camera.carport` → `carport`).
- **go2rtc:** diakses lewat proxy bawaan Frigate (`<frigate>/api/go2rtc/...`), jadi tidak ada pengaturan baru. Bila ternyata tidak tersedia di instalasi pemilik, tambahkan field `go2rtcUrl` di pengaturan Frigate (iterasi berikutnya).
- **Live WebRTC:** spec Antigravity menyebut "tanpa WebRTC/go2rtc langsung dari browser". SDD ini tetap memakai WebRTC di jaringan rumah karena pengguna menyetujui rencana hybrid untuk CCTV; signalling tetap lewat server, hanya media UDP yang langsung di LAN. Lewat domain tetap HLS.
- **Reuse:** route `/api/frigate/events` dan `/api/frigate/events/[id]/[asset]` dipakai untuk daftar event dan klip; route baru di `/api/cctv/*` untuk sisanya.
- **Aksi hapus** (event, ekspor) wajib cookie admin Pengaturan (`lereve_admin`, 30 menit), selain sesi login.
- **Tes (D8 diganti):** vitest yang sudah ada, `src/lib/__tests__/cctv-*.test.ts`.
