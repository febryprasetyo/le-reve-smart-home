# Implementation Plan: Pengaturan UI, SQLite (`le-reve.db`), Hybrid Frigate CCTV & Paket Template

- **Tanggal:** 2026-12-22
- **Design Spec:** [2026-12-22-settings-template-integration-design.md](../specs/2026-12-22-settings-template-integration-design.md)
- **Status:** Draft untuk Review & Persetujuan Pengguna (SDD Step 4)
- **Metodologi:** Test-Driven Development (TDD), commit atomic per fase dengan conventional commits.

---

## 1. Shared TypeScript Interfaces & Zod Contracts

Seluruh tipe bersama didefinisikan di satu modul `web/src/lib/config-schema.ts` dan dipakai oleh repository SQLite, API route, maupun komponen React client.

```ts
export type DeviceKind =
  | "light"
  | "ac"
  | "camera"
  | "switch"
  | "sensor"
  | "script"
  | "network";

export type CameraSource = "auto" | "ha" | "frigate";
export type CameraStreamMode = "snapshot" | "mjpeg";

export interface CameraMeta {
  source: CameraSource;
  frigateCamera?: string;
  defaultMode: CameraStreamMode;
  showOnHome: boolean;
}

export interface DeviceItem {
  id: string;
  kind: DeviceKind;
  entityId: string;
  name: string;
  icon?: string | null;
  area?: string | null;
  meta: Record<string, unknown>;
  sortOrder: number;
  enabled: boolean;
}

export type EntitySlotKey =
  | "person"
  | "humidity"
  | "power"
  | "energy_today"
  | "security"
  | "calendar"
  | "wan_download"
  | "wan_upload"
  | "wifi_devices"
  | "mikrotik_ping"
  | "prayer_subuh"
  | "prayer_dzuhur"
  | "prayer_ashar"
  | "prayer_maghrib"
  | "prayer_isya";

export interface EntitySlot {
  slotKey: EntitySlotKey;
  entityId: string;
  label?: string | null;
  meta: Record<string, unknown>;
}

export interface LocationConfig {
  bmkgAdm4: string;
  bmkgLabel?: string;
  prayerCityId: string;
  prayerCityLabel?: string;
  fallbackLat: number;
  fallbackLon: number;
  rainAlertArea: string;
  timezone: string;
}

export interface EnergyConfig {
  capacityVa: number;
  tariffPerKwh: number;
}

export interface BrandingConfig {
  appName: string;
  subtitle?: string;
}

export interface ModuleVisibility {
  prayer: boolean;
  mikrotik: boolean;
  power: boolean;
  airQuality: boolean;
  security: boolean;
  calendar: boolean;
  frigateEvents: boolean;
}

export interface SetupState {
  completed: boolean;
  completedAt?: string;
  version: number;
}

export interface PublicAppConfig {
  setup: SetupState;
  haConfigured: boolean;
  frigateConfigured: boolean;
  frigateDefaultMode: CameraStreamMode;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
}

export interface AdminAppConfig {
  setup: SetupState;
  ha: { url: string };
  frigate: {
    enabled: boolean;
    url: string;
    username?: string;
    defaultMode: CameraStreamMode;
  };
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
  secrets: {
    hasHaToken: boolean;
    haTokenHint: string | null;
    hasFrigatePassword: boolean;
    hasFrigateToken: boolean;
  };
  legacyEnvDetected: {
    haUrl?: string;
    hasHaToken: boolean;
  } | null;
}

export interface DiscoveredEntity {
  entity_id: string;
  domain: string;
  friendly_name: string;
  state: string;
  device_class?: string;
  unit_of_measurement?: string;
}

export interface FrigateEvent {
  id: string;
  camera: string;
  label: string;
  topScore: number | null;
  startTime: number;
  endTime: number | null;
  hasClip: boolean;
  hasSnapshot: boolean;
  thumbnailUrl: string;
  snapshotUrl: string;
  clipUrl: string | null;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
  frigate: {
    enabled: boolean;
    url: string;
    username?: string;
    defaultMode: CameraStreamMode;
  };
  ha: { url: string };
}
```

---

## 2. Phase-by-Phase Execution Plan

### Phase 1: Database SQLite (`data/le-reve.db`), Enkripsi & Config Repository

**Tujuan:** Membangun fondasi penyimpanan lokal berbasis `node:sqlite`, validasi Zod, enkripsi AES-256-GCM, serta URL guard anti-SSRF dengan cakupan unit test penuh.

