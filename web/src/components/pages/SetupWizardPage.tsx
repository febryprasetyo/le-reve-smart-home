"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  Wifi,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { DeviceListEditor } from "@/components/settings/DeviceListEditor";
import { EntityPicker } from "@/components/settings/EntityPicker";
import {
  DEFAULT_BRANDING,
  DEFAULT_ENERGY,
  DEFAULT_FRIGATE,
  DEFAULT_LOCATION,
  DEFAULT_MODULES,
  type AdminAppConfig,
  type BrandingConfig,
  type CameraStreamMode,
  type DeviceItem,
  type DiscoveredEntity,
  type EnergyConfig,
  type EntitySlot,
  type EntitySlotKey,
  type FrigateConfig,
  type LegacyEnvDetected,
  type LocationConfig,
  type ModuleVisibility,
} from "@/lib/config-schema";

type StepId = 1 | 2 | 3;

interface StatusResponse {
  unlocked: boolean;
  authConfigured: boolean;
  needsPasswordSetup?: boolean;
  envPasswordOverride?: boolean;
  isLocal?: boolean;
  setupCompleted: boolean;
}

interface AdminSettingsResponse {
  config?: AdminAppConfig;
  secrets?: AdminAppConfig["secrets"];
  legacyEnvDetected?: LegacyEnvDetected | null;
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
  adm4?: string;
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

const SLOT_DEFINITIONS: Array<{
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

const MODULE_LABELS: Array<{ key: keyof ModuleVisibility; label: string; desc: string }> = [
  { key: "prayer", label: "Jadwal Sholat", desc: "Menampilkan kartu waktu sholat harian." },
  { key: "mikrotik", label: "Jaringan MikroTik", desc: "Menampilkan status online router, kecepatan WAN, dan klien Wi-Fi." },
  { key: "power", label: "Watt Meter & Energi", desc: "Menampilkan daya aktif dan estimasi biaya harian." },
  { key: "airQuality", label: "Kualitas Udara & Kelembapan", desc: "Menampilkan kelembapan ruangan dan info udara." },
  { key: "security", label: "Keamanan & Alarm", desc: "Menampilkan kartu status alarm rumah." },
  { key: "calendar", label: "Kalender Keluarga", desc: "Menampilkan agenda terdekat dari Home Assistant." },
  { key: "frigateEvents", label: "Riwayat Event Frigate", desc: "Menampilkan deteksi objek dan klip video di halaman CCTV." },
];

function extractAdminConfig(payload: AdminSettingsResponse): {
  haUrl: string;
  frigate: FrigateConfig;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
  secrets: AdminAppConfig["secrets"];
  legacyEnvDetected: LegacyEnvDetected | null;
} {
  const base = payload.config ?? (payload as AdminAppConfig);
  const secrets = payload.secrets ?? base.secrets ?? {
    hasHaToken: false,
    haTokenHint: null,
    hasFrigatePassword: false,
    hasFrigateToken: false,
  };
  return {
    haUrl: base.ha?.url ?? "",
    frigate: base.frigate ?? DEFAULT_FRIGATE,
    branding: base.branding ?? DEFAULT_BRANDING,
    location: base.location ?? DEFAULT_LOCATION,
    energy: base.energy ?? DEFAULT_ENERGY,
    modules: base.modules ?? DEFAULT_MODULES,
    devices: Array.isArray(base.devices) ? base.devices : [],
    slots: base.slots ?? {},
    secrets,
    legacyEnvDetected: payload.legacyEnvDetected ?? base.legacyEnvDetected ?? null,
  };
}

function buildCleanDevices(devices: DeviceItem[]): DeviceItem[] {
  return devices
    .filter((d) => d.entityId.trim() && d.name.trim())
    .map((d, idx) => ({
      ...d,
      entityId: d.entityId.trim().toLowerCase(),
      name: d.name.trim(),
      area: d.area?.trim() || null,
      sortOrder: idx,
    }));
}

function buildCleanSlots(
  slots: Partial<Record<EntitySlotKey, EntitySlot>>
): Partial<Record<EntitySlotKey, EntitySlot | null>> {
  const result: Partial<Record<EntitySlotKey, EntitySlot | null>> = {};
  for (const def of SLOT_DEFINITIONS) {
    const slot = slots[def.key];
    const entityId = slot?.entityId?.trim().toLowerCase() ?? "";
    if (entityId) {
      result[def.key] = {
        slotKey: def.key,
        entityId,
        label: slot?.label?.trim() || null,
        meta: slot?.meta ?? {},
      };
    } else {
      result[def.key] = null;
    }
  }
  return result;
}

export function SetupWizardPage() {
  const router = useRouter();
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [needsPasswordSetup, setNeedsPasswordSetup] = useState(false);
  const [isLocal, setIsLocal] = useState(true);
  const [unlocked, setUnlocked] = useState(false);

  // Unlock / bootstrap gate state
  const [unlockPassword, setUnlockPassword] = useState("");
  const [confirmBootstrapPassword, setConfirmBootstrapPassword] = useState("");
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Stepper & global save state
  const [step, setStep] = useState<StepId>(1);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Step 1: Connections
  const [haUrl, setHaUrl] = useState("");
  const [haToken, setHaToken] = useState("");
  const [showHaToken, setShowHaToken] = useState(false);
  const [hasStoredHaToken, setHasStoredHaToken] = useState(false);
  const [haTokenHint, setHaTokenHint] = useState<string | null>(null);
  const [legacyEnv, setLegacyEnv] = useState<LegacyEnvDetected | null>(null);
  const [legacyNote, setLegacyNote] = useState<string | null>(null);
  const [haTesting, setHaTesting] = useState(false);
  const [haTestResult, setHaTestResult] = useState<HaTestResult | null>(null);

  const [frigateOpen, setFrigateOpen] = useState(false);
  const [frigate, setFrigate] = useState<FrigateConfig>(DEFAULT_FRIGATE);
  const [frigatePassword, setFrigatePassword] = useState("");
  const [frigateToken, setFrigateToken] = useState("");
  const [hasFrigatePassword, setHasFrigatePassword] = useState(false);
  const [hasFrigateToken, setHasFrigateToken] = useState(false);
  const [frigateTesting, setFrigateTesting] = useState(false);
  const [frigateTestResult, setFrigateTestResult] = useState<FrigateTestResult | null>(null);
  const [frigateCameras, setFrigateCameras] = useState<string[]>([]);

  // Step 2: Devices & Discovery
  const [discovered, setDiscovered] = useState<DiscoveredEntity[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverAttempted, setDiscoverAttempted] = useState(false);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [slots, setSlots] = useState<Partial<Record<EntitySlotKey, EntitySlot>>>({});

  // Step 3: Identity, Location, Energy & Modules
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [location, setLocation] = useState<LocationConfig>(DEFAULT_LOCATION);
  const [energy, setEnergy] = useState<EnergyConfig>(DEFAULT_ENERGY);
  const [modules, setModules] = useState<ModuleVisibility>(DEFAULT_MODULES);

  const [bmkgLoading, setBmkgLoading] = useState(false);
  const [bmkgResult, setBmkgResult] = useState<BmkgResult | null>(null);
  const [prayerQuery, setPrayerQuery] = useState("");
  const [prayerLoading, setPrayerLoading] = useState(false);
  const [prayerError, setPrayerError] = useState<string | null>(null);
  const [prayerResults, setPrayerResults] = useState<PrayerCity[]>([]);

  const loadAdminSettings = useCallback(async () => {
    setSettingsLoading(true);
    setGlobalError(null);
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
      const data = (await res.json()) as AdminSettingsResponse;
      const parsed = extractAdminConfig(data);
      setHaUrl(parsed.haUrl);
      setHasStoredHaToken(parsed.secrets.hasHaToken);
      setHaTokenHint(parsed.secrets.haTokenHint);
      setLegacyEnv(parsed.legacyEnvDetected);
      setFrigate(parsed.frigate);
      if (parsed.frigate.enabled || parsed.frigate.url) {
        setFrigateOpen(true);
      }
      setHasFrigatePassword(parsed.secrets.hasFrigatePassword);
      setHasFrigateToken(parsed.secrets.hasFrigateToken);
      setBranding(parsed.branding);
      setLocation(parsed.location);
      setEnergy(parsed.energy);
      setModules(parsed.modules);
      setDevices(parsed.devices);
      setSlots(parsed.slots);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Gagal memuat data setup.");
    } finally {
      setSettingsLoading(false);
    }
  }, []);

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/settings/status", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Gagal memeriksa status (${res.status})`);
      }
      const data = (await res.json()) as StatusResponse;
      setAuthConfigured(data.authConfigured);
      setNeedsPasswordSetup(Boolean(data.needsPasswordSetup ?? !data.authConfigured));
      setIsLocal(data.isLocal ?? true);
      setUnlocked(data.unlocked);
      if (data.unlocked) {
        await loadAdminSettings();
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setStatusLoading(false);
    }
  }, [loadAdminSettings]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch("/api/settings/status", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Gagal memeriksa status (${res.status})`);
        }
        const data = (await res.json()) as StatusResponse;
        if (!active) return;
        setAuthConfigured(data.authConfigured);
        setNeedsPasswordSetup(Boolean(data.needsPasswordSetup ?? !data.authConfigured));
        setIsLocal(data.isLocal ?? true);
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
          const cfgData = (await cfgRes.json()) as AdminSettingsResponse;
          if (!active) return;
          const parsed = extractAdminConfig(cfgData);
          setHaUrl(parsed.haUrl);
          setHasStoredHaToken(parsed.secrets.hasHaToken);
          setHaTokenHint(parsed.secrets.haTokenHint);
          setLegacyEnv(parsed.legacyEnvDetected);
          setFrigate(parsed.frigate);
          if (parsed.frigate.enabled || parsed.frigate.url) {
            setFrigateOpen(true);
          }
          setHasFrigatePassword(parsed.secrets.hasFrigatePassword);
          setHasFrigateToken(parsed.secrets.hasFrigateToken);
          setBranding(parsed.branding);
          setLocation(parsed.location);
          setEnergy(parsed.energy);
          setModules(parsed.modules);
          setDevices(parsed.devices);
          setSlots(parsed.slots);
        }
      } catch (err) {
        if (active) {
          setStatusError(err instanceof Error ? err.message : "Tidak dapat terhubung ke server.");
        }
      } finally {
        if (active) setStatusLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const runDiscovery = useCallback(async () => {
    setDiscoverLoading(true);
    setDiscoverError(null);
    setDiscoverAttempted(true);
    try {
      const payload: { url?: string; token?: string } = {};
      if (haUrl.trim()) payload.url = haUrl.trim();
      if (haToken.trim()) payload.token = haToken.trim();
      const res = await fetch("/api/settings/discover-ha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as {
        entities?: DiscoveredEntity[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(body.entities)) {
        throw new Error(body.error ?? "Gagal mengambil daftar entity dari Home Assistant.");
      }
      setDiscovered(body.entities);
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : "Auto-Discovery gagal.");
    } finally {
      setDiscoverLoading(false);
    }
  }, [haUrl, haToken]);

  function goToStep(target: StepId) {
    setStep(target);
    if (target === 2 && unlocked && !discoverAttempted && (haUrl.trim() || hasStoredHaToken)) {
      void runDiscovery();
    }
  }

  async function handleBootstrapSubmit(e: FormEvent) {
    e.preventDefault();
    if (unlockBusy || !needsPasswordSetup || !isLocal) return;
    if (unlockPassword.length < 8) {
      setUnlockError("Kata sandi minimal 8 karakter.");
      return;
    }
    if (unlockPassword !== confirmBootstrapPassword) {
      setUnlockError("Konfirmasi kata sandi tidak cocok.");
      return;
    }
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const res = await fetch("/api/settings/bootstrap-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: unlockPassword,
          confirmPassword: confirmBootstrapPassword,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setUnlockPassword("");
        setConfirmBootstrapPassword("");
        setAuthConfigured(true);
        setNeedsPasswordSetup(false);
        setUnlocked(true);
        await loadAdminSettings();
        return;
      }
      if (res.status === 409) {
        await checkStatus();
      }
      setUnlockError(body.error ?? "Gagal membuat kata sandi admin.");
    } catch {
      setUnlockError("Tidak dapat terhubung ke server.");
    } finally {
      setUnlockBusy(false);
    }
  }

  async function handleUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!unlockPassword || unlockBusy || !authConfigured) return;
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const res = await fetch("/api/settings/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: unlockPassword }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setUnlockPassword("");
        setUnlocked(true);
        await loadAdminSettings();
        return;
      }
      if (res.status === 503) {
        setAuthConfigured(false);
        setNeedsPasswordSetup(true);
      }
      setUnlockError(body.error ?? "Kata sandi salah atau tidak dapat diverifikasi.");
      setUnlockPassword("");
    } catch {
      setUnlockError("Tidak dapat terhubung ke server.");
    } finally {
      setUnlockBusy(false);
    }
  }

  function handleImportLegacyEnv() {
    if (!legacyEnv) return;
    if (legacyEnv.haUrl) {
      setHaUrl(legacyEnv.haUrl);
    }
    setLegacyNote(
      legacyEnv.hasHaToken
        ? "URL dari .env telah diisi. Demi keamanan token lama tidak dikirim ke browser; masukkan token baru atau biarkan kosong bila sudah tersimpan di server."
        : "URL dari .env telah diisi. Silakan masukkan Long-Lived Access Token dari Home Assistant."
    );
    setHaTestResult(null);
  }

  async function handleTestHa() {
    if (!haUrl.trim()) {
      setHaTestResult({ ok: false, error: "Masukkan URL Home Assistant terlebih dahulu." });
      return;
    }
    setHaTesting(true);
    setHaTestResult(null);
    try {
      const payload: { url: string; token?: string } = { url: haUrl.trim() };
      if (haToken.trim()) payload.token = haToken.trim();
      const res = await fetch("/api/settings/test-ha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as HaTestResult;
      if (!res.ok) {
        setHaTestResult({ ok: false, error: body.error ?? `Gagal menguji HA (${res.status})` });
        return;
      }
      setHaTestResult(body);
      if (body.ok) {
        setDiscoverAttempted(false);
      }
    } catch {
      setHaTestResult({ ok: false, error: "Tidak dapat menghubungi server aplikasi." });
    } finally {
      setHaTesting(false);
    }
  }

  async function handleTestFrigate() {
    if (!frigate.url.trim()) {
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
        url: frigate.url.trim(),
      };
      if (frigate.username?.trim()) payload.username = frigate.username.trim();
      if (frigatePassword.trim()) payload.password = frigatePassword.trim();
      if (frigateToken.trim()) payload.token = frigateToken.trim();

      const res = await fetch("/api/settings/test-frigate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as FrigateTestResult;
      if (!res.ok) {
        setFrigateTestResult({
          ok: false,
          cameras: [],
          error: body.error ?? `Gagal menguji Frigate (${res.status})`,
        });
        return;
      }
      const cams = Array.isArray(body.cameras) ? body.cameras : [];
      setFrigateTestResult({ ...body, cameras: cams });
      if (cams.length > 0) {
        setFrigateCameras(cams);
      }
    } catch {
      setFrigateTestResult({
        ok: false,
        cameras: [],
        error: "Tidak dapat menghubungi server aplikasi.",
      });
    } finally {
      setFrigateTesting(false);
    }
  }

  async function handleCheckBmkg() {
    const code = location.bmkgAdm4.trim();
    if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(code)) {
      setBmkgResult({ ok: false, error: "Format adm4 harus NN.NN.NN.NNNN (contoh: 32.16.01.2001)." });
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
        setBmkgResult({ ok: false, error: body.error ?? "Kode wilayah BMKG tidak ditemukan." });
        return;
      }
      setBmkgResult(body);
      const label = [body.desa, body.kecamatan, body.kotkab].filter(Boolean).join(", ");
      setLocation((prev) => ({
        ...prev,
        bmkgAdm4: code,
        bmkgLabel: label || prev.bmkgLabel,
        fallbackLat: typeof body.lat === "number" ? body.lat : prev.fallbackLat,
        fallbackLon: typeof body.lon === "number" ? body.lon : prev.fallbackLon,
      }));
    } catch {
      setBmkgResult({ ok: false, error: "Gagal memeriksa wilayah BMKG." });
    } finally {
      setBmkgLoading(false);
    }
  }

  async function handleSearchPrayer() {
    const q = prayerQuery.trim();
    if (q.length < 2) {
      setPrayerError("Ketik minimal 2 huruf nama kota atau kabupaten.");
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
        setPrayerError(body.error ?? "Pencarian kota jadwal sholat gagal.");
        return;
      }
      setPrayerResults(Array.isArray(body.cities) ? body.cities : []);
      if ((body.cities?.length ?? 0) === 0) {
        setPrayerError("Kota tidak ditemukan. Coba kata kunci lain.");
      }
    } catch {
      setPrayerError("Gagal menghubungi layanan jadwal sholat.");
    } finally {
      setPrayerLoading(false);
    }
  }

  function updateSlot(key: EntitySlotKey, entityId: string) {
    setSlots((prev) => {
      if (!entityId.trim()) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          slotKey: key,
          entityId,
          label: existing?.label ?? null,
          meta: existing?.meta ?? {},
        },
      };
    });
  }

  function updateSlotLabel(key: EntitySlotKey, label: string) {
    setSlots((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      return {
        ...prev,
        [key]: { ...existing, label },
      };
    });
  }

  function updateSlotArea(key: EntitySlotKey, area: string) {
    setSlots((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      return {
        ...prev,
        [key]: { ...existing, meta: { ...existing.meta, area } },
      };
    });
  }

  async function handleFinish() {
    setGlobalError(null);
    if (!branding.appName.trim()) {
      setGlobalError("Nama rumah atau dashboard wajib diisi.");
      return;
    }
    if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(location.bmkgAdm4.trim())) {
      setGlobalError("Format kode BMKG adm4 harus NN.NN.NN.NNNN.");
      return;
    }
    if (!/^\d{1,10}$/.test(location.prayerCityId.trim())) {
      setGlobalError("ID kota jadwal sholat hanya boleh berisi angka.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        setup: { completed: true, version: 1 },
        ha: { url: haUrl.trim() },
        frigate: {
          enabled: frigate.enabled,
          url: frigate.url.trim(),
          username: frigate.username?.trim() || undefined,
          defaultMode: frigate.defaultMode,
        },
        branding: {
          appName: branding.appName.trim(),
          subtitle: branding.subtitle?.trim() || undefined,
        },
        location: {
          ...location,
          bmkgAdm4: location.bmkgAdm4.trim(),
          prayerCityId: location.prayerCityId.trim(),
          rainAlertArea: location.rainAlertArea.trim() || "Area luar",
          timezone: location.timezone.trim() || "Asia/Jakarta",
        },
        energy: {
          capacityVa: Number(energy.capacityVa) || DEFAULT_ENERGY.capacityVa,
          tariffPerKwh: Number(energy.tariffPerKwh) || DEFAULT_ENERGY.tariffPerKwh,
        },
        modules,
        devices: buildCleanDevices(devices),
        slots: buildCleanSlots(slots),
      };
      if (haToken.trim()) payload.haToken = haToken.trim();
      if (frigatePassword.trim()) payload.frigatePassword = frigatePassword.trim();
      if (frigateToken.trim()) payload.frigateToken = frigateToken.trim();

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          setUnlocked(false);
        }
        throw new Error(body.error ?? `Gagal menyimpan konfigurasi (${res.status})`);
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Gagal menyelesaikan setup.");
    } finally {
      setSaving(false);
    }
  }

  const steps: Array<{ id: StepId; label: string; icon: typeof Wifi }> = [
    { id: 1, label: "Koneksi", icon: Wifi },
    { id: 2, label: "Perangkat", icon: SlidersHorizontal },
    { id: 3, label: "Identitas & Lokasi", icon: Sparkles },
  ];

  const inputCls =
    "h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col items-center justify-center px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6">
      <div className="glass w-full overflow-hidden rounded-[32px] p-5 sm:p-8">
        <header className="flex flex-col items-center text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <BrandMark className="size-14" />
            <div>
              <h1 lang="fr" className="font-display text-3xl font-bold italic leading-none text-ink sm:text-[2.1rem]">
                {branding.appName || "Le Rêve"}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">Panduan pengaturan awal smart home</p>
            </div>
          </div>
          {unlocked && (
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50/80 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 sm:mt-0">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Admin terbuka
            </span>
          )}
        </header>

        {statusLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-ink-muted">
            <LoaderCircle className="size-6 animate-spin text-amber-700" aria-hidden />
            Memeriksa status setup...
          </div>
        ) : statusError ? (
          <div className="mt-6 rounded-2xl border border-red-600/25 bg-red-50/90 p-5 text-center">
            <p role="alert" className="text-sm font-medium text-red-700">
              {statusError}
            </p>
            <button
              type="button"
              onClick={() => void checkStatus()}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white hover:bg-amber-700"
            >
              <RefreshCw className="size-4" aria-hidden />
              Coba Lagi
            </button>
          </div>
        ) : !unlocked ? (
          <section className="mx-auto mt-8 max-w-md">
            <div className="rounded-3xl border border-stone-900/10 bg-chip-soft p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800">
                  <LockKeyhole className="size-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    {needsPasswordSetup ? "Buat Kata Sandi Admin" : "Verifikasi Kata Sandi Admin"}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {needsPasswordSetup
                      ? "Amankan halaman Pengaturan dan akses jarak jauh tanpa perlu mengedit .env."
                      : "Masukkan kata sandi admin untuk membuka Setup Wizard."}
                  </p>
                </div>
              </div>

              {needsPasswordSetup || !authConfigured ? (
                !isLocal ? (
                  <div className="mt-5 space-y-3 rounded-2xl border border-amber-600/30 bg-amber-50/90 p-4 text-sm text-ink-soft">
                    <p className="flex items-center gap-2 font-semibold text-amber-800">
                      <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      Harus dibuka dari jaringan lokal (LAN)
                    </p>
                    <p>
                      Demi keamanan, pembuatan kata sandi admin pertama kali hanya diizinkan dari jaringan lokal rumah
                      (misalnya <code className="rounded bg-track px-1.5 py-0.5 font-mono text-xs text-ink">http://localhost:3000/setup</code>{" "}
                      atau alamat IP LAN server Anda).
                    </p>
                    <button
                      type="button"
                      onClick={() => void checkStatus()}
                      className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700"
                    >
                      <RefreshCw className="size-4" aria-hidden />
                      Periksa Ulang
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleBootstrapSubmit} className="mt-5 space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-new-password" className="block text-xs font-semibold text-ink-soft">
                        Kata sandi admin baru (min. 8 karakter)
                      </label>
                      <div className="relative">
                        <input
                          id="setup-new-password"
                          type={showUnlockPassword ? "text" : "password"}
                          autoComplete="new-password"
                          minLength={8}
                          required
                          value={unlockPassword}
                          onChange={(e) => setUnlockPassword(e.target.value)}
                          placeholder="Minimal 8 karakter"
                          className={`${inputCls} pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowUnlockPassword((s) => !s)}
                          aria-label={showUnlockPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                          className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                        >
                          {showUnlockPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="setup-confirm-password" className="block text-xs font-semibold text-ink-soft">
                        Konfirmasi kata sandi
                      </label>
                      <input
                        id="setup-confirm-password"
                        type={showUnlockPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        required
                        value={confirmBootstrapPassword}
                        onChange={(e) => setConfirmBootstrapPassword(e.target.value)}
                        placeholder="Ulangi kata sandi baru"
                        className={inputCls}
                      />
                    </div>
                    <p className="text-xs text-ink-muted">
                      Disimpan aman sebagai hash scrypt di SQLite. Kunci enkripsi token dibuat otomatis di{" "}
                      <code className="rounded bg-track px-1 py-0.5 font-mono text-[11px] text-ink">data/.secret</code>.
                    </p>
                    {unlockError && (
                      <p role="alert" className="rounded-xl border border-red-600/25 bg-red-50/90 px-3.5 py-2.5 text-sm font-medium text-red-700">
                        {unlockError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={unlockBusy || !unlockPassword || !confirmBootstrapPassword}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                    >
                      {unlockBusy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                      {unlockBusy ? "Menyimpan..." : "Simpan Kata Sandi & Lanjut"}
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={handleUnlockSubmit} className="mt-5 space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="setup-unlock-password" className="block text-xs font-semibold text-ink-soft">
                      Kata sandi admin
                    </label>
                    <div className="relative">
                      <input
                        id="setup-unlock-password"
                        type={showUnlockPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={unlockPassword}
                        onChange={(e) => setUnlockPassword(e.target.value)}
                        placeholder="Masukkan kata sandi dashboard"
                        className={`${inputCls} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowUnlockPassword((s) => !s)}
                        aria-label={showUnlockPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                        className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                      >
                        {showUnlockPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                    </div>
                  </div>
                  {unlockError && (
                    <p role="alert" className="rounded-xl border border-red-600/25 bg-red-50/90 px-3.5 py-2.5 text-sm font-medium text-red-700">
                      {unlockError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={unlockBusy || !unlockPassword}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                  >
                    {unlockBusy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    {unlockBusy ? "Memeriksa..." : "Lanjut ke Setup"}
                  </button>
                </form>
              )}
            </div>
          </section>
        ) : settingsLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-ink-muted">
            <LoaderCircle className="size-6 animate-spin text-amber-700" aria-hidden />
            Memuat konfigurasi tersimpan...
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <nav aria-label="Langkah setup" className="grid grid-cols-3 gap-2 sm:gap-3">
              {steps.map((item) => {
                const Icon = item.icon;
                const active = step === item.id;
                const done = step > item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToStep(item.id)}
                    aria-current={active ? "step" : undefined}
                    className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2.5 text-center transition sm:flex-row sm:gap-2.5 sm:px-4 ${
                      active
                        ? "border-amber-600/50 bg-amber-100/90 text-amber-900"
                        : done
                          ? "border-emerald-600/30 bg-emerald-50/75 text-emerald-800 dark:bg-emerald-950/60"
                          : "border-stone-900/10 bg-chip-soft text-ink-muted hover:bg-track"
                    }`}
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/75 text-xs font-bold dark:bg-black/25">
                      {done ? <Check className="size-3.5" aria-hidden /> : <Icon className="size-3.5" aria-hidden />}
                    </span>
                    <span className="text-[11px] font-semibold leading-tight sm:text-sm">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {globalError && (
              <p role="alert" className="rounded-2xl border border-red-600/25 bg-red-50/90 px-4 py-3 text-sm font-medium text-red-700">
                {globalError}
              </p>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <section className="rounded-3xl border border-stone-900/10 bg-chip-soft p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                        <Server className="size-5 text-amber-700" aria-hidden />
                        Koneksi Home Assistant
                      </h2>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        Masukkan alamat LAN Home Assistant dan Long-Lived Access Token.
                      </p>
                    </div>
                    {legacyEnv && (
                      <button
                        type="button"
                        onClick={handleImportLegacyEnv}
                        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl border border-amber-600/40 bg-amber-50/90 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        Impor dari .env
                      </button>
                    )}
                  </div>

                  {legacyNote && (
                    <p className="rounded-2xl border border-amber-600/25 bg-amber-50/80 px-3.5 py-2.5 text-xs text-ink-soft">
                      {legacyNote}
                    </p>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-ha-url" className="block text-xs font-semibold text-ink-soft">
                        URL Home Assistant
                      </label>
                      <input
                        id="setup-ha-url"
                        type="url"
                        value={haUrl}
                        onChange={(e) => setHaUrl(e.target.value)}
                        placeholder="http://192.168.1.10:8123"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="setup-ha-token" className="block text-xs font-semibold text-ink-soft">
                        Long-Lived Access Token
                      </label>
                      <div className="relative">
                        <input
                          id="setup-ha-token"
                          type={showHaToken ? "text" : "password"}
                          value={haToken}
                          onChange={(e) => setHaToken(e.target.value)}
                          placeholder={
                            hasStoredHaToken
                              ? `Tersimpan (${haTokenHint ?? "****"}). Kosongkan jika tetap.`
                              : "eyJhbGciOi..."
                          }
                          className={`${inputCls} pr-12 font-mono text-xs`}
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

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleTestHa()}
                      disabled={haTesting}
                      className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                    >
                      {haTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                      {haTesting ? "Menguji..." : "Tes Koneksi"}
                    </button>

                    {haTestResult && (
                      <div
                        role={haTestResult.ok ? "status" : "alert"}
                        className={`rounded-2xl px-4 py-2 text-sm ${
                          haTestResult.ok
                            ? "border border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
                            : "border border-red-600/25 bg-red-50/90 text-red-700"
                        }`}
                      >
                        {haTestResult.ok
                          ? `Terhubung ke HA ${haTestResult.version ?? ""} · ${haTestResult.entityCount ?? 0} entity · ${haTestResult.latencyMs ?? 0} ms`
                          : haTestResult.error ?? "Koneksi gagal."}
                      </div>
                    )}
                  </div>
                </section>

                <section className="rounded-3xl border border-stone-900/10 bg-chip-soft">
                  <button
                    type="button"
                    onClick={() => setFrigateOpen((o) => !o)}
                    aria-expanded={frigateOpen}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left"
                  >
                    <div>
                      <span className="block text-sm font-semibold text-ink">
                        Integrasi Frigate Direct API (Opsional)
                      </span>
                      <span className="block text-xs text-ink-muted">
                        Aktifkan bila ingin stream MJPEG langsung dan riwayat klip deteksi objek.
                      </span>
                    </div>
                    <ChevronDown
                      className={`size-5 shrink-0 text-ink-muted transition-transform ${frigateOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {frigateOpen && (
                    <div className="space-y-4 border-t border-stone-900/10 px-5 pb-5 pt-4">
                      <label className="inline-flex h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
                        <input
                          type="checkbox"
                          checked={frigate.enabled}
                          onChange={(e) => setFrigate((prev) => ({ ...prev, enabled: e.target.checked }))}
                          className="size-4 accent-amber-600"
                        />
                        Aktifkan integrasi Frigate langsung
                      </label>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="setup-frigate-url" className="block text-xs font-semibold text-ink-soft">
                            URL Frigate
                          </label>
                          <input
                            id="setup-frigate-url"
                            type="url"
                            value={frigate.url}
                            onChange={(e) => setFrigate((prev) => ({ ...prev, url: e.target.value }))}
                            placeholder="http://192.168.1.20:5000"
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="setup-frigate-mode" className="block text-xs font-semibold text-ink-soft">
                            Mode stream default
                          </label>
                          <select
                            id="setup-frigate-mode"
                            value={frigate.defaultMode}
                            onChange={(e) =>
                              setFrigate((prev) => ({
                                ...prev,
                                defaultMode: e.target.value as CameraStreamMode,
                              }))
                            }
                            className={inputCls}
                          >
                            <option value="snapshot">Snapshot (refresh berkala)</option>
                            <option value="mjpeg">Live MJPEG</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="setup-frigate-user" className="block text-xs font-semibold text-ink-soft">
                            Username (opsional)
                          </label>
                          <input
                            id="setup-frigate-user"
                            type="text"
                            value={frigate.username ?? ""}
                            onChange={(e) => setFrigate((prev) => ({ ...prev, username: e.target.value }))}
                            placeholder="admin"
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="setup-frigate-pass" className="block text-xs font-semibold text-ink-soft">
                            Password (opsional)
                          </label>
                          <input
                            id="setup-frigate-pass"
                            type="password"
                            value={frigatePassword}
                            onChange={(e) => setFrigatePassword(e.target.value)}
                            placeholder={hasFrigatePassword ? "Tersimpan. Kosongkan jika tetap." : "Opsional"}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="setup-frigate-token" className="block text-xs font-semibold text-ink-soft">
                          Bearer Token Frigate (opsional)
                        </label>
                        <input
                          id="setup-frigate-token"
                          type="password"
                          value={frigateToken}
                          onChange={(e) => setFrigateToken(e.target.value)}
                          placeholder={hasFrigateToken ? "Tersimpan. Kosongkan jika tetap." : "Opsional"}
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleTestFrigate()}
                          disabled={frigateTesting}
                          className="inline-flex h-11 items-center gap-2 rounded-2xl border border-amber-600/40 bg-amber-50/90 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                        >
                          {frigateTesting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                          {frigateTesting ? "Menguji..." : "Tes Frigate"}
                        </button>
                        {frigateTestResult && (
                          <div
                            role={frigateTestResult.ok ? "status" : "alert"}
                            className={`rounded-2xl px-4 py-2 text-sm ${
                              frigateTestResult.ok
                                ? "border border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
                                : "border border-red-600/25 bg-red-50/90 text-red-700"
                            }`}
                          >
                            {frigateTestResult.ok
                              ? `Frigate ${frigateTestResult.version ?? ""} · ${frigateTestResult.cameras.length} kamera terdeteksi · ${frigateTestResult.latencyMs ?? 0} ms`
                              : frigateTestResult.error ?? "Gagal terhubung ke Frigate."}
                          </div>
                        )}
                      </div>

                      {frigateCameras.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-ink-muted">Kamera Frigate:</span>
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
                    </div>
                  )}
                </section>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-900/10 bg-chip-soft px-4 py-3">
                  <div className="min-w-0 text-sm">
                    {discoverLoading ? (
                      <p className="flex items-center gap-2 text-ink-muted">
                        <LoaderCircle className="size-4 animate-spin text-amber-700" aria-hidden />
                        Menjalankan Auto-Discovery entity dari Home Assistant...
                      </p>
                    ) : discoverError ? (
                      <p className="text-red-700">
                        {discoverError} Anda tetap dapat mengetik entity_id manual.
                      </p>
                    ) : (
                      <p className="text-ink-soft">
                        Auto-Discovery menemukan <strong className="text-ink">{discovered.length}</strong> entity.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void runDiscovery()}
                    disabled={discoverLoading}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-4 text-sm font-semibold text-ink transition hover:bg-track disabled:opacity-60"
                  >
                    <RefreshCw className={`size-4 ${discoverLoading ? "animate-spin" : ""}`} aria-hidden />
                    Muat Ulang
                  </button>
                </div>

                <div className="space-y-6">
                  <DeviceListEditor
                    kind="light"
                    title="Lampu"
                    description="Daftar lampu yang tampil di kartu Lampu dan halaman /perangkat."
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    frigateCameras={frigateCameras}
                    addLabel="Tambah Lampu"
                  />
                  <DeviceListEditor
                    kind="ac"
                    title="AC / Iklim"
                    description="Mendukung satu atau beberapa unit AC."
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah AC"
                  />
                  <DeviceListEditor
                    kind="purifier"
                    title="Air Purifier (Opsional)"
                    description="Pilih entity fan purifier. Sensor udara, filter, timer, UV, dan kunci anak dicari otomatis."
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah Purifier"
                  />
                  <DeviceListEditor
                    kind="camera"
                    title="Kamera CCTV"
                    description="Petakan kamera HA dengan nama kamera Frigate jika diaktifkan."
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    frigateCameras={frigateCameras}
                    addLabel="Tambah Kamera"
                  />
                  <DeviceListEditor
                    kind="switch"
                    title="Switch Custom (Opsional)"
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah Switch"
                  />
                  <DeviceListEditor
                    kind="script"
                    title="Script / Skenario Custom (Opsional)"
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah Script"
                  />
                  <DeviceListEditor
                    kind="sensor"
                    title="Sensor Custom (Opsional)"
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah Sensor"
                  />
                  <DeviceListEditor
                    kind="network"
                    title="Perangkat Jaringan / Ping (Opsional)"
                    devices={devices}
                    onChange={setDevices}
                    entities={discovered}
                    entitiesLoading={discoverLoading}
                    entitiesError={discoverError}
                    addLabel="Tambah Jaringan"
                  />
                </div>

                <section className="space-y-4 rounded-3xl border border-stone-900/10 bg-chip-soft p-5">
                  <div>
                    <h3 className="text-base font-semibold text-ink">Slot Entity Kartu Utama</h3>
                    <p className="text-xs text-ink-muted">
                      Opsional. Isi sesuai sensor yang tersedia di Home Assistant Anda.
                    </p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {SLOT_DEFINITIONS.map((def) => {
                      const current = slots[def.key];
                      return (
                        <div key={def.key} className="space-y-2">
                          <EntityPicker
                            id={`setup-slot-${def.key}`}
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
                              onChange={(e) => updateSlotLabel("humidity", e.target.value)}
                              placeholder="Label, mis. RH · Kamar Utama"
                              className={inputCls}
                            />
                          )}
                          {def.key === "person" && current?.entityId && (
                            <input
                              type="text"
                              value={typeof current.meta?.area === "string" ? current.meta.area : ""}
                              onChange={(e) => updateSlotArea("person", e.target.value)}
                              placeholder="Area deteksi, mis. Carport"
                              className={inputCls}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <section className="space-y-4 rounded-3xl border border-stone-900/10 bg-chip-soft p-5">
                  <h2 className="text-base font-semibold text-ink">Identitas Rumah</h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-app-name" className="block text-xs font-semibold text-ink-soft">
                        Nama rumah / dashboard
                      </label>
                      <input
                        id="setup-app-name"
                        type="text"
                        value={branding.appName}
                        onChange={(e) => setBranding((prev) => ({ ...prev, appName: e.target.value }))}
                        placeholder="Le Rêve"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="setup-app-sub" className="block text-xs font-semibold text-ink-soft">
                        Subjudul (opsional)
                      </label>
                      <input
                        id="setup-app-sub"
                        type="text"
                        value={branding.subtitle ?? ""}
                        onChange={(e) => setBranding((prev) => ({ ...prev, subtitle: e.target.value }))}
                        placeholder="Smart Home Dashboard"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </section>

                <section className="space-y-4 rounded-3xl border border-stone-900/10 bg-chip-soft p-5">
                  <h2 className="text-base font-semibold text-ink">Lokasi Cuaca & Jadwal Sholat</h2>

                  <div className="space-y-2">
                    <label htmlFor="setup-bmkg" className="block text-xs font-semibold text-ink-soft">
                      Kode wilayah BMKG (adm4)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="setup-bmkg"
                        type="text"
                        value={location.bmkgAdm4}
                        onChange={(e) => setLocation((prev) => ({ ...prev, bmkgAdm4: e.target.value }))}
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
                          ? `Ditemukan: ${[bmkgResult.desa, bmkgResult.kecamatan, bmkgResult.kotkab, bmkgResult.provinsi]
                              .filter(Boolean)
                              .join(", ")}`
                          : bmkgResult.error}
                      </p>
                    )}
                    {location.bmkgLabel && !bmkgResult && (
                      <p className="text-xs text-ink-muted">Wilayah tersimpan: {location.bmkgLabel}</p>
                    )}
                  </div>

                  <div className="space-y-2 border-t border-stone-900/10 pt-4">
                    <label htmlFor="setup-prayer-search" className="block text-xs font-semibold text-ink-soft">
                      Kota Jadwal Sholat (Kemenag / MyQuran)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="setup-prayer-search"
                        type="text"
                        value={prayerQuery}
                        onChange={(e) => setPrayerQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSearchPrayer();
                          }
                        }}
                        placeholder="Cari kota, contoh: Bekasi"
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
                      Kota terpilih:{" "}
                      <span className="font-semibold text-ink">
                        {location.prayerCityLabel || location.prayerCityId} ({location.prayerCityId})
                      </span>
                    </p>
                    {prayerError && <p className="text-xs text-red-700">{prayerError}</p>}
                    {prayerResults.length > 0 && (
                      <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl border border-stone-900/10 bg-chip p-2">
                        {prayerResults.map((city) => {
                          const selected = city.id === location.prayerCityId;
                          return (
                            <li key={city.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setLocation((prev) => ({
                                    ...prev,
                                    prayerCityId: city.id,
                                    prayerCityLabel: city.lokasi,
                                  }));
                                  setPrayerResults([]);
                                }}
                                className={`flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm transition ${
                                  selected ? "bg-amber-100 text-amber-900 font-semibold" : "text-ink hover:bg-track"
                                }`}
                              >
                                <span className="truncate">{city.lokasi}</span>
                                <span className="ml-2 font-mono text-xs text-ink-muted">{city.id}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  <div className="grid gap-4 border-t border-stone-900/10 pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-rain-area" className="block text-xs font-semibold text-ink-soft">
                        Label area peringatan hujan
                      </label>
                      <input
                        id="setup-rain-area"
                        type="text"
                        value={location.rainAlertArea}
                        onChange={(e) => setLocation((prev) => ({ ...prev, rainAlertArea: e.target.value }))}
                        placeholder="Area luar"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="setup-timezone" className="block text-xs font-semibold text-ink-soft">
                        Zona waktu
                      </label>
                      <select
                        id="setup-timezone"
                        value={location.timezone}
                        onChange={(e) => setLocation((prev) => ({ ...prev, timezone: e.target.value }))}
                        className={inputCls}
                      >
                        <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                        <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                        <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                      </select>
                    </div>
                  </div>
                </section>

                <section className="space-y-4 rounded-3xl border border-stone-900/10 bg-chip-soft p-5">
                  <h2 className="text-base font-semibold text-ink">Kapasitas & Tarif Listrik</h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-va" className="block text-xs font-semibold text-ink-soft">
                        Daya terpasang (VA)
                      </label>
                      <input
                        id="setup-va"
                        type="number"
                        min={1}
                        step={1}
                        value={energy.capacityVa}
                        onChange={(e) =>
                          setEnergy((prev) => ({ ...prev, capacityVa: Number(e.target.value) || 0 }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="setup-tariff" className="block text-xs font-semibold text-ink-soft">
                        Tarif listrik (Rp / kWh)
                      </label>
                      <input
                        id="setup-tariff"
                        type="number"
                        min={1}
                        step={0.1}
                        value={energy.tariffPerKwh}
                        onChange={(e) =>
                          setEnergy((prev) => ({ ...prev, tariffPerKwh: Number(e.target.value) || 0 }))
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                </section>

                <section className="space-y-3 rounded-3xl border border-stone-900/10 bg-chip-soft p-5">
                  <h2 className="text-base font-semibold text-ink">Modul yang Ditampilkan</h2>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {MODULE_LABELS.map((item) => (
                      <label
                        key={item.key}
                        className="flex min-h-[56px] cursor-pointer items-start gap-3 rounded-2xl border border-stone-900/10 bg-chip p-3 transition hover:bg-track"
                      >
                        <input
                          type="checkbox"
                          checked={modules[item.key]}
                          onChange={(e) =>
                            setModules((prev) => ({ ...prev, [item.key]: e.target.checked }))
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

            <footer className="flex flex-col-reverse gap-2 border-t border-stone-900/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => goToStep((step > 1 ? step - 1 : 1) as StepId)}
                disabled={step === 1 || saving}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-stone-900/15 bg-chip px-5 text-sm font-semibold text-ink-soft transition hover:bg-track disabled:opacity-40"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Kembali
              </button>

              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => goToStep((step < 3 ? step + 1 : 3) as StepId)}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-amber-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700"
                >
                  Lanjut
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleFinish()}
                  disabled={saving}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-amber-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                >
                  {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                  {saving ? "Menyimpan..." : "Simpan & Mulai Dashboard"}
                </button>
              )}
            </footer>
          </div>
        )}
      </div>
    </main>
  );
}
