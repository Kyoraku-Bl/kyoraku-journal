import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, EmptyState, DirectionPill, TradePnlCell, PnL, useToast, Switch, ModernSelect } from '../components/ui';
import { FilterBar, useFilters, applyFilters } from '../components/filters';
import { CandleChart } from '../components/charts';
import { useStore, money, moneySigned, int, dateFmt, timeFmt, ymdOf, download, toCsv } from '../lib/store';
import { useNav } from '../lib/nav';
import { netPnl, grossPnl, plannedRisk, rMultiple, rewardRisk, holdingMinutes, demoCandles } from '../lib/calc';
import { parseCsv, suggestMapping, FIELD_TARGETS, SAMPLE_CSV, duplicateKey, cellNum } from '../lib/csv';
import { uid } from '../lib/seed';
import type { AssetClass, Direction, Trade } from '../lib/types';

const COLUMNS = [
  { key: 'symbol', label: 'Symbol' }, { key: 'account', label: 'Account' }, { key: 'setup', label: 'Setup' },
  { key: 'dir', label: 'Dir.' }, { key: 'entry', label: 'Entry' }, { key: 'qty', label: 'Qty' },
  { key: 'entryPx', label: 'Entry px' }, { key: 'exitPx', label: 'Exit px' }, { key: 'fees', label: 'Fees' },
  { key: 'net', label: 'Net P&L' }, { key: 'r', label: 'R' }, { key: 'tags', label: 'Tags' }, { key: 'emotion', label: 'Emotion' },
] as const;
type ColKey = (typeof COLUMNS)[number]['key'];