- [ ] **1.1 Setup Dependencies & Test Runner**
  - Instal `zod` (runtime validation) dan `vitest` (devDependency unit testing) di `web/`.
  - Tambahkan script `"test": "vitest run"` dan `"test:watch": "vitest"` di `web/package.json`.
  - Buat `web/vitest.config.ts` dengan alias `@/*` ke `./src/*`.
- [ ] **1.2 TDD: Test Schema, Enkripsi, dan URL Guard**
  - Tulis failing test di:
    - `web/src/lib/__tests__/config-schema.test.ts` (validasi `bmkgAdm4`, `prayerCityId`, `entityId`, `DeviceKind`, `BackupPayload`, penolakan input tidak valid).
    - `web/src/lib/__tests__/crypto-secrets.test.ts` (round-trip AES-256-GCM, IV unik tiap enkripsi, deteksi auth tag rusak, gagal dekripsi saat `AUTH_SECRET` berbeda).
    - `web/src/lib/__tests__/url-guard.test.ts` (mengizinkan LAN RFC1918 / `.local` / `localhost` / Docker hostname; menolak `file:`, `ftp:`, userinfo di URL, `169.254.169.254`, `fd00:ec2::254`, `metadata.google.internal`).
- [ ] **1.3 Implementasi Modul Inti**
  - Buat `web/src/lib/config-schema.ts` (seluruh interface & schema Zod + nilai default template Le Rêve).
  - Buat `web/src/lib/crypto-secrets.ts` (`encryptSecret`, `decryptSecret`, `tokenHint` dengan `scryptSync` + AES-256-GCM).
  - Buat `web/src/lib/url-guard.ts` (`validateUpstreamUrl` & normalisasi trailing slash).
- [ ] **1.4 TDD: SQLite Database & Config Repository**
  - Tulis failing test di `web/src/lib/__tests__/config-repo.test.ts` (memakai database temp per test via `LE_REVE_DB_PATH`): migrasi idempoten `user_version = 1`, CRUD `devices`, `entity_slots`, `app_config`, enkripsi/dekripsi `secrets`, rollback transaksi saat input gagal, `exportBackup` tanpa secret, `importBackup` menjaga secret lama, `getAllowedEntityIds`, serta `settings_audit`.
  - Implementasikan `web/src/lib/db.ts` (`node:sqlite` `DatabaseSync`, pragma WAL, `busy_timeout`, migrasi idempoten, pembuatan direktori induk otomatis).
  - Implementasikan `web/src/lib/config-repo.ts` (`getPublicConfig`, `getAdminConfig`, `saveSettings`, `getSecret`, `getAllowedEntityIds`, `getDeviceByEntityId`, `exportBackup`, `importBackup`, `listAuditLogs`).
- [ ] **1.5 Milestone Verification & Commit**
  - Jalankan verifikasi Phase 1.
  - Commit: `feat(db): add sqlite config repository with encrypted secrets`

---

### Phase 2: Backend API Routes, Admin Unlock & Hybrid Frigate Proxy

**Tujuan:** Menghubungkan seluruh API route server ke SQLite, menambahkan proteksi `lereve_admin` berbasis `DASHBOARD_PASSWORD`, auto-discovery HA, lokasi BMKG/MyQuran, serta proxy Hybrid CCTV Frigate.

- [ ] **2.1 TDD: Admin Auth & Server Helpers**
  - Tulis failing test di:
    - `web/src/lib/__tests__/settings-auth.test.ts` (cookie `lereve_admin` terpisah dari `lereve_session`, domain prefix `"admin:"`, fail-closed bila env kosong, kedaluwarsa 30 menit, rate limiting).
    - `web/src/lib/__tests__/frigate-server.test.ts` (validasi ID event & aset whitelist, normalisasi URL aset lokal, perilaku fallback `auto` ke HA saat Frigate timeout/502).
  - Implementasikan `web/src/lib/settings-auth.ts`.
  - Refaktor `web/src/lib/ha-server.ts` agar membaca URL dan token terdekripsi dari `config-repo.ts` (dengan `redirect: "error"`), plus helper `testHaConnection` dan `discoverHaEntities`.
  - Implementasikan `web/src/lib/frigate-server.ts` (`testFrigateConnection`, `fetchFrigateEvents`, `fetchFrigateAsset`, `fetchFrigateCameraStream`, dengan `redirect: "error"` dan sanitasi error).
