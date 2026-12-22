# Halaman CCTV Hybrid — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Halaman `/cctv` yang mengelola live, review, playback, ekspor, saklar, PTZ, bicara dua arah, dan status sistem lewat Frigate langsung dengan fallback ke Home Assistant.

**Architecture:** URL dan kredensial HA/Frigate dibaca dari penyimpanan pengaturan server yang diisi menu Pengaturan (Task 0). Route Handler Next.js di `/api/cctv/*` menjadi satu-satunya jalur ke Frigate, go2rtc, dan HA. Logika murni (config, allowlist, pemetaan, timeline, pemilihan transport) ada di `src/lib/cctv/` dan diuji dengan `node --test`. UI per tab ada di `src/components/cctv/`.

**Tech Stack:** Next.js 16.5 App Router, React 19, Tailwind v4, lucide-react, `hls.js` (baru), Node 24 `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-cctv-hybrid-design.md`

## Global Constraints

- Semua path di plan ini relatif ke `D:\Codes\HA\web` kecuali disebut lain.
- Baca panduan di `node_modules/next/dist/docs/` sebelum menulis Route Handler atau layout (aturan `web/AGENTS.md`).
- Dependensi baru hanya `hls.js`.
- Modul di `src/lib/cctv/` yang diuji: tanpa alias `@/`, impor relatif berakhiran `.ts`, tanpa `server-only`.
- Kredensial dan URL internal tidak pernah dikirim ke browser, termasuk di pesan error.
- Respons media dan JSON CCTV memakai `Cache-Control: no-store`.
- Nama kamera valid `^[a-z0-9_]{1,32}$`; hanya kamera di `CCTV_CAMERAS` yang boleh diakses.
- Batas ekspor: maks 60 menit, maks 2 ekspor `in_progress`.
- Teks UI bahasa Indonesia; ikuti token tema yang ada (`text-ink`, `text-ink-muted`, `bg-chip`, `.glass`, aksen `amber`).
- Layout tidak boleh menghilangkan `{children}` (aturan instant navigation); gunakan `hidden`.
- URL/kredensial HA dan Frigate berasal dari `getSettings()` (spec §5.1); env hanya fallback. Jangan pernah membaca atau mencetak isi `.env.local` maupun `data/settings.json`.
- Proyek bukan repo git: setiap "Checkpoint" = `npx tsc --noEmit && npx eslint src && npm test` hijau. Bila git sudah di-init, commit di titik yang sama.

## Review Focus

1. **Zona waktu** — Frigate memakai detik epoch UTC; tanggal di UI adalah WIB (+07:00). Hari "22 Des" harus mencakup 21 Des 17:00 UTC s/d 22 Des 17:00 UTC. Diuji di Task 6 (`dayRangeWib`).
2. **Path berbahaya ke proxy** — `..`, `%2e%2e`, `%2F`, backslash, kamera tak terdaftar, metode non-GET harus ditolak. Diuji di Task 2.
3. **Frigate mati di tengah sesi** — status kembali ke mode HA tanpa crash; tab Frigate-only menampilkan banner. Diuji di Task 3 (`resolveMode`) dan verifikasi browser Task 4.
4. **Rentang ekspor salah** — mulai ≥ selesai, > 60 menit, di masa depan, lebih dari 2 berjalan. Diuji di Task 7 (`validateExportRange`).
5. **iOS Safari lewat domain** — harus memakai HLS native, bukan hls.js maupun WebRTC. Diuji di Task 4 (`chooseLiveTransport`).

---

### Task 0: Penyimpanan pengaturan (kontrak untuk menu Pengaturan)

> Cek dulu apakah menu Pengaturan buatan Antigravity sudah punya penyimpanan. Bila ada, task ini hanya membuat adapter `getSettings()` ke penyimpanan itu dan melewati Step 4–5.

**Files:**
- Create: `src/lib/settings/schema.ts`, `tests/settings/schema.test.ts`
- Create: `src/lib/settings/store.ts` (`server-only`), `src/app/api/settings/route.ts`, `src/app/api/settings/test/route.ts`
- Modify: `src/lib/ha-server.ts` (baca URL/token dari `getSettings()`), `.gitignore` (`/data/`)

**Interfaces:**
- Produces:
  - `type AppSettings` (spec §5.1), `type SettingsPatch = DeepPartial<AppSettings>` dengan rahasia `string | null | undefined`
  - `validatePatch(patch: unknown): { ok: true; value: SettingsPatch } | { ok: false; error: string }`
  - `redact(s: AppSettings): PublicSettings` (token/password → `{ set: boolean }`)
  - `mergePatch(cur: AppSettings, patch: SettingsPatch): AppSettings` (rahasia `undefined`/`""` = tetap, `null` = hapus)
  - `getSettings(): Promise<AppSettings>`, `saveSettings(patch: SettingsPatch): Promise<void>`

