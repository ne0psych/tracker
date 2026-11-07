/**
 * Theme engine — Watermelon-style: data-theme ∈ auto/light/dark/oled,
 * data-accent ∈ 7 keys, applied to <html> instantly. Persisted in
 * localStorage for flash-free boot.
 */

import { create } from "zustand";

export type ThemeMode = "auto" | "light" | "dark" | "oled";
export type AccentKey = "slate" | "green" | "blue" | "purple" | "amber" | "pink" | "orange";

export const ACCENTS: { key: AccentKey; label: string; swatch: string }[] = [
  { key: "green", label: "Watermelon", swatch: "#80cd00" },
  { key: "blue", label: "Blue", swatch: "#3b82f6" },
  { key: "purple", label: "Purple", swatch: "#8b5cf6" },
  { key: "amber", label: "Amber", swatch: "#f59e0b" },
  { key: "pink", label: "Pink", swatch: "#ec4899" },
  { key: "orange", label: "Orange", swatch: "#f97316" },
  { key: "slate", label: "Slate", swatch: "#94a3b8" },
];

interface ThemeState {
  themeMode: ThemeMode;
  accentKey: AccentKey;
  setThemeMode: (m: ThemeMode) => void;
  setAccent: (a: AccentKey) => void;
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

function resolvedTheme(mode: ThemeMode): "light" | "dark" | "oled" {
  if (mode !== "auto") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(mode: ThemeMode, accent: AccentKey): void {
  const html = document.documentElement;
  html.dataset.theme = mode;
  html.dataset.accent = accent;
  const theme = resolvedTheme(mode);
  const bg = theme === "light" ? "#ffffff" : theme === "oled" ? "#000000" : "#0a0a0a";
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = bg;
  }
}

export const useTheme = create<ThemeState>((set, get) => ({
  themeMode: load("ne0.themeMode", "auto"),
  accentKey: load("ne0.accentKey", "green"),
  setThemeMode: (m) => {
    save("ne0.themeMode", m);
    set({ themeMode: m });
    apply(m, get().accentKey);
  },
  setAccent: (a) => {
    save("ne0.accentKey", a);
    set({ accentKey: a });
    apply(get().themeMode, a);
  },
}));

export function initTheme(): void {
  const { themeMode, accentKey } = useTheme.getState();
  apply(themeMode, accentKey);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (useTheme.getState().themeMode === "auto") {
      apply("auto", useTheme.getState().accentKey);
    }
  });
}

export { resolvedTheme };