- [ ] **2.2 Implementasi Endpoint Baru**
  - `web/src/app/api/health/route.ts`
  - `web/src/app/api/config/route.ts`
  - `web/src/app/api/settings/status/route.ts`
  - `web/src/app/api/settings/unlock/route.ts`
  - `web/src/app/api/settings/lock/route.ts`
  - `web/src/app/api/settings/route.ts` (`GET`, `PUT` dengan invalidasi cache cuaca/today)
  - `web/src/app/api/settings/test-ha/route.ts`
  - `web/src/app/api/settings/discover-ha/route.ts`
  - `web/src/app/api/settings/test-frigate/route.ts`
  - `web/src/app/api/settings/locations/bmkg/route.ts`
  - `web/src/app/api/settings/locations/prayer/route.ts`
  - `web/src/app/api/settings/export/route.ts`
  - `web/src/app/api/settings/import/route.ts`
  - `web/src/app/api/frigate/events/route.ts`
  - `web/src/app/api/frigate/events/[id]/[asset]/route.ts` (mendukung HTTP `Range` untuk `clip.mp4`)
- [ ] **2.3 Refaktor Endpoint Eksisting ke SQLite**
  - `web/src/app/api/states/route.ts`: whitelist dinamis dari `getAllowedEntityIds()`, mode `"unconfigured"` bila belum setup (tanpa demo data).
  - `web/src/app/api/services/[domain]/[service]/route.ts`: tambah domain `switch` dan validasi entity dinamis dari SQLite.
  - `web/src/app/api/camera/[entity]/route.ts`: tambah `?mode=snapshot|mjpeg&source=auto|ha|frigate`, fallback otomatis Frigate -> HA, teruskan `req.signal` untuk membersihkan koneksi stream saat client menutup tab.
  - `web/src/app/api/weather/route.ts`: baca `location.bmkgAdm4` dari SQLite, cache per `adm4`, ekspor `invalidateWeatherCache()`.
  - `web/src/app/api/today/route.ts`: baca `location.prayerCityId`, `fallbackLat`, `fallbackLon`, `timezone` dari SQLite, cache per `${date}:${cityId}`, ekspor `invalidateTodayCache()`.
- [ ] **2.4 Verifikasi Keamanan Proxy**
  - Perbarui `web/src/proxy.ts`: pastikan `/api/health` dapat diakses untuk healthcheck lokal, sementara `/setup` dan `/api/settings/*` tetap terlindungi cookie `lereve_session` saat diakses lewat remote tunnel.
- [ ] **2.5 Milestone Verification & Commit**
  - Jalankan verifikasi Phase 2 (unit tests + typecheck).
  - Commit: `feat(api): add settings, discovery, and hybrid frigate proxy routes`

---

### Phase 3: Frontend ConfigProvider, Setup Wizard, Pengaturan, `/perangkat` & Hybrid CCTV UI

**Tujuan:** Menghapus ketergantungan UI pada `ENTITIES` statis, menghadirkan alur Setup Wizard 3 langkah, menu Pengaturan 5 tab yang terkunci password, halaman `/perangkat`, dan upgrade Hybrid CCTV dengan kepatuhan penuh pada `antislop` (DURING) dan Palet Paris.

- [ ] **3.1 Shared Client Config & Hooks**
  - Buat `web/src/hooks/ConfigProvider.tsx` (`useConfig()`, `refreshConfig()`, memuat `/api/config` sekali dan dibagikan di seluruh halaman).
  - Refaktor `web/src/hooks/useHass.ts` agar menerima daftar entity slot aktif (`power`, `humidity`) dari `ConfigProvider` dan menangani mode `"unconfigured"` tanpa error palsu.
  - Perbarui `web/src/app/(dashboard)/layout.tsx` untuk membungkus aplikasi dengan `ConfigProvider` dan mengarahkan otomatis ke `/setup` bila `setup.completed === false` (kecuali saat sedang di `/setup` atau `/login`).
  - Hapus atau biarkan `src/lib/entities.ts` hanya sebagai re-export tipe `HassEntity` & `StatesPayload` (tanpa daftar device hardcoded).
