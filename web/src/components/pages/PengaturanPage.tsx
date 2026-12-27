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
  Search,
  Upload,
  X,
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
import {
  Field,
  ResultNote,
  SettingsSection,
  inputCls,
  primaryButtonCls,
  secondaryButtonCls,
} from "../settings/fields";
import { PageTitle } from "../Shell";
import { Dot, Glass } from "../ui";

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

const DEVICE_GROUPS: Array<{ kind: DeviceItem["kind"]; title: string; addLabel: string }> = [
  { kind: "light", title: "Lampu", addLabel: "Tambah Lampu" },
  { kind: "ac", title: "AC", addLabel: "Tambah AC" },
  { kind: "purifier", title: "Air purifier", addLabel: "Tambah Purifier" },
  { kind: "camera", title: "Kamera CCTV", addLabel: "Tambah Kamera" },
  { kind: "switch", title: "Saklar", addLabel: "Tambah Saklar" },
  { kind: "script", title: "Script dan skenario", addLabel: "Tambah Script" },
  { kind: "sensor", title: "Sensor", addLabel: "Tambah Sensor" },
  { kind: "network", title: "Perangkat jaringan", addLabel: "Tambah Jaringan" },
];

const PRAYER_SLOTS: Array<{ key: EntitySlotKey; label: string }> = [
  { key: "prayer_subuh", label: "Subuh" },
  { key: "prayer_dzuhur", label: "Dzuhur" },
  { key: "prayer_ashar", label: "Ashar" },
  { key: "prayer_maghrib", label: "Maghrib" },
  { key: "prayer_isya", label: "Isya" },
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
    case "purifier":
      return "Air Purifier";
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

  const showFrigateFields =
    draft?.frigate.enabled ||
    Boolean(initialDraft?.frigate.url) ||
    secrets.hasFrigatePassword ||
    secrets.hasFrigateToken;

  const haStatus = !config?.haConfigured
    ? "Belum dikonfigurasi"
    : hass.error
      ? "Terputus"
      : "Terhubung";

  return (
    <div className="solid-panels space-y-5">
      <Glass className="sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <PageTitle
            title="Pengaturan"
            subtitle={
              unlocked
                ? "Kunci terbuka. Perubahan baru berlaku setelah disimpan."
                : "Terkunci. Buka kunci untuk mengubah koneksi, perangkat, dan lokasi."
            }
          />
          {unlocked ? (
            <button
              type="button"
              onClick={() => void handleLock()}
              disabled={locking}
              className={secondaryButtonCls}
            >
              {locking ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
              Kunci Pengaturan
            </button>
          ) : (
            <button type="button" onClick={() => setUnlockOpen(true)} className={primaryButtonCls}>
              <LockOpen className="size-4" aria-hidden />
              Buka Kunci Pengaturan
            </button>
          )}
        </div>

        <dl className="mt-6 grid gap-x-8 gap-y-3 border-t border-stone-900/15 pt-5 sm:grid-cols-3 max-sm:*:flex max-sm:*:items-center max-sm:*:justify-between">
          <div>
            <dt className="text-sm text-ink-muted">Home Assistant</dt>
            <dd className="sm:mt-1 flex items-center gap-2 text-base font-semibold text-ink">
              <Dot ok={Boolean(config?.haConfigured) && !hass.error} />
              {haStatus}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">Frigate CCTV</dt>
            <dd className="sm:mt-1 text-base font-semibold text-ink">
              {config?.frigateConfigured
                ? `Aktif, ${config.frigateDefaultMode === "mjpeg" ? "Live MJPEG" : "Snapshot"}`
                : "Tidak dipakai"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">Entity terdeteksi</dt>
            <dd className="sm:mt-1 text-base font-semibold tabular-nums text-ink">
              {foundCount} dari {summaryRows.length}
            </dd>
          </div>
        </dl>
      </Glass>

      {!unlocked || statusLoading ? (
        <SettingsSection
          title="Entity yang dipakai dashboard"
          description="Daftar ini hanya bisa dibaca. Kredensial Home Assistant dan Frigate dienkripsi di database lokal dan tidak pernah dikirim ke browser."
          action={
            <Link href="/setup" className={secondaryButtonCls}>
              Setup Wizard
            </Link>
          }
        >
          {summaryRows.length === 0 ? (
            <p className="text-[15px] leading-relaxed text-ink-soft">
              Belum ada perangkat yang terdaftar. Buka kunci pengaturan untuk menambahkan, atau jalankan Setup Wizard.
            </p>
          ) : (
            <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
              {summaryGroups.map((group) => (
                <section key={group}>
                  <h3 className="border-b border-stone-900/15 pb-2 text-base font-semibold text-ink">{group}</h3>
                  <ul className="divide-y divide-stone-900/10">
                    {summaryRows
                      .filter((r) => r.group === group)
                      .map((r) => {
                        const s = hass.states[r.id];
                        return (
                          <li key={`${r.group}-${r.id}`} className="flex items-center gap-3 py-3">
                            <Dot ok={Boolean(s)} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px] font-medium text-ink">{r.name}</span>
                              <span className="block truncate font-mono text-[13px] text-ink-muted" title={r.id}>
                                {r.id}
                              </span>
                            </span>
                            <span className="max-w-28 truncate text-right text-sm text-ink-soft">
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
        </SettingsSection>
      ) : adminLoading || !draft ? (
        <Glass>
          <div className="flex items-center justify-center gap-3 py-14 text-[15px] text-ink-soft">
            {adminLoading ? (
              <>
                <LoaderCircle className="size-5 animate-spin text-amber-700" aria-hidden />
                Memuat pengaturan...
              </>
            ) : (
              <button type="button" onClick={() => void loadAdminSettings()} className={secondaryButtonCls}>
                <RefreshCw className="size-4" aria-hidden />
                Muat ulang pengaturan
              </button>
            )}
          </div>
        </Glass>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
          <div className="glass min-w-0 self-start rounded-[28px] p-2 lg:sticky lg:top-0">
            <div
              role="tablist"
              aria-label="Kategori pengaturan"
              className="no-scrollbar flex gap-1 overflow-x-auto rounded-[20px] lg:flex-col"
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
                    className={`h-12 shrink-0 rounded-[20px] px-4 text-left text-[15px] font-semibold transition ${
                      selected ? "bg-amber-600 text-white" : "text-ink-soft hover:bg-track hover:text-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            className="min-w-0 space-y-5"
          >
            {activeTab === "koneksi" && (
              <>
                <SettingsSection
                  title="Home Assistant"
                  description="Alamat server dan token akses yang dipakai dashboard untuk membaca dan mengendalikan perangkat."
                >
                  <Field id="cfg-ha-url" label="URL Home Assistant">
                    <input
                      id="cfg-ha-url"
                      type="url"
                      value={draft.haUrl}
                      onChange={(e) => setDraft({ ...draft, haUrl: e.target.value })}
                      placeholder="http://192.168.1.10:8123"
                      className={inputCls}
                    />
                  </Field>
                  <Field
                    id="cfg-ha-token"
                    label="Token akses"
                    hint={
                      secrets.hasHaToken
                        ? `Token tersimpan (${secrets.haTokenHint ?? "****"}). Kosongkan jika tidak ingin menggantinya.`
                        : "Buat Long-Lived Access Token di halaman profil Home Assistant."
                    }
                  >
                    <div className="relative">
                      <input
                        id="cfg-ha-token"
                        type={showHaToken ? "text" : "password"}
                        autoComplete="off"
                        disabled={clearHaToken}
                        value={haToken}
                        onChange={(e) => setHaToken(e.target.value)}
                        placeholder={secrets.hasHaToken ? "Token baru" : "Tempel token di sini"}
                        className={`${inputCls} pr-14`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowHaToken((s) => !s)}
                        aria-label={showHaToken ? "Sembunyikan token" : "Tampilkan token"}
                        className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                      >
                        {showHaToken ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
                      </button>
                    </div>
                  </Field>

                  {secrets.hasHaToken && (
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink-soft">
                      <input
                        type="checkbox"
                        checked={clearHaToken}
                        onChange={(e) => {
                          setClearHaToken(e.target.checked);
                          if (e.target.checked) setHaToken("");
                        }}
                        className="size-5 shrink-0 accent-red-600"
                      />
                      Hapus token tersimpan saat perubahan disimpan
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleTestHa()}
                      disabled={haTesting}
                      className={secondaryButtonCls}
                    >
                      {haTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                      Tes Koneksi
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDiscoverHa()}
                      disabled={discoverLoading}
                      className={secondaryButtonCls}
                    >
                      <RefreshCw className={`size-4 ${discoverLoading ? "animate-spin" : ""}`} aria-hidden />
                      {discovered.length > 0 ? `Muat Ulang Entity (${discovered.length})` : "Muat Daftar Entity"}
                    </button>
                  </div>

                  {haTestResult && (
                    <ResultNote ok={haTestResult.ok}>
                      {haTestResult.ok
                        ? `Terhubung ke HA ${haTestResult.version ?? ""} · ${haTestResult.entityCount ?? 0} entity · ${haTestResult.latencyMs ?? 0} ms`
                        : haTestResult.error ?? "Tes koneksi gagal."}
                    </ResultNote>
                  )}
                  {discoverError && <ResultNote ok={false}>{discoverError}</ResultNote>}
                </SettingsSection>

                <SettingsSection
                  title="Frigate Direct API"
                  description="Opsional. Hubungkan langsung ke Frigate untuk stream kamera dan riwayat deteksi."
                  action={
                    <label className="inline-flex h-11 cursor-pointer items-center gap-3 text-[15px] font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={draft.frigate.enabled}
                        onChange={(e) =>
                          setDraft({ ...draft, frigate: { ...draft.frigate, enabled: e.target.checked } })
                        }
                        className="size-5 accent-amber-600"
                      />
                      Aktifkan Frigate
                    </label>
                  }
                >
                  {showFrigateFields && (
                    <>
                      <Field id="cfg-frigate-url" label="URL Frigate">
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
                      </Field>
                      <Field id="cfg-frigate-mode" label="Mode stream awal">
                        <select
                          id="cfg-frigate-mode"
                          value={draft.frigate.defaultMode}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              frigate: { ...draft.frigate, defaultMode: e.target.value as CameraStreamMode },
                            })
                          }
                          className={inputCls}
                        >
                          <option value="snapshot">Snapshot</option>
                          <option value="mjpeg">Live MJPEG</option>
                        </select>
                      </Field>

                      <div className="space-y-6 border-t border-stone-900/15 pt-6">
                        <div>
                          <h3 className="text-base font-semibold text-ink">Login Frigate</h3>
                          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                            Isi hanya jika Frigate Anda memakai autentikasi.
                          </p>
                        </div>
                        <div className="grid gap-6 sm:grid-cols-2">
                          <Field id="cfg-frigate-user" label="Username">
                            <input
                              id="cfg-frigate-user"
                              type="text"
                              autoComplete="off"
                              value={draft.frigate.username ?? ""}
                              onChange={(e) =>
                                setDraft({ ...draft, frigate: { ...draft.frigate, username: e.target.value } })
                              }
                              className={inputCls}
                            />
                          </Field>
                          <Field
                            id="cfg-frigate-pass"
                            label="Password"
                            hint={secrets.hasFrigatePassword ? "Tersimpan. Kosongkan jika tetap." : undefined}
                          >
                            <input
                              id="cfg-frigate-pass"
                              type="password"
                              autoComplete="new-password"
                              disabled={clearFrigateAuth}
                              value={frigatePassword}
                              onChange={(e) => setFrigatePassword(e.target.value)}
                              className={inputCls}
                            />
                          </Field>
                        </div>
                        <Field
                          id="cfg-frigate-token"
                          label="Bearer token"
                          hint={
                            secrets.hasFrigateToken
                              ? "Tersimpan. Kosongkan jika tetap."
                              : "Alternatif untuk username dan password."
                          }
                        >
                          <input
                            id="cfg-frigate-token"
                            type="password"
                            autoComplete="off"
                            disabled={clearFrigateAuth}
                            value={frigateToken}
                            onChange={(e) => setFrigateToken(e.target.value)}
                            className={inputCls}
                          />
                        </Field>

                        {(secrets.hasFrigatePassword || secrets.hasFrigateToken) && (
                          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink-soft">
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
                              className="size-5 shrink-0 accent-red-600"
                            />
                            Hapus login tersimpan saat perubahan disimpan
                          </label>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleTestFrigate()}
                        disabled={frigateTesting}
                        className={secondaryButtonCls}
                      >
                        {frigateTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                        Tes Frigate
                      </button>
                      {frigateTestResult && (
                        <ResultNote ok={frigateTestResult.ok}>
                          {frigateTestResult.ok
                            ? `Frigate ${frigateTestResult.version ?? ""} · ${frigateTestResult.cameras.length} kamera · ${frigateTestResult.latencyMs ?? 0} ms`
                            : frigateTestResult.error ?? "Tes Frigate gagal."}
                        </ResultNote>
                      )}
                      {frigateCameras.length > 0 && (
                        <p className="text-sm leading-relaxed text-ink-soft">
                          Kamera terdeteksi: <span className="font-medium text-ink">{frigateCameras.join(", ")}</span>
                        </p>
                      )}
                    </>
                  )}
                </SettingsSection>
              </>
            )}

            {activeTab === "perangkat" && (
              <>
                <SettingsSection
                  title="Daftar entity"
                  description={
                    discovered.length > 0
                      ? `${discovered.length} entity dimuat dari Home Assistant dan siap dipilih di bawah.`
                      : "Muat daftar entity dari Home Assistant agar bisa dipilih di bawah. Entity juga bisa diketik manual."
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => void handleDiscoverHa()}
                      disabled={discoverLoading}
                      className={secondaryButtonCls}
                    >
                      <RefreshCw className={`size-4 ${discoverLoading ? "animate-spin" : ""}`} aria-hidden />
                      {discovered.length > 0 ? "Muat Ulang" : "Muat Daftar Entity"}
                    </button>
                  }
                >
                  {discoverError && <ResultNote ok={false}>{discoverError}</ResultNote>}
                </SettingsSection>

                {DEVICE_GROUPS.map((group) => (
                  <Glass key={group.kind} className="sm:p-7">
                    <DeviceListEditor
                      collapsible
                      kind={group.kind}
                      title={group.title}
                      addLabel={group.addLabel}
                      devices={draft.devices}
                      onChange={(devices) => setDraft({ ...draft, devices })}
                      entities={discovered}
                      entitiesLoading={discoverLoading}
                      entitiesError={discoverError}
                      frigateCameras={group.kind === "camera" ? frigateCameras : undefined}
                    />
                  </Glass>
                ))}

                <SettingsSection
                  title="Sensor kartu utama"
                  description="Entity yang mengisi kartu di Beranda. Kosongkan yang tidak Anda miliki."
                >
                  <div className="grid gap-6 md:grid-cols-2">
                    {MAIN_SLOTS.map((def) => {
                      const current = draft.slots[def.key];
                      return (
                        <div key={def.key} className="min-w-0 space-y-3">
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
                              aria-label="Label kelembapan"
                              value={current.label ?? ""}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  slots: { ...draft.slots, humidity: { ...current, label: e.target.value } },
                                })
                              }
                              placeholder="Label, mis. RH · Kamar Utama"
                              className={inputCls}
                            />
                          )}
                          {def.key === "person" && current?.entityId && (
                            <input
                              type="text"
                              aria-label="Area deteksi orang"
                              value={typeof current.meta?.area === "string" ? current.meta.area : ""}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  slots: {
                                    ...draft.slots,
                                    person: { ...current, meta: { ...current.meta, area: e.target.value } },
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

                  <details className="border-t border-stone-900/15 pt-4">
                    <summary className="cursor-pointer py-2 text-[15px] font-semibold text-ink">
                      Sensor cadangan jadwal sholat (opsional)
                    </summary>
                    <div className="mt-4 grid gap-6 md:grid-cols-2">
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
                </SettingsSection>
              </>
            )}

            {activeTab === "lokasi" && (
              <>
                <SettingsSection title="Cuaca BMKG" description="Wilayah yang dipakai untuk prakiraan cuaca dan peringatan hujan.">
                  <Field
                    id="cfg-bmkg"
                    label="Kode wilayah (adm4)"
                    hint={draft.location.bmkgLabel ? `Wilayah tersimpan: ${draft.location.bmkgLabel}` : undefined}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <input
                        id="cfg-bmkg"
                        type="text"
                        value={draft.location.bmkgAdm4}
                        onChange={(e) =>
                          setDraft({ ...draft, location: { ...draft.location, bmkgAdm4: e.target.value } })
                        }
                        placeholder="32.16.01.2001"
                        className={`${inputCls} tabular-nums sm:flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => void handleCheckBmkg()}
                        disabled={bmkgLoading}
                        className={secondaryButtonCls}
                      >
                        {bmkgLoading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                        Cek Wilayah
                      </button>
                    </div>
                  </Field>
                  {bmkgResult && (
                    <ResultNote ok={bmkgResult.ok}>
                      {bmkgResult.ok
                        ? `Wilayah valid: ${[bmkgResult.desa, bmkgResult.kecamatan, bmkgResult.kotkab, bmkgResult.provinsi]
                            .filter(Boolean)
                            .join(", ")}`
                        : bmkgResult.error}
                    </ResultNote>
                  )}
                  <Field id="cfg-rain-area" label="Nama area pada peringatan hujan">
                    <input
                      id="cfg-rain-area"
                      type="text"
                      value={draft.location.rainAlertArea}
                      onChange={(e) =>
                        setDraft({ ...draft, location: { ...draft.location, rainAlertArea: e.target.value } })
                      }
                      className={inputCls}
                    />
                  </Field>
                </SettingsSection>

                <SettingsSection title="Jadwal sholat dan waktu" description="Jadwal diambil dari Kemenag melalui MyQuran.">
                  <Field
                    id="cfg-prayer-search"
                    label="Kota atau kabupaten"
                    hint={
                      <>
                        Kota aktif:{" "}
                        <strong className="font-semibold text-ink">
                          {draft.location.prayerCityLabel || draft.location.prayerCityId} ({draft.location.prayerCityId})
                        </strong>
                      </>
                    }
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <input
                        id="cfg-prayer-search"
                        type="text"
                        value={prayerQuery}
                        onChange={(e) => setPrayerQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSearchPrayer();
                          }
                        }}
                        placeholder="Ketik nama kota"
                        className={`${inputCls} sm:flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSearchPrayer()}
                        disabled={prayerLoading}
                        className={secondaryButtonCls}
                      >
                        {prayerLoading ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden />
                        ) : (
                          <Search className="size-4" aria-hidden />
                        )}
                        Cari Kota
                      </button>
                    </div>
                  </Field>
                  {prayerError && <ResultNote ok={false}>{prayerError}</ResultNote>}
                  {prayerResults.length > 0 && (
                    <ul className="max-h-60 divide-y divide-stone-900/10 overflow-y-auto rounded-xl border border-stone-900/20">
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
                            className="flex h-12 w-full items-center justify-between px-4 text-left text-[15px] text-ink hover:bg-track"
                          >
                            <span className="truncate">{city.lokasi}</span>
                            <span className="ml-3 text-sm tabular-nums text-ink-muted">{city.id}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Field id="cfg-tz" label="Zona waktu">
                    <select
                      id="cfg-tz"
                      value={draft.location.timezone}
                      onChange={(e) =>
                        setDraft({ ...draft, location: { ...draft.location, timezone: e.target.value } })
                      }
                      className={inputCls}
                    >
                      <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                      <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                      <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                    </select>
                  </Field>
                </SettingsSection>

                <SettingsSection title="Listrik" description="Dipakai untuk menghitung persentase beban dan estimasi biaya.">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <Field id="cfg-va" label="Kapasitas daya (VA)">
                      <input
                        id="cfg-va"
                        type="number"
                        min={1}
                        step={1}
                        value={draft.energy.capacityVa}
                        onChange={(e) =>
                          setDraft({ ...draft, energy: { ...draft.energy, capacityVa: Number(e.target.value) || 0 } })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field id="cfg-tariff" label="Tarif PLN (Rp per kWh)">
                      <input
                        id="cfg-tariff"
                        type="number"
                        min={1}
                        step={0.1}
                        value={draft.energy.tariffPerKwh}
                        onChange={(e) =>
                          setDraft({ ...draft, energy: { ...draft.energy, tariffPerKwh: Number(e.target.value) || 0 } })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>
                </SettingsSection>
              </>
            )}

            {activeTab === "modul" && (
              <>
                <SettingsSection title="Identitas dashboard" description="Nama yang tampil di header dan judul halaman.">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <Field id="cfg-app-name" label="Nama rumah">
                      <input
                        id="cfg-app-name"
                        type="text"
                        value={draft.branding.appName}
                        onChange={(e) =>
                          setDraft({ ...draft, branding: { ...draft.branding, appName: e.target.value } })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field id="cfg-app-sub" label="Subjudul (opsional)">
                      <input
                        id="cfg-app-sub"
                        type="text"
                        value={draft.branding.subtitle ?? ""}
                        onChange={(e) =>
                          setDraft({ ...draft, branding: { ...draft.branding, subtitle: e.target.value } })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>
                </SettingsSection>

                <SettingsSection title="Modul yang ditampilkan" description="Matikan modul yang tidak dipakai agar dashboard lebih ringkas.">
                  <div className="divide-y divide-stone-900/15 border-y border-stone-900/15">
                    {MODULE_ITEMS.map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center justify-between gap-6 py-4"
                      >
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold text-ink">{item.label}</span>
                          <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">{item.desc}</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={draft.modules[item.key]}
                          onChange={(e) =>
                            setDraft({ ...draft, modules: { ...draft.modules, [item.key]: e.target.checked } })
                          }
                          className="size-5 shrink-0 accent-amber-600"
                        />
                      </label>
                    ))}
                  </div>
                </SettingsSection>
              </>
            )}

            {activeTab === "backup" && (
              <>
                <SettingsSection
                  title="Unduh backup"
                  description="Menyimpan konfigurasi rumah, perangkat, lokasi, dan modul ke file JSON. Token rahasia tidak ikut disimpan."
                  action={
                    <button
                      type="button"
                      onClick={() => void handleExportBackup()}
                      disabled={exporting}
                      className={secondaryButtonCls}
                    >
                      {exporting ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Download className="size-4" aria-hidden />
                      )}
                      Unduh Backup JSON
                    </button>
                  }
                />

                <SettingsSection
                  title="Pulihkan backup"
                  description="Memuat konfigurasi dari file JSON. Token yang sudah tersimpan tidak akan tertimpa."
                  action={
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={(e) => void handleSelectBackupFile(e)}
                        className="peer sr-only"
                        id="cfg-backup-file"
                      />
                      <label
                        htmlFor="cfg-backup-file"
                        className={`${secondaryButtonCls} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber-600`}
                      >
                        <Upload className="size-4" aria-hidden />
                        Pilih File
                      </label>
                    </>
                  }
                >
                  {(importError || importPreview) && (
                    <>
                      {importError && <ResultNote ok={false}>{importError}</ResultNote>}
                      {importPreview && (
                        <div className="border-t border-stone-900/15 pt-6">
                          <h3 className="text-base font-semibold text-ink">
                            Isi backup (skema v{importPreview.schemaVersion})
                          </h3>
                          <dl className="mt-4 grid gap-4 text-[15px] sm:grid-cols-2">
                            {[
                              ["Nama rumah", importPreview.branding.appName],
                              ["Jumlah perangkat", importPreview.devices.length],
                              ["Jumlah sensor kartu", Object.keys(importPreview.slots).length],
                              ["Wilayah BMKG", importPreview.location.bmkgAdm4],
                            ].map(([term, value]) => (
                              <div key={term}>
                                <dt className="text-sm text-ink-muted">{term}</dt>
                                <dd className="font-semibold text-ink">{value}</dd>
                              </div>
                            ))}
                          </dl>
                          <div className="mt-6 flex flex-wrap gap-3">
                            <button
                              type="button"
                              onClick={() => void handleConfirmImport()}
                              disabled={importing}
                              className={primaryButtonCls}
                            >
                              {importing && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                              Pulihkan Backup Ini
                            </button>
                            <button
                              type="button"
                              onClick={() => setImportPreview(null)}
                              disabled={importing}
                              className={secondaryButtonCls}
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </SettingsSection>

                <PasswordChangeCard envPasswordOverride={envPasswordOverride} />

                <SettingsSection
                  title="Setup Wizard"
                  description="Buka kembali panduan awal untuk meninjau koneksi dan pemetaan perangkat."
                  action={
                    <Link href="/setup" className={secondaryButtonCls}>
                      Jalankan Ulang Setup Wizard
                    </Link>
                  }
                />

                <SettingsSection title="Riwayat perubahan" description="Menampilkan 20 perubahan terakhir.">
                  {auditLogs.length === 0 ? (
                    <p className="text-[15px] text-ink-soft">Belum ada perubahan yang tercatat.</p>
                  ) : (
                    <ul className="divide-y divide-stone-900/15 border-y border-stone-900/15">
                      {auditLogs.slice(0, 20).map((entry) => (
                        <li
                          key={entry.id}
                          className="flex flex-col gap-1 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                        >
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold text-ink">{entry.action}</p>
                            <p className="mt-0.5 break-words text-sm leading-relaxed text-ink-muted">{entry.summary}</p>
                          </div>
                          <div className="shrink-0 text-sm tabular-nums text-ink-muted sm:text-right">
                            <p>{formatAuditTime(entry.createdAt)}</p>
                            <p>{entry.clientIp}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </SettingsSection>
              </>
            )}
          </div>
        </div>
      )}

      {/* Menempel di bawah layar agar tombol simpan dan hasilnya terlihat dari posisi gulir mana pun. */}
      {(banner || (unlocked && isDirty)) && (
        <div className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 space-y-3 lg:bottom-4 fit:bottom-0">
          {banner && (
            <div
              role={banner.kind === "error" ? "alert" : "status"}
              className={`flex items-center gap-3 rounded-2xl border py-1.5 pl-5 pr-2 text-[15px] font-medium shadow-lg ${
                banner.kind === "success"
                  ? "border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950"
                  : "border-red-600/40 bg-red-50 text-red-700"
              }`}
            >
              {banner.kind === "success" ? (
                <CheckCircle2 className="size-5 shrink-0" aria-hidden />
              ) : (
                <AlertTriangle className="size-5 shrink-0" aria-hidden />
              )}
              <span className="min-w-0 flex-1 py-2">{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Tutup pesan"
                className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-track"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
          )}
          {unlocked && isDirty && (
            <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 sm:pl-5">
              <p className="text-[15px] font-medium text-ink max-sm:px-1">Ada perubahan yang belum disimpan</p>
              <div className="flex gap-3 max-sm:w-full max-sm:*:flex-1">
                <button type="button" onClick={handleDiscard} disabled={saving} className={secondaryButtonCls}>
                  Batalkan
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className={primaryButtonCls}
                >
                  {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                  {saving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </div>
          )}
        </div>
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
