/**
 * Theme engine (§3.3): data-theme ∈ auto/light/dark/oled, data-accent ∈ 7 keys,
 * data-density ∈ comfortable/compact — applied to <html> instantly (no reload).
 * Persisted in localStorage for flash-free boot; mirrored into Dexie settings
 * in Phase 1 when the settings screen lands.
 */

import { create } from "zustand";

export type ThemeMode = "auto" | "light" | "dark" | "oled";
export type AccentKey = "slate" | "green" | "blue" | "purple" | "amber" | "pink" | "orange";
export type Density = "comfortable" | "compact";

export const ACCENTS: AccentKey[] = ["slate", "green", "blue", "purple", "amber", "pink", "orange"];

interface ThemeState {
  themeMode: ThemeMode;
  accentKey: AccentKey;
  density: Density;
  setThemeMode: (m: ThemeMode) => void;
  setAccent: (a: AccentKey) => void;
  setDensity: (d: Density) => void;
}

function load<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode — non-fatal */
  }
}

function apply(mode: ThemeMode, accent: AccentKey, density: Density): void {
  const html = document.documentElement;
  html.dataset.theme = mode;
  html.dataset.accent = accent;
  html.dataset.density = density;
  // Fixed theme/accent override the meta theme-colors (web D7).
  const isDark = mode === "dark" || mode === "oled" || (mode === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const bg = isDark ? (mode === "oled" ? "#000000" : "#0E0F12") : "#F6F5F2";
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = bg;
  }
}

export const useTheme = create<ThemeState>((set, get) => ({
  themeMode: load("ne0.themeMode", "auto"),
  accentKey: load("ne0.accentKey", "green"),
  density: load("ne0.density", "comfortable"),
  setThemeMode: (m) => {
    save("ne0.themeMode", m);
    set({ themeMode: m });
    apply(m, get().accentKey, get().density);
  },
  setAccent: (a) => {
    save("ne0.accentKey", a);
    set({ accentKey: a });
    apply(get().themeMode, a, get().density);
  },
  setDensity: (d) => {
    save("ne0.density", d);
    set({ density: d });
    apply(get().themeMode, get().accentKey, d);
  },
}));

/** Boot-time apply before first paint of app content. */
export function initTheme(): void {
  const { themeMode, accentKey, density } = useTheme.getState();
  apply(themeMode, accentKey, density);
  if (themeMode === "auto") {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      apply("auto", useTheme.getState().accentKey, useTheme.getState().density);
    });
  }
}