- [ ] **Step 1: Tulis tes gagal**

```ts
test("tolak URL dengan kredensial atau path", () => {
  assert.equal(validatePatch({ frigate: { url: "http://u:p@f:5000" } }).ok, false);
  assert.equal(validatePatch({ ha: { url: "javascript:alert(1)" } }).ok, false);
  assert.equal(validatePatch({ frigate: { url: "http://f:5000/api" } }).ok, false);
});
test("rahasia kosong tidak menimpa, null menghapus", () => {
  const cur = { ha: { url: "http://h:8123", token: "lama" }, frigate: null, cameras: [] };
  assert.equal(mergePatch(cur, { ha: { url: "http://h2:8123", token: "" } }).ha?.token, "lama");
  assert.equal(mergePatch(cur, { ha: { token: null } }).ha?.token, "");
});
test("redact tidak pernah memuat token", () => {
  const r = redact({ ha: { url: "http://h:8123", token: "rahasia" }, frigate: null, cameras: [] });
  assert.ok(!JSON.stringify(r).includes("rahasia"));
  assert.deepEqual(r.ha, { url: "http://h:8123", token: { set: true } });
});
test("tolak lebih dari 16 kamera", () => assert.equal(validatePatch({ cameras: Array.from({ length: 17 }, (_, i) => ({ name: "c" + i, label: "C", haPrefix: "c" })) }).ok, false));
```

- [ ] **Step 2: Jalankan** `npm test` → FAIL (buat dulu script `"test": "node --test tests/"` di `package.json`).
- [ ] **Step 3: Implementasi** `schema.ts` (murni, impor relatif `.ts`).
- [ ] **Step 4: Implementasi** `store.ts` (baca `data/settings.json`, fallback env per field, tulis atomik) dan route: `GET` → `redact`; `PUT` → `validatePatch` + `saveSettings`, 403 bila `!isLocalRequest`; `POST test` → `GET <ha>/api/` atau `GET <frigate>/api/version` timeout 3 dtk, 403 bila `!isLocalRequest`. Pesan error tanpa URL.
- [ ] **Step 5: Ubah** `ha-server.ts` agar `haFetch`/`haConfigured` memakai `getSettings()` (async). Pastikan semua pemanggil di `src/app/api/*` sudah `await`.
- [ ] **Step 6: Verifikasi** `npm test` PASS; `curl -X PUT` dengan header tunnel → 403; `GET /api/settings` tidak memuat token; dashboard tetap jalan dengan env lama.
- [ ] **Step 7: Checkpoint.**

---

### Task 1: Fondasi — harness tes, config, tipe

**Files:**
- Create: `src/lib/cctv/types.ts`, `src/lib/cctv/config.ts`
- Create: `tests/cctv/config.test.ts`
- Modify: `.env.example` (contoh variabel fallback)

**Interfaces:**
- Produces:
  - `type CameraDef = { name: string; label: string; haPrefix: string }`
  - `type CctvConfig = { frigateUrl: string | null; go2rtcUrl: string | null; frigateAuth: { user: string; password: string } | null; cameras: CameraDef[] }`
  - `toCctvConfig(s: AppSettings): CctvConfig` (Consumes `AppSettings` dari Task 0)
  - `type CctvMode = "frigate" | "ha" | "demo"`

- [ ] **Step 1: Tulis tes gagal** di `tests/cctv/config.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { toCctvConfig } from "../../src/lib/cctv/config.ts";

test("petakan pengaturan Frigate dan kamera", () => {
  const c = toCctvConfig({ ha: null, frigate: { url: "http://f:5000/", go2rtcUrl: "http://f:1984", user: null, password: null }, cameras: [{ name: "carport", label: "Carport", haPrefix: "carport" }] });
  assert.equal(c.frigateUrl, "http://f:5000");
  assert.equal(c.frigateAuth, null);
  assert.deepEqual(c.cameras.map((k) => k.name), ["carport"]);
});
test("buang nama kamera tidak valid", () => {
  const c = toCctvConfig({ ha: null, frigate: null, cameras: [{ name: "../x", label: "J", haPrefix: "x" }, { name: "ok", label: "OK", haPrefix: "ok" }] });
  assert.deepEqual(c.cameras.map((k) => k.name), ["ok"]);
});
test("auth hanya bila user dan password ada", () => {
  assert.equal(toCctvConfig({ ha: null, frigate: { url: "http://f:5000", go2rtcUrl: "", user: "a", password: null }, cameras: [] }).frigateAuth, null);
});
test("frigate null → semua null", () => {
  assert.deepEqual(toCctvConfig({ ha: null, frigate: null, cameras: [] }), { frigateUrl: null, go2rtcUrl: null, frigateAuth: null, cameras: [] });
});
```

