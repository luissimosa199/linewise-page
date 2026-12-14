"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

export type Language = "en" | "es";
export type Theme = "light" | "dark";
export type MessageKey = keyof typeof en.shell;
export const dictionary = { en, es } satisfies Record<Language, typeof en & typeof es>;
export const messages = { en: en.shell, es: es.shell };

export function useMessages<K extends keyof typeof en>(group: K) {
  return dictionary[useI18n().lang][group];
}

interface Preferences {
  account: string;
  lang: Language;
  locale: string;
  theme: Theme;
  setLang: (value: Language) => void;
  setTheme: (value: Theme) => void;
  setLocale: (value: string) => void;
  t: (key: MessageKey) => string;
}
const Context = createContext<Preferences | null>(null);

export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing I18nProvider");
  return value;
}

const memory = new Map<string, string>();
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener("linewise:preferences", refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("linewise:preferences", refresh);
  };
}
function preference(key: string) {
  try { return memory.get(key) ?? localStorage.getItem("linewise." + key); }
  catch { return null; }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem("linewise." + key, value);
    memory.delete(key);
  } catch { memory.set(key, value); }
  window.dispatchEvent(new Event("linewise:preferences"));
}
function region() {
  const saved = preference("locale");
  try {
    if (saved && Intl.NumberFormat.supportedLocalesOf(saved).length) return saved;
  } catch { /* Invalid region */ }
  return "es-AR";
}

export function I18nProvider({ children, account }: { children: React.ReactNode; account: string }) {
  const lang = useSyncExternalStore<Language>(subscribe, () => preference("lang") === "es" ? "es" : "en", () => "en");
  const locale = useSyncExternalStore(subscribe, region, () => "es-AR");
  const theme = useSyncExternalStore<Theme>(subscribe, () => preference("theme") === "dark" ? "dark" : "light", () => "light");
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [lang, theme]);

  return <Context.Provider value={{
    account, lang, locale, theme,
    setLang(value) { remember("lang", value); },
    setTheme(value) { remember("theme", value); },
    setLocale(value) { remember("locale", value); },
    t: key => messages[lang][key],
  }}>{children}</Context.Provider>;
}

export function LanguageThemeControls() {
  const { lang, setLang, theme, setTheme, t } = useI18n();
  const mode = theme === "light" ? "dark" : "light";
  return <div className="flex items-center gap-1">
    <div className="flex rounded-lg border bg-muted p-0.5">
      {(["en", "es"] as const).map(value =>
        <button key={value} type="button" lang={value} aria-pressed={lang === value}
          onClick={() => setLang(value)}
          className={"rounded-md px-2 py-1.5 text-xs font-semibold " + (lang === value
            ? "bg-card text-link shadow-sm" : "text-muted-foreground")}>{value.toUpperCase()}</button>)}
    </div>
    <button type="button" title={t(mode)} aria-label={t(mode)} className="rounded-lg p-2 hover:bg-muted"
      onClick={() => setTheme(mode)}>{mode === "dark" ? <Moon size={17}/> : <Sun size={17}/>}</button>
  </div>;
}
