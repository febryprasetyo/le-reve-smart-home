# Halaman CCTV Hybrid — Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Halaman `/cctv` yang mengelola live, review, playback, ekspor, saklar, PTZ, bicara dua arah, dan status sistem lewat Frigate langsung dengan fallback ke Home Assistant.

**Architecture:** Dibangun di atas fondasi pengaturan yang sudah ada (SQLite `config-repo`, `frigate-server.ts`, route `/api/frigate/events*`, `ConfigProvider`). Route baru di `/api/cctv/*` menjadi jalur ke Frigate (termasuk go2rtc yang diproksikan Frigate di `/api/go2rtc/`) dan HA. Logika murni ada di `src/lib/cctv/` dan diuji dengan vitest. UI per tab di `src/components/cctv/`.

**Tech Stack:** Next.js 16.5 App Router, React 19, Tailwind v4, lucide-react, zod, vitest (sudah ada), `hls.js` (baru).

**Spec:** `docs/superpowers/specs/2026-12-22-cctv-hybrid-design.md` (lihat §12 Revisi 2)

## Global Constraints

- Semua path relatif ke `D:\Codes\HA\web`. Branch kerja `feat/cctv-hybrid`.
- Baca panduan di `node_modules/next/dist/docs/` sebelum menulis Route Handler atau layout (aturan `web/AGENTS.md`).
- Dependensi baru hanya `hls.js`.
- Tes: vitest, file di `src/lib/__tests__/cctv-<modul>.test.ts`, jalankan `npx vitest run`. Alias `@/` boleh.
- Pengaturan koneksi Frigate hanya dari `getFrigateConnectionConfig()` / helper `frigateRequest` (Task 1). Kamera = `DeviceItem` dengan `kind === "camera"`; nama Frigate dari `meta.frigateCamera`, prefix HA dari `entityId` (`camera.carport` → `carport`).
- go2rtc diakses lewat Frigate: `<frigate>/api/go2rtc/...`. Tidak ada pengaturan URL go2rtc terpisah.
- Kredensial dan URL internal tidak pernah dikirim ke browser, termasuk di pesan error (pakai `sanitizeErrorMessage` dari `ha-server.ts`).
- Respons media dan JSON CCTV memakai `Cache-Control: no-store`.
- Hanya kamera Frigate yang terdaftar di perangkat aktif (`enabled`) yang boleh diakses.
- Aksi hapus (event, ekspor) wajib cookie admin valid (`verifyAdminToken(getAdminCookieValue(req))` dari `settings-auth.ts`), selain sesi login dari `proxy.ts`. Tanpa cookie admin → 403 `{error:"Buka kunci Pengaturan untuk menghapus"}`.
- Batas ekspor: maks 60 menit, maks 2 ekspor `in_progress`.
- Teks UI bahasa Indonesia; token tema yang ada (`text-ink`, `text-ink-muted`, `bg-chip`, `.glass`, aksen `amber`).
- Layout tidak boleh menghilangkan `{children}`; gunakan `hidden`.
- Jangan membaca atau mencetak `.env*` maupun `data/le-reve.db`.
- Jangan ubah route `/api/frigate/events*` maupun `/api/camera/[entity]` kecuali task menyebutnya.
- Setiap task diakhiri: `npx vitest run && npx tsc --noEmit && npx eslint src` hijau, lalu commit dengan pesan bahasa Inggris konvensional dan baris `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Zona waktu** — Frigate memakai detik epoch UTC; tanggal UI adalah WIB (+07:00). Diuji di Task 5 (`dayRangeWib`).
2. **Path berbahaya ke proxy** — `..`, `%2e%2e`, `%2F`, backslash, kamera tak terdaftar, metode non-GET ditolak. Diuji di Task 1.
3. **Frigate mati di tengah sesi** — status turun ke mode HA tanpa crash. Diuji di Task 1 (`resolveMode`) dan verifikasi browser Task 3.
4. **Rentang ekspor salah** — mulai ≥ selesai, > 60 menit, masa depan, > 2 berjalan. Diuji di Task 6.
5. **iOS Safari lewat domain** — HLS native, bukan hls.js atau WebRTC. Diuji di Task 2.

---

### Task 1: Fondasi CCTV — kamera, allowlist, mode, proxy, status

**Files:**
- Create: `src/lib/cctv/types.ts`, `src/lib/cctv/cameras.ts`, `src/lib/cctv/allowlist.ts`, `src/lib/cctv/mode.ts`
- Create: `src/lib/__tests__/cctv-cameras.test.ts`, `cctv-allowlist.test.ts`, `cctv-mode.test.ts`
- Modify: `src/lib/frigate-server.ts` (tambah `frigateRequest`)
- Create: `src/app/api/cctv/frigate/[...path]/route.ts`, `src/app/api/cctv/status/route.ts`

**Interfaces:**
- Consumes: `DeviceItem` (`config-schema.ts`), `getAdminConfig()` (`config-repo.ts`), `isLocalRequest` (`auth.ts`), `haConfigured`/`haFetch`/`sanitizeErrorMessage` (`ha-server.ts`)
- Produces:
  - `type CctvCamera = { id: string; entityId: string; label: string; frigate: string | null; haPrefix: string }`
  - `camerasFromDevices(devices: DeviceItem[]): CctvCamera[]` — hanya `kind === "camera" && enabled`, urut `sortOrder`; `frigate` = `meta.frigateCamera` bila cocok `^[a-z0-9_]{1,32}$`, selain itu null
  - `isAllowedFrigatePath(segments: string[], cameras: string[]): boolean`
  - `type CctvMode = "frigate" | "ha" | "demo"`; `resolveMode(o: { frigateConfigured: boolean; frigateReachable: boolean; haConfigured: boolean }): CctvMode`
  - `frigateRequest(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response>` di `frigate-server.ts` (memakai `getValidatedFrigateTarget` + `buildFrigateAuthHeaders`, `redirect: "error"`, default timeout 8000; lempar `Error("FRIGATE_DISABLED")` bila tidak dikonfigurasi)
  - `GET /api/cctv/status` → `type CctvStatus = { mode: CctvMode; remote: boolean; version: string | null; cameras: (CctvCamera & { ptz: boolean; audio: boolean; online: boolean })[] }`

Pola allowlist (segmen setelah `/api/cctv/frigate/`):

| Pola | Untuk |
|---|---|
| `api/<cam>/latest.jpg` | snapshot |
| `api/review`, `api/review/summary`, `api/review/activity/motion` | review, heatmap |
| `api/<cam>/recordings/summary`, `api/<cam>/recordings` | timeline |
| `api/exports`, `exports/<file>` (`.mp4`/`.jpg`/`.webp`) | ekspor |
| `api/stats`, `api/config`, `api/version` | sistem, pengaturan |
| `clips/review/<file>` | thumbnail review |
| `vod/<cam>/start/<int>/end/<int>/<file>` | playback HLS |

- [ ] **Step 1: Tulis tes gagal**

```ts
// cctv-cameras.test.ts
const dev = (o: Partial<DeviceItem>): DeviceItem => ({ id: "1", kind: "camera", entityId: "camera.carport", name: "Carport", meta: { frigateCamera: "carport" }, sortOrder: 0, enabled: true, ...o } as DeviceItem);
it("petakan kamera aktif", () => expect(camerasFromDevices([dev({})])).toEqual([{ id: "1", entityId: "camera.carport", label: "Carport", frigate: "carport", haPrefix: "carport" }]));
it("abaikan non-kamera dan nonaktif", () => expect(camerasFromDevices([dev({ kind: "light" }), dev({ enabled: false })])).toEqual([]));
it("nama frigate tidak valid jadi null", () => expect(camerasFromDevices([dev({ meta: { frigateCamera: "../x" } })])[0].frigate).toBeNull());

// cctv-allowlist.test.ts
const cams = ["carport"];
it("izinkan pola", () => {
  expect(isAllowedFrigatePath(["api", "carport", "latest.jpg"], cams)).toBe(true);
  expect(isAllowedFrigatePath(["vod", "carport", "start", "1766400000", "end", "1766403600", "index.m3u8"], cams)).toBe(true);
});
it("tolak kamera asing", () => expect(isAllowedFrigatePath(["api", "garasi", "latest.jpg"], cams)).toBe(false));
it("tolak traversal dan encoding", () => {
  for (const s of [["api", "..", "config"], ["api", "%2e%2e", "x"], ["api", "carport%2Flatest.jpg"], ["api\\config"], ["api", "", "stats"]])
    expect(isAllowedFrigatePath(s, cams)).toBe(false);
});
it("tolak endpoint di luar daftar", () => {
  expect(isAllowedFrigatePath(["api", "restart"], cams)).toBe(false);
  expect(isAllowedFrigatePath(["api", "config", "save"], cams)).toBe(false);
});

// cctv-mode.test.ts
it.each([
  [{ frigateConfigured: true, frigateReachable: true, haConfigured: false }, "frigate"],
  [{ frigateConfigured: true, frigateReachable: false, haConfigured: true }, "ha"],
  [{ frigateConfigured: false, frigateReachable: false, haConfigured: false }, "demo"],
  [{ frigateConfigured: true, frigateReachable: false, haConfigured: false }, "demo"],
])("resolveMode %o → %s", (i, m) => expect(resolveMode(i)).toBe(m));
```

- [ ] **Step 2: Jalankan** `npx vitest run src/lib/__tests__/cctv-` → FAIL.
- [ ] **Step 3: Implementasi** modul murni dan `frigateRequest`.
- [ ] **Step 4: Route proxy** — hanya `GET` (metode lain → 405); `await connection()`; segmen ditolak → 404 `{error:"Tidak diizinkan"}`; teruskan query string dan header `Range`; salin `Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`; stream body; `Cache-Control: no-store`; Frigate nonaktif → 404 `{error:"Frigate belum diaktifkan"}`.
- [ ] **Step 5: Route status** — `frigateRequest("/api/version", {timeoutMs: 3000})`; `ptz` dari `/api/config` (`cameras.<cam>.onvif.host` tidak kosong), `audio` dari `cameras.<cam>.audio.enabled`, `online` dari `/api/stats` (`cameras.<cam>.camera_fps > 0`). Mode `ha`/`demo`: `ptz:false, audio:false, online:true`.
- [ ] **Step 6: Verifikasi** tes PASS; `curl` lokal `/api/cctv/frigate/api/restart` → 404; header tunnel tanpa sesi ke `/api/cctv/status` → 401; `/api/cctv/status` lokal → JSON.
- [ ] **Step 7: Commit** `feat(cctv): add camera mapping, frigate allowlist proxy and status`.

---

### Task 2: Live — transport, route WebRTC/HLS, player

**Files:**
- Create: `src/lib/cctv/live.ts`, `src/lib/__tests__/cctv-live.test.ts`
- Create: `src/app/api/cctv/webrtc/route.ts`, `src/app/api/cctv/hls/[...path]/route.ts`
- Create: `src/hooks/useCctvStatus.ts`, `src/components/cctv/LivePlayer.tsx`
- Modify: `package.json` (`hls.js`)

**Interfaces:**
- Consumes: `CctvStatus`, `frigateRequest`, `isLocalRequest`
- Produces:
  - `type LiveTransport = "webrtc" | "hls-native" | "hls-js" | "snapshot"`
  - `chooseLiveTransport(o: { remote: boolean; mode: CctvMode; hasFrigate: boolean; canWebRTC: boolean; canNativeHls: boolean; failed: LiveTransport[] }): LiveTransport`
  - `canTalk(o: { remote: boolean; transport: LiveTransport; audio: boolean; secureContext: boolean }): boolean`
  - `useCctvStatus(): { status: CctvStatus | null; refresh: () => void }` (poll 30 dtk)
  - `<LivePlayer camera={CctvCamera & {audio:boolean; online:boolean}} mode={CctvMode} remote={boolean} compact?={boolean} />`

- [ ] **Step 1: Tulis tes gagal**

```ts
const b = { remote: false, mode: "frigate" as const, hasFrigate: true, canWebRTC: true, canNativeHls: false, failed: [] as LiveTransport[] };
it("lokal → webrtc", () => expect(chooseLiveTransport(b)).toBe("webrtc"));
it("remote Chrome → hls-js", () => expect(chooseLiveTransport({ ...b, remote: true })).toBe("hls-js"));
it("remote iOS → hls-native", () => expect(chooseLiveTransport({ ...b, remote: true, canNativeHls: true })).toBe("hls-native"));
it("webrtc gagal → hls", () => expect(chooseLiveTransport({ ...b, failed: ["webrtc"] })).toBe("hls-js"));
it("semua gagal → snapshot", () => expect(chooseLiveTransport({ ...b, failed: ["webrtc", "hls-js"] })).toBe("snapshot"));
it("mode ha atau kamera tanpa frigate → snapshot", () => {
  expect(chooseLiveTransport({ ...b, mode: "ha" })).toBe("snapshot");
  expect(chooseLiveTransport({ ...b, hasFrigate: false })).toBe("snapshot");
});
it("talk hanya lokal + webrtc + audio + secure", () => {
  expect(canTalk({ remote: false, transport: "webrtc", audio: true, secureContext: true })).toBe(true);
  expect(canTalk({ remote: true, transport: "webrtc", audio: true, secureContext: true })).toBe(false);
  expect(canTalk({ remote: false, transport: "hls-js", audio: true, secureContext: true })).toBe(false);
  expect(canTalk({ remote: false, transport: "webrtc", audio: true, secureContext: false })).toBe(false);
});
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `live.ts`; `npm install hls.js`.
- [ ] **Step 4: Route `webrtc`** — `POST` body SDP offer (`application/sdp` atau `text/plain`, maks 16 KB), query `src=<frigate cam terdaftar>` → `frigateRequest("/api/go2rtc/webrtc?src=<cam>", {method:"POST", body})` → SDP answer. 403 bila `!isLocalRequest`.
- [ ] **Step 5: Route `hls`** — GET saja. `hls/stream.m3u8?src=<cam>` → `/api/go2rtc/api/stream.m3u8?src=<cam>&mp4`; `hls/hls/playlist.m3u8`, `hls/hls/segment.m4s`, `hls/hls/init.mp4` → `/api/go2rtc/api/hls/<file>?id=<id>` dengan `id` `^[A-Za-z0-9]{1,32}$`. Lainnya 404.
- [ ] **Step 6: `LivePlayer`** — urutan sesuai `chooseLiveTransport`; WebRTC timeout 5 dtk → tandai gagal; snapshot dari `/api/cctv/frigate/api/<cam>/latest.jpg` (mode frigate) atau `/api/camera/<entityId>` tiap 2 dtk. Overlay label, jam, titik REC, "Kamera offline" bila `!online`. Tombol audio (selain snapshot), snapshot (unduh `<id>-<YYYYMMDD-HHmmss>.jpg`), layar penuh. Tombol "Tahan untuk bicara" bila `canTalk` (pointerdown → `getUserMedia({audio:true})` ke transceiver `sendrecv`, pointerup → matikan track); lokal non-HTTPS menampilkan "Bicara dua arah butuh HTTPS".
- [ ] **Step 7: Verifikasi** tes PASS; `curl` POST `/api/cctv/webrtc` dengan header tunnel + sesi palsu → 401, lokal tanpa Frigate → 404.
- [ ] **Step 8: Commit** `feat(cctv): add live transport selection, webrtc/hls proxy and player`.

---

### Task 3: Kerangka tab dan tab Live

**Files:**
- Create: `src/components/cctv/CctvTabs.tsx`, `src/components/cctv/LiveTab.tsx`
- Modify: `src/components/pages/CctvPage.tsx` (jadi kerangka tab; komponen event yang ada dipindah ke `src/components/cctv/LegacyEvents.tsx` tanpa perubahan perilaku sampai Task 4)

**Interfaces:**
- Consumes: `useCctvStatus`, `LivePlayer`
- Produces: `<CctvTabs active={TabKey} disabled={TabKey[]} />` dengan `type TabKey = "live" | "review" | "playback" | "export" | "settings" | "system"`; tab dibaca dari `?tab=` (`useSearchParams`, `router.replace`); tab review/playback/export/system disabled bila `mode !== "frigate"`.

- [ ] **Step 1:** Pindahkan isi event dari `CctvPage.tsx` ke `LegacyEvents.tsx` (tampil di tab review sementara).
- [ ] **Step 2:** `CctvTabs` pill bar (scroll horizontal di HP, `role="tablist"`, panah kiri/kanan berpindah tab).
- [ ] **Step 3:** `LiveTab` — grid 1/4/9 di localStorage `lereve-cctv-grid`, klik kamera → tampilan tunggal, banner "Frigate tidak terhubung — menampilkan snapshot Home Assistant" bila `mode === "ha"`, kosong → "Belum ada kamera. Tambahkan di Perangkat." dengan tautan `/perangkat`.
- [ ] **Step 4: Verifikasi** browser 1440×900 dan 375×812, terang/gelap: tab berpindah, grid berganti, tanpa error konsol dan tanpa peringatan instant navigation di log server.
- [ ] **Step 5: Commit** `feat(cctv): add tabbed cctv page with live grid`.

---

### Task 4: Tab Review + badge notifikasi

**Files:**
- Create: `src/lib/cctv/review.ts`, `src/lib/__tests__/cctv-review.test.ts`
- Create: `src/app/api/cctv/review/viewed/route.ts`, `src/app/api/cctv/events/[id]/route.ts`
- Create: `src/components/cctv/ReviewTab.tsx`, `src/components/cctv/ConfirmDialog.tsx`
- Delete: `src/components/cctv/LegacyEvents.tsx` (digantikan)
- Modify: `src/components/HeaderMenus.tsx`

**Interfaces:**
- Produces:
  - `type ReviewItem = { id: string; camera: string; severity: "alert" | "detection"; start: number; end: number | null; labels: string[]; zones: string[]; viewed: boolean; thumb: string }`
  - `mapReview(raw: unknown): ReviewItem[]`
  - `POST /api/cctv/review/viewed` body `{ ids: string[] }` (1–100, tiap id `isValidFrigateEventId`) → Frigate `POST /api/reviews/viewed`
  - `DELETE /api/cctv/events/[id]` (cookie admin wajib) → Frigate `DELETE /api/events/<id>`
  - `<ConfirmDialog open title body confirmLabel onConfirm onCancel />`

- [ ] **Step 1: Tulis tes gagal**

```ts
it("petakan item review", () => {
  const [r] = mapReview([{ id: "1766400000.1-abc", camera: "carport", severity: "alert", start_time: 1766400000.1, end_time: null, has_been_reviewed: false, thumb_path: "/media/frigate/clips/review/thumb-carport-1766400000.1-abc.webp", data: { objects: ["person"], zones: ["depan"] } }]);
  expect(r).toEqual({ id: "1766400000.1-abc", camera: "carport", severity: "alert", start: 1766400000.1, end: null, labels: ["person"], zones: ["depan"], viewed: false, thumb: "/api/cctv/frigate/clips/review/thumb-carport-1766400000.1-abc.webp" });
});
it("abaikan item cacat", () => expect(mapReview([{ camera: "x" }, null, 5])).toEqual([]));
it("bukan array → kosong", () => expect(mapReview({ error: 1 })).toEqual([]));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `mapReview` dan dua route (body salah → 400; tanpa cookie admin di DELETE → 403 dengan pesan dari Global Constraints).
- [ ] **Step 4: UI** — Alerts/Detections, filter 1/3/7 hari, kamera, label; klik → putar klip lewat `/api/frigate/events/<id>/clip.mp4` (route yang sudah ada); tandai dilihat (satu/semua yang tampil); unduh klip; hapus lewat `ConfirmDialog` ("Hapus event ini? Klip dan snapshot ikut terhapus dan tidak bisa dikembalikan."). Bila 403, tampilkan tautan buka kunci Pengaturan.
- [ ] **Step 5: Badge** — `NotificationMenu` mengambil `/api/cctv/frigate/api/review?reviewed=0&severity=alert&limit=20` saat mode frigate; item CCTV di atas data contoh, klik → `/cctv?tab=review`.
- [ ] **Step 6: Verifikasi** tes PASS; `viewed` body salah → 400; DELETE tanpa admin → 403; UI desktop dan HP.
- [ ] **Step 7: Commit** `feat(cctv): add review tab with viewed/delete actions and alert badge`.

---

### Task 5: Tab Playback

**Files:**
- Create: `src/lib/cctv/timeline.ts`, `src/lib/__tests__/cctv-timeline.test.ts`
- Create: `src/components/cctv/PlaybackTab.tsx`, `src/components/cctv/Timeline.tsx`, `src/components/cctv/HlsVideo.tsx`

**Interfaces:**
- Produces:
  - `dayRangeWib(date: string): { start: number; end: number }`
  - `type Segment = { start: number; end: number }`; `mergeSegments(segs: Segment[], gapSec = 5): Segment[]`
  - `positionToTime(x: number, width: number, range: Segment): number`
  - `vodUrl(camera: string, start: number, end: number): string`
  - `<HlsVideo src playbackRate startAt? />` (HLS native bila didukung, selain itu `hls.js`)

- [ ] **Step 1: Tulis tes gagal**

```ts
it("hari WIB ke epoch", () => expect(dayRangeWib("2026-12-22")).toEqual({ start: 1766336400, end: 1766422800 }));
it("gabung segmen", () => expect(mergeSegments([{ start: 0, end: 10 }, { start: 12, end: 20 }, { start: 40, end: 50 }])).toEqual([{ start: 0, end: 20 }, { start: 40, end: 50 }]));
it("posisi ke waktu di-clamp", () => {
  const r = { start: 1000, end: 2000 };
  expect(positionToTime(50, 100, r)).toBe(1500);
  expect(positionToTime(-5, 100, r)).toBe(1000);
  expect(positionToTime(150, 100, r)).toBe(2000);
});
it("url vod", () => expect(vodUrl("carport", 10.7, 20.2)).toBe("/api/cctv/frigate/vod/carport/start/10/end/21/index.m3u8"));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `timeline.ts`.
- [ ] **Step 4: UI** — pilih kamera Frigate dan tanggal (maks hari ini); timeline 24 jam: blok rekaman (`api/<cam>/recordings?after&before`), penanda review, intensitas gerakan (`api/review/activity/motion`); klik → putar VOD jam terkait dari detik itu; kecepatan 0.5/1/2/4/8; event sebelumnya/berikutnya; panah kiri/kanan ±10 dtk; pilih rentang → "Ekspor rentang ini" ke `?tab=export&cam=&start=&end=`.
- [ ] **Step 5: Verifikasi** tes PASS; UI desktop dan HP.
- [ ] **Step 6: Commit** `feat(cctv): add playback tab with 24h timeline`.

---

### Task 6: Tab Ekspor

**Files:**
- Create: `src/lib/cctv/export.ts`, `src/lib/__tests__/cctv-export.test.ts`
- Create: `src/app/api/cctv/exports/route.ts` (POST), `src/app/api/cctv/exports/[id]/route.ts` (PATCH, DELETE)
- Create: `src/components/cctv/ExportTab.tsx`

**Interfaces:**
- Consumes: `ConfirmDialog`, `HlsVideo`
- Produces:
  - `validateExportRange(o: { start: number; end: number; now: number; running: number }): { ok: true } | { ok: false; error: string }`
  - `POST /api/cctv/exports` `{ camera, start, end, name? }` → Frigate `POST /api/export/<cam>/start/<s>/end/<e>` body `{ playback: "realtime", name }`
  - `PATCH /api/cctv/exports/[id]` `{ name }` (1–64) → `PATCH /api/export/<id>/rename`
  - `DELETE /api/cctv/exports/[id]` (cookie admin wajib) → `DELETE /api/export/<id>`

- [ ] **Step 1: Tulis tes gagal**

```ts
const now = 1766400000;
it("valid", () => expect(validateExportRange({ start: now - 600, end: now - 60, now, running: 0 })).toEqual({ ok: true }));
it("mulai >= selesai", () => expect(validateExportRange({ start: now, end: now, now, running: 0 })).toEqual({ ok: false, error: "Waktu mulai harus sebelum waktu selesai." }));
it("> 60 menit", () => expect(validateExportRange({ start: now - 3601, end: now, now, running: 0 })).toEqual({ ok: false, error: "Rentang ekspor maksimal 60 menit." }));
it("masa depan", () => expect(validateExportRange({ start: now - 60, end: now + 60, now, running: 0 })).toEqual({ ok: false, error: "Waktu selesai tidak boleh di masa depan." }));
it("2 berjalan", () => expect(validateExportRange({ start: now - 600, end: now - 60, now, running: 2 })).toEqual({ ok: false, error: "Tunggu ekspor yang sedang berjalan selesai." }));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** fungsi dan route (`running` dari `GET /api/exports` item `in_progress`; kamera terdaftar; id `^[\w-]{1,80}$`).
- [ ] **Step 4: UI** — form (terisi dari query Task 5), daftar + status, putar, unduh, ganti nama inline, hapus via `ConfirmDialog` ("Hapus file ekspor ini? Tidak bisa dikembalikan."); poll 5 dtk selama ada `in_progress`.
- [ ] **Step 5: Verifikasi** tes PASS; POST rentang 2 jam → 400 dengan pesan di atas.
- [ ] **Step 6: Commit** `feat(cctv): add export tab with range validation`.

---

### Task 7: Tab Pengaturan kamera + PTZ (lewat HA)

**Files:**
- Create: `src/lib/cctv/control.ts`, `src/lib/__tests__/cctv-control.test.ts`
- Create: `src/app/api/cctv/control/route.ts`
- Create: `src/components/cctv/SettingsTab.tsx`, `src/components/cctv/PtzPad.tsx`
- Modify: `src/components/cctv/LivePlayer.tsx` (PtzPad di tampilan tunggal bila `ptz`)

**Interfaces:**
- Produces:
  - `type ToggleKey = "detect" | "recordings" | "snapshots" | "motion"`; `toggleEntity(haPrefix: string, key: ToggleKey): string` → `switch.<prefix>_<key>`
  - `type ControlCmd = { kind: "toggle"; camera: string; key: ToggleKey; on: boolean } | { kind: "ptz"; camera: string; action: "move" | "zoom" | "preset" | "stop"; argument?: string }`
  - `parseControl(body: unknown, cameraIds: string[]): ControlCmd | null` (`camera` = `CctvCamera.id`)
  - `POST /api/cctv/control` → HA `switch/turn_on|turn_off` atau `frigate/ptz` (`entity_id`, `action`, `argument`)

- [ ] **Step 1: Tulis tes gagal**

```ts
it("entity saklar", () => expect(toggleEntity("teras_depan", "recordings")).toBe("switch.teras_depan_recordings"));
it("toggle valid", () => expect(parseControl({ kind: "toggle", camera: "1", key: "detect", on: false }, ["1"])).toEqual({ kind: "toggle", camera: "1", key: "detect", on: false }));
it("tolak kamera/key asing", () => {
  expect(parseControl({ kind: "toggle", camera: "9", key: "detect", on: true }, ["1"])).toBeNull();
  expect(parseControl({ kind: "toggle", camera: "1", key: "rm", on: true }, ["1"])).toBeNull();
});
it("ptz move butuh arah", () => {
  expect(parseControl({ kind: "ptz", camera: "1", action: "move" }, ["1"])).toBeNull();
  expect(parseControl({ kind: "ptz", camera: "1", action: "move", argument: "left" }, ["1"])).not.toBeNull();
});
```

  Argumen valid: `move` → `up|down|left|right`; `zoom` → `in|out`; `preset` → `^[\w -]{1,40}$`; `stop` tanpa argumen.

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** fungsi dan route (null → 400; HA tidak dikonfigurasi → 503 `{error:"Home Assistant belum dikonfigurasi"}`).
- [ ] **Step 4: UI** — per kamera empat saklar dari `useHass()`; entity tidak ada → disabled "Entity tidak ditemukan di HA"; info retensi dan objek dari `/api/config`. `PtzPad`: tekan = move, lepas = stop, zoom ±, preset dari `onvif.presets` bila ada.
- [ ] **Step 5: Verifikasi** tes PASS; mode demo tanpa error; tunnel tanpa sesi → 401.
- [ ] **Step 6: Commit** `feat(cctv): add camera toggles and ptz via home assistant`.

---

### Task 8: Tab Sistem

**Files:**
- Create: `src/lib/cctv/stats.ts`, `src/lib/__tests__/cctv-stats.test.ts`, `src/components/cctv/SystemTab.tsx`

**Interfaces:**
- Produces:
  - `type SystemStats = { version: string | null; uptimeSec: number; detectors: { name: string; inferenceMs: number }[]; cameras: { name: string; cameraFps: number; detectFps: number; online: boolean }[]; storage: { usedMb: number; totalMb: number } | null }`
  - `mapStats(raw: unknown, version: string | null): SystemStats`

- [ ] **Step 1: Tulis tes gagal**

```ts
it("petakan stats (format cameras)", () => {
  expect(mapStats({ service: { uptime: 3600, storage: { "/media/frigate/recordings": { used: 1000, total: 4000 } } }, detectors: { coral: { inference_speed: 8.5 } }, cameras: { carport: { camera_fps: 5, detection_fps: 1.2 } } }, "0.16.0"))
    .toEqual({ version: "0.16.0", uptimeSec: 3600, detectors: [{ name: "coral", inferenceMs: 8.5 }], cameras: [{ name: "carport", cameraFps: 5, detectFps: 1.2, online: true }], storage: { usedMb: 1000, totalMb: 4000 } });
});
it("format lama: kamera di root", () => expect(mapStats({ carport: { camera_fps: 0, detection_fps: 0 } }, null).cameras).toEqual([{ name: "carport", cameraFps: 0, detectFps: 0, online: false }]));
it("cacat → aman", () => expect(mapStats(null, null)).toEqual({ version: null, uptimeSec: 0, detectors: [], cameras: [], storage: null }));
```

- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** `mapStats`.
- [ ] **Step 4: UI** — versi + uptime, detector (ms), tabel kamera (titik merah offline), bar penyimpanan; refresh 10 dtk saat tab aktif.
- [ ] **Step 5: Verifikasi** tes PASS; UI desktop dan HP.
- [ ] **Step 6: Commit** `feat(cctv): add system stats tab`.

---

### Task 9: Verifikasi akhir

- [ ] **Step 1:** `npx vitest run && npx tsc --noEmit && npx eslint src` hijau.
- [ ] **Step 2:** `curl` keamanan: tunnel tanpa sesi ke semua `/api/cctv/*` → 401; proxy `api/restart`, `api/config/save`, path `..` → 404; POST ke proxy → 405; DELETE event/ekspor tanpa admin → 403.
- [ ] **Step 3:** Browser semua tab di 1440×900 dan 375×812, terang/gelap; log server bersih.
- [ ] **Step 4:** Tambahkan "Catatan uji di rumah" di akhir `docs/rencana-cctv.md`: koneksi Frigate asli, WebRTC di LAN, HLS lewat domain di iPhone, PTZ, bicara dua arah via HTTPS.
- [ ] **Step 5: Commit** `docs(cctv): add home test notes`.
