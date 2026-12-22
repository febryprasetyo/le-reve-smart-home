"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  LockOpen,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { useHassContext } from "@/hooks/HassProvider";
import {
  DEFAULT_BRANDING,
  DEFAULT_ENERGY,
  DEFAULT_FRIGATE,
  DEFAULT_LOCATION,
  DEFAULT_MODULES,
  backupPayloadSchema,
  type AdminAppConfig,
  type AuditLogEntry,
  type BackupPayload,
  type BrandingConfig,
  type CameraStreamMode,
  type DeviceItem,
  type DiscoveredEntity,
  type EnergyConfig,
  type EntitySlot,
  type EntitySlotKey,
  type FrigateConfig,
  type LocationConfig,
  type ModuleVisibility,
} from "@/lib/config-schema";
import { DeviceListEditor } from "../settings/DeviceListEditor";
import { EntityPicker } from "../settings/EntityPicker";
import { PasswordChangeCard } from "../settings/PasswordChangeCard";
import { PasswordUnlockDialog } from "../settings/PasswordUnlockDialog";
import { PageTitle } from "../Shell";
import { CardTitle, Dot, Glass } from "../ui";

type TabKey = "koneksi" | "perangkat" | "lokasi" | "modul" | "backup";

interface SettingsDraft {
  haUrl: string;
  frigate: FrigateConfig;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
}

interface SecretFlags {
  hasHaToken: boolean;
  haTokenHint: string | null;
  hasFrigatePassword: boolean;
  hasFrigateToken: boolean;
}

interface AdminSettingsApiPayload {
  config?: AdminAppConfig;
  secrets?: SecretFlags;
  audit?: AuditLogEntry[];
  ha?: AdminAppConfig["ha"];
  frigate?: FrigateConfig;
  branding?: BrandingConfig;
  location?: LocationConfig;
  energy?: EnergyConfig;
  modules?: ModuleVisibility;
  devices?: DeviceItem[];
  slots?: Partial<Record<EntitySlotKey, EntitySlot>>;
}

interface HaTestResult {
  ok: boolean;
  version?: string;
  entityCount?: number;
  latencyMs?: number;
  error?: string;
}

interface FrigateTestResult {
  ok: boolean;
  version?: string;
  cameras: string[];
  latencyMs?: number;
  error?: string;
}

interface BmkgResult {
  ok: boolean;
  desa?: string;
  kecamatan?: string;
  kotkab?: string;
  provinsi?: string;
  lat?: number;
  lon?: number;
  error?: string;
}

interface PrayerCity {
  id: string;
  lokasi: string;
}

const TABS: Array<{ id: TabKey; label: string }> = [
  { id: "koneksi", label: "Koneksi" },
  { id: "perangkat", label: "Perangkat & Entity" },
  { id: "lokasi", label: "Lokasi & Energi" },
  { id: "modul", label: "Modul & Branding" },
  { id: "backup", label: "Backup & Keamanan" },
];

const MAIN_SLOTS: Array<{
  key: EntitySlotKey;
  label: string;
  domains: string[];
  placeholder: string;
}> = [
  { key: "person", label: "Deteksi orang (CCTV)", domains: ["binary_sensor"], placeholder: "binary_sensor.carport_person" },
  { key: "humidity", label: "Kelembapan ruangan", domains: ["sensor"], placeholder: "sensor.ruang_tamu_humidity" },
  { key: "power", label: "Daya listrik (Watt)", domains: ["sensor"], placeholder: "sensor.daya_rumah" },
  { key: "energy_today", label: "Energi hari ini (kWh)", domains: ["sensor"], placeholder: "sensor.energi_harian" },
  { key: "security", label: "Panel alarm keamanan", domains: ["alarm_control_panel"], placeholder: "alarm_control_panel.rumah" },
  { key: "calendar", label: "Kalender keluarga", domains: ["calendar"], placeholder: "calendar.keluarga" },
  { key: "mikrotik_ping", label: "Status online MikroTik", domains: ["binary_sensor"], placeholder: "binary_sensor.ping_mikrotik" },
  { key: "wan_download", label: "Download WAN", domains: ["sensor"], placeholder: "sensor.wan_download" },
  { key: "wan_upload", label: "Upload WAN", domains: ["sensor"], placeholder: "sensor.wan_upload" },
  { key: "wifi_devices", label: "Jumlah perangkat Wi-Fi", domains: ["sensor"], placeholder: "sensor.wifi_devices" },
];

const PRAYER_SLOTS: Array<{ key: EntitySlotKey; label: string }> = [
  { key: "prayer_subuh", label: "Fallback Sholat Subuh" },
  { key: "prayer_dzuhur", label: "Fallback Sholat Dzuhur" },
  { key: "prayer_ashar", label: "Fallback Sholat Ashar" },
  { key: "prayer_maghrib", label: "Fallback Sholat Maghrib" },
  { key: "prayer_isya", label: "Fallback Sholat Isya" },
];

const ALL_SLOT_KEYS: EntitySlotKey[] = [
  ...MAIN_SLOTS.map((s) => s.key),
  ...PRAYER_SLOTS.map((s) => s.key),
];

const MODULE_ITEMS: Array<{ key: keyof ModuleVisibility; label: string; desc: string }> = [
  { key: "prayer", label: "Jadwal Sholat", desc: "Kartu waktu sholat harian dari MyQuran / Aladhan." },
  { key: "mikrotik", label: "Jaringan MikroTik", desc: "Status router, kecepatan WAN, dan klien Wi-Fi." },
  { key: "power", label: "Watt Meter & Energi", desc: "Daya listrik aktif dan estimasi biaya harian." },
  { key: "airQuality", label: "Kualitas Udara & Kelembapan", desc: "Kelembapan ruangan dan indeks udara." },
  { key: "security", label: "Keamanan & Alarm", desc: "Status panel alarm rumah." },
  { key: "calendar", label: "Kalender Keluarga", desc: "Agenda terdekat dari kalender Home Assistant." },
  { key: "frigateEvents", label: "Riwayat Event Frigate", desc: "Daftar deteksi objek, snapshot, dan klip MP4 di /cctv." },
];

function kindGroupLabel(kind: DeviceItem["kind"]): string {
  switch (kind) {
    case "light":
      return "Lampu";
    case "ac":
      return "Iklim / AC";
    case "camera":
      return "CCTV";
    case "switch":
      return "Switch Custom";
    case "sensor":
      return "Sensor Custom";
    case "script":
      return "Script Custom";
    case "network":
      return "Jaringan";
  }
}