- [ ] **3.2 Komponen UI Pengaturan Reusable**
  - `web/src/components/settings/PasswordUnlockDialog.tsx` (modal unlock `DASHBOARD_PASSWORD`, penanganan error `401`/`429`/`503`, `Escape` close, focus return).
  - `web/src/components/settings/EntityPicker.tsx` (combobox searchable dari hasil Auto-Discovery HA dengan input manual fallback, keyboard navigation `ArrowUp`/`ArrowDown`/`Enter`/`Escape`, state `loading`/`empty`/`error`).
  - `web/src/components/settings/DeviceListEditor.tsx` (tambah/edit/hapus/urutkan perangkat per jenis, konfigurasi `source` dan `frigateCamera` untuk kamera).
- [ ] **3.3 First-Run Setup Wizard (`/setup`)**
  - Buat `web/src/app/setup/page.tsx` dan `web/src/components/pages/SetupWizardPage.tsx` (gerbang password -> Langkah 1 Koneksi HA/Frigate + tombol Impor dari `.env` bila terdeteksi -> Langkah 2 Auto-Discovery Perangkat & Entity -> Langkah 3 Branding, Lokasi BMKG/MyQuran, Energi & Modul Aktif).
- [ ] **3.4 Upgrade Halaman Pengaturan (`/pengaturan`)**
  - Refaktor `web/src/components/pages/PengaturanPage.tsx` menjadi shell lock/unlock + 5 tab (`Koneksi`, `Perangkat & Entity`, `Lokasi & Energi`, `Modul & Branding`, `Backup & Reset`) dengan state *draft*, konfirmasi buang perubahan, dan toast/banner sukses atau error.
- [ ] **3.5 Multi-Perangkat & Refactor Kartu Eksisting**
  - `web/src/components/TopBar.tsx`, `web/src/components/Sidebar.tsx`, dan `web/src/components/Shell.tsx`: nama rumah dinamis dari `branding.appName`, tambah link navigasi `/perangkat`.
  - `web/src/components/Dashboard.tsx`: sembunyikan kartu sesuai `modules` tanpa menyisakan celah grid kosong.
  - `web/src/components/DeviceCards.tsx`: `CameraCard` (tab multi-kamera + toggle `Snapshot`/`Live`), `AcCard` (tab multi-AC), `LightsCard` (daftar lampu dinamis + tautan ke `/perangkat`).
  - `web/src/components/InfoCards.tsx`: pakai `location.rainAlertArea` dan fallback slot sholat/kalender dari config.
  - `web/src/components/StatCards.tsx` & `web/src/components/pages/EnergiPage.tsx`: pakai `energy.capacityVa`, `energy.tariffPerKwh`, dan slot `humidity`, `power`, `energy_today` dari config.
  - `web/src/components/BottomCards.tsx`: hapus hardcode `binary_sensor.ping_mikrotik`, pakai `slots.mikrotik_ping`, `slots.wan_download`, `slots.wan_upload`, `slots.wifi_devices`, dan `slots.person`.
  - Buat `web/src/app/(dashboard)/perangkat/page.tsx` dan `web/src/components/pages/PerangkatPage.tsx` (seluruh lampu, AC, switch, script, dan sensor custom dengan pencarian dan filter kategori).
- [ ] **3.6 Upgrade Hybrid CCTV (`/cctv`)**
  - Perbarui `web/src/components/pages/CctvPage.tsx`: grid multi-kamera, toggle `Snapshot` / `Live MJPEG`, badge sumber aktif (`HA` / `Frigate` / fallback), panel riwayat event deteksi Frigate dengan filter kamera & label, serta modal preview snapshot berlabel + pemutar video `clip.mp4`.
- [ ] **3.7 Milestone Verification & Commit**
  - Jalankan `npx tsc --noEmit`, `npm run lint`, `npm run build`.
  - Commit: `feat(ui): add setup wizard, settings manager, devices page, and hybrid cctv`

---

### Phase 4: Docker Packaging, Panduan Pembeli & Full Verification Loop

**Tujuan:** Menyiapkan template agar siap diserahkan ke pembeli dan memverifikasi build, keamanan, tema, serta tampilan responsif menyeluruh.

- [ ] **4.1 Konfigurasi Next.js Standalone & Docker**
  - Tambahkan `output: "standalone"` di `web/next.config.ts`.
  - Buat `web/Dockerfile` (multi-stage `node:24-slim`, user non-root, `/app/data`, healthcheck `/api/health`).
  - Buat `web/.dockerignore` (kecualikan `node_modules`, `.next`, `.env*`, `data/`).
  - Buat `docker-compose.yml` di root `d:\Codes\HA\docker-compose.yml` (volume `./data:/app/data`, `DASHBOARD_PASSWORD`, `AUTH_SECRET`, `LE_REVE_DB_PATH`).
  - Perbarui `.gitignore` di root/`web/` agar `data/*.db*` dan `.env.local` tidak ter-commit.