- [ ] **Step 2: Jalankan** `npm test` → FAIL (modul tidak ada).
- [ ] **Step 3: Implementasi** `toCctvConfig` di `src/lib/cctv/config.ts` (trim, hapus `/` di akhir URL, string kosong → null, regex nama kamera dari Global Constraints) dan tipe di `types.ts`. Tambah contoh variabel fallback `FRIGATE_URL`, `GO2RTC_URL`, `FRIGATE_USER`, `FRIGATE_PASSWORD`, `CCTV_CAMERAS` ke `.env.example` dengan nilai kosong.
- [ ] **Step 4: Jalankan** `npm test` → PASS 4 tes.
- [ ] **Step 5: Checkpoint.**

---

### Task 2: Allowlist proxy Frigate

**Files:**
- Create: `src/lib/cctv/allowlist.ts`, `tests/cctv/allowlist.test.ts`

**Interfaces:**
- Consumes: `CameraDef` (Task 1)
- Produces: `isAllowedFrigatePath(segments: string[], cameras: string[]): boolean`

Pola yang diizinkan (segmen setelah `/api/cctv/frigate/`, dicocokkan ke path Frigate `/api/...` atau `/vod/...`):

| Pola | Dipakai untuk |
|---|---|
| `api/<cam>/latest.jpg` | snapshot |
| `api/review`, `api/review/summary`, `api/review/activity/motion` | Review, heatmap |
| `api/events/<id>/thumbnail.jpg`, `api/events/<id>/clip.mp4`, `api/events/<id>/snapshot.jpg` | media event |
| `api/<cam>/recordings/summary`, `api/<cam>/recordings` | timeline |
| `api/exports`, `exports/<file>.mp4` | daftar dan unduh ekspor |
| `api/stats`, `api/config`, `api/version` | Sistem, Pengaturan |
| `vod/<cam>/start/<int>/end/<int>/<file>` | playback HLS (`index.m3u8`, `*.ts`, `*.m4s`, `*.mp4`) |

- [ ] **Step 1: Tulis tes gagal**

