"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "rumahku-theme";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const isDark = () => document.documentElement.classList.contains("dark");

/** Ganti tema terang/gelap; pilihan disimpan di browser ini. */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const next = !isDark();
    const root = document.documentElement;
    // Matikan transisi sebentar: tanpa ini warna tombol bisa tertahan di warna tema lama.
    root.classList.add("theme-switching");
    root.classList.toggle("dark", next);
    void root.offsetHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Penyimpanan diblokir (mode privat): tema tetap berganti untuk sesi ini.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? "Ganti ke tema terang" : "Ganti ke tema gelap"}
      title={dark ? "Tema terang" : "Tema gelap"}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-stone-900/10 bg-chip text-ink shadow-xs transition hover:bg-white active:scale-95 lg:size-12"
    >
      {dark ? <Sun className="size-[18px] lg:size-5" aria-hidden /> : <Moon className="size-[18px] lg:size-5" aria-hidden />}
    </button>
  );
}

/** Dijalankan sebelum halaman tampil supaya tidak berkedip terang saat tema gelap tersimpan. */
export const themeInitScript = `try{var t=localStorage.getItem("${STORAGE_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
