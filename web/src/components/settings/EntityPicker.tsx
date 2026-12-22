"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, LoaderCircle, Search, X } from "lucide-react";
import type { DiscoveredEntity } from "@/lib/config-schema";

export interface EntityPickerProps {
  entities: DiscoveredEntity[];
  domainFilter?: string | string[];
  value: string;
  onChange: (entityId: string, selected?: DiscoveredEntity) => void;
  loading?: boolean;
  error?: string | null;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
  id?: string;
}

export function EntityPicker({
  entities,
  domainFilter,
  value,
  onChange,
  loading = false,
  error = null,
  label,
  placeholder = "Cari nama atau ketik entity_id",
  disabled = false,
  allowEmpty = true,
  id,
}: EntityPickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allowedDomains = useMemo(() => {
    if (!domainFilter) return null;
    const list = Array.isArray(domainFilter) ? domainFilter : [domainFilter];
    return new Set(list.map((d) => d.trim().toLowerCase()).filter(Boolean));
  }, [domainFilter]);

  const domainEntities = useMemo(() => {
    if (!allowedDomains || allowedDomains.size === 0) return entities;
    return entities.filter((item) => allowedDomains.has(item.domain.toLowerCase()));
  }, [entities, allowedDomains]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? domainEntities.filter(
          (item) =>
            item.friendly_name.toLowerCase().includes(q) ||
            item.entity_id.toLowerCase().includes(q) ||
            item.state.toLowerCase().includes(q)
        )
      : domainEntities;
    return base.slice(0, 60);
  }, [domainEntities, query]);

  const selectedEntity = useMemo(
    () => entities.find((item) => item.entity_id === value),
    [entities, value]
  );

  const trimmedQuery = query.trim();
  const canUseManual =
    trimmedQuery.length > 0 &&
    !filtered.some((item) => item.entity_id.toLowerCase() === trimmedQuery.toLowerCase());

  const totalOptions = filtered.length + (canUseManual ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function selectEntity(item: DiscoveredEntity) {
    onChange(item.entity_id, item);
    setOpen(false);
    setQuery("");
  }

  function applyManual(raw: string) {
    const clean = raw.trim().toLowerCase();
    if (!clean) return;
    const match = entities.find((item) => item.entity_id.toLowerCase() === clean);
    onChange(clean, match);
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (totalOptions > 0) {
        setActiveIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(0, totalOptions - 1));
      } else if (totalOptions > 0) {
        setActiveIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
    } else if (e.key === "Enter") {
      if (!open) return;
      e.preventDefault();
      if (activeIndex < filtered.length && filtered[activeIndex]) {
        selectEntity(filtered[activeIndex]);
      } else if (canUseManual) {
        applyManual(trimmedQuery);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setQuery("");
      }
    }
  }

  const displayValue = open ? query : value;

  return (
    <div ref={rootRef} className="relative min-w-0">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold text-ink-soft">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
          aria-hidden
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && totalOptions > 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          disabled={disabled}
          value={displayValue}
          placeholder={selectedEntity ? `${selectedEntity.friendly_name} (${value})` : placeholder}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            setQuery(value);
            setActiveIndex(0);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setOpen(true);
            setActiveIndex(0);
            onChange(next.trim());
          }}
          onKeyDown={handleKeyDown}
          className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip pl-10 pr-20 font-mono text-[13px] text-ink outline-none transition placeholder:font-sans placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30 disabled:opacity-60"
        />
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
          {allowEmpty && value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Hapus pilihan entity"
              className="grid size-9 place-items-center rounded-xl text-ink-muted transition hover:bg-track hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (open) {
                setOpen(false);
                setQuery("");
              } else {
                setOpen(true);
                setQuery(value);
                setActiveIndex(0);
                inputRef.current?.focus();
              }
            }}
            aria-label={open ? "Tutup daftar entity" : "Buka daftar entity"}
            className="grid size-9 place-items-center rounded-xl text-ink-muted transition hover:bg-track hover:text-ink disabled:opacity-50"
          >
            {loading ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            )}
          </button>
        </div>
      </div>

      {selectedEntity && !open && (
        <p className="mt-1 truncate text-xs text-ink-muted">
          {selectedEntity.friendly_name} · status:{" "}
          <span className="font-medium text-ink-soft">{selectedEntity.state}</span>
        </p>
      )}

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          className="menu-panel absolute left-0 right-0 z-40 mt-1.5 max-h-64 overflow-y-auto rounded-2xl p-1.5"
        >
          {loading && (
            <li className="flex items-center gap-2 px-3 py-3 text-sm text-ink-muted">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              Memuat daftar entity dari Home Assistant...
            </li>
          )}

          {!loading && error && (
            <li className="rounded-xl bg-red-50/90 px-3 py-2.5 text-xs text-red-700">
              {error} Anda tetap bisa mengetik entity_id secara manual.
            </li>
          )}

          {!loading && filtered.length === 0 && !canUseManual && (
            <li className="px-3 py-3 text-sm text-ink-muted">
              {domainEntities.length === 0
                ? "Belum ada hasil discovery. Ketik entity_id manual atau jalankan Auto-Discovery."
                : "Tidak ada entity yang cocok dengan pencarian."}
            </li>
          )}

          {!loading &&
            filtered.map((item, index) => {
              const isSelected = item.entity_id === value;
              const isActive = index === activeIndex;
              return (
                <li
                  key={item.entity_id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectEntity(item);
                  }}
                  className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition ${
                    isActive ? "bg-amber-100/90" : "hover:bg-track"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{item.friendly_name}</p>
                    <p className="truncate font-mono text-[11px] text-ink-muted">{item.entity_id}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="max-w-20 truncate rounded-lg bg-track px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                      {item.state}
                    </span>
                    {isSelected && <Check className="size-4 text-amber-700" aria-hidden />}
                  </div>
                </li>
              );
            })}

          {!loading && canUseManual && (
            <li
              id={`${listboxId}-opt-${filtered.length}`}
              role="option"
              aria-selected={false}
              onMouseEnter={() => setActiveIndex(filtered.length)}
              onMouseDown={(e) => {
                e.preventDefault();
                applyManual(trimmedQuery);
              }}
              className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border-t border-stone-900/10 px-3 py-2 text-sm ${
                activeIndex === filtered.length ? "bg-amber-100/90" : "hover:bg-track"
              }`}
            >
              <span className="min-w-0 truncate text-ink">
                Gunakan manual: <code className="font-mono text-xs font-semibold">{trimmedQuery.toLowerCase()}</code>
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
