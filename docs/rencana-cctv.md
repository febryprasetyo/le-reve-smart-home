# Rencana Halaman CCTV — Le Rêve

Target: satu halaman `/cctv` yang mengelola **semua** fitur Frigate — live view, rekaman, playback, event/review, ekspor, kontrol kamera, PTZ, dan kesehatan sistem — dengan dua mode integrasi:

- **Mode A — Frigate lewat Home Assistant** (integrasi Frigate dari HACS)
- **Mode B — Frigate langsung** (HTTP API Frigate + go2rtc + MQTT)

> Status saat ini: halaman CCTV hanya menampilkan snapshot `camera.carport` lewat `/api/camera/[entity]` (proxy `camera_proxy` HA) tiap 2 detik, plus sensor orang `binary_sensor.carport_person_occupancy`. Belum ada live stream, rekaman, maupun kontrol.

> Catatan versi: endpoint di bawah mengacu pada Frigate 0.14–0.16. **Fase 0 wajib memverifikasi versi Frigate Anda** karena beberapa endpoint (review, export, auth, face recognition) berubah antar versi.

---

## 1. Perbandingan kemampuan

| Fitur | Mode A: lewat HA | Mode B: Frigate langsung |
|---|---|---|
| Snapshot terbaru | ✅ `camera_proxy` | ✅ `/api/<cam>/latest.jpg` |
| Live stream | ⚠️ HLS/WebRTC via `camera/stream` HA (latensi lebih tinggi) | ✅ go2rtc: MSE/WebRTC, latensi < 1 dtk |
| Audio live & two-way talk | ❌ | ✅ go2rtc (kamera yang mendukung) |
| Daftar event / review | ⚠️ terbatas via `media_source` Frigate | ✅ `/api/review`, `/api/events` lengkap dengan filter |
| Tandai review dibaca | ❌ | ✅ |
| Playback rekaman kontinu | ⚠️ per klip via media source | ✅ HLS `/vod/<cam>/start/<t>/end/<t>/index.m3u8` |
| Timeline + heatmap gerakan | ❌ | ✅ `/api/<cam>/recordings/summary`, `/api/review/activity/motion` |
| Ekspor rentang rekaman | ✅ service `frigate.export_recording` | ✅ `/api/export/...` + daftar/hapus ekspor |
| Saklar detect / record / snapshots / motion | ✅ entity `switch.*` | ✅ MQTT `frigate/<cam>/<fitur>/set` |
| PTZ + preset | ✅ service `frigate.ptz` | ✅ MQTT `frigate/<cam>/ptz` |
| Favorit event | ✅ service `frigate.favorite_event` | ✅ API |
| Statistik sistem (CPU, detector, FPS, storage) | ⚠️ sebagian lewat sensor | ✅ `/api/stats` lengkap |
| Lihat zona & mask | ❌ | ✅ dari `/api/config` |
| Ubah konfigurasi Frigate | ❌ | ⚠️ bisa, tapi **tidak direkomendasikan** dari dashboard |
| Pencarian semantik / wajah (0.15+/0.16) | ❌ | ✅ jika fitur aktif |
| Akses dari luar rumah (tunnel) | ✅ cukup lewat HA | ✅ lewat proxy Next.js; WebRTC tidak, MSE/HLS ya |

**Kesimpulan:** Mode A cukup untuk lihat & saklar sederhana. Untuk target "semua aksi dikelola di halaman ini" (playback, timeline, review, ekspor, audio), **Mode B wajib**. Rekomendasi: **hybrid** — Mode B sebagai sumber utama CCTV, Mode A tetap dipakai untuk status ringkas di Beranda dan automasi HA. Bila Frigate tidak terjangkau, halaman turun ke Mode A secara otomatis dengan fitur yang tersedia.

---

## 2. Arsitektur

```
Browser ──► Next.js (/api/cctv/*)  ──► Frigate API :5000 (jaringan internal)
   │                 │                 └► go2rtc :1984 (live)
   │                 └──────────────────► Home Assistant (Mode A / fallback)
   └── live MSE/WebRTC lewat /api/cctv/live (proxy WebSocket)
```

- **Lapisan adapter** `CctvProvider` dengan dua implementasi (`FrigateProvider`, `HaFrigateProvider`). UI hanya bicara ke satu antarmuka:
  `listCameras · snapshot · liveStream · reviews · events · recordingsSummary · playbackUrl · exportRange · listExports · deleteExport · setToggle · ptz · stats`.
  Tiap method mengembalikan `capabilities`, sehingga tombol yang tidak didukung mode aktif disembunyikan, bukan error.
