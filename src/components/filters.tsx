import React, { createContext, useContext, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { ModernSelect } from './ui';
import type { Trade } from '../lib/types';

export interface FilterState {
  accountId: string; // 'all' or id
  asset: string;
  strategyId: string;
  symbol: string;
  direction: string;
  session: string; // 'all' or recorded SessionName / 'Unknown'
  range: '7D' | '30D' | '90D' | 'YTD' | 'ALL' | 'custom';
  from: string;
  to: string;
}

export const defaultFilters = (): FilterState => {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 89 * 86400000).toISOString().slice(0, 10);
  return { accountId: 'all', asset: 'all', strategyId: 'all', symbol: '', direction: 'all', session: 'all', range: '90D', from, to };
};

const Ctx = createContext<{ f: FilterState; setF: (p: Partial<FilterState>) => void; saved: { name: string; f: FilterState }[]; saveView: (name: string) => void; deleteView: (name: string) => void } | null>(null);

export function FilterProvider({ children }: { children: React.ReactNode }) {
  const [f, setRaw] = useState<FilterState>(defaultFilters);
  const [saved, setSaved] = useState<{ name: string; f: FilterState }[]>(() => {
    try { return JSON.parse(localStorage.getItem('edgejournal.filters') ?? '[]'); } catch { return []; }
  });
  const setF = (p: Partial<FilterState>) => setRaw((prev) => {
    const next = { ...prev, ...p };
    if (p.range && p.range !== 'custom') {
      const now = new Date();
      next.to = now.toISOString().slice(0, 10);
      const days = p.range === '7D' ? 7 : p.range === '30D' ? 30 : p.range === '90D' ? 90 : p.range === 'YTD' ? Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 86400000) + 1 : 3650;
      next.from = new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
    }
    return next;
  });
  const persist = (v: typeof saved) => { setSaved(v); try { localStorage.setItem('edgejournal.filters', JSON.stringify(v)); } catch { /* noop */ } };
  const saveView = (name: string) => persist([...saved.filter((s) => s.name !== name), { name, f }]);
  const deleteView = (name: string) => persist(saved.filter((s) => s.name !== name));
  const value = useMemo(() => ({ f, setF, saved, saveView, deleteView }), [f, saved]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFilters() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFilters outside provider');
  return ctx;
}

export function applyFilters(trades: Trade[], f: FilterState): Trade[] {
  return trades.filter((t) => {
    if (f.accountId !== 'all' && t.accountId !== f.accountId) return false;
    if (f.asset !== 'all' && t.assetClass !== f.asset) return false;
    if (f.strategyId !== 'all' && t.strategyId !== f.strategyId) return false;
    if (f.direction !== 'all' && t.direction !== f.direction) return false;
    if (f.session !== 'all' && (t.session ?? 'Unknown') !== f.session) return false;
    if (f.symbol && !t.symbol.toLowerCase().includes(f.symbol.toLowerCase())) return false;
    const day = t.exitTime.slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

export function FilterBar({ compact = false }: { compact?: boolean }) {
  const { state } = useStore();
  const { f, setF, saved, saveView, deleteView } = useFilters();
  const [viewName, setViewName] = useState('');
  return (
    <div className="card" style={{ padding: compact ? 12 : 14, marginBottom: 14 }}>
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="field grow">
          <label className="flabel" htmlFor="f-symbol">Search symbol</label>
          <input id="f-symbol" placeholder="e.g. NVDA, BTC, ES…" value={f.symbol} onChange={(e) => setF({ symbol: e.target.value })} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-acct">Account</label>
          <ModernSelect id="f-acct" ariaLabel="Account filter" value={f.accountId} onChange={(v) => setF({ accountId: v })}
            options={[{ value: 'all', label: 'All accounts' }, ...state.accounts.map((a) => ({ value: a.id, label: a.name }))]} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-asset">Market</label>
          <ModernSelect id="f-asset" ariaLabel="Market filter" value={f.asset} onChange={(v) => setF({ asset: v })}
            options={[{ value: 'all', label: 'All markets' }, ...['Stocks', 'Options', 'Futures', 'Forex', 'Crypto', 'Indices'].map((a) => ({ value: a, label: a }))]} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-strat">Strategy</label>
          <ModernSelect id="f-strat" ariaLabel="Strategy filter" value={f.strategyId} onChange={(v) => setF({ strategyId: v })}
            options={[{ value: 'all', label: 'All strategies' }, ...state.strategies.filter((s) => !s.archived).map((s) => ({ value: s.id, label: s.name }))]} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-dir">Direction</label>
          <ModernSelect id="f-dir" ariaLabel="Direction filter" value={f.direction} onChange={(v) => setF({ direction: v })}
            options={[{ value: 'all', label: 'Both' }, { value: 'Long', label: 'Long' }, { value: 'Short', label: 'Short' }]} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-session">Session</label>
          <ModernSelect id="f-session" ariaLabel="Trading session filter" value={f.session} onChange={(v) => setF({ session: v })}
            options={[{ value: 'all', label: 'All sessions' }, ...['Asia', 'London', 'New York', 'Pre-market', 'After hours', 'Unknown'].map((s) => ({ value: s, label: s }))]} />
        </div>
        <div className="field">
          <span className="flabel">Date range</span>
          <div className="seg" role="group" aria-label="Date range preset">
            {(['7D', '30D', '90D', 'YTD', 'ALL'] as const).map((r) => (
              <button key={r} className={f.range === r ? 'active' : ''} onClick={() => setF({ range: r })} aria-pressed={f.range === r}>{r}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-from">From</label>
          <input id="f-from" type="date" value={f.from} onChange={(e) => setF({ from: e.target.value, range: 'custom' })} />
        </div>
        <div className="field">
          <label className="flabel" htmlFor="f-to">To</label>
          <input id="f-to" type="date" value={f.to} onChange={(e) => setF({ to: e.target.value, range: 'custom' })} />
        </div>
      </div>
      <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
        <span className="tiny muted">Saved views:</span>
        {saved.map((s) => (
          <span key={s.name} className="tagchip">
            <button style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit', cursor: 'pointer' }} onClick={() => setF(s.f)}>{s.name}</button>
            <button aria-label={`Delete view ${s.name}`} style={{ background: 'none', border: 0, color: 'var(--red)', cursor: 'pointer', fontWeight: 800 }} onClick={() => deleteView(s.name)}>×</button>
          </span>
        ))}
        <input aria-label="Saved filter view name" placeholder="Name this view…" value={viewName} onChange={(e) => setViewName(e.target.value)} style={{ width: 160, padding: '5px 9px', fontSize: 12.5 }} />
        <button className="btn sm" disabled={!viewName.trim()} onClick={() => { saveView(viewName.trim()); setViewName(''); }}>Save view</button>
        <button className="btn sm ghost" onClick={() => setF(defaultFilters())}>Reset</button>
      </div>
    </div>
  );
}
