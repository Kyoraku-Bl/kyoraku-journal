import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState } from './types';
import { seedState } from './seed';

const KEY = 'edgejournal.v1';

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && Array.isArray(parsed.trades) && parsed.settings) return parsed;
    }
  } catch { /* corrupted storage -> reseed */ }
  return seedState();
}

interface Store {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  patch: (fn: (s: AppState) => AppState) => void;
  resetDemo: () => void;
  exportJson: () => string;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(() => load());
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Quota hit (usually too many pasted screenshots) — warn the shell so the user knows.
      try { window.dispatchEvent(new CustomEvent('kj-storage-error')); } catch { /* noop */ }
    }
  }, [state]);

  // Initial persist so a refresh keeps the same seed ids.
  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = useCallback((fn: (s: AppState) => AppState) => setState((s) => fn(s)), []);
  const resetDemo = useCallback(() => {
    const fresh = seedState();
    localStorage.setItem(KEY, JSON.stringify(fresh));
    setState(fresh);
  }, []);
  const exportJson = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const value = useMemo<Store>(() => ({ state, setState, patch, resetDemo, exportJson }), [state, patch, resetDemo, exportJson]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore outside provider');
  return ctx;
}

// ---------- formatting ----------
export const money = (v: number, currency = 'USD', hidden = false) =>
  hidden ? '••••••' : new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: v >= 10000 ? 0 : 2 }).format(v);
export const moneySigned = (v: number, currency = 'USD', hidden = false) =>
  hidden ? '••••••' : `${v > 0 ? '+' : ''}${money(v, currency)}`;
export const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;
export const numFmt = (v: number, d = 2) => new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: d >= 2 ? d : 0 }).format(v);
export const int = (v: number) => new Intl.NumberFormat('en-US').format(Math.round(v));
export const dateFmt = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso));
export const timeFmt = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const ymdOf = (iso: string) => iso.slice(0, 10);
export function download(filename: string, content: string, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
export const toCsv = (rows: Record<string, unknown>[]): string => {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
};
