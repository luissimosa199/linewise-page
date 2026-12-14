"use client";

import { useCallback, useMemo, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import { useI18n } from "@/lib/i18n";
import type { LineWiseDocument } from "@/types/linewise";

// TODO(linewise-api): replace browser storage with workspace settings and revision endpoints.
const change = "linewise:change";
const memory = new Map<string, string>();
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(change, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(change, refresh);
  };
}
function read(key: string) {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function parse<T>(value: string | null, fallback: T): T {
  try {
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}
export function useLocal<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { account } = useI18n();
  const key = "linewise:v1:" + account + ":" + name;
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const data = useMemo(() => parse(raw, initial), [raw, initial]);
  const set = useCallback(
    (update: SetStateAction<T>) => {
      const next =
        typeof update === "function" ? (update as (current: T) => T)(parse(read(key), initial)) : update;
      const serialized = JSON.stringify(next);
      try {
        localStorage.setItem(key, serialized);
        memory.delete(key);
      } catch {
        memory.set(key, serialized);
      }
      window.dispatchEvent(new Event(change));
    },
    [key, initial],
  );
  return [data, set];
}

export interface VendorRule {
  vendor: string;
  category: string;
  autoApprove: boolean;
  retroactive: boolean;
}
const rules: VendorRule[] = [];
const corrections: Record<string, LineWiseDocument> = {};
export const useRules = () => useLocal("rules", rules);
export const useCorrections = () => useLocal("corrections", corrections);

export interface Destinations {
  sheets: boolean;
  drive: boolean;
  s3: boolean;
  qbo: boolean;
  netsuite: boolean;
  webhook: boolean;
}
const destinations: Destinations = {
  sheets: false,
  drive: false,
  s3: false,
  qbo: false,
  netsuite: false,
  webhook: false,
};
export const useDestinations = () => useLocal("destinations", destinations);