export function TradeLog() {
  const { state, patch } = useStore();
  const { f } = useFilters();
  const { go, route } = useNav();
  const [toast, toastEl] = useToast();
  const [sortKey, setSortKey] = useState<string>('exitTime');
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showManual, setShowManual] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const [cols, setCols] = useState<Record<ColKey, boolean>>(() => Object.fromEntries(COLUMNS.map((c) => [c.key, true])) as Record<ColKey, boolean>);
  const [bulkTag, setBulkTag] = useState('');

  useEffect(() => {
    if (route.param === 'new') setShowManual(true);
    else if (route.param === 'import') setShowImport(true);
  }, [route.param]);

  const all = useMemo(() => applyFilters(state.trades, f), [state.trades, f]);
  const sorted = useMemo(() => {
    const val = (t: Trade): string | number => {
      switch (sortKey) {
        case 'symbol': return t.symbol;
        case 'net': return netPnl(t);
        case 'entryPx': return t.entryPrice;
        case 'qty': return t.quantity;
        case 'exitTime': return +new Date(t.exitTime);
        case 'r': return rMultiple(t) ?? -999;
        default: return +new Date(t.entryTime);
      }
    };
    return [...all].sort((a, b) => {
      const va = val(a), vb = val(b);
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * sortDir;
    });
  }, [all, sortKey, sortDir]);

  const PAGE = 15;
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const pageRows = sorted.slice((page - 1) * PAGE, page * PAGE);
  const hidden = state.settings.metricMode === 'hidden';

  const toggleSort = (k: string) => {
    if (sortKey === k) setSortDir((d) => (d === 1 ? -1 : 1));
    else { setSortKey(k); setSortDir(-1); }
  };
  const arrow = (k: string) => sortKey === k ? <span className="sort-arrow">{sortDir === 1 ? '▲' : '▼'}</span> : null;

  const toggleSel = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pageAllSelected = pageRows.length > 0 && pageRows.every((t) => selected.has(t.id));

  const exportRows = (rows: Trade[]) => {
    download(`kyoraku-journal-trades-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows.map((t) => ({
      symbol: t.symbol, account: state.accounts.find((a) => a.id === t.accountId)?.name ?? '', assetClass: t.assetClass, direction: t.direction,
      entryTime: t.entryTime, exitTime: t.exitTime, timezone: t.timezone, quantity: t.quantity, entryPrice: t.entryPrice, exitPrice: t.exitPrice,
      fees: t.fees, grossPnl: grossPnl(t).toFixed(2), netPnl: netPnl(t).toFixed(2), stopLoss: t.stopLoss ?? '', rMultiple: rMultiple(t)?.toFixed(2) ?? '',
      strategy: state.strategies.find((s) => s.id === t.strategyId)?.name ?? '', tags: t.tags.join(';'), emotion: t.emotion ?? '', notes: t.notes,
    }))), 'text/csv');
    toast(`Exported ${rows.length} trade(s) to CSV.`);
  };

  const bulkDelete = () => {
    patch((s) => ({ ...s, trades: s.trades.filter((t) => !selected.has(t.id)) }));
    toast(`Deleted ${selected.size} trade(s).`);
    setSelected(new Set());
  };
  const bulkApplyTag = () => {
    if (!bulkTag.trim() || !selected.size) return;
    const tag = bulkTag.trim();
    patch((s) => ({
      ...s, tags: s.tags.includes(tag) ? s.tags : [...s.tags, tag],
      trades: s.trades.map((t) => selected.has(t.id) && !t.tags.includes(tag) ? { ...t, tags: [...t.tags, tag] } : t),
    }));
    toast(`Tag “${tag}” added to ${selected.size} trade(s).`);
    setBulkTag('');
  };

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div><h2 className="page-title" style={{ margin: 0 }}>Trade log</h2><p className="page-sub" style={{ margin: '3px 0 0' }}>{int(all.length)} trades match the filters · {int(state.trades.length)} total in journal</p></div>
        <div className="hrow" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setShowCols((v) => !v)} aria-expanded={showCols}><Icon name="grid" size={14} /> Columns</button>
          <button className="btn" onClick={() => exportRows(sorted)}><Icon name="download" size={14} /> Export CSV</button>
          <button className="btn" onClick={() => setShowImport(true)}><Icon name="upload" size={14} /> Import CSV</button>
          <button className="btn primary" onClick={() => setShowManual(true)}><Icon name="plus" size={14} /> Add trade</button>
        </div>
      </div>

      <FilterBar compact />

      {showCols && (
        <div className="card" style={{ marginBottom: 12 }}><h3>Visible columns</h3>
          <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
            {COLUMNS.map((c) => (
              <label key={c.key} className="hrow" style={{ gap: 7 }}><Switch checked={cols[c.key]} onChange={(v) => setCols((o) => ({ ...o, [c.key]: v }))} label={c.label} /><span className="small">{c.label}</span></label>
            ))}
          </div></div>
      )}

      {selected.size > 0 && (
        <div className="notice" style={{ marginBottom: 12 }} role="status">
          <Icon name="check" size={15} /><span><b>{selected.size} selected.</b></span>
          <input aria-label="Bulk tag" placeholder="Tag to add…" value={bulkTag} onChange={(e) => setBulkTag(e.target.value)} style={{ width: 150, padding: '5px 9px' }} />
          <button className="btn sm" onClick={bulkApplyTag} disabled={!bulkTag.trim()}>Apply tag</button>
          <button className="btn sm" onClick={() => exportRows(state.trades.filter((t) => selected.has(t.id)))}>Export selected</button>
          <button className="btn sm danger" onClick={bulkDelete}>Delete selected</button>
          <button className="btn sm ghost" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      {all.length === 0 ? (
        <div className="card"><EmptyState icon="list" title="No trades match these filters" text="Try a wider date range or another account — or add your first trade manually / import a broker CSV." action={<div className="hrow" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={() => setShowManual(true)}>Add trade manually</button><button className="btn" onClick={() => setShowImport(true)}>Import CSV</button></div>} /></div>
      ) : (
        <div className="table-wrap">
          <table aria-label="Trade log">
            <thead><tr>
              <th className="nosort" style={{ width: 36 }}><input type="checkbox" aria-label="Select all rows on this page" checked={pageAllSelected} onChange={(e) => setSelected((s) => { const n = new Set(e.target.checked ? [...s, ...pageRows.map((t) => t.id)] : [...s].filter((id) => !pageRows.some((t) => t.id === id))); return n; })} style={{ width: 'auto' }} /></th>
              {cols.symbol && <th onClick={() => toggleSort('symbol')}>Symbol {arrow('symbol')}</th>}
              {cols.account && <th>Account</th>}
              {cols.setup && <th>Setup</th>}
              {cols.dir && <th onClick={() => toggleSort('entryTime')}>Dir. {arrow('entryTime')}</th>}
              {cols.entry && <th onClick={() => toggleSort('exitTime')}>Exit {arrow('exitTime')}</th>}
              {cols.qty && <th className="num" onClick={() => toggleSort('qty')}>Qty {arrow('qty')}</th>}
              {cols.entryPx && <th className="num" onClick={() => toggleSort('entryPx')}>Entry px {arrow('entryPx')}</th>}
              {cols.exitPx && <th className="num">Exit px</th>}
              {cols.fees && <th className="num">Fees</th>}
              {cols.net && <th className="num" onClick={() => toggleSort('net')}>Net P&L {arrow('net')}</th>}
              {cols.r && <th className="num" onClick={() => toggleSort('r')}>R {arrow('r')}</th>}
              {cols.tags && <th>Tags</th>}
              {cols.emotion && <th>Emotion</th>}
            </tr></thead>
            <tbody>
              {pageRows.map((t) => {
                const acct = state.accounts.find((a) => a.id === t.accountId);
                const strat = state.strategies.find((s) => s.id === t.strategyId);
                const r = rMultiple(t);
                return (
                  <tr key={t.id} className="clickable" onClick={() => go({ name: 'trade', param: t.id })}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${t.symbol} trade`} checked={selected.has(t.id)} onChange={() => toggleSel(t.id)} style={{ width: 'auto' }} /></td>
                    {cols.symbol && <td><span className="mono" style={{ fontWeight: 750 }}>{t.symbol}</span><br /><span className="tiny muted">{t.assetClass}{t.isDemo ? ' · demo' : ''}{t.status === 'Open' ? ' · open' : ''}</span></td>}
                    {cols.account && <td className="muted small">{acct?.name ?? '—'}</td>}
                    {cols.setup && <td><span className="small">{strat ? <><span className="legend-dot" style={{ background: strat.color, marginRight: 6 }} />{strat.name}</> : '—'}</span></td>}
                    {cols.dir && <td><DirectionPill dir={t.direction} /></td>}
                    {cols.entry && <td className="small muted">{dateFmt(t.exitTime)}</td>}
                    {cols.qty && <td className="num mono">{int(t.quantity)}</td>}
                    {cols.entryPx && <td className="num mono">{t.entryPrice}</td>}
                    {cols.exitPx && <td className="num mono">{t.status === 'Open' ? '— open' : t.exitPrice}</td>}
                    {cols.fees && <td className="num mono muted">{hidden ? '••••' : money(t.fees, t.currency)}</td>}
                    {cols.net && <td className="num"><TradePnlCell trade={t} /></td>}
                    {cols.r && <td className="num mono muted">{!hidden && r !== undefined ? `${r.toFixed(2)}R` : '—'}</td>}
                    {cols.tags && <td>{t.tags.slice(0, 2).map((tg) => <span key={tg} className="tagchip" style={{ marginRight: 4 }}>{tg}</span>)}{t.tags.length > 2 && <span className="tiny muted">+{t.tags.length - 2}</span>}</td>}
                    {cols.emotion && <td className="muted small">{t.emotion ?? '—'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="hrow between mt14">
          <span className="small muted">Page {page} of {pages} · showing {pageRows.length} of {int(sorted.length)}</span>
          <div className="hrow">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><Icon name="chevL" size={14} /> Prev</button>
            <button className="btn sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next <Icon name="chevR" size={14} /></button>
          </div>
        </div>
      )}

      <ManualTradeModal open={showManual} onClose={() => setShowManual(false)} onSaved={(t) => { setShowManual(false); go({ name: 'trade', param: t.id }); toast('Trade saved to your journal.'); }} />
      <ImportModal open={showImport} onClose={() => setShowImport(false)} onToast={toast} />
    </div>
  );
}


/** Resize + JPEG-compress a screenshot so it fits demo local storage (~150-400 KB). */
export function compressScreenshot(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1400;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('Canvas unavailable')); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