- [ ] **4.2 Dokumentasi Pembeli & Env Ringkas**
  - Perbarui `web/.env.example` (soroti `DASHBOARD_PASSWORD` & `AUTH_SECRET`, pisahkan legacy env opsional).
  - Perbarui `web/README.md` agar mengarah ke alur Setup Wizard + Docker Compose.
  - Buat `docs/PANDUAN-PEMBELI.md` (instalasi Docker & Node lokal, pembuatan `AUTH_SECRET`, token HA, Setup Wizard 3 langkah, integrasi Frigate opsional, backup/restore, troubleshooting).
- [ ] **4.3 Verifikasi Akhir & `antislop` Delivery Gate**
  - Jalankan seluruh perintah verifikasi otomatis (bagian 3).
  - Uji manual alur end-to-end (database kosong -> redirect `/setup` -> unlock `DASHBOARD_PASSWORD` -> test koneksi/discovery -> simpan -> `/` tampil normal -> `/pengaturan` edit/lock/export/import -> `/perangkat` -> `/cctv` snapshot & MJPEG & event Frigate).
  - Cek console browser (nol error/warning hydration), mode terang & gelap (R-34), mobile 375px tanpa horizontal overflow & tap target >= 44px (R-03), navigasi keyboard & `Escape` pada modal (R-32), serta audit tidak ada em dash (R-02).
  - Commit: `chore(deploy): add docker compose packaging and buyer guide`

---

## 3. Explicit Verification Commands

Seluruh perintah dijalankan dari direktori `d:\Codes\HA\web` (Windows PowerShell 5.1; gunakan `;` bukan `&&`):

```powershell
# Phase 1 & Phase 2: Unit tests & TypeScript check
npm test; if ($LASTEXITCODE -eq 0) { npx tsc --noEmit }

# Phase 3: TypeScript, ESLint, Production Build
npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npm run lint }; if ($LASTEXITCODE -eq 0) { npm run build }

# Phase 4: Build & smoke check Docker Compose (jika Docker tersedia di mesin)
docker compose config
docker compose build
```

Pemeriksaan cepat kebersihan secret & copywriting:
```powershell
# Pastikan tidak ada secret / token hardcoded dan tidak ada em dash di file baru
Select-String -Path src\**\*.ts, src\**\*.tsx -Pattern "Bearer\s+[A-Za-z0-9._-]{20,}"
```

---

## 4. Pitfalls & Risks

1. **Next.js 16 `cacheComponents: true`:** Semua route handler API dinamis wajib memanggil `await connection()` dari `next/server` agar tidak di-cache statis saat `npm run build`.
2. **`node:sqlite` di Standalone Build:** Modul bawaan `node:sqlite` pada Node 24 tidak dibundel ke `.next/standalone` sebagai file eksternal; uji langsung `node .next/standalone/server.js` di Phase 4 untuk memastikan flag runtime Node 24 tidak menimbulkan error modul eksperimental atau permission folder `/app/data`.
3. **Koneksi MJPEG Menggantung:** Stream MJPEG tidak pernah selesai dengan sendirinya. Proxy `/api/camera/[entity]?mode=mjpeg` wajib meneruskan `req.signal` ke `fetch()` upstream agar saat tab browser ditutup atau diganti ke mode Snapshot, koneksi ke HA/Frigate langsung diputus dan tidak menghabiskan slot socket.
4. **Ketergantungan `AUTH_SECRET`:** Mengganti `AUTH_SECRET` setelah secret tersimpan di `le-reve.db` membuat token HA dan kredensial Frigate tidak dapat didekripsi. Dokumentasikan peringatan tegas ini di `web/.env.example` dan `docs/PANDUAN-PEMBELI.md`.
5. **Regresi Hardcode Entity:** Pencarian kode harus memastikan tidak ada sisa pembacaan `ENTITIES` atau string entity literal seperti `binary_sensor.ping_mikrotik` dan label `Carport & Teras` yang tertinggal di komponen UI setelah Phase 3 selesai.
6. **Validasi URL Lokal vs Cloud Metadata:** Pastikan `url-guard.ts` tetap mengizinkan IP LAN rumah (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`, `.local`, `localhost`, service name Docker) namun memblokir `169.254.169.254` dan redirect HTTP 30x agar tidak membuka celah SSRF.