function parseAdminPayload(payload: AdminSettingsApiPayload): {
  draft: SettingsDraft;
  secrets: SecretFlags;
  audit: AuditLogEntry[];
} {
  const base = payload.config ?? (payload as AdminAppConfig);
  return {
    draft: {
      haUrl: base.ha?.url ?? "",
      frigate: base.frigate ?? DEFAULT_FRIGATE,
      branding: base.branding ?? DEFAULT_BRANDING,
      location: base.location ?? DEFAULT_LOCATION,
      energy: base.energy ?? DEFAULT_ENERGY,
      modules: base.modules ?? DEFAULT_MODULES,
      devices: Array.isArray(base.devices) ? base.devices : [],
      slots: base.slots ?? {},
    },
    secrets: payload.secrets ??
      base.secrets ?? {
        hasHaToken: false,
        haTokenHint: null,
        hasFrigatePassword: false,
        hasFrigateToken: false,
      },
    audit: Array.isArray(payload.audit) ? payload.audit : [],
  };
}

function serializeDraft(draft: SettingsDraft): string {
  const sortedDevices = draft.devices
    .slice()
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  const sortedSlots: Record<string, EntitySlot> = {};
  for (const key of Object.keys(draft.slots).sort()) {
    const val = draft.slots[key as EntitySlotKey];
    if (val) sortedSlots[key] = val;
  }
  return JSON.stringify({
    haUrl: draft.haUrl,
    frigate: draft.frigate,
    branding: draft.branding,
    location: draft.location,
    energy: draft.energy,
    modules: draft.modules,
    devices: sortedDevices,
    slots: sortedSlots,
  });
}

function formatAuditTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "short",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PengaturanPage() {
  const hass = useHassContext();
  const { config, refreshConfig } = useConfig();

  const [authConfigured, setAuthConfigured] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [envPasswordOverride, setEnvPasswordOverride] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);

  const [adminLoading, setAdminLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("koneksi");

  const [initialDraft, setInitialDraft] = useState<SettingsDraft | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [secrets, setSecrets] = useState<SecretFlags>({
    hasHaToken: false,
    haTokenHint: null,
    hasFrigatePassword: false,
    hasFrigateToken: false,
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Secret input fields (write-only)
  const [haToken, setHaToken] = useState("");
  const [showHaToken, setShowHaToken] = useState(false);
  const [clearHaToken, setClearHaToken] = useState(false);
  const [frigatePassword, setFrigatePassword] = useState("");
  const [frigateToken, setFrigateToken] = useState("");
  const [clearFrigateAuth, setClearFrigateAuth] = useState(false);

  // Tests & Discovery
  const [haTesting, setHaTesting] = useState(false);
  const [haTestResult, setHaTestResult] = useState<HaTestResult | null>(null);
  const [frigateTesting, setFrigateTesting] = useState(false);
  const [frigateTestResult, setFrigateTestResult] = useState<FrigateTestResult | null>(null);
  const [frigateCameras, setFrigateCameras] = useState<string[]>([]);
  const [discovered, setDiscovered] = useState<DiscoveredEntity[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  // Location helpers
  const [bmkgLoading, setBmkgLoading] = useState(false);
  const [bmkgResult, setBmkgResult] = useState<BmkgResult | null>(null);
  const [prayerQuery, setPrayerQuery] = useState("");
  const [prayerLoading, setPrayerLoading] = useState(false);
  const [prayerError, setPrayerError] = useState<string | null>(null);
  const [prayerResults, setPrayerResults] = useState<PrayerCity[]>([]);

  // Save / Banner feedback
  const [saving, setSaving] = useState(false);
  const [locking, setLocking] = useState(false);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // Backup import preview
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [importPreview, setImportPreview] = useState<BackupPayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadAdminSettings = useCallback(async () => {
    setAdminLoading(true);
    setBanner(null);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Gagal memuat pengaturan (${res.status})`);
      }
      const data = (await res.json()) as AdminSettingsApiPayload;
      const parsed = parseAdminPayload(data);
      setInitialDraft(parsed.draft);
      setDraft(parsed.draft);
      setSecrets(parsed.secrets);
      setAuditLogs(parsed.audit);
      setHaToken("");
      setClearHaToken(false);
      setFrigatePassword("");
      setFrigateToken("");
      setClearFrigateAuth(false);
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal memuat data pengaturan admin.",
      });
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch("/api/settings/status", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          unlocked: boolean;
          authConfigured: boolean;
          envPasswordOverride?: boolean;
        };
        if (!active) return;
        setAuthConfigured(data.authConfigured);
        setEnvPasswordOverride(Boolean(data.envPasswordOverride));
        setUnlocked(data.unlocked);
        if (data.unlocked) {
          const cfgRes = await fetch("/api/settings", { cache: "no-store" });
          if (cfgRes.status === 401) {
            if (active) setUnlocked(false);
            return;
          }
          if (!cfgRes.ok) {
            const body = (await cfgRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error ?? `Gagal memuat pengaturan (${cfgRes.status})`);
          }
          const cfgData = (await cfgRes.json()) as AdminSettingsApiPayload;
          if (!active) return;
          const parsed = parseAdminPayload(cfgData);
          setInitialDraft(parsed.draft);
          setDraft(parsed.draft);
          setSecrets(parsed.secrets);
          setAuditLogs(parsed.audit);
        }
      } catch {
        // Keep locked read-only view if status probe fails.
      } finally {
        if (active) setStatusLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const isDirty = useMemo(() => {
    if (!draft || !initialDraft) return false;
    if (haToken.trim() || clearHaToken || frigatePassword.trim() || frigateToken.trim() || clearFrigateAuth) {
      return true;
    }
    return serializeDraft(draft) !== serializeDraft(initialDraft);
  }, [draft, initialDraft, haToken, clearHaToken, frigatePassword, frigateToken, clearFrigateAuth]);

  const summaryRows = useMemo(() => {
    const rows: Array<{ group: string; name: string; id: string }> = [];
    for (const d of config?.devices ?? []) {
      rows.push({ group: kindGroupLabel(d.kind), name: d.name, id: d.entityId });
    }
    for (const slot of Object.values(config?.slots ?? {})) {
      if (slot?.entityId) {
        rows.push({
          group: "Slot Kartu",
          name: slot.label || slot.slotKey,
          id: slot.entityId,
        });
      }
    }
    return rows;
  }, [config]);

  const foundCount = useMemo(
    () => summaryRows.filter((row) => Boolean(hass.states[row.id])).length,
    [summaryRows, hass.states]
  );

  const summaryGroups = useMemo(
    () => [...new Set(summaryRows.map((row) => row.group))],
    [summaryRows]
  );

  async function handleLock() {
    setLocking(true);
    setBanner(null);
    try {
      await fetch("/api/settings/lock", { method: "POST" });
      setUnlocked(false);
      setDraft(null);
      setInitialDraft(null);
      setHaToken("");
      setFrigatePassword("");
      setFrigateToken("");
    } finally {
      setLocking(false);
    }
  }

  function handleDiscard() {
    if (!initialDraft) return;
    setDraft(initialDraft);
    setHaToken("");
    setClearHaToken(false);
    setFrigatePassword("");
    setFrigateToken("");
    setClearFrigateAuth(false);
    setBanner(null);
  }

  async function handleTestHa() {
    if (!draft?.haUrl.trim()) {
      setHaTestResult({ ok: false, error: "Masukkan URL Home Assistant terlebih dahulu." });
      return;
    }
    setHaTesting(true);
    setHaTestResult(null);
    try {
      const payload: { url: string; token?: string } = { url: draft.haUrl.trim() };
      if (haToken.trim()) payload.token = haToken.trim();
      const res = await fetch("/api/settings/test-ha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as HaTestResult;
      setHaTestResult(
        res.ok ? body : { ok: false, error: body.error ?? `Tes koneksi gagal (${res.status})` }
      );
    } catch {
      setHaTestResult({ ok: false, error: "Tidak dapat menghubungi server." });
    } finally {
      setHaTesting(false);
    }
  }

  async function handleDiscoverHa() {
    if (!draft) return;
    setDiscoverLoading(true);
    setDiscoverError(null);
    try {
      const payload: { url?: string; token?: string } = {};
      if (draft.haUrl.trim()) payload.url = draft.haUrl.trim();
      if (haToken.trim()) payload.token = haToken.trim();
      const res = await fetch("/api/settings/discover-ha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        entities?: DiscoveredEntity[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(body.entities)) {
        throw new Error(body.error ?? "Discovery HA gagal.");
      }
      setDiscovered(body.entities);
      setBanner({
        kind: "success",
        text: `Auto-Discovery menemukan ${body.entities.length} entity dari Home Assistant.`,
      });
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : "Auto-Discovery gagal.");
    } finally {
      setDiscoverLoading(false);
    }
  }

  async function handleTestFrigate() {
    if (!draft?.frigate.url.trim()) {
      setFrigateTestResult({
        ok: false,
        cameras: [],
        error: "Masukkan URL Frigate terlebih dahulu.",
      });
      return;
    }
    setFrigateTesting(true);
    setFrigateTestResult(null);
    try {
      const payload: { url: string; username?: string; password?: string; token?: string } = {
        url: draft.frigate.url.trim(),
      };
      if (draft.frigate.username?.trim()) payload.username = draft.frigate.username.trim();
      if (frigatePassword.trim()) payload.password = frigatePassword.trim();
      if (frigateToken.trim()) payload.token = frigateToken.trim();

      const res = await fetch("/api/settings/test-frigate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as FrigateTestResult;
      if (!res.ok) {
        setFrigateTestResult({
          ok: false,
          cameras: [],
          error: body.error ?? `Tes Frigate gagal (${res.status})`,
        });
        return;
      }
      const cams = Array.isArray(body.cameras) ? body.cameras : [];
      setFrigateTestResult({ ...body, cameras: cams });
      if (cams.length > 0) setFrigateCameras(cams);
    } catch {
      setFrigateTestResult({ ok: false, cameras: [], error: "Tidak dapat menghubungi server." });
    } finally {
      setFrigateTesting(false);
    }
  }

  async function handleCheckBmkg() {
    if (!draft) return;
    const code = draft.location.bmkgAdm4.trim();
    if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(code)) {
      setBmkgResult({ ok: false, error: "Format adm4 harus NN.NN.NN.NNNN." });
      return;
    }
    setBmkgLoading(true);
    setBmkgResult(null);
    try {
      const res = await fetch(`/api/settings/locations/bmkg?adm4=${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => ({}))) as BmkgResult;
      if (!res.ok || !body.ok) {
        setBmkgResult({ ok: false, error: body.error ?? "Kode wilayah tidak ditemukan." });
        return;
      }
      setBmkgResult(body);
      const label = [body.desa, body.kecamatan, body.kotkab].filter(Boolean).join(", ");
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              location: {
                ...prev.location,
                bmkgAdm4: code,
                bmkgLabel: label || prev.location.bmkgLabel,
                fallbackLat: typeof body.lat === "number" ? body.lat : prev.location.fallbackLat,
                fallbackLon: typeof body.lon === "number" ? body.lon : prev.location.fallbackLon,
              },
            }
          : prev
      );
    } catch {
      setBmkgResult({ ok: false, error: "Gagal memeriksa wilayah BMKG." });
    } finally {
      setBmkgLoading(false);
    }
  }

  async function handleSearchPrayer() {
    const q = prayerQuery.trim();
    if (q.length < 2) {
      setPrayerError("Ketik minimal 2 karakter nama kota.");
      return;
    }
    setPrayerLoading(true);
    setPrayerError(null);
    try {
      const res = await fetch(`/api/settings/locations/prayer?q=${encodeURIComponent(q)}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => ({}))) as {
        cities?: PrayerCity[];
        error?: string;
      };
      if (!res.ok) {
        setPrayerError(body.error ?? "Gagal mencari kota jadwal sholat.");
        return;
      }
      const cities = Array.isArray(body.cities) ? body.cities : [];
      setPrayerResults(cities);
      if (cities.length === 0) setPrayerError("Kota tidak ditemukan.");
    } catch {
      setPrayerError("Gagal menghubungi server.");
    } finally {
      setPrayerLoading(false);
    }
  }

  async function handleSave() {
    if (!draft) return;
    setBanner(null);

    if (!draft.branding.appName.trim()) {
      setBanner({ kind: "error", text: "Nama rumah / dashboard wajib diisi." });
      setActiveTab("modul");
      return;
    }
    if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(draft.location.bmkgAdm4.trim())) {
      setBanner({ kind: "error", text: "Format kode BMKG adm4 harus NN.NN.NN.NNNN." });
      setActiveTab("lokasi");
      return;
    }
    if (!/^\d{1,10}$/.test(draft.location.prayerCityId.trim())) {
      setBanner({ kind: "error", text: "ID kota jadwal sholat hanya boleh berisi angka." });
      setActiveTab("lokasi");
      return;
    }

    const cleanDevices = draft.devices
      .filter((d) => d.entityId.trim() && d.name.trim())
      .map((d, idx) => ({
        ...d,
        entityId: d.entityId.trim().toLowerCase(),
        name: d.name.trim(),
        area: d.area?.trim() || null,
        sortOrder: idx,
      }));

    const cleanSlots: Partial<Record<EntitySlotKey, EntitySlot | null>> = {};
    for (const key of ALL_SLOT_KEYS) {
      const slot = draft.slots[key];
      const entityId = slot?.entityId?.trim().toLowerCase() ?? "";
      if (entityId) {
        cleanSlots[key] = {
          slotKey: key,
          entityId,
          label: slot?.label?.trim() || null,
          meta: slot?.meta ?? {},
        };
      } else {
        cleanSlots[key] = null;
      }
    }

    const payload: Record<string, unknown> = {
      ha: { url: draft.haUrl.trim() },
      frigate: {
        enabled: draft.frigate.enabled,
        url: draft.frigate.url.trim(),
        username: draft.frigate.username?.trim() || undefined,
        defaultMode: draft.frigate.defaultMode,
      },
      branding: {
        appName: draft.branding.appName.trim(),
        subtitle: draft.branding.subtitle?.trim() || undefined,
      },
      location: {
        ...draft.location,
        bmkgAdm4: draft.location.bmkgAdm4.trim(),
        prayerCityId: draft.location.prayerCityId.trim(),
        rainAlertArea: draft.location.rainAlertArea.trim() || "Area luar",
        timezone: draft.location.timezone.trim() || "Asia/Jakarta",
      },
      energy: {
        capacityVa: Number(draft.energy.capacityVa) || DEFAULT_ENERGY.capacityVa,
        tariffPerKwh: Number(draft.energy.tariffPerKwh) || DEFAULT_ENERGY.tariffPerKwh,
      },
      modules: draft.modules,
      devices: cleanDevices,
      slots: cleanSlots,
    };

    if (clearHaToken) payload.clearHaToken = true;
    else if (haToken.trim()) payload.haToken = haToken.trim();

    if (clearFrigateAuth) payload.clearFrigateAuth = true;
    else {
      if (frigatePassword.trim()) payload.frigatePassword = frigatePassword.trim();
      if (frigateToken.trim()) payload.frigateToken = frigateToken.trim();
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? `Gagal menyimpan pengaturan (${res.status})`);
      }
      await refreshConfig();
      await loadAdminSettings();
      setBanner({ kind: "success", text: "Perubahan berhasil disimpan dan diterapkan." });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan perubahan.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleExportBackup() {
    setExporting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/settings/export", { cache: "no-store" });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      if (!res.ok) {
        throw new Error(`Gagal mengekspor backup (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `le-reve-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBanner({ kind: "success", text: "File backup JSON berhasil diunduh (tanpa secret)." });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Ekspor backup gagal.",
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleSelectBackupFile(e: ChangeEvent<HTMLInputElement>) {
    setImportError(null);
    setImportPreview(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const parsed = backupPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        setImportError(parsed.error.issues[0]?.message ?? "Format file backup tidak valid.");
        return;
      }
      setImportPreview(parsed.data);
    } catch {
      setImportError("File tidak dapat dibaca sebagai JSON yang valid.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleConfirmImport() {
    if (!importPreview) return;
    setImporting(true);
    setImportError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/settings/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(importPreview),
      });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? `Gagal memulihkan backup (${res.status})`);
      }
      setImportPreview(null);
      await refreshConfig();
      await loadAdminSettings();
      setBanner({
        kind: "success",
        text: "Backup berhasil dipulihkan. Token terenkripsi lama tetap terjaga.",
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Gagal memulihkan backup.");
    } finally {
      setImporting(false);
    }
  }

  function updateSlot(key: EntitySlotKey, entityId: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextSlots = { ...prev.slots };
      if (!entityId.trim()) {
        delete nextSlots[key];
      } else {
        const existing = nextSlots[key];
        nextSlots[key] = {
          slotKey: key,
          entityId,
          label: existing?.label ?? null,
          meta: existing?.meta ?? {},
        };
      }
      return { ...prev, slots: nextSlots };
    });
  }

  const inputCls =
    "h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <PageTitle
          title="Pengaturan"
          subtitle="Konfigurasi Home Assistant, Frigate CCTV, perangkat, lokasi, dan backup"
        />

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
              unlocked
                ? "border-emerald-600/30 bg-emerald-50/85 text-emerald-800 dark:bg-emerald-950/60"
                : "border-stone-900/15 bg-chip text-ink-soft"
            }`}
          >
            {unlocked ? <LockOpen className="size-3.5" aria-hidden /> : <Lock className="size-3.5" aria-hidden />}
            {unlocked ? "Terbuka (Edit)" : "Terkunci"}
          </span>

          {unlocked ? (
            <button
              type="button"
              onClick={() => void handleLock()}
              disabled={locking}
              className="inline-flex h-11 items-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink transition hover:bg-track disabled:opacity-60"
            >
              {locking ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
              Kunci
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setUnlockOpen(true)}
              className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700"
            >
              <LockOpen className="size-4" aria-hidden />
              Buka Kunci Pengaturan
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium ${
            banner.kind === "success"
              ? "border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
              : "border-red-600/25 bg-red-50/90 text-red-700"
          }`}
        >
          {banner.kind === "success" ? (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          ) : (
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
          )}
          <span className="min-w-0 flex-1">{banner.text}</span>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        <Glass>
          <CardTitle>Koneksi HA</CardTitle>
          <p className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Dot ok={Boolean(config?.haConfigured) && !hass.error} />
            {!config?.haConfigured
              ? "Belum Dikonfigurasi"
              : hass.error
                ? "Terputus"
                : "Terhubung"}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {config?.haConfigured
              ? "Token disimpan terenkripsi AES-256-GCM di SQLite server."
              : "Buka kunci pengaturan atau jalankan Setup Wizard."}
          </p>
        </Glass>
        <Glass>
          <CardTitle>Frigate CCTV</CardTitle>
          <p className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Dot ok={Boolean(config?.frigateConfigured)} />
            {config?.frigateConfigured ? "Aktif (Hybrid)" : "Nonaktif (HA saja)"}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Mode default: {config?.frigateDefaultMode === "mjpeg" ? "Live MJPEG" : "Snapshot"}.
          </p>
        </Glass>
        <Glass>
          <CardTitle>Entity Terdeteksi</CardTitle>
          <p className="text-4xl font-semibold tabular-nums text-ink">
            {foundCount}
            <span className="text-xl text-ink-muted"> / {summaryRows.length}</span>
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Rumah: <span className="font-medium text-ink">{config?.branding.appName ?? "Le Rêve"}</span>
          </p>
        </Glass>
      </div>

      {!unlocked || statusLoading ? (
        <>
          <Glass>
            <CardTitle
              right={
                <Link
                  href="/setup"
                  className="inline-flex h-11 items-center rounded-2xl border border-stone-900/15 bg-chip px-4 text-xs font-semibold text-ink hover:bg-track"
                >
                  Setup Wizard
                </Link>
              }
            >
              Pemetaan Entity Aktif (Baca Saja)
            </CardTitle>
            {summaryRows.length === 0 ? (
              <p className="text-sm text-ink-muted">
                Belum ada perangkat atau slot entity yang terdaftar. Buka kunci pengaturan untuk menambahkan.
              </p>
            ) : (
              <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
                {summaryGroups.map((group) => (
                  <section key={group}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      {group}
                    </h3>
                    <ul className="divide-y divide-stone-900/10">
                      {summaryRows
                        .filter((r) => r.group === group)
                        .map((r) => {
                          const s = hass.states[r.id];
                          return (
                            <li key={`${r.group}-${r.id}`} className="flex items-center gap-3 py-2">
                              <Dot ok={Boolean(s)} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm text-ink">{r.name}</span>
                                <span className="block truncate font-mono text-xs text-ink-muted" title={r.id}>
                                  {r.id}
                                </span>
                              </span>
                              <span className="max-w-24 truncate text-right text-xs text-ink-soft">
                                {s ? s.state : "tidak ada"}
                              </span>
                            </li>
                          );
                        })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Glass>

          <Glass>
            <CardTitle>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="size-5 text-amber-700" aria-hidden />
                Keamanan Konfigurasi
              </span>
            </CardTitle>
            <p className="max-w-3xl text-sm text-ink-soft">
              Perubahan koneksi, perangkat, lokasi, dan backup dikunci dengan cookie admin terpisah (berlaku 30 menit).
              Kredensial Home Assistant dan Frigate dienkripsi di database lokal dan tidak pernah dikirim ke browser.
            </p>
          </Glass>
        </>
      ) : adminLoading || !draft ? (
        <Glass>
          <div className="flex items-center justify-center gap-3 py-14 text-sm text-ink-muted">
            <LoaderCircle className="size-5 animate-spin text-amber-700" aria-hidden />
            Memuat panel editor pengaturan...
          </div>
        </Glass>
      ) : (
        <Glass className="space-y-5">
          <div className="flex flex-col gap-3 border-b border-stone-900/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div
              role="tablist"
              aria-label="Kategori pengaturan"
              className="no-scrollbar flex gap-2 overflow-x-auto pb-1 lg:pb-0"
            >
              {TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-11 shrink-0 rounded-2xl px-4 text-sm font-semibold transition ${
                      selected
                        ? "bg-amber-600 text-white shadow-sm"
                        : "border border-stone-900/12 bg-chip text-ink-soft hover:bg-track"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isDirty && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-600/35 bg-amber-50/90 px-3 py-1 text-xs font-semibold text-amber-800">
                  Belum disimpan
                </span>
              )}
              <button
                type="button"
                onClick={handleDiscard}
                disabled={!isDirty || saving}
                className="inline-flex h-11 items-center gap-1.5 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink-soft transition hover:bg-track disabled:opacity-45"
              >
                <RotateCcw className="size-4" aria-hidden />
                Batalkan
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!isDirty || saving}
                className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
              >
                {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </div>

          {activeTab === "koneksi" && (
            <div id="panel-koneksi" role="tabpanel" aria-labelledby="tab-koneksi" className="space-y-6">
              <section className="space-y-4">
                <h3 className="text-base font-semibold text-ink">Home Assistant</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-ha-url" className="block text-xs font-semibold text-ink-soft">
                      URL Home Assistant
                    </label>
                    <input
                      id="cfg-ha-url"
                      type="url"
                      value={draft.haUrl}
                      onChange={(e) => setDraft({ ...draft, haUrl: e.target.value })}
                      placeholder="http://192.168.1.10:8123"
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-ha-token" className="block text-xs font-semibold text-ink-soft">
                      Token Baru (opsional)
                    </label>
                    <div className="relative">
                      <input
                        id="cfg-ha-token"
                        type={showHaToken ? "text" : "password"}
                        disabled={clearHaToken}
                        value={haToken}
                        onChange={(e) => setHaToken(e.target.value)}
                        placeholder={
                          secrets.hasHaToken
                            ? `Tersimpan (${secrets.haTokenHint ?? "****"}). Kosongkan jika tetap.`
                            : "Masukkan Long-Lived Access Token"
                        }
                        className={`${inputCls} pr-12 font-mono text-xs disabled:opacity-50`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowHaToken((s) => !s)}
                        aria-label={showHaToken ? "Sembunyikan token" : "Tampilkan token"}
                        className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                      >
                        {showHaToken ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                    </div>
                  </div>
                </div>

                {secrets.hasHaToken && (
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
                    <input
                      type="checkbox"
                      checked={clearHaToken}
                      onChange={(e) => {
                        setClearHaToken(e.target.checked);
                        if (e.target.checked) setHaToken("");
                      }}
                      className="size-4 accent-red-600"
                    />
                    Hapus token HA yang tersimpan saat menyimpan perubahan
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleTestHa()}
                    disabled={haTesting}
                    className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {haTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    Tes Koneksi HA
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDiscoverHa()}
                    disabled={discoverLoading}
                    className="inline-flex h-11 items-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink hover:bg-track disabled:opacity-60"
                  >
                    <RefreshCw className={`size-4 ${discoverLoading ? "animate-spin" : ""}`} aria-hidden />
                    Sinkronisasi Discovery ({discovered.length})
                  </button>
                </div>

                {haTestResult && (
                  <p
                    role={haTestResult.ok ? "status" : "alert"}
                    className={`rounded-2xl border px-4 py-2.5 text-sm ${
                      haTestResult.ok
                        ? "border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
                        : "border-red-600/25 bg-red-50/90 text-red-700"
                    }`}
                  >
                    {haTestResult.ok
                      ? `Terhubung ke HA ${haTestResult.version ?? ""} · ${haTestResult.entityCount ?? 0} entity · ${haTestResult.latencyMs ?? 0} ms`
                      : haTestResult.error ?? "Tes koneksi gagal."}
                  </p>
                )}
                {discoverError && (
                  <p role="alert" className="rounded-2xl border border-red-600/25 bg-red-50/90 px-4 py-2.5 text-sm text-red-700">
                    {discoverError}
                  </p>
                )}
              </section>

              <section className="space-y-4 border-t border-stone-900/10 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-ink">Frigate Direct API (Opsional)</h3>
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={draft.frigate.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          frigate: { ...draft.frigate, enabled: e.target.checked },
                        })
                      }
                      className="size-4 accent-amber-600"
                    />
                    Aktifkan Frigate
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-frigate-url" className="block text-xs font-semibold text-ink-soft">
                      URL Frigate
                    </label>
                    <input
                      id="cfg-frigate-url"
                      type="url"
                      value={draft.frigate.url}
                      onChange={(e) =>
                        setDraft({ ...draft, frigate: { ...draft.frigate, url: e.target.value } })
                      }
                      placeholder="http://192.168.1.20:5000"
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-frigate-mode" className="block text-xs font-semibold text-ink-soft">
                      Mode stream default
                    </label>
                    <select
                      id="cfg-frigate-mode"
                      value={draft.frigate.defaultMode}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          frigate: {
                            ...draft.frigate,
                            defaultMode: e.target.value as CameraStreamMode,
                          },
                        })
                      }
                      className={inputCls}
                    >
                      <option value="snapshot">Snapshot</option>
                      <option value="mjpeg">Live MJPEG</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-frigate-user" className="block text-xs font-semibold text-ink-soft">
                      Username (opsional)
                    </label>
                    <input
                      id="cfg-frigate-user"
                      type="text"
                      value={draft.frigate.username ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          frigate: { ...draft.frigate, username: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-frigate-pass" className="block text-xs font-semibold text-ink-soft">
                      Password baru (opsional)
                    </label>
                    <input
                      id="cfg-frigate-pass"
                      type="password"
                      disabled={clearFrigateAuth}
                      value={frigatePassword}
                      onChange={(e) => setFrigatePassword(e.target.value)}
                      placeholder={
                        secrets.hasFrigatePassword ? "Tersimpan. Kosongkan jika tetap." : "Opsional"
                      }
                      className={`${inputCls} disabled:opacity-50`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cfg-frigate-token" className="block text-xs font-semibold text-ink-soft">
                    Bearer Token Frigate baru (opsional)
                  </label>
                  <input
                    id="cfg-frigate-token"
                    type="password"
                    disabled={clearFrigateAuth}
                    value={frigateToken}
                    onChange={(e) => setFrigateToken(e.target.value)}
                    placeholder={
                      secrets.hasFrigateToken ? "Tersimpan. Kosongkan jika tetap." : "Opsional"
                    }
                    className={`${inputCls} font-mono text-xs disabled:opacity-50`}
                  />
                </div>

                {(secrets.hasFrigatePassword || secrets.hasFrigateToken) && (
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
                    <input
                      type="checkbox"
                      checked={clearFrigateAuth}
                      onChange={(e) => {
                        setClearFrigateAuth(e.target.checked);
                        if (e.target.checked) {
                          setFrigatePassword("");
                          setFrigateToken("");
                        }
                      }}
                      className="size-4 accent-red-600"
                    />
                    Hapus kredensial Frigate yang tersimpan saat menyimpan perubahan
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleTestFrigate()}
                    disabled={frigateTesting}
                    className="inline-flex h-11 items-center gap-2 rounded-2xl border border-amber-600/40 bg-amber-50/90 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {frigateTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    Tes Frigate
                  </button>
                  {frigateTestResult && (
                    <span
                      role={frigateTestResult.ok ? "status" : "alert"}
                      className={`rounded-2xl border px-3.5 py-2 text-sm ${
                        frigateTestResult.ok
                          ? "border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
                          : "border-red-600/25 bg-red-50/90 text-red-700"
                      }`}
                    >
                      {frigateTestResult.ok
                        ? `Frigate ${frigateTestResult.version ?? ""} · ${frigateTestResult.cameras.length} kamera · ${frigateTestResult.latencyMs ?? 0} ms`
                        : frigateTestResult.error ?? "Tes Frigate gagal."}
                    </span>
                  )}
                </div>

                {frigateCameras.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-ink-muted">Kamera terdeteksi:</span>
                    {frigateCameras.map((cam) => (
                      <span
                        key={cam}
                        className="rounded-full bg-track px-2.5 py-1 font-mono text-xs text-ink"
                      >
                        {cam}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === "perangkat" && (
            <div id="panel-perangkat" role="tabpanel" aria-labelledby="tab-perangkat" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-900/10 bg-chip-soft px-4 py-3">
                <p className="text-sm text-ink-soft">
                  {discovered.length > 0
                    ? `${discovered.length} entity dimuat dari Home Assistant.`
                    : "Klik Muat Discovery untuk memilih entity dari daftar Home Assistant, atau ketik manual."}
                </p>
                <button
                  type="button"
                  onClick={() => void handleDiscoverHa()}
                  disabled={discoverLoading}
                  className="inline-flex h-11 items-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink hover:bg-track disabled:opacity-60"
                >
                  <RefreshCw className={`size-4 ${discoverLoading ? "animate-spin" : ""}`} aria-hidden />
                  Muat Discovery
                </button>
              </div>

              <DeviceListEditor
                kind="light"
                title="Lampu"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah Lampu"
              />
              <DeviceListEditor
                kind="ac"
                title="AC / Iklim"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah AC"
              />
              <DeviceListEditor
                kind="camera"
                title="Kamera CCTV"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                frigateCameras={frigateCameras}
                addLabel="Tambah Kamera"
              />
              <DeviceListEditor
                kind="switch"
                title="Switch Custom"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah Switch"
              />
              <DeviceListEditor
                kind="script"
                title="Script / Skenario Custom"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah Script"
              />
              <DeviceListEditor
                kind="sensor"
                title="Sensor Custom"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah Sensor"
              />
              <DeviceListEditor
                kind="network"
                title="Perangkat Jaringan / Ping"
                devices={draft.devices}
                onChange={(devices) => setDraft({ ...draft, devices })}
                entities={discovered}
                entitiesLoading={discoverLoading}
                entitiesError={discoverError}
                addLabel="Tambah Jaringan"
              />

              <section className="space-y-4 border-t border-stone-900/10 pt-5">
                <h3 className="text-base font-semibold text-ink">Slot Entity Kartu Utama</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {MAIN_SLOTS.map((def) => {
                    const current = draft.slots[def.key];
                    return (
                      <div key={def.key} className="space-y-2">
                        <EntityPicker
                          id={`cfg-slot-${def.key}`}
                          label={def.label}
                          entities={discovered}
                          domainFilter={def.domains}
                          value={current?.entityId ?? ""}
                          loading={discoverLoading}
                          error={discoverError}
                          placeholder={def.placeholder}
                          onChange={(entityId) => updateSlot(def.key, entityId)}
                        />
                        {def.key === "humidity" && current?.entityId && (
                          <input
                            type="text"
                            value={current.label ?? ""}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                slots: {
                                  ...draft.slots,
                                  humidity: { ...current, label: e.target.value },
                                },
                              })
                            }
                            placeholder="Label kelembapan, mis. RH · Kamar Utama"
                            className={inputCls}
                          />
                        )}
                        {def.key === "person" && current?.entityId && (
                          <input
                            type="text"
                            value={typeof current.meta?.area === "string" ? current.meta.area : ""}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                slots: {
                                  ...draft.slots,
                                  person: {
                                    ...current,
                                    meta: { ...current.meta, area: e.target.value },
                                  },
                                },
                              })
                            }
                            placeholder="Area deteksi, mis. Carport"
                            className={inputCls}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <details className="rounded-2xl border border-stone-900/10 bg-chip-soft p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-ink">
                    Slot fallback sensor jadwal sholat HA (opsional)
                  </summary>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {PRAYER_SLOTS.map((slot) => (
                      <EntityPicker
                        key={slot.key}
                        id={`cfg-slot-${slot.key}`}
                        label={slot.label}
                        entities={discovered}
                        domainFilter={["sensor"]}
                        value={draft.slots[slot.key]?.entityId ?? ""}
                        loading={discoverLoading}
                        error={discoverError}
                        placeholder="sensor.next_prayer"
                        onChange={(entityId) => updateSlot(slot.key, entityId)}
                      />
                    ))}
                  </div>
                </details>
              </section>
            </div>
          )}

          {activeTab === "lokasi" && (
            <div id="panel-lokasi" role="tabpanel" aria-labelledby="tab-lokasi" className="space-y-6">
              <section className="space-y-3">
                <h3 className="text-base font-semibold text-ink">Cuaca BMKG</h3>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="cfg-bmkg"
                    type="text"
                    aria-label="Kode wilayah BMKG adm4"
                    value={draft.location.bmkgAdm4}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        location: { ...draft.location, bmkgAdm4: e.target.value },
                      })
                    }
                    placeholder="32.16.01.2001"
                    className={`${inputCls} font-mono sm:flex-1`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCheckBmkg()}
                    disabled={bmkgLoading}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl border border-amber-600/40 bg-amber-50/90 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {bmkgLoading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    Cek Wilayah
                  </button>
                </div>
                {bmkgResult && (
                  <p
                    role={bmkgResult.ok ? "status" : "alert"}
                    className={`text-xs ${bmkgResult.ok ? "text-emerald-700" : "text-red-700"}`}
                  >
                    {bmkgResult.ok
                      ? `Wilayah valid: ${[bmkgResult.desa, bmkgResult.kecamatan, bmkgResult.kotkab, bmkgResult.provinsi]
                          .filter(Boolean)
                          .join(", ")}`
                      : bmkgResult.error}
                  </p>
                )}
                {draft.location.bmkgLabel && (
                  <p className="text-xs text-ink-muted">Label tersimpan: {draft.location.bmkgLabel}</p>
                )}
              </section>

              <section className="space-y-3 border-t border-stone-900/10 pt-5">
                <h3 className="text-base font-semibold text-ink">Jadwal Sholat (Kemenag / MyQuran)</h3>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="cfg-prayer-search"
                    type="text"
                    aria-label="Cari kota jadwal sholat"
                    value={prayerQuery}
                    onChange={(e) => setPrayerQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleSearchPrayer();
                      }
                    }}
                    placeholder="Cari nama kota atau kabupaten"
                    className={`${inputCls} sm:flex-1`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleSearchPrayer()}
                    disabled={prayerLoading}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink hover:bg-track disabled:opacity-60"
                  >
                    {prayerLoading ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Search className="size-4" aria-hidden />
                    )}
                    Cari Kota
                  </button>
                </div>
                <p className="text-xs text-ink-muted">
                  Kota aktif:{" "}
                  <strong className="text-ink">
                    {draft.location.prayerCityLabel || draft.location.prayerCityId} ({draft.location.prayerCityId})
                  </strong>
                </p>
                {prayerError && <p className="text-xs text-red-700">{prayerError}</p>}
                {prayerResults.length > 0 && (
                  <ul className="max-h-44 space-y-1 overflow-y-auto rounded-2xl border border-stone-900/10 bg-chip-soft p-2">
                    {prayerResults.map((city) => (
                      <li key={city.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setDraft({
                              ...draft,
                              location: {
                                ...draft.location,
                                prayerCityId: city.id,
                                prayerCityLabel: city.lokasi,
                              },
                            });
                            setPrayerResults([]);
                          }}
                          className="flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm text-ink hover:bg-track"
                        >
                          <span className="truncate">{city.lokasi}</span>
                          <span className="ml-2 font-mono text-xs text-ink-muted">{city.id}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid gap-4 pt-2 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-rain-area" className="block text-xs font-semibold text-ink-soft">
                      Label area peringatan hujan
                    </label>
                    <input
                      id="cfg-rain-area"
                      type="text"
                      value={draft.location.rainAlertArea}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          location: { ...draft.location, rainAlertArea: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-tz" className="block text-xs font-semibold text-ink-soft">
                      Zona waktu
                    </label>
                    <select
                      id="cfg-tz"
                      value={draft.location.timezone}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          location: { ...draft.location, timezone: e.target.value },
                        })
                      }
                      className={inputCls}
                    >
                      <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                      <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                      <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="space-y-3 border-t border-stone-900/10 pt-5">
                <h3 className="text-base font-semibold text-ink">Energi & Tarif Listrik</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-va" className="block text-xs font-semibold text-ink-soft">
                      Kapasitas daya (VA)
                    </label>
                    <input
                      id="cfg-va"
                      type="number"
                      min={1}
                      step={1}
                      value={draft.energy.capacityVa}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          energy: { ...draft.energy, capacityVa: Number(e.target.value) || 0 },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-tariff" className="block text-xs font-semibold text-ink-soft">
                      Tarif PLN (Rp / kWh)
                    </label>
                    <input
                      id="cfg-tariff"
                      type="number"
                      min={1}
                      step={0.1}
                      value={draft.energy.tariffPerKwh}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          energy: { ...draft.energy, tariffPerKwh: Number(e.target.value) || 0 },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === "modul" && (
            <div id="panel-modul" role="tabpanel" aria-labelledby="tab-modul" className="space-y-6">
              <section className="space-y-4">
                <h3 className="text-base font-semibold text-ink">Branding Dashboard</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-app-name" className="block text-xs font-semibold text-ink-soft">
                      Nama rumah / dashboard
                    </label>
                    <input
                      id="cfg-app-name"
                      type="text"
                      value={draft.branding.appName}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          branding: { ...draft.branding, appName: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cfg-app-sub" className="block text-xs font-semibold text-ink-soft">
                      Subjudul (opsional)
                    </label>
                    <input
                      id="cfg-app-sub"
                      type="text"
                      value={draft.branding.subtitle ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          branding: { ...draft.branding, subtitle: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-3 border-t border-stone-900/10 pt-5">
                <h3 className="text-base font-semibold text-ink">Visibilitas Modul</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MODULE_ITEMS.map((item) => (
                    <label
                      key={item.key}
                      className="flex min-h-[60px] cursor-pointer items-start gap-3 rounded-2xl border border-stone-900/12 bg-chip-soft p-3.5 transition hover:bg-track"
                    >
                      <input
                        type="checkbox"
                        checked={draft.modules[item.key]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            modules: { ...draft.modules, [item.key]: e.target.checked },
                          })
                        }
                        className="mt-1 size-4 shrink-0 accent-amber-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">{item.label}</span>
                        <span className="block text-xs text-ink-muted">{item.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === "backup" && (
            <div id="panel-backup" role="tabpanel" aria-labelledby="tab-backup" className="space-y-6">
              <section className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-stone-900/10 bg-chip-soft p-4">
                  <h3 className="text-base font-semibold text-ink">Ekspor Backup JSON</h3>
                  <p className="text-xs text-ink-muted">
                    Mengunduh seluruh konfigurasi rumah, perangkat, slot entity, lokasi, dan modul tanpa token rahasia.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    disabled={exporting}
                    className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {exporting ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Download className="size-4" aria-hidden />
                    )}
                    Unduh Backup JSON
                  </button>
                </div>

                <div className="space-y-3 rounded-2xl border border-stone-900/10 bg-chip-soft p-4">
                  <h3 className="text-base font-semibold text-ink">Impor Backup JSON</h3>
                  <p className="text-xs text-ink-muted">
                    Memulihkan konfigurasi dari file backup. Token terenkripsi yang sudah tersimpan tidak akan tertimpa.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleSelectBackupFile(e)}
                    className="sr-only"
                    id="cfg-backup-file"
                  />
                  <label
                    htmlFor="cfg-backup-file"
                    className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink hover:bg-track"
                  >
                    <Upload className="size-4" aria-hidden />
                    Pilih File JSON
                  </label>
                </div>
              </section>

              {importError && (
                <p role="alert" className="rounded-2xl border border-red-600/25 bg-red-50/90 px-4 py-3 text-sm text-red-700">
                  {importError}
                </p>
              )}

              {importPreview && (
                <div className="space-y-3 rounded-2xl border border-amber-600/35 bg-amber-50/80 p-4">
                  <h4 className="text-sm font-semibold text-ink">Pratinjau Backup Valid (Skema v{importPreview.schemaVersion})</h4>
                  <ul className="grid gap-1 text-xs text-ink-soft sm:grid-cols-2">
                    <li>Nama rumah: <strong className="text-ink">{importPreview.branding.appName}</strong></li>
                    <li>Jumlah perangkat: <strong className="text-ink">{importPreview.devices.length}</strong></li>
                    <li>Jumlah slot entity: <strong className="text-ink">{Object.keys(importPreview.slots).length}</strong></li>
                    <li>Wilayah BMKG: <strong className="font-mono text-ink">{importPreview.location.bmkgAdm4}</strong></li>
                  </ul>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleConfirmImport()}
                      disabled={importing}
                      className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      {importing && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                      Konfirmasi Pulihkan
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportPreview(null)}
                      disabled={importing}
                      className="inline-flex h-11 items-center rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink-soft hover:bg-track"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              <PasswordChangeCard envPasswordOverride={envPasswordOverride} />

              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-900/10 bg-chip-soft p-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">Setup Wizard Awal</h3>
                  <p className="text-xs text-ink-muted">
                    Buka kembali panduan 3 langkah untuk meninjau koneksi dan pemetaan perangkat.
                  </p>
                </div>
                <Link
                  href="/setup"
                  className="inline-flex h-11 items-center rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink hover:bg-track"
                >
                  Jalankan Ulang Setup Wizard
                </Link>
              </section>

              <section className="space-y-3 border-t border-stone-900/10 pt-5">
                <h3 className="text-base font-semibold text-ink">Riwayat Perubahan (20 Terakhir)</h3>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-ink-muted">Belum ada catatan perubahan konfigurasi.</p>
                ) : (
                  <ul className="divide-y divide-stone-900/10 rounded-2xl border border-stone-900/10 bg-chip-soft">
                    {auditLogs.slice(0, 20).map((entry) => (
                      <li key={entry.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">{entry.action}</p>
                          <p className="break-words text-xs text-ink-muted">{entry.summary}</p>
                        </div>
                        <div className="shrink-0 text-xs text-ink-muted sm:text-right">
                          <p className="tabular-nums">{formatAuditTime(entry.createdAt)}</p>
                          <p className="font-mono text-[11px]">{entry.clientIp}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </Glass>
      )}

      <PasswordUnlockDialog
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        authConfigured={authConfigured}
        onUnlocked={() => {
          setUnlockOpen(false);
          setUnlocked(true);
          void loadAdminSettings();
        }}
      />
    </div>
  );
}