/* ============ manual / edit trade form ============ */
export function TradeForm({ initial, onSave, onCancel }: { initial?: Trade; onSave: (t: Trade) => void; onCancel: () => void }) {
  const { state } = useStore();
  const [toast, toastEl] = useToast();
  type F = Record<string, string>;
  const init: F = initial ? {
    accountId: initial.accountId, symbol: initial.symbol, assetClass: initial.assetClass, direction: initial.direction,
    entryTime: initial.entryTime.slice(0, 16), exitTime: initial.exitTime.slice(0, 16), quantity: String(initial.quantity),
    entryPrice: String(initial.entryPrice), exitPrice: String(initial.exitPrice), fees: String(initial.fees),
    stopLoss: initial.stopLoss !== undefined ? String(initial.stopLoss) : '', target: initial.targets?.[0] !== undefined ? String(initial.targets[0]) : '',
    strategyId: initial.strategyId ?? '', tags: initial.tags.join(', '), notes: initial.notes, emotion: initial.emotion ?? '',
    confidence: initial.confidence ? String(initial.confidence) : '', mistake: initial.mistake ?? '', marketCondition: initial.marketCondition ?? '',
    adhered: initial.adheredToPlan === undefined ? '' : String(initial.adheredToPlan), session: initial.session ?? '', status: initial.status,
  } : {
    accountId: state.accounts[0]?.id ?? '', symbol: '', assetClass: 'Stocks', direction: 'Long',
    entryTime: new Date().toISOString().slice(0, 16), exitTime: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
    quantity: '10', entryPrice: '', exitPrice: '', fees: '1.00', stopLoss: '', target: '', strategyId: '', tags: '', notes: '',
    emotion: '', confidence: '', mistake: '', marketCondition: '', adhered: '', session: '', status: 'Closed',
  };
  const [f, setF] = useState<F>(init);
  const [err, setErr] = useState('');
  const [shot, setShot] = useState<string | undefined>(initial?.screenshotUrl);
  const [shotName, setShotName] = useState<string | undefined>(initial?.screenshotLabel);
  const [dragOver, setDragOver] = useState(false);
  const shotRef = useRef<HTMLInputElement>(null);
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const handleShot = async (file?: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) { setErr('Screenshot must be PNG, JPEG, WebP or GIF.'); return; }
    if (file.size > 8 * 1024 * 1024) { setErr('Screenshot is over 8 MB — please use a smaller image.'); return; }
    setErr('');
    try {
      const dataUrl = await compressScreenshot(file);
      setShot(dataUrl); setShotName(file.name);
    } catch { setErr('Could not process that image — try a PNG or JPEG screenshot.'); }
  };
  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : NaN; };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const entryPrice = num(f.entryPrice), exitPrice = num(f.exitPrice), quantity = num(f.quantity), fees = num(f.fees || '0');
    if (!f.symbol.trim()) return setErr('Symbol is required.');
    if (!Number.isFinite(entryPrice) || entryPrice <= 0) return setErr('Entry price must be a positive number.');
    if (f.status === 'Closed' && (!Number.isFinite(exitPrice) || exitPrice <= 0)) return setErr('Exit price is required for a closed trade.');
    if (!Number.isFinite(quantity) || quantity <= 0) return setErr('Quantity must be positive.');
    if (!Number.isFinite(fees) || fees < 0) return setErr('Fees cannot be negative.');
    if (new Date(f.exitTime) < new Date(f.entryTime) && f.status === 'Closed') return setErr('Exit time is before entry time — check the timestamps.');
    const stopLoss = f.stopLoss ? num(f.stopLoss) : undefined;
    const target = f.target ? num(f.target) : undefined;
    const acct = state.accounts.find((a) => a.id === f.accountId);
    const trade: Trade = {
      id: initial?.id ?? uid('trade-'),
      accountId: f.accountId, broker: acct?.broker ?? 'Manual entry',
      symbol: f.symbol.trim().toUpperCase(), assetClass: f.assetClass as AssetClass, direction: f.direction as Direction,
      entryTime: new Date(f.entryTime).toISOString(), exitTime: new Date(f.exitTime).toISOString(),
      timezone: state.settings.timezone,
      entryPrice, exitPrice: Number.isFinite(exitPrice) ? exitPrice : entryPrice, quantity, fees: Number.isFinite(fees) ? fees : 0,
      stopLoss: stopLoss !== undefined && Number.isFinite(stopLoss) ? stopLoss : undefined,
      targets: target !== undefined && Number.isFinite(target) ? [target] : initial?.targets,
      strategyId: f.strategyId || undefined,
      tags: f.tags.split(',').map((s) => s.trim()).filter(Boolean),
      notes: f.notes, status: f.status as Trade['status'],
      emotion: f.emotion || undefined, confidence: f.confidence ? Number(f.confidence) : undefined,
      mistake: f.mistake || undefined, marketCondition: f.marketCondition || undefined,
      adheredToPlan: f.adhered === '' ? undefined : f.adhered === 'true',
      session: (f.session || undefined) as Trade['session'],
      currency: acct?.baseCurrency ?? state.settings.baseCurrency,
      screenshotLabel: shot ? shotName : undefined,
      screenshotUrl: shot,
      executions: initial?.executions?.length ? initial.executions : [
        { id: uid('ex-'), time: new Date(f.entryTime).toISOString(), side: 'Entry', price: entryPrice, quantity },
        ...(f.status === 'Closed' ? [{ id: uid('ex-'), time: new Date(f.exitTime).toISOString(), side: 'Exit' as const, price: exitPrice, quantity }] : []),
      ],
      estimated: initial?.estimated,
    };
    onSave(trade);
  };

  // live-computed P&L preview when numbers are valid
  const ep = num(f.entryPrice), xp = num(f.exitPrice), q = num(f.quantity), fe = num(f.fees || '0');
  const preview = Number.isFinite(ep) && Number.isFinite(xp) && Number.isFinite(q)
    ? grossPnl({ direction: f.direction as Direction, entryPrice: ep, exitPrice: xp, quantity: q }) - (Number.isFinite(fe) ? fe : 0) : undefined;

  return (
    <form onSubmit={submit} noValidate>
      {toastEl}
      {err && <div className="notice" role="alert" style={{ borderColor: '#7f1d2d', background: 'var(--red-bg)', color: 'var(--red)', marginBottom: 12 }}>{err}</div>}
      <div className="grid g2">
        <div className="field"><label className="flabel" htmlFor="tf-symbol">Symbol *</label><input id="tf-symbol" value={f.symbol} onChange={(e) => set('symbol', e.target.value)} placeholder="NVDA" required /></div>
        <div className="field"><label className="flabel" htmlFor="tf-acct">Account</label>
          <ModernSelect id="tf-acct" ariaLabel="Account" value={f.accountId} onChange={(v) => set('accountId', v)}
            options={state.accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.baseCurrency})` }))} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-asset">Asset class</label>
          <ModernSelect id="tf-asset" ariaLabel="Asset class" value={f.assetClass} onChange={(v) => set('assetClass', v)} options={['Stocks', 'Options', 'Futures', 'Forex', 'Crypto'].map((a) => ({ value: a, label: a }))} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-dir">Direction</label>
          <ModernSelect id="tf-dir" ariaLabel="Direction" value={f.direction} onChange={(v) => set('direction', v)} options={[{ value: 'Long', label: 'Long' }, { value: 'Short', label: 'Short' }]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-entry">Entry time *</label><input id="tf-entry" type="datetime-local" value={f.entryTime} onChange={(e) => set('entryTime', e.target.value)} required /></div>
        <div className="field"><label className="flabel" htmlFor="tf-exit">Exit time</label><input id="tf-exit" type="datetime-local" value={f.exitTime} onChange={(e) => set('exitTime', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-qty">Quantity *</label><input id="tf-qty" type="number" step="any" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} required /></div>
        <div className="field"><label className="flabel" htmlFor="tf-fees">Fees / commissions</label><input id="tf-fees" type="number" step="0.01" min="0" value={f.fees} onChange={(e) => set('fees', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-ep">Avg entry price *</label><input id="tf-ep" type="number" step="any" value={f.entryPrice} onChange={(e) => set('entryPrice', e.target.value)} required /></div>
        <div className="field"><label className="flabel" htmlFor="tf-xp">Avg exit price</label><input id="tf-xp" type="number" step="any" value={f.exitPrice} onChange={(e) => set('exitPrice', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-sl">Stop loss (enables R-multiple)</label><input id="tf-sl" type="number" step="any" value={f.stopLoss} onChange={(e) => set('stopLoss', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-tgt">Target 1</label><input id="tf-tgt" type="number" step="any" value={f.target} onChange={(e) => set('target', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-strat">Strategy / setup</label>
          <ModernSelect id="tf-strat" ariaLabel="Strategy" value={f.strategyId} onChange={(v) => set('strategyId', v)}
            options={[{ value: '', label: 'No strategy linked' }, ...state.strategies.filter((s) => !s.archived).map((s) => ({ value: s.id, label: s.name }))]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-status">Status</label>
          <ModernSelect id="tf-status" ariaLabel="Status" value={f.status} onChange={(v) => set('status', v)} options={[{ value: 'Closed', label: 'Closed' }, { value: 'Open', label: 'Open' }]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-emo">Emotional state</label>
          <ModernSelect id="tf-emo" ariaLabel="Emotional state" value={f.emotion} onChange={(v) => set('emotion', v)} options={[{ value: '', label: 'Not logged' }, ...['Calm', 'Focused', 'FOMO', 'Anxious', 'Confident', 'Tired'].map((x) => ({ value: x, label: x }))]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-conf">Confidence (1–5)</label>
          <ModernSelect id="tf-conf" ariaLabel="Confidence" value={f.confidence} onChange={(v) => set('confidence', v)} options={[{ value: '', label: 'Not logged' }, ...[1, 2, 3, 4, 5].map((x) => ({ value: String(x), label: `${x} / 5` }))]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-mistake">Mistake (if any)</label><input id="tf-mistake" value={f.mistake} onChange={(e) => set('mistake', e.target.value)} placeholder="e.g. Chased entry" /></div>
        <div className="field"><label className="flabel" htmlFor="tf-mcond">Market condition</label><input id="tf-mcond" value={f.marketCondition} onChange={(e) => set('marketCondition', e.target.value)} placeholder="Trending · range-bound · volatile" /></div>
        <div className="field"><label className="flabel" htmlFor="tf-adh">Followed the plan?</label>
          <ModernSelect id="tf-adh" ariaLabel="Followed the plan" value={f.adhered} onChange={(v) => set('adhered', v)} options={[{ value: '', label: 'Not logged' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No — deviation' }]} /></div>
        <div className="field"><label className="flabel" htmlFor="tf-sess">Session</label>
          <ModernSelect id="tf-sess" ariaLabel="Session" value={f.session} onChange={(v) => set('session', v)} options={[{ value: '', label: 'Auto / unknown' }, ...['Asia', 'London', 'New York', 'Pre-market', 'After hours'].map((x) => ({ value: x, label: x }))]} /></div>
      </div>
      <div className="field"><label className="flabel" htmlFor="tf-tags">Tags (comma-separated)</label><input id="tf-tags" value={f.tags} onChange={(e) => set('tags', e.target.value)} placeholder="A+ setup, pullback" /></div>
      <div className="field"><label className="flabel" htmlFor="tf-notes">Trade notes</label><textarea id="tf-notes" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Thesis, execution quality, lesson…" /></div>
      <div className="field">
        <span className="flabel">Trade screenshot</span>
        {shot ? (
          <div className="shot-preview">
            <img src={shot} alt={`Screenshot for ${f.symbol || 'trade'}`} />
            <button type="button" className="btn sm shot-rm" onClick={() => { setShot(undefined); setShotName(undefined); }}><Icon name="x" size={13} /> Remove</button>
            <div className="tiny muted" style={{ padding: '7px 10px' }}>{shotName ?? 'Attached screenshot'} · compressed for local demo storage</div>
          </div>
        ) : (
          <div className={`dropzone${dragOver ? ' drag' : ''}`} role="button" tabIndex={0} aria-label="Upload trade screenshot"
            onClick={() => shotRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shotRef.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void handleShot(e.dataTransfer.files?.[0]); }}>
            <Icon name="image" size={26} />
            <div style={{ marginTop: 6 }}><b style={{ color: 'var(--text)' }}>Drop your trade screenshot here</b> or click to browse</div>
            <div className="tiny">PNG / JPEG / WebP / GIF · max 8 MB · auto-compressed locally</div>
          </div>
        )}
        <input ref={shotRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" aria-label="Choose trade screenshot" style={{ display: 'none' }}
          onChange={(e) => { void handleShot(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {preview !== undefined && (
        <div className="notice mb0" style={{ marginBottom: 12 }}>Live preview — Net P&L: <b><PnL value={preview} currency={state.settings.baseCurrency} /></b>{f.stopLoss && ep ? <span> · R ≈ <b className="mono">{((preview) / (Math.abs(ep - num(f.stopLoss)) * (q || 1))).toFixed(2)}R</b></span> : <span className="muted"> · add a stop loss to compute R-multiple</span>}</div>
      )}
      <div className="hrow" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn primary"><Icon name="check" size={14} /> {initial ? 'Save changes' : 'Save trade'}</button>
      </div>
      <p className="tiny muted" style={{ marginTop: 8 }}>P&L = (exit − entry) × qty × direction − fees. Unknown values stay blank — nothing is silently estimated. Multi-leg trades: record each leg’s executions in the trade detail after saving.</p>
    </form>
  );
}

function ManualTradeModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (t: Trade) => void }) {
  const { patch } = useStore();
  return (
    <Modal open={open} onClose={onClose} title="Add trade manually" sub="Fields marked * are required. Works for stocks, options, futures, forex and crypto." wide>
      <TradeForm onCancel={onClose} onSave={(t) => { patch((s) => ({ ...s, trades: [t, ...s.trades] })); onSaved(t); }} />
    </Modal>
  );
}

/* ============ CSV import ============ */
function ImportModal({ open, onClose, onToast }: { open: boolean; onClose: () => void; onToast: (m: string) => void }) {
  const { state, patch } = useStore();
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ReturnType<typeof parseCsv> | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open && state.accounts[0]) setAccountId(state.accounts[0].id); }, [open, state.accounts]);

  const load = (raw: string) => {
    setErr('');
    if (!raw.trim()) return;
    const p = parseCsv(raw);
    if (!p.headers.length) { setErr('Could not find any CSV rows. Check the file format (comma-separated, first row = headers).'); return; }
    setParsed(p);
    setMapping(suggestMapping(p.headers));
  };

  const preview = useMemo(() => {
    if (!parsed) return [] as { row: Record<string, string>; error?: string; dup?: boolean; symbol?: string }[];
    const existing = new Set(state.trades.map(duplicateKey));
    const seen = new Set<string>();
    return parsed.rows.slice(0, 200).map((row) => {
      const g = (k: string) => mapping[k] ? row[mapping[k]] : undefined;
      const symbol = (g('symbol') ?? '').toUpperCase();
      const entryPrice = cellNum(row, mapping.entryPrice);
      const exitPrice = cellNum(row, mapping.exitPrice);
      const qty = cellNum(row, mapping.quantity);
      const entryTime = g('entryTime') ? new Date(g('entryTime')!).toISOString() : undefined;
      let error: string | undefined;
      if (!symbol) error = 'Missing symbol';
      else if (entryPrice === undefined || Number.isNaN(entryPrice)) error = 'Invalid entry price';
      else if (exitPrice === undefined || Number.isNaN(exitPrice)) error = 'Invalid exit price';
      else if (qty === undefined || Number.isNaN(qty) || qty === 0) error = 'Invalid quantity';
      else if (!entryTime || entryTime === 'Invalid Date') error = 'Invalid entry date';
      const key = symbol && entryTime && qty && entryPrice ? duplicateKey({ symbol, entryTime, quantity: Math.abs(qty), entryPrice }) : '';
      const dup = !!key && (existing.has(key) || seen.has(key));
      if (key) seen.add(key);
      return { row, error, dup, symbol };
    });
  }, [parsed, mapping, state.trades]);

  const validCount = preview.filter((p) => !p.error && !p.dup).length;
  const dupCount = preview.filter((p) => p.dup).length;
  const errCount = preview.filter((p) => p.error).length;

  const doImport = () => {
    if (!parsed) return;
    const batchId = uid('batch-');
    const created: Trade[] = [];
    const existing = new Set(state.trades.map(duplicateKey));
    const seen = new Set<string>();
    for (const p of preview) {
      if (p.error || p.dup) continue;
      const row = p.row;
      const g = (k: string) => mapping[k] ? row[mapping[k]] : undefined;
      const dirRaw = (g('direction') ?? 'Long').toLowerCase();
      const quantityRaw = cellNum(row, mapping.quantity) ?? 0;
      const direction: Direction = dirRaw.includes('short') || dirRaw.startsWith('s') || quantityRaw < 0 ? 'Short' : 'Long';
      const entryTime = new Date(g('entryTime')!).toISOString();
      const exitTime = g('exitTime') && !Number.isNaN(+new Date(g('exitTime')!)) ? new Date(g('exitTime')!).toISOString() : entryTime;
      const entryPrice = cellNum(row, mapping.entryPrice)!;
      const key = duplicateKey({ symbol: p.symbol!, entryTime, quantity: Math.abs(quantityRaw), entryPrice });
      if (existing.has(key) || seen.has(key)) continue;
      seen.add(key);
      const assetRaw = (g('assetClass') ?? '').toLowerCase();
      const assetClass = (['Stocks', 'Options', 'Futures', 'Forex', 'Crypto'].find((a) => a.toLowerCase() === assetRaw) ?? 'Stocks') as AssetClass;
      const stopLoss = cellNum(row, mapping.stopLoss);
      created.push({
        id: uid('trade-'), accountId, broker: 'CSV import', symbol: p.symbol!, assetClass, direction,
        entryTime, exitTime, timezone: state.settings.timezone,
        entryPrice, exitPrice: cellNum(row, mapping.exitPrice)!, quantity: Math.abs(quantityRaw),
        fees: cellNum(row, mapping.fees) ?? 0, stopLoss: stopLoss !== undefined && !Number.isNaN(stopLoss) ? stopLoss : undefined,
        tags: [], notes: g('notes') ?? '', status: 'Closed', currency: state.accounts.find((a) => a.id === accountId)?.baseCurrency ?? state.settings.baseCurrency,
        executions: [
          { id: uid('ex-'), time: entryTime, side: 'Entry', price: entryPrice, quantity: Math.abs(quantityRaw) },
          { id: uid('ex-'), time: exitTime, side: 'Exit', price: cellNum(row, mapping.exitPrice)!, quantity: Math.abs(quantityRaw) },
        ],
        importBatchId: batchId,
      });
    }
    if (!created.length) { setErr('Nothing valid to import — check the mapping and fix the flagged rows.'); return; }
    const batch = { id: batchId, at: new Date().toISOString(), source: 'CSV import', rows: created.length, tradeIds: created.map((t) => t.id) };
    patch((s) => ({ ...s, trades: [...created, ...s.trades], importBatches: [batch, ...s.importBatches] }));
    onToast(`Imported ${created.length} trade(s). You can undo this batch from the import history below.`);
    setParsed(null); setText('');
  };

  const undoBatch = (id: string) => {
    const b = state.importBatches.find((x) => x.id === id);
    if (!b) return;
    patch((s) => ({ ...s, trades: s.trades.filter((t) => !b.tradeIds.includes(t.id)), importBatches: s.importBatches.filter((x) => x.id !== id) }));
    onToast(`Undid import batch (${b.rows} trades removed).`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Import trades from CSV" sub="Preview, map columns, validate and de-duplicate before anything lands in your journal." wide>
      {err && <div className="notice" role="alert" style={{ borderColor: '#7f1d2d', background: 'var(--red-bg)', color: 'var(--red)', marginBottom: 12 }}>{err}</div>}
      {!parsed ? (
        <div>
          <div className="field"><label className="flabel" htmlFor="imp-acct">Import into account</label>
            <ModernSelect id="imp-acct" ariaLabel="Import into account" value={accountId} onChange={setAccountId}
              options={state.accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.baseCurrency})` }))} /></div>
          <div className="field"><label className="flabel" htmlFor="imp-file">Upload a .csv file</label>
            <input id="imp-file" ref={fileRef} type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { if (f.size > 2_000_000) { setErr('File is larger than 2 MB — split the export and import in parts.'); return; } load(await f.text()); } }} /></div>
          <div className="field"><label className="flabel" htmlFor="imp-text">…or paste CSV text</label>
            <textarea id="imp-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Symbol,Entry Date,Exit Date,Direction,Quantity,Entry Price,Exit Price,Fees,Stop Loss,Asset Class,Notes\nAAPL,2026-11-20 09:45,2026-11-20 11:20,Long,40,261.20,264.80,1.40,258.90,Stocks,Breakout retest"} /></div>
          <div className="hrow" style={{ flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => load(SAMPLE_CSV)}><Icon name="flask" size={14} /> Load built-in sample CSV</button>
            <span style={{ flex: 1 }} />
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={() => load(text)} disabled={!text.trim()}><Icon name="search" size={14} /> Preview import</button>
          </div>
          <p className="tiny muted mt8">Privacy: parsing happens entirely in this browser tab. Files are never uploaded in demo mode. A production version should stream large files server-side with virus scanning.</p>
        </div>
      ) : (
        <div>
          <div className="hrow" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
            <span className="pill green">{validCount} ready</span><span className="pill amber">{dupCount} duplicate</span><span className="pill red">{errCount} error</span>
            <span className="small muted">Duplicates are detected by symbol + entry minute + quantity + entry price.</span>
          </div>
          <div className="grid g3">
            {FIELD_TARGETS.map((t) => (
              <div className="field" key={t.key}>
                <label className="flabel" htmlFor={`map-${t.key}`}>{t.label}{['symbol', 'entryTime', 'quantity', 'entryPrice', 'exitPrice'].includes(t.key) ? ' *' : ''}</label>
                <select id={`map-${t.key}`} value={mapping[t.key] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [t.key]: e.target.value }))}>
                  <option value="">— not mapped —</option>
                  {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
            <table aria-label="Import preview"><thead><tr><th>#</th><th>Symbol</th><th>Entry</th><th className="num">Qty</th><th className="num">Entry px</th><th className="num">Exit px</th><th>Status</th></tr></thead>
              <tbody>{preview.slice(0, 12).map((p, i) => (
                <tr key={i}>
                  <td className="muted">{i + 1}</td><td className="mono">{p.symbol ?? '—'}</td>
                  <td className="small muted">{mapping.entryTime ? p.row[mapping.entryTime] : '—'}</td>
                  <td className="num mono">{mapping.quantity ? p.row[mapping.quantity] : '—'}</td>
                  <td className="num mono">{mapping.entryPrice ? p.row[mapping.entryPrice] : '—'}</td>
                  <td className="num mono">{mapping.exitPrice ? p.row[mapping.exitPrice] : '—'}</td>
                  <td>{p.error ? <span className="pill red">{p.error}</span> : p.dup ? <span className="pill amber">Duplicate — skipped</span> : <span className="pill green">Ready</span>}</td>
                </tr>))}
              </tbody></table>
          </div>
          {parsed.rows.length > 12 && <p className="tiny muted mt8">Showing first 12 of {parsed.rows.length} rows — validation runs over all of them.</p>}
          <div className="hrow mt14" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button className="btn ghost" onClick={() => setParsed(null)}>Back</button>
            <button className="btn primary" disabled={validCount === 0} onClick={doImport}><Icon name="upload" size={14} /> Import {validCount} trade(s)</button>
          </div>
        </div>
      )}
      <hr className="hr" />
      <h3 style={{ margin: '0 0 6px' }}>Import history</h3>
      {state.importBatches.length === 0 ? <p className="muted small">No imports yet in this demo session.</p> : (
        <div className="stack" style={{ gap: 8 }}>
          {state.importBatches.slice(0, 5).map((b) => (
            <div key={b.id} className="hrow between" style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 11px' }}>
              <span className="small"><b>{b.source}</b> · {b.rows} trades · {timeFmt(b.at)}</span>
              <button className="btn sm danger" onClick={() => undoBatch(b.id)}><Icon name="refresh" size={13} /> Undo batch</button>
            </div>
          ))}
        </div>
      )}
      <div className="notice mt14"><Icon name="info" size={15} /><span><b>Broker connections:</b> “API / auto-sync” is designed as a future-ready state needing a real integration + your credentials server-side. Until then, CSV + manual entry are the honest, working paths — nothing here pretends to sync live.</span></div>
    </Modal>
  );
}