- **Semua akses lewat server Next.js.** Alamat & token Frigate/HA hanya di `.env.local` (`FRIGATE_URL`, `FRIGATE_USER/PASSWORD` bila port 8971 dengan auth, `MQTT_URL`). Browser tidak pernah memegang kredensial.
- **Allowlist ketat** di route `/api/cctv/*`: hanya endpoint dan nama kamera yang dikenal yang diteruskan — bukan proxy terbuka ke Frigate.
- **Proteksi akses** memakai `proxy.ts` yang sudah ada: lewat domain wajib login.
- **Live di balik Cloudflare Tunnel:** WebRTC butuh port UDP/TCP 8555 sehingga tidak tembus tunnel → di luar rumah pakai **MSE lewat WebSocket** (tembus tunnel), di jaringan rumah pakai **WebRTC** (latensi terendah). Dipilih otomatis berdasarkan deteksi lokal/jarak jauh yang sudah ada.
- **MQTT** (Mode B) untuk saklar & PTZ, dipanggil dari server; status saklar dibaca dari `/api/config` + topik `.../state`.

---

## 3. Struktur halaman `/cctv`

Satu halaman dengan tab (bisa dibuka lewat URL `?tab=` agar mudah dibagikan):

### 3.1 Live
- Grid kamera: 1 / 2×2 / 3×3, pilih kamera favorit, urutan bisa diatur.
- Mode satu kamera: layar penuh, pilih kualitas stream (main/sub), **audio on/off**, **two-way talk** (tekan & tahan), **snapshot** (unduh JPG).
- Overlay: nama kamera, jam, indikator REC, objek terdeteksi saat ini (person/car), FPS.
- **PTZ** (kamera yang mendukung): joystick arah, zoom, daftar preset.
- Fallback: bila stream gagal → snapshot berkala seperti sekarang.

### 3.2 Review (Event)
- Daftar **Alerts** dan **Detections** terpisah (model review Frigate 0.14+), filter kamera, label (person/car/…), zona, tanggal.
- Kartu event: thumbnail, waktu, durasi, label, zona; klik → putar klip.
- Aksi: tandai sudah dilihat (satu / semua), favorit, unduh klip, unduh snapshot, **hapus event** (konfirmasi).
- Badge jumlah alert belum dilihat → disambungkan ke ikon notifikasi di header.

### 3.3 Playback
- Pilih kamera + tanggal → **timeline 24 jam** dengan penanda event dan heatmap gerakan.
- Scrub, lompat ke event berikutnya/sebelumnya, kecepatan 0.5×–8×, mode "hanya bagian bergerak".
- Putar beberapa kamera tersinkron (opsional, fase lanjut).
- Dari timeline: pilih rentang → **Ekspor**.

### 3.4 Ekspor
- Daftar hasil ekspor: nama, kamera, rentang, ukuran, status proses.
- Aksi: putar, unduh MP4, ganti nama, hapus (konfirmasi).

### 3.5 Pengaturan kamera
- Per kamera: saklar **Deteksi, Rekam, Snapshot, Motion, Improve contrast, Audio detection** (sementara, tidak mengubah file config).
- Tampilan baca-saja: retensi rekaman, zona & mask di atas snapshot, objek yang dilacak.
- Kelola preset PTZ (lihat & panggil).

### 3.6 Sistem
- Status Frigate & go2rtc, versi, uptime.
- CPU/GPU, kecepatan inferensi detector, FPS per kamera (camera/detect/process), kamera yang drop frame.
- **Penyimpanan**: terpakai per kamera, sisa disk, perkiraan hari rekaman tersisa.

---

## 4. Rencana bertahap

| Fase | Isi | Selesai bila |
|---|---|---|
| **0. Discovery** | Cek versi Frigate, apakah auth aktif (8971), alamat go2rtc, MQTT broker, daftar kamera & kemampuan (audio, PTZ). Isi `.env.example`. | Dokumen pemetaan endpoint sesuai versi Anda |
| **1. Fondasi** | `CctvProvider` + route `/api/cctv/*` dengan allowlist, mode demo, fallback ke HA | Daftar kamera & snapshot tampil dari kedua mode |
| **2. Live** | Player go2rtc (WebRTC lokal / MSE jarak jauh), grid, fullscreen, audio, snapshot | Live < 1 dtk di LAN, jalan lewat tunnel |
| **3. Review** | Daftar alert/detection, filter, klip, tandai dilihat, badge notifikasi | Event 24 jam terakhir bisa diputar & ditandai |
| **4. Playback** | Timeline 24 jam, heatmap, HLS player, kecepatan, lompat event | Rekaman kemarin bisa diputar di jam mana pun |
| **5. Ekspor** | Pilih rentang dari timeline, daftar/unduh/hapus ekspor | File MP4 bisa diunduh dari HP |
| **6. Kontrol** | Saklar per kamera (MQTT / switch HA), PTZ & preset, two-way talk | Saklar berubah & status sinkron dalam 2 dtk |
| **7. Sistem** | Statistik, storage, kesehatan stream | Panel sistem menampilkan data live |