```ts
const cams = ["carport"];
test("izinkan pola terdaftar", () => {
  assert.ok(isAllowedFrigatePath(["api", "carport", "latest.jpg"], cams));
  assert.ok(isAllowedFrigatePath(["vod", "carport", "start", "1766400000", "end", "1766403600", "index.m3u8"], cams));
  assert.ok(isAllowedFrigatePath(["api", "events", "1766400000.123-abc12", "clip.mp4"], cams));
});
test("tolak kamera tak terdaftar", () => assert.ok(!isAllowedFrigatePath(["api", "garasi", "latest.jpg"], cams)));
test("tolak traversal dan encoding", () => {
  for (const s of [["api", "..", "config"], ["api", "%2e%2e", "x"], ["api", "carport%2Flatest.jpg"], ["api\\config"], ["api", "", "stats"]])
    assert.ok(!isAllowedFrigatePath(s, cams), s.join("/"));
});
test("tolak endpoint yang tidak ada di daftar", () => {
  assert.ok(!isAllowedFrigatePath(["api", "config", "save"], cams));
  assert.ok(!isAllowedFrigatePath(["api", "restart"], cams));
});
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `isAllowedFrigatePath`: tolak segmen kosong, yang mengandung `%`, `\`, `/`, atau `..`; lalu cocokkan ke tabel di atas (id event `^[0-9.]+-[a-z0-9]+$`, nama file `^[\w.-]{1,80}$`).
- [ ] **Step 4: Jalankan** → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 3: Klien server, route proxy, dan status

**Files:**
- Create: `src/lib/cctv/frigate-server.ts` (`import "server-only"`)
- Create: `src/lib/cctv/mode.ts`, `tests/cctv/mode.test.ts`
- Create: `src/app/api/cctv/frigate/[...path]/route.ts`, `src/app/api/cctv/status/route.ts`

**Interfaces:**
- Consumes: `getSettings()` (Task 0), `toCctvConfig`, `isAllowedFrigatePath`, `haConfigured`/`haFetch` dari `src/lib/ha-server.ts`, `isLocalRequest` dari `src/lib/auth.ts`
- Produces:
  - `resolveMode(input: { frigateConfigured: boolean; frigateReachable: boolean; haConfigured: boolean }): CctvMode`
  - `frigateFetch(path: string, init?: RequestInit): Promise<Response>` (base URL dari `getSettings()` setiap panggilan agar perubahan di menu Pengaturan langsung berlaku; token auth bila ada, timeout 8 dtk; token login di-reset bila URL/user berubah)
  - `go2rtcFetch(path: string, init?: RequestInit): Promise<Response>`
  - `GET /api/cctv/status` → `type CctvStatus = { mode: CctvMode; remote: boolean; cameras: { name: string; label: string; ptz: boolean; audio: boolean; online: boolean }[]; version: string | null }`

- [ ] **Step 1: Tulis tes gagal** `resolveMode`

```ts
test("frigate terjangkau → frigate", () => assert.equal(resolveMode({ frigateConfigured: true, frigateReachable: true, haConfigured: false }), "frigate"));
test("frigate mati, HA ada → ha", () => assert.equal(resolveMode({ frigateConfigured: true, frigateReachable: false, haConfigured: true }), "ha"));
test("tidak ada apa pun → demo", () => assert.equal(resolveMode({ frigateConfigured: false, frigateReachable: false, haConfigured: false }), "demo"));
test("frigate mati, HA kosong → demo", () => assert.equal(resolveMode({ frigateConfigured: true, frigateReachable: false, haConfigured: false }), "demo"));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `resolveMode`, `frigateFetch` (bila `frigateAuth` ada: POST `/api/login` sekali, simpan cookie token di variabel modul, ulang login sekali bila 401), `go2rtcFetch`.
- [ ] **Step 4: Implementasi route proxy** — hanya `GET`; `await connection()`; tolak dengan 404 `{error:"Tidak diizinkan"}` bila `!isAllowedFrigatePath`; teruskan query string; stream body; salin `Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`; terima header `Range` dari browser; `Cache-Control: no-store`. Untuk `index.m3u8`, kembalikan apa adanya (URL segmen relatif sudah jatuh ke route yang sama).
- [ ] **Step 5: Implementasi `/api/cctv/status`** — cek `GET /api/version` (timeout 3 dtk), ambil `ptz`/`audio` dari `/api/config` (`cameras.<cam>.onvif.host` ada → `ptz`; `cameras.<cam>.audio.enabled` → `audio`), `online` dari `/api/stats` (`camera_fps > 0`). Mode `ha`/`demo` mengisi kamera dari config dengan `ptz:false, audio:false, online:true`.
- [ ] **Step 6: Jalankan** `npm test` → PASS; lalu uji route:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/api/cctv/frigate/api/restart          # 404
curl -s -o /dev/null -w "%{http_code}\n" -H Host:rumah.example.com -H cf-ray:x http://localhost:3000/api/cctv/status   # 401
curl -s http://localhost:3000/api/cctv/status                                                      # JSON mode "demo"/"ha"
```

- [ ] **Step 7: Checkpoint.**

---

### Task 4: Kerangka halaman dan tab Live

**Files:**
- Create: `src/lib/cctv/live.ts`, `tests/cctv/live.test.ts`
- Create: `src/app/api/cctv/webrtc/route.ts`, `src/app/api/cctv/hls/[...path]/route.ts`
- Create: `src/hooks/useCctvStatus.ts`, `src/components/cctv/CctvTabs.tsx`, `src/components/cctv/LiveTab.tsx`, `src/components/cctv/LivePlayer.tsx`
- Modify: `src/components/pages/CctvPage.tsx` (jadi kerangka tab), `package.json` (`hls.js`)

**Interfaces:**
- Consumes: `CctvStatus` (Task 3), `go2rtcFetch`
- Produces:
  - `type LiveTransport = "webrtc" | "hls-native" | "hls-js" | "snapshot"`
  - `chooseLiveTransport(o: { remote: boolean; mode: CctvMode; canWebRTC: boolean; canNativeHls: boolean; failed: LiveTransport[] }): LiveTransport`
  - `useCctvStatus(): { status: CctvStatus | null; refresh: () => void }` (poll 30 dtk)
  - `<LivePlayer camera={name} muted={boolean} onSnapshot?={() => void} />`
  - `<CctvTabs />` membaca/menulis `?tab=` dengan `useSearchParams` + `router.replace`

- [ ] **Step 1: Tulis tes gagal** `chooseLiveTransport`

```ts
const base = { remote: false, mode: "frigate" as const, canWebRTC: true, canNativeHls: false, failed: [] };
test("lokal → webrtc", () => assert.equal(chooseLiveTransport(base), "webrtc"));
test("remote Chrome → hls-js", () => assert.equal(chooseLiveTransport({ ...base, remote: true }), "hls-js"));
test("remote iOS Safari → hls-native", () => assert.equal(chooseLiveTransport({ ...base, remote: true, canNativeHls: true }), "hls-native"));
test("webrtc gagal di lokal → hls", () => assert.equal(chooseLiveTransport({ ...base, failed: ["webrtc"] }), "hls-js"));
test("semua gagal → snapshot", () => assert.equal(chooseLiveTransport({ ...base, failed: ["webrtc", "hls-js"] }), "snapshot"));
test("mode ha/demo → snapshot", () => assert.equal(chooseLiveTransport({ ...base, mode: "ha" }), "snapshot"));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `chooseLiveTransport`.
- [ ] **Step 4: Route `webrtc`** — `POST` body SDP offer (`text/plain`, maks 16 KB) + query `src=<cam>` (harus terdaftar) → `go2rtcFetch("/api/webrtc?src=<cam>", {method:"POST", body})` → kembalikan SDP answer. Tolak (403) bila `!isLocalRequest`.
- [ ] **Step 5: Route `hls`** — GET saja; segmen pertama `stream.m3u8` membutuhkan `src` terdaftar dan meneruskan ke `/api/stream.m3u8?src=<cam>&mp4`; segmen berikutnya (`hls/playlist.m3u8`, `hls/segment.m4s`, `hls/init.mp4`) diteruskan dengan query `id` go2rtc apa adanya (validasi `^[A-Za-z0-9]{1,32}$`).
- [ ] **Step 6: `LivePlayer`** — urutan coba sesuai `chooseLiveTransport`; WebRTC timeout 5 dtk → tandai gagal; snapshot memakai `/api/cctv/frigate/api/<cam>/latest.jpg` (mode frigate) atau `/api/camera/<entity>` (mode ha) tiap 2 dtk. Overlay: label, jam, titik REC. Tombol: audio (WebRTC/HLS saja), snapshot (unduh `<cam>-<YYYYMMDD-HHmmss>.jpg`), layar penuh (`requestFullscreen`).
- [ ] **Step 7: `LiveTab`** — pilihan grid 1/4/9 di localStorage `lereve-cctv-grid`; klik kamera → mode tunggal; banner "Frigate tidak terhubung — menampilkan snapshot Home Assistant" bila `mode === "ha"`.
- [ ] **Step 8: `CctvTabs`** — 6 tab dari spec §7 sebagai pill bar (scroll horizontal di HP); tab lain sementara menampilkan komponen dari task berikutnya atau placeholder kosong yang dihapus di task terkait. Tab Frigate-only (review, playback, export, system) disabled bila `mode !== "frigate"`.
- [ ] **Step 9: Verifikasi** `npm test` PASS; browser 1440×900 dan 375×812 terang/gelap: tab tampil, grid berganti, mode demo menampilkan snapshot, tidak ada error konsol.
- [ ] **Step 10: Checkpoint.**