/* ============ trade detail ============ */
export function TradeDetail({ id }: { id: string }) {
  const { state, patch } = useStore();
  const { go } = useNav();
  const [toast, toastEl] = useToast();
  const [editing, setEditing] = useState(false);
  const [newEx, setNewEx] = useState({ side: 'Partial exit', price: '', quantity: '', time: new Date().toISOString().slice(0, 16) });
  const fileRef = useRef<HTMLInputElement>(null);
  const trade = state.trades.find((t) => t.id === id);
  const hidden = state.settings.metricMode === 'hidden';

  if (!trade) {
    return <div className="card"><EmptyState icon="search" title="Trade not found" text="It may have been deleted, or the link is stale." action={<button className="btn primary" onClick={() => go({ name: 'trades' })}>Back to trade log</button>} /></div>;
  }
  const acct = state.accounts.find((a) => a.id === trade.accountId);
  const strat = state.strategies.find((s) => s.id === trade.strategyId);
  const net = netPnl(trade), gross = grossPnl(trade), risk = plannedRisk(trade), r = rMultiple(trade), rr = rewardRisk(trade);
  const seedNum = [...trade.symbol].reduce((a, c) => a + c.charCodeAt(0), 0);
  const candles = demoCandles(trade.symbol, seedNum * 31, 90, trade.entryPrice);
  const markers = [
    { index: 28, type: 'entry-long' as const, label: trade.direction === 'Long' ? 'BUY' : 'SELL' },
    { index: 64, type: 'exit' as const, label: 'EXIT' },
  ];

  const update = (fn: (t: Trade) => Trade) => patch((s) => ({ ...s, trades: s.trades.map((t) => t.id === trade.id ? fn(t) : t) }));

  const addExecution = () => {
    const price = parseFloat(newEx.price), qty = parseFloat(newEx.quantity);
    if (!Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) { toast('Enter a valid price and quantity for the execution.'); return; }
    update((t) => ({
      ...t,
      executions: [...t.executions, { id: uid('ex-'), time: new Date(newEx.time).toISOString(), side: newEx.side as Trade['executions'][number]['side'], price, quantity: qty }]
        .sort((a, b) => +new Date(a.time) - +new Date(b.time)),
    }));
    setNewEx({ side: 'Partial exit', price: '', quantity: '', time: new Date().toISOString().slice(0, 16) });
    toast('Execution leg added. Headline P&L still uses the average entry/exit fields — edit them if the leg changes your averages.');
  };

  const onScreenshot = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('Only PNG / JPEG / WebP screenshots are accepted.'); return; }
    if (file.size > 2_000_000) { toast('Screenshot is over the 2 MB demo limit — compress it first.'); return; }
    if (file.size > 8 * 1024 * 1024) { toast('Screenshot is over the 8 MB limit — compress it first.'); return; }
    void compressScreenshot(file).then((dataUrl) => {
      update((t) => ({ ...t, screenshotLabel: file.name, screenshotUrl: dataUrl }));
      toast(`Attached “${file.name}” (compressed, stored locally in demo mode).`);
    }).catch(() => toast('Could not process that image. Try a PNG or JPEG.'));
  };

  return (
    <div>
      {toastEl}
      <button className="btn ghost sm" onClick={() => go({ name: 'trades' })}><Icon name="chevL" size={14} /> Trade log</button>
      <div className="hrow between mt8" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>{trade.symbol} <DirectionPill dir={trade.direction} /> {trade.status === 'Open' && <span className="pill amber">OPEN</span>} {trade.isDemo && <span className="pill amber">SAMPLE</span>}</h2>
          <p className="page-sub" style={{ margin: '3px 0 0' }}>{trade.assetClass} · {acct?.name ?? '—'} · {strat ? strat.name : 'No strategy linked'} · {trade.timezone}</p>
        </div>
        <div className="hrow">
          <button className="btn" onClick={() => go({ name: 'replay', param: trade.id })}><Icon name="play" size={14} /> Replay this trade</button>
          <button className="btn" onClick={() => { setEditing((v) => !v); }}><Icon name="edit" size={14} /> {editing ? 'Close editor' : 'Edit trade'}</button>
          <button className="btn danger" onClick={() => { patch((s) => ({ ...s, trades: s.trades.filter((t) => t.id !== trade.id) })); toast('Trade deleted.'); go({ name: 'trades' }); }}><Icon name="trash" size={14} /> Delete</button>
        </div>
      </div>

      <div className="detail-grid mt14">
        <div className="kv"><div className="k">Net P&L</div><div className="v"><PnL value={net} currency={trade.currency} hidden={hidden} /></div><div className="tiny muted">Gross {hidden ? '••••' : moneySigned(gross, trade.currency)} − fees {hidden ? '••••' : money(trade.fees, trade.currency)}</div></div>
        <div className="kv"><div className="k">Planned risk</div><div className="v">{risk !== undefined && !hidden ? money(risk, trade.currency) : '—'}</div><div className="tiny muted">{risk ? 'From stop loss × qty' : 'Set a stop loss to enable R'}</div></div>
        <div className="kv"><div className="k">R-multiple</div><div className="v">{r !== undefined && !hidden ? `${r.toFixed(2)}R` : '—'}</div><div className="tiny muted">Net ÷ planned risk{rr !== undefined ? ` · planned R:R ${rr.toFixed(2)}` : ''}</div></div>
        <div className="kv"><div className="k">Holding time</div><div className="v">{holdingMinutes(trade) >= 60 ? `${(holdingMinutes(trade) / 60).toFixed(1)}h` : `${holdingMinutes(trade)}m`}</div><div className="tiny muted">{timeFmt(trade.entryTime)} → {timeFmt(trade.exitTime)}</div></div>
      </div>

      <div className="two-col mt14">
        <div className="stack">
          <section className="card">
            <h3>Price chart — entry & exit markers</h3>
            <div className="sub">Synthetic <b>demo</b> price series for visualisation only — not real market history for this trade.</div>
            <div className="mt8 chart-box"><CandleChart candles={candles} visibleTo={candles.length} markers={markers} highlightIndex={28} /></div>
            <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
              <span className="small muted"><span className="legend-dot" style={{ background: '#34d399' }} /> Entry {trade.entryPrice}</span>
              <span className="small muted"><span className="legend-dot" style={{ background: '#fbbf24' }} /> Exit {trade.exitPrice}</span>
              {trade.stopLoss !== undefined && <span className="small muted"><span className="legend-dot" style={{ background: '#fb7185' }} /> Stop {trade.stopLoss}</span>}
              {trade.targets?.map((t, i) => <span key={i} className="small muted"><span className="legend-dot" style={{ background: '#2dd4bf' }} /> Target {i + 1}: {t}</span>)}
            </div>
          </section>

          <section className="card">
            <h3>Execution timeline</h3><div className="sub">Entries, scale-ins, partial exits and stop adjustments for this trade.</div>
            <div className="mt8">
              {trade.executions.map((ex, i) => (
                <div key={ex.id} className="checkline">
                  <span className={`pill ${ex.side === 'Entry' || ex.side === 'Scale-in' ? 'green' : ex.side === 'Exit' || ex.side === 'Partial exit' ? 'amber' : 'red'}`}>{ex.side}</span>
                  <span className="mono">{ex.price}</span><span className="muted small">× {int(ex.quantity)}</span>
                  <span className="small muted" style={{ marginLeft: 'auto' }}>{timeFmt(ex.time)}</span>
                  {i > 0 && <button className="btn sm ghost" aria-label="Remove execution" onClick={() => { update((t) => ({ ...t, executions: t.executions.filter((e) => e.id !== ex.id) })); toast('Execution leg removed.'); }}><Icon name="x" size={13} /></button>}
                </div>
              ))}
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginTop: 12 }}>
              <div className="field"><label className="flabel" htmlFor="ex-side">Leg type</label>
                <select id="ex-side" value={newEx.side} onChange={(e) => setNewEx({ ...newEx, side: e.target.value })}>{['Scale-in', 'Partial exit', 'Stop adjust', 'Exit'].map((s) => <option key={s}>{s}</option>)}</select></div>
              <div className="field"><label className="flabel" htmlFor="ex-price">Price</label><input id="ex-price" type="number" step="any" value={newEx.price} onChange={(e) => setNewEx({ ...newEx, price: e.target.value })} placeholder="0.00" /></div>
              <div className="field"><label className="flabel" htmlFor="ex-qty">Quantity</label><input id="ex-qty" type="number" step="any" value={newEx.quantity} onChange={(e) => setNewEx({ ...newEx, quantity: e.target.value })} placeholder="0" /></div>
              <div className="field"><label className="flabel" htmlFor="ex-time">Time</label><input id="ex-time" type="datetime-local" value={newEx.time} onChange={(e) => setNewEx({ ...newEx, time: e.target.value })} /></div>
            </div>
            <button className="btn sm" onClick={addExecution}><Icon name="plus" size={13} /> Add execution leg</button>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <h3>Trade review</h3>
            {editing ? (
              <TradeForm initial={trade} onCancel={() => setEditing(false)} onSave={(t) => { update(() => t); setEditing(false); toast('Trade updated.'); }} />
            ) : (
              <>
                <div className="detail-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div className="kv"><div className="k">Emotion</div><div className="v small">{trade.emotion ?? 'Not logged'}</div></div>
                  <div className="kv"><div className="k">Confidence</div><div className="v small">{trade.confidence ? `${trade.confidence}/5` : 'Not logged'}</div></div>
                  <div className="kv"><div className="k">Followed plan</div><div className="v small">{typeof trade.adheredToPlan === 'boolean' ? (trade.adheredToPlan ? '✅ Yes' : '⚠️ Deviation') : 'Not logged'}</div></div>
                  <div className="kv"><div className="k">Session</div><div className="v small">{trade.session ?? 'Unknown'}</div></div>
                  <div className="kv"><div className="k">Mistake</div><div className="v small">{trade.mistake ?? 'None logged'}</div></div>
                  <div className="kv"><div className="k">Market condition</div><div className="v small">{trade.marketCondition ?? '—'}</div></div>
                </div>
                <hr className="hr" />
                <div className="stat-label">Notes</div>
                <p className="prose" style={{ whiteSpace: 'pre-wrap' }}>{trade.notes || 'No notes yet — click Edit trade to add the thesis and lesson.'}</p>
                <div className="stat-label mt8">Tags</div>
                <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
                  {trade.tags.length ? trade.tags.map((tg) => <span key={tg} className="tagchip">{tg}</span>) : <span className="muted small">No tags</span>}
                </div>
                <TagEditor trade={trade} onToast={toast} />
              </>
            )}
          </section>

          <section className="card">
            <h3>Screenshot</h3>
            <p className="sub">Chart attachment for this trade. Demo limit: PNG/JPEG/WebP, max 2 MB, stored locally.</p>
            {trade.screenshotUrl ? (
              <div className="mt8">
                <div className="shot-preview">
                  <img src={trade.screenshotUrl} alt={`Trade screenshot for ${trade.symbol}`} />
                </div>
                <div className="hrow between mt8">
                  <span className="tiny muted">{trade.screenshotLabel ?? 'Attached screenshot'}</span>
                  <a className="btn sm" href={trade.screenshotUrl} download={trade.screenshotLabel ?? `${trade.symbol}-screenshot.jpg`}>Download</a>
                </div>
                <button className="btn sm danger mt8" onClick={() => { update((t) => ({ ...t, screenshotUrl: undefined, screenshotLabel: undefined })); toast('Screenshot removed.'); }}><Icon name="trash" size={13} /> Remove screenshot</button>
              </div>
            ) : trade.screenshotLabel ? (
              <div className="hrow between mt8" style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
                <span className="small"><Icon name="note" size={14} /> {trade.screenshotLabel}</span>
                <button className="btn sm danger" onClick={() => { update((t) => ({ ...t, screenshotLabel: undefined })); toast('Screenshot detached.'); }}>Remove</button>
              </div>
            ) : (
              <div className="mt8">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload trade screenshot" onChange={(e) => onScreenshot(e.target.files?.[0])} />
                <p className="tiny muted mt8">Production note: screenshots belong in object storage with signed URLs and per-user quotas — never in browser storage at scale.</p>
              </div>
            )}
          </section>

          <section className="card">
            <h3>Linked journal</h3>
            <p className="sub">Notes that reference this trade:</p>
            {state.notes.filter((n) => n.linkedTradeId === trade.id).length === 0
              ? <p className="muted small mt8">None yet. <button className="btn sm ghost" onClick={() => go({ name: 'notebook' })}>Create one in the Notebook</button></p>
              : state.notes.filter((n) => n.linkedTradeId === trade.id).map((n) => (
                <button key={n.id} className="hrow" style={{ width: '100%', textAlign: 'left', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '9px 11px', color: 'var(--text)', marginTop: 8 }} onClick={() => go({ name: 'notebook', param: n.id })}>
                  <Icon name="note" size={15} /><span className="small"><b>{n.title}</b><br /><span className="tiny muted">{dateFmt(n.updatedAt)}</span></span>
                </button>
              ))}
            <hr className="hr" />
            <div className="hrow between"><span className="small muted">Open on {ymdOf(trade.exitTime)}</span><button className="btn sm" onClick={() => go({ name: 'calendar' })}>Open day journal <Icon name="chevR" size={13} /></button></div>
          </section>
        </div>
      </div>
    </div>
  );
}