Fase 1–3 memberi nilai terbesar; fase 4–7 bisa disusun ulang sesuai prioritas Anda.

---

## 5. Keamanan & keandalan

- **Aksi merusak** (hapus event, hapus ekspor) selalu dengan dialog konfirmasi; tidak ada hapus massal tanpa konfirmasi kedua.
- **Ubah konfigurasi Frigate tidak disediakan** — salah konfigurasi bisa menghentikan rekaman. Saklar di dashboard bersifat sementara (runtime), sama seperti di UI Frigate.
- Frigate **tidak diekspos** ke internet; hanya Next.js yang bicara ke Frigate di jaringan internal.
- Batasi ukuran & durasi ekspor per permintaan; batasi jumlah stream live bersamaan agar server tidak kewalahan.
- Rekaman CCTV adalah data pribadi: tidak ada cache rekaman di browser publik, header `Cache-Control: no-store` untuk klip & snapshot.
- Opsional nanti: peran **Penonton** (hanya lihat) vs **Admin** (saklar, hapus, ekspor).

---

## 6. Yang perlu Anda putuskan

1. Mode: **hybrid (disarankan)**, hanya lewat HA, atau hanya Frigate langsung?
2. Versi Frigate yang terpasang, dan apakah autentikasi (port 8971) aktif?
3. Apakah ada MQTT broker (biasanya Mosquitto di HA)?
4. Kamera mana yang punya audio, speaker (two-way talk), atau PTZ?
5. Urutan prioritas setelah Live: Review, Playback, atau Kontrol?

## Catatan uji di rumah

Semua tab sudah lolos uji otomatis (vitest, tsc, eslint) dan uji keamanan `curl`. Yang belum pernah dicoba adalah koneksi ke Frigate dan Home Assistant sungguhan. Urutan uji yang disarankan:

1. **Koneksi Frigate.** Isi URL Frigate di Pengaturan, lalu daftarkan kamera di Perangkat (jenis `camera`, isi `meta.frigateCamera` dengan nama kamera di Frigate). Buka `/cctv`: kamera harus muncul dengan status online, dan tab Sistem harus menampilkan versi, uptime, kecepatan detektor, dan penyimpanan.
2. **WebRTC di LAN.** Buka dashboard lewat IP lokal. Video live sebaiknya tersambung lewat WebRTC dalam 2–3 detik. Kalau gagal, player turun ke HLS lalu ke snapshot; cek bahwa go2rtc aktif di Frigate (`/api/go2rtc/streams`).
3. **HLS lewat domain di iPhone.** Buka lewat domain Cloudflare di Safari iPhone, login, lalu cek live (HLS native), Playback (timeline, lompat ke event, kecepatan), dan unduh ekspor. Pastikan video tidak memaksa layar penuh.
4. **Review dan ekspor.** Tandai alert sebagai dilihat (badge di header berkurang). Hapus satu event setelah membuka kunci Pengaturan. Buat ekspor 1–5 menit dari Playback lewat tombol "Ekspor rentang ini".
5. **Saklar dan PTZ.** Daftarkan entity `switch.<kamera>_detect`, `_recordings`, `_snapshots`, dan `_motion` di Perangkat supaya saklar aktif. Untuk kamera PTZ:
   - tahan tombol arah, lalu lepas: kamera harus berhenti;
   - tutup tab saat tombol masih ditahan: kamera juga harus berhenti;
   - cek bahwa preset muncul (diambil dari `api/<kamera>/ptz/info`).
6. **Bicara dua arah.** Hanya bisa di LAN lewat HTTPS (secure context) dengan WebRTC aktif. Kamera harus mendukung backchannel audio di go2rtc.

Hal yang diketahui belum ada: dashboard tidak menghentikan gerak PTZ dari sisi server kalau koneksi browser putus total. Preset dan bentuk respons stats Frigate 0.16 juga belum dicocokkan dengan instance asli.