---

### Task 5: Tab Review + badge notifikasi

**Files:**
- Create: `src/lib/cctv/map.ts`, `tests/cctv/map.test.ts`
- Create: `src/app/api/cctv/review/viewed/route.ts`, `src/app/api/cctv/events/[id]/route.ts`
- Create: `src/components/cctv/ReviewTab.tsx`, `src/components/cctv/ConfirmDialog.tsx`, `src/hooks/useCctvReviews.ts`
- Modify: `src/components/HeaderMenus.tsx` (alert CCTV belum dilihat ditambahkan di atas data contoh)

**Interfaces:**
- Produces:
  - `type ReviewItem = { id: string; camera: string; severity: "alert" | "detection"; start: number; end: number | null; labels: string[]; zones: string[]; viewed: boolean; thumb: string }`
  - `mapReview(raw: unknown): ReviewItem[]` — abaikan item cacat, `thumb` = `/api/cctv/frigate/<thumb_path relatif>`
  - `POST /api/cctv/review/viewed` body `{ ids: string[] }` (maks 100) → Frigate `POST /api/reviews/viewed`
  - `DELETE /api/cctv/events/[id]` → Frigate `DELETE /api/events/<id>`
  - `useCctvReviews(opts: { days: 1 | 3 | 7; camera?: string; label?: string }): { items: ReviewItem[]; loading: boolean; markViewed(ids: string[]): Promise<void>; reload(): void }`
  - `<ConfirmDialog open title body confirmLabel onConfirm onCancel />` (dipakai ulang Task 7)

- [ ] **Step 1: Tulis tes gagal** `mapReview`