function TagEditor({ trade, onToast }: { trade: Trade; onToast: (m: string) => void }) {
  const { state, patch } = useStore();
  const [val, setVal] = useState('');
  const add = (tag: string) => {
    const t = tag.trim();
    if (!t || trade.tags.includes(t)) return;
    patch((s) => ({ ...s, tags: s.tags.includes(t) ? s.tags : [...s.tags, t], trades: s.trades.map((x) => x.id === trade.id ? { ...x, tags: [...x.tags, t] } : x) }));
    setVal('');
  };
  return (
    <div className="mt14">
      <div className="hrow" style={{ flexWrap: 'wrap' }}>
        <input aria-label="Add tag to trade" placeholder="Add a tag…" value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(val); } }} style={{ width: 160, padding: '6px 10px' }} />
        <button className="btn sm" onClick={() => add(val)}>Add</button>
      </div>
      <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
        <span className="tiny muted">Suggestions:</span>
        {state.tags.filter((t) => !trade.tags.includes(t)).slice(0, 6).map((t) => (
          <button key={t} className="tagchip" style={{ cursor: 'pointer' }} onClick={() => { add(t); onToast(`Tag “${t}” added.`); }}>+ {t}</button>
        ))}
      </div>
      {trade.tags.length > 0 && (
        <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
          {trade.tags.map((t) => (
            <span key={t} className="tagchip">{t} <button aria-label={`Remove tag ${t}`} style={{ background: 'none', border: 0, color: 'var(--red)', fontWeight: 800, cursor: 'pointer', padding: 0 }} onClick={() => patch((s) => ({ ...s, trades: s.trades.map((x) => x.id === trade.id ? { ...x, tags: x.tags.filter((y) => y !== t) } : x) }))}>×</button></span>
          ))}
        </div>
      )}
    </div>
  );
}