```ts
test("petakan item review Frigate", () => {
  const [r] = mapReview([{ id: "1766400000.1-abc", camera: "carport", severity: "alert", start_time: 1766400000.1, end_time: null, has_been_reviewed: false, thumb_path: "/media/frigate/clips/review/thumb-carport-1766400000.1-abc.webp", data: { objects: ["person"], zones: ["depan"] } }]);
  assert.deepEqual(r, { id: "1766400000.1-abc", camera: "carport", severity: "alert", start: 1766400000.1, end: null, labels: ["person"], zones: ["depan"], viewed: false, thumb: "/api/cctv/frigate/clips/review/thumb-carport-1766400000.1-abc.webp" });
});
test("abaikan item tanpa id atau kamera", () => assert.deepEqual(mapReview([{ camera: "x" }, null, 5]), []));
test("input bukan array → kosong", () => assert.deepEqual(mapReview({ error: 1 }), []));
```

  Tambahkan pola `clips/review/<file>` ke allowlist Task 2 beserta tesnya.

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `mapReview` dan dua route aksi (validasi id regex dari spec §8; ids non-string atau > 100 → 400).
- [ ] **Step 4: UI** — dua sub-daftar Alerts/Detections, filter hari/kamera/label, kartu klik → putar `events/<id>/clip.mp4` dalam dialog video, tombol "Tandai dilihat", "Tandai semua dilihat" (hanya item tampil), "Unduh klip", "Hapus" lewat `ConfirmDialog` ("Hapus event ini? Klip dan snapshot ikut terhapus dan tidak bisa dikembalikan.").
- [ ] **Step 5: Badge** — `NotificationMenu` memanggil `/api/cctv/frigate/api/review?reviewed=0&severity=alert&limit=20` bila mode frigate; item CCTV muncul di atas data contoh, klik → `/cctv?tab=review`.
- [ ] **Step 6: Verifikasi** `npm test` PASS; route `viewed` dengan body salah → 400; tunnel tanpa sesi → 401; UI di desktop dan HP.
- [ ] **Step 7: Checkpoint.**

---

### Task 6: Tab Playback

**Files:**
- Create: `src/lib/cctv/timeline.ts`, `tests/cctv/timeline.test.ts`
- Create: `src/components/cctv/PlaybackTab.tsx`, `src/components/cctv/Timeline.tsx`, `src/components/cctv/HlsVideo.tsx`

**Interfaces:**
- Produces:
  - `dayRangeWib(date: string /* YYYY-MM-DD */): { start: number; end: number }` (detik epoch)
  - `type Segment = { start: number; end: number }`
  - `mergeSegments(segs: Segment[], gapSec?: number /* default 5 */): Segment[]`
  - `positionToTime(x: number, width: number, range: { start: number; end: number }): number` (dibulatkan ke detik, di-clamp)
  - `vodUrl(camera: string, start: number, end: number): string` → `/api/cctv/frigate/vod/<cam>/start/<s>/end/<e>/index.m3u8`
  - `<HlsVideo src={string} playbackRate={number} startAt?={number} />` (HLS native bila didukung, selain itu `hls.js`; dipakai ulang Task 7)

- [ ] **Step 1: Tulis tes gagal**

```ts
test("hari WIB ke epoch UTC", () => assert.deepEqual(dayRangeWib("2026-12-22"), { start: 1766336400, end: 1766422800 }));
test("gabung segmen berdekatan", () => assert.deepEqual(mergeSegments([{ start: 0, end: 10 }, { start: 12, end: 20 }, { start: 40, end: 50 }]), [{ start: 0, end: 20 }, { start: 40, end: 50 }]));
test("posisi ke waktu di-clamp", () => {
  const r = { start: 1000, end: 2000 };
  assert.equal(positionToTime(50, 100, r), 1500);
  assert.equal(positionToTime(-5, 100, r), 1000);
  assert.equal(positionToTime(150, 100, r), 2000);
});
test("url vod dibulatkan", () => assert.equal(vodUrl("carport", 10.7, 20.2), "/api/cctv/frigate/vod/carport/start/10/end/21/index.m3u8"));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** fungsi timeline; `npm install hls.js` bila belum di Task 4.
- [ ] **Step 4: UI** — pilih kamera dan tanggal (maks hari ini; batas mundur dari retensi di `/api/config`); `Timeline` menggambar blok rekaman (`recordings/summary` + `recordings?after&before`), penanda review, intensitas gerakan (`review/activity/motion`); klik → putar dari detik itu (VOD jam terkait); kecepatan 0.5/1/2/4/8; tombol event sebelumnya/berikutnya; seret dua titik → tombol "Ekspor rentang ini" membuka Task 7 dengan nilai terisi lewat `?tab=export&cam=&start=&end=`.
- [ ] **Step 5: Verifikasi** `npm test` PASS; UI desktop dan HP; keyboard: panah kiri/kanan menggeser 10 dtk.
- [ ] **Step 6: Checkpoint.**

---

### Task 7: Tab Ekspor

**Files:**
- Create: `src/lib/cctv/export.ts`, `tests/cctv/export.test.ts`
- Create: `src/app/api/cctv/exports/route.ts` (POST), `src/app/api/cctv/exports/[id]/route.ts` (PATCH, DELETE)
- Create: `src/components/cctv/ExportTab.tsx`

**Interfaces:**
- Consumes: `ConfirmDialog` (Task 5), `HlsVideo` (Task 6)
- Produces:
  - `validateExportRange(o: { start: number; end: number; now: number; running: number }): { ok: true } | { ok: false; error: string }`
  - `POST /api/cctv/exports` body `{ camera, start, end, name? }` → Frigate `POST /api/export/<cam>/start/<s>/end/<e>` body `{ playback: "realtime", name }`
  - `PATCH /api/cctv/exports/[id]` body `{ name }` (1–64 karakter) → Frigate `PATCH /api/export/<id>/rename`
  - `DELETE /api/cctv/exports/[id]` → Frigate `DELETE /api/export/<id>`

- [ ] **Step 1: Tulis tes gagal**

```ts
const now = 1766400000;
test("rentang valid", () => assert.deepEqual(validateExportRange({ start: now - 600, end: now - 60, now, running: 0 }), { ok: true }));
test("mulai >= selesai", () => assert.equal(validateExportRange({ start: now, end: now, now, running: 0 }).ok, false));
test("lebih dari 60 menit", () => assert.deepEqual(validateExportRange({ start: now - 3601, end: now, now, running: 0 }), { ok: false, error: "Rentang ekspor maksimal 60 menit." }));
test("masa depan", () => assert.deepEqual(validateExportRange({ start: now - 60, end: now + 60, now, running: 0 }), { ok: false, error: "Waktu selesai tidak boleh di masa depan." }));
test("sudah 2 berjalan", () => assert.deepEqual(validateExportRange({ start: now - 600, end: now - 60, now, running: 2 }), { ok: false, error: "Tunggu ekspor yang sedang berjalan selesai." }));
```

  Pesan untuk mulai ≥ selesai: `"Waktu mulai harus sebelum waktu selesai."`

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `validateExportRange` dan tiga route (server menghitung `running` dari `GET /api/exports` item `in_progress`; kamera harus terdaftar; id ekspor `^[\w-]{1,80}$`).
- [ ] **Step 4: UI** — form kamera + mulai + selesai (terisi dari query Task 6), daftar ekspor dengan status, putar (`exports/<file>.mp4`), unduh, ganti nama inline, hapus lewat `ConfirmDialog` ("Hapus file ekspor ini? Tidak bisa dikembalikan."). Daftar di-poll tiap 5 dtk selama ada `in_progress`.
- [ ] **Step 5: Verifikasi** `npm test` PASS; POST dengan rentang 2 jam → 400 dengan pesan di atas.
- [ ] **Step 6: Checkpoint.**

---

### Task 8: Tab Pengaturan kamera + PTZ (lewat HA)

**Files:**
- Create: `src/lib/cctv/control.ts`, `tests/cctv/control.test.ts`
- Create: `src/app/api/cctv/control/route.ts`
- Create: `src/components/cctv/SettingsTab.tsx`, `src/components/cctv/PtzPad.tsx`
- Modify: `src/components/cctv/LivePlayer.tsx` (tampilkan `PtzPad` di mode tunggal bila `ptz`)

**Interfaces:**
- Consumes: `CameraDef.haPrefix`, `haFetch`
- Produces:
  - `type ToggleKey = "detect" | "recordings" | "snapshots" | "motion"`
  - `toggleEntity(haPrefix: string, key: ToggleKey): string` → `switch.<prefix>_<key>`
  - `type ControlCmd = { kind: "toggle"; camera: string; key: ToggleKey; on: boolean } | { kind: "ptz"; camera: string; action: "move" | "zoom" | "preset" | "stop"; argument?: string }`
  - `parseControl(body: unknown, cameras: string[]): ControlCmd | null`
  - `POST /api/cctv/control` → HA `switch/turn_on|turn_off` atau `frigate/ptz` (`entity_id: camera.<prefix>`, `action`, `argument`)

- [ ] **Step 1: Tulis tes gagal**

```ts
test("nama entity saklar", () => assert.equal(toggleEntity("teras_depan", "recordings"), "switch.teras_depan_recordings"));
test("parse toggle valid", () => assert.deepEqual(parseControl({ kind: "toggle", camera: "carport", key: "detect", on: false }, ["carport"]), { kind: "toggle", camera: "carport", key: "detect", on: false }));
test("tolak kamera atau key asing", () => {
  assert.equal(parseControl({ kind: "toggle", camera: "x", key: "detect", on: true }, ["carport"]), null);
  assert.equal(parseControl({ kind: "toggle", camera: "carport", key: "rm", on: true }, ["carport"]), null);
});
test("ptz move butuh argumen arah", () => {
  assert.equal(parseControl({ kind: "ptz", camera: "carport", action: "move" }, ["carport"]), null);
  assert.ok(parseControl({ kind: "ptz", camera: "carport", action: "move", argument: "left" }, ["carport"]));
});
```

  Argumen valid: `move` → `up|down|left|right`; `zoom` → `in|out`; `preset` → `^[\w -]{1,40}$`; `stop` tanpa argumen.

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `toggleEntity`, `parseControl`, route (`parseControl` null → 400).
- [ ] **Step 4: UI** — `SettingsTab`: per kamera empat saklar membaca state dari `useHass()` (`switch.<prefix>_<key>`), saklar tidak ada → disabled dengan keterangan "Entity tidak ditemukan di HA"; info baca saja retensi dan objek dari `/api/config`. `PtzPad`: tombol arah (tekan = move, lepas = stop), zoom ±, daftar preset dari `/api/config` (`onvif.presets`) bila ada.
- [ ] **Step 5: Verifikasi** `npm test` PASS; mode demo: saklar disabled tanpa error; tunnel tanpa sesi → 401.
- [ ] **Step 6: Checkpoint.**

---

### Task 9: Tab Sistem

**Files:**
- Modify: `src/lib/cctv/map.ts`, `tests/cctv/map.test.ts`
- Create: `src/components/cctv/SystemTab.tsx`

**Interfaces:**
- Produces:
  - `type SystemStats = { version: string | null; uptimeSec: number; detectors: { name: string; inferenceMs: number }[]; cameras: { name: string; cameraFps: number; detectFps: number; online: boolean }[]; storage: { usedMb: number; totalMb: number } | null }`
  - `mapStats(raw: unknown, version: string | null): SystemStats`

- [ ] **Step 1: Tulis tes gagal**

```ts
test("petakan stats", () => {
  const s = mapStats({ service: { uptime: 3600, storage: { "/media/frigate/recordings": { used: 1000, total: 4000 } } }, detectors: { coral: { inference_speed: 8.5 } }, carport: { camera_fps: 5, detection_fps: 1.2 } }, "0.16.0");
  assert.deepEqual(s, { version: "0.16.0", uptimeSec: 3600, detectors: [{ name: "coral", inferenceMs: 8.5 }], cameras: [{ name: "carport", cameraFps: 5, detectFps: 1.2, online: true }], storage: { usedMb: 1000, totalMb: 4000 } });
});
test("stats cacat → nilai aman", () => assert.deepEqual(mapStats(null, null), { version: null, uptimeSec: 0, detectors: [], cameras: [], storage: null }));
```

  Format Frigate 0.14+ menaruh kamera di `raw.cameras`; dukung keduanya (`raw.cameras ?? raw` untuk entri yang punya `camera_fps`).

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `mapStats`.
- [ ] **Step 4: UI** — kartu versi + uptime, daftar detector (ms), tabel kamera (FPS kamera/deteksi, titik merah bila offline), bar penyimpanan. Refresh tiap 10 dtk saat tab aktif.
- [ ] **Step 5: Verifikasi** `npm test` PASS; UI desktop dan HP.
- [ ] **Step 6: Checkpoint.**

---

### Task 10: Bicara dua arah (lokal saja)

**Files:**
- Modify: `src/components/cctv/LivePlayer.tsx`
- Modify: `src/lib/cctv/live.ts`, `tests/cctv/live.test.ts`

**Interfaces:**
- Produces: `canTalk(o: { remote: boolean; transport: LiveTransport; audio: boolean; secureContext: boolean }): boolean`

- [ ] **Step 1: Tulis tes gagal**

```ts
test("talk hanya lokal + webrtc + audio + secure", () => {
  assert.equal(canTalk({ remote: false, transport: "webrtc", audio: true, secureContext: true }), true);
  assert.equal(canTalk({ remote: true, transport: "webrtc", audio: true, secureContext: true }), false);
  assert.equal(canTalk({ remote: false, transport: "hls-js", audio: true, secureContext: true }), false);
  assert.equal(canTalk({ remote: false, transport: "webrtc", audio: true, secureContext: false }), false);
});
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `canTalk`; di `LivePlayer` WebRTC dibuat dengan transceiver audio `sendrecv` bila `canTalk`; tombol "Tahan untuk bicara" (pointerdown → `getUserMedia({audio:true})` dan aktifkan track; pointerup → matikan track). Bila `!secureContext` di lokal (akses `http://192.168...`), tampilkan keterangan "Bicara dua arah butuh HTTPS".
- [ ] **Step 4: Verifikasi** `npm test` PASS; tombol tidak muncul lewat domain atau di mode HLS.
- [ ] **Step 5: Checkpoint.**

---

### Task 11: Verifikasi akhir

- [ ] **Step 1:** `npx tsc --noEmit && npx eslint src && npm test` → semua hijau.
- [ ] **Step 2:** Suite `curl` keamanan: tunnel tanpa sesi ke setiap route `/api/cctv/*` → 401; proxy `api/restart`, `api/config/save`, `..`-path → 404; POST ke route proxy → 405.
- [ ] **Step 3:** Browser: semua tab di 1440×900 dan 375×812, terang dan gelap; log server tanpa peringatan instant navigation.
- [ ] **Step 4:** Tulis catatan uji untuk pemilik rumah (koneksi ke Frigate asli, WebRTC LAN, HLS lewat domain di iPhone) di `docs/rencana-cctv.md` bagian akhir.
