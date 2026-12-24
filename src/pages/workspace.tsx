import React, { useMemo, useState } from 'react';
import { Icon, Modal, EmptyState, Switch, useToast, Meter, PnL, ModernSelect } from '../components/ui';
import { RichEditor, NoteHtml } from '../components/editor';
import { useStore, money, dateFmt, int } from '../lib/store';
import { useNav } from '../lib/nav';
import { computeMetrics, netPnl } from '../lib/calc';
import { uid } from '../lib/seed';
import { excerpt, looksLikeHtml, sanitizeHtml, stripHtml } from '../lib/noteHtml';
import type { Strategy } from '../lib/types';

/* ================= STRATEGIES ================= */
const STRAT_COLORS = ['#6156d8', '#84cc16', '#38bdf8', '#f79009', '#a78bfa', '#f04438'];
const STRAT_TEMPLATES: Omit<Strategy, 'id'>[] = [
  { name: 'Pullback to value', description: 'Buy/sell pullbacks toward VWAP or a marked level after the opening drive.', market: 'Stocks · US equities', timeframe: '5m / 15m', entryRules: 'Wait for the pullback to hold the level and print a confirmation candle in the trade direction.', exitRules: 'Partials at 1R and 2R. Trail the remainder to the next level.', riskRules: '0.5% max risk. No averaging losers.', checklist: ['Level marked pre-market', 'Invalidation defined', 'Size from stop'], color: '#6156d8' },
  { name: 'Breakout & retest', description: 'Trade range breaks only after a successful retest holds.', market: 'Futures · ES/NQ', timeframe: '15m', entryRules: 'Break with volume, retest the broken level, enter on the hold.', exitRules: 'Target measured move; exit if the retest fails back inside the range.', riskRules: 'Full stop below the retest low/high. Max 2 attempts per range.', checklist: ['Range defined', 'Volume confirmed', 'Retest held'], color: '#84cc16' },
  { name: 'Fade the extremes', description: 'Mean-reversion fades at statistically stretched levels with weakening momentum.', market: 'Crypto · majors', timeframe: '1h / daily', entryRules: 'Price ≥ 2× ATR from value + momentum divergence or failed continuation.', exitRules: 'Take profit toward the mean; stop above/below the extreme.', riskRules: 'Smaller size (counter-trend). No adds.', checklist: ['Stretch measured', 'Divergence noted', 'Mean target marked'], color: '#38bdf8' },
];

export function Strategies() {
  const { state, patch } = useStore();
  const { go } = useNav();
  const [toast, toastEl] = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(state.strategies[0]?.id ?? null);
  const [showAllArchived, setShowAllArchived] = useState(false);
  const [editing, setEditing] = useState<Strategy | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const hidden = state.settings.metricMode === 'hidden';

  const visible = state.strategies.filter((s) => (showAllArchived || !s.archived) && s.name.toLowerCase().includes(search.toLowerCase()));
  const sel = state.strategies.find((s) => s.id === selectedId) ?? null;
  const selTrades = useMemo(() => sel ? state.trades.filter((t) => t.strategyId === sel.id) : [], [sel, state.trades]);
  const selM = useMemo(() => computeMetrics(selTrades), [selTrades]);

  const save = (s: Strategy) => {
    patch((st) => st.strategies.some((x) => x.id === s.id)
      ? { ...st, strategies: st.strategies.map((x) => x.id === s.id ? s : x) }
      : { ...st, strategies: [...st.strategies, s] });
    setEditing(null);
    setSelectedId(s.id);
    toast(`Strategy “${s.name}” saved.`);
  };

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div><h2 className="page-title" style={{ margin: 0 }}>Strategy library</h2><p className="page-sub" style={{ margin: '3px 0 0' }}>Playbooks with entry, exit and risk rules — every linked trade rolls up into per-strategy stats.</p></div>
        <div className="hrow" style={{ flexWrap: 'wrap' }}>
          <label className="hrow small"><Switch checked={showAllArchived} onChange={setShowAllArchived} label="Show archived" /> Show archived</label>
          <button className="btn" onClick={() => setEditing('new')}><Icon name="plus" size={14} /> New strategy</button>
          <button className="btn primary" onClick={() => { patch((st) => ({ ...st, strategies: [...st.strategies, ...STRAT_TEMPLATES.map((t) => ({ ...t, id: uid('strat-'), archived: false }))] })); toast('Playbook templates added to your library.'); }}><Icon name="flask" size={14} /> Add templates</button>
        </div>
      </div>

      <div className="field" style={{ maxWidth: 360, marginBottom: 14 }}>
        <label className="flabel" htmlFor="sb-search">Search strategies</label>
        <input id="sb-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name…" />
      </div>

      {visible.length === 0 ? (
        <div className="card"><EmptyState icon="target" title="No strategies yet" text="Create your first playbook or add the built-in templates — then link trades to it from the trade form." action={<button className="btn primary" onClick={() => setEditing('new')}>Create strategy</button>} /></div>
      ) : (
        <div className="two-col">
          <div className="stack" style={{ gap: 10 }}>
            {visible.map((s) => {
              const ts = state.trades.filter((t) => t.strategyId === s.id);
              const m = computeMetrics(ts);
              return (
                <button key={s.id} onClick={() => setSelectedId(s.id)} aria-pressed={selectedId === s.id}
                  style={{ textAlign: 'left', background: selectedId === s.id ? 'var(--panel2)' : 'var(--panel)', border: `1px solid ${selectedId === s.id ? s.color : 'var(--border)'}`, borderRadius: 14, padding: '13px 15px', color: 'var(--text)', width: '100%' }}>
                  <span className="hrow between">
                    <b><span className="legend-dot" style={{ background: s.color, marginRight: 8 }} />{s.name}</b>
                    {s.archived ? <span className="pill">ARCHIVED</span> : s.isDemo ? <span className="pill amber">SAMPLE</span> : null}
                  </span>
                  <span className="small muted" style={{ display: 'block', marginTop: 4 }}>{s.market} · {s.timeframe}</span>
                  <span className="hrow mt8" style={{ gap: 14 }}>
                    <span className="small">{int(m.count)} trades</span>
                    <span className="small">Net <PnL value={m.net} hidden={hidden} /></span>
                    <span className="small muted">Win {m.winRate.toFixed(0)}%</span>
                    <span className="small muted">PF {m.profitFactor?.toFixed(2) ?? '—'}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            {sel ? (
              <section className="card anim-in" key={sel.id}>
                <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div><h3 style={{ fontSize: 17 }}><span className="legend-dot" style={{ background: sel.color, marginRight: 8 }} />{sel.name}</h3><div className="sub">{sel.market} · {sel.timeframe}</div></div>
                  <div className="hrow">
                    <button className="btn sm" onClick={() => setEditing(sel)}><Icon name="edit" size={13} /> Edit</button>
                    <button className="btn sm" onClick={() => { patch((st) => ({ ...st, strategies: st.strategies.map((x) => x.id === sel.id ? { ...x, archived: !x.archived } : x) })); toast(sel.archived ? 'Strategy restored.' : 'Strategy archived (trades keep their link).'); }}>{sel.archived ? 'Restore' : 'Archive'}</button>
                  </div>
                </div>
                <p className="prose mt8">{sel.description}</p>
                <div className="detail-grid mt14" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
                  <div className="kv"><div className="k">Trades</div><div className="v">{int(selM.count)}</div></div>
                  <div className="kv"><div className="k">Net P&L</div><div className="v"><PnL value={selM.net} hidden={hidden} /></div></div>
                  <div className="kv"><div className="k">Win rate · PF</div><div className="v small">{selM.winRate.toFixed(1)}% · {selM.profitFactor?.toFixed(2) ?? '—'}</div></div>
                  <div className="kv"><div className="k">Expectancy</div><div className="v small">{hidden ? '••••' : money(selM.expectancy)}</div></div>
                  <div className="kv"><div className="k">Avg R</div><div className="v small">{selM.avgR !== null ? `${selM.avgR.toFixed(2)}R` : '— (needs stops)'}</div></div>
                  <div className="kv"><div className="k">Max drawdown</div><div className="v small">{hidden ? '••••' : money(selM.maxDrawdown)}</div></div>
                </div>
                <hr className="hr" />
                <h4 style={{ margin: '0 0 6px' }}>Entry rules</h4><p className="prose">{sel.entryRules}</p>
                <h4 style={{ margin: '12px 0 6px' }}>Exit rules</h4><p className="prose">{sel.exitRules}</p>
                <h4 style={{ margin: '12px 0 6px' }}>Risk rules</h4><p className="prose">{sel.riskRules}</p>
                <h4 style={{ margin: '12px 0 6px' }}>Checklist</h4>
                {sel.checklist.map((c) => <div key={c} className="checkline"><Icon name="check" size={15} /><span>{c}</span></div>)}
                <hr className="hr" />
                <div className="hrow between"><span className="small muted">Rule adherence: {(() => { const logged = selTrades.filter((t) => typeof t.adheredToPlan === 'boolean'); return logged.length ? `${Math.round((logged.filter((t) => t.adheredToPlan).length / logged.length) * 100)}% of ${logged.length} logged` : 'not logged yet'; })()}</span>
                  <button className="btn sm" onClick={() => go({ name: 'analytics' })}>Compare in Analytics <Icon name="chevR" size={13} /></button></div>
                <div className="mt14"><Meter value={(() => { const logged = selTrades.filter((t) => typeof t.adheredToPlan === 'boolean'); return logged.length ? (logged.filter((t) => t.adheredToPlan).length / logged.length) * 100 : 0; })()} label="Rule adherence" /></div>
                <h4 style={{ margin: '16px 0 8px' }}>Recent trades with this setup</h4>
                {selTrades.length === 0 ? <p className="muted small">No trades linked yet — link one from the trade editor.</p> : (
                  <div className="table-wrap" style={{ border: 0 }}><table aria-label="Strategy trades"><tbody>
                    {[...selTrades].sort((a, b) => +new Date(b.exitTime) - +new Date(a.exitTime)).slice(0, 5).map((t) => (
                      <tr key={t.id} className="clickable" onClick={() => go({ name: 'trade', param: t.id })}>
                        <td className="mono">{t.symbol}</td><td className="muted small">{dateFmt(t.exitTime)}</td>
                        <td className="num"><PnL value={netPnl(t)} hidden={hidden} /></td>
                      </tr>
                    ))}
                  </tbody></table></div>
                )}
              </section>
            ) : <div className="card"><p className="muted">Select a strategy to see its playbook and stats.</p></div>}
          </div>
        </div>
      )}

      <StrategyModal open={editing !== null} strategy={editing === 'new' ? undefined : editing ?? undefined} onClose={() => setEditing(null)} onSave={save} />
    </div>
  );
}

function StrategyModal({ open, strategy, onClose, onSave }: { open: boolean; strategy?: Strategy; onClose: () => void; onSave: (s: Strategy) => void }) {
  const blank: Strategy = strategy ?? { id: uid('strat-'), name: '', description: '', market: 'Stocks · US equities', timeframe: '5m / 15m', entryRules: '', exitRules: '', riskRules: '', checklist: [], color: STRAT_COLORS[Math.floor(Math.random() * STRAT_COLORS.length)], archived: false };
  const [f, setF] = useState<Strategy>(blank);
  const [checklistText, setChecklistText] = useState(blank.checklist.join('\n'));
  const [err, setErr] = useState('');
  React.useEffect(() => { if (open) { setF(blank); setChecklistText(blank.checklist.join('\n')); setErr(''); } }, [open, strategy?.id]);
  const set = (k: keyof Strategy, v: string) => setF((o) => ({ ...o, [k]: v }));
  return (
    <Modal open={open} onClose={onClose} title={strategy ? 'Edit strategy' : 'New strategy'} sub="A playbook your trades can be linked to." wide>
      {err && <div className="notice" role="alert" style={{ borderColor: '#7f1d2d', background: 'var(--red-bg)', color: 'var(--red)', marginBottom: 12 }}>{err}</div>}
      <form onSubmit={(e) => { e.preventDefault(); if (!f.name.trim()) return setErr('Strategy name is required.'); onSave({ ...f, name: f.name.trim(), checklist: checklistText.split('\n').map((s) => s.trim()).filter(Boolean) }); }}>
        <div className="grid g2">
          <div className="field"><label className="flabel" htmlFor="sm-name">Name *</label><input id="sm-name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="VWAP Pullback" required /></div>
          <div className="field"><label className="flabel" htmlFor="sm-color">Accent colour</label>
            <div className="hrow mt8">{STRAT_COLORS.map((c) => (
              <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={f.color === c} onClick={() => set('color', c)} style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: f.color === c ? '2px solid var(--text)' : '2px solid transparent' }} />
            ))}</div></div>
          <div className="field"><label className="flabel" htmlFor="sm-market">Market</label><input id="sm-market" value={f.market} onChange={(e) => set('market', e.target.value)} /></div>
          <div className="field"><label className="flabel" htmlFor="sm-tf">Timeframe</label><input id="sm-tf" value={f.timeframe} onChange={(e) => set('timeframe', e.target.value)} /></div>
        </div>
        <div className="field"><label className="flabel" htmlFor="sm-desc">Description</label><textarea id="sm-desc" rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="sm-entry">Entry rules</label><textarea id="sm-entry" rows={3} value={f.entryRules} onChange={(e) => set('entryRules', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="sm-exit">Exit rules</label><textarea id="sm-exit" rows={3} value={f.exitRules} onChange={(e) => set('exitRules', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="sm-risk">Risk rules</label><textarea id="sm-risk" rows={2} value={f.riskRules} onChange={(e) => set('riskRules', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="sm-check">Checklist (one item per line)</label><textarea id="sm-check" rows={3} value={checklistText} onChange={(e) => setChecklistText(e.target.value)} placeholder={"Levels marked\nSize calculated"} /></div>
        <div className="hrow" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn primary"><Icon name="check" size={14} /> Save strategy</button></div>
      </form>
    </Modal>
  );
}

/* ================= NOTEBOOK ================= */
const NOTE_TEMPLATES = [
  { label: 'Trade review', body: '## Trade review\n- Thesis:\n- Execution quality:\n- Emotional state:\n- Lesson:' },
  { label: 'Weekly recap', body: '## Weekly recap\n### What worked\n-\n### What leaked\n-\n### Next week\n-' },
  { label: 'Monthly recap', body: '## Monthly recap\n- Net result:\n- Best setup:\n- Biggest leak:\n- Rules to tighten:' },
  { label: 'Strategy review', body: '## Strategy review\n- Sample size:\n- Expectancy:\n- Drawdown:\n- Keep / tweak / retire:' },
  { label: 'Pre-session checklist', body: '- [ ] Levels marked\n- [ ] Max daily loss written\n- [ ] A+ setups only\n- [ ] News risks checked' },
];

export function Notebook() {
  const { state, patch } = useStore();
  const { go, route } = useNav();
  const [toast, toastEl] = useToast();
  const [activeId, setActiveId] = useState<string | null>(route.param ?? state.notes[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('all');
  const folders = useMemo(() => [...new Set(state.notes.map((n) => n.folder))], [state.notes]);
  const filtered = state.notes.filter((n) => (folder === 'all' || n.folder === folder) && (`${n.title} ${stripHtml(n.body)} ${n.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())));
  const active = state.notes.find((n) => n.id === activeId) ?? null;

  const [draft, setDraft] = useState<{ title: string; body: string; folder: string; tags: string; linkedTradeId: string; linkedStrategyId: string } | null>(null);
  React.useEffect(() => { if (active) setDraft({ title: active.title, body: active.body, folder: active.folder, tags: active.tags.join(', '), linkedTradeId: active.linkedTradeId ?? '', linkedStrategyId: active.linkedStrategyId ?? '' }); }, [activeId]);

  const newNote = (templateBody = '') => {
    const n = { id: uid('note-'), title: 'Untitled note', body: templateBody, folder: 'Journal', tags: [] as string[], updatedAt: new Date().toISOString() };
    patch((s) => ({ ...s, notes: [n, ...s.notes] }));
    setActiveId(n.id);
    toast('New note created — start writing.');
  };
  const save = () => {
    if (!active || !draft) return;
    if (!draft.title.trim()) { toast('Give the note a title first.'); return; }
    // HTML bodies are sanitised on save; untouched legacy plain-text stays as-is.
    const body = looksLikeHtml(draft.body) ? sanitizeHtml(draft.body) : draft.body;
    patch((s) => ({ ...s, notes: s.notes.map((n) => n.id === active.id ? { ...n, title: draft.title.trim(), body, folder: draft.folder || 'Journal', tags: draft.tags.split(',').map((t) => t.trim()).filter(Boolean), linkedTradeId: draft.linkedTradeId || undefined, linkedStrategyId: draft.linkedStrategyId || undefined, updatedAt: new Date().toISOString() } : n) }));
    toast('Note saved.');
  };
  const remove = () => {
    if (!active) return;
    patch((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== active.id) }));
    setActiveId(state.notes.find((n) => n.id !== active.id)?.id ?? null);
    toast('Note deleted.');
  };

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div><h2 className="page-title" style={{ margin: 0 }}>Notebook</h2><p className="page-sub" style={{ margin: '3px 0 0' }}>Session notes, recaps and reviews — searchable, tagged and linked to trades & strategies.</p></div>
        <div className="hrow" style={{ flexWrap: 'wrap' }}>
          {NOTE_TEMPLATES.map((t) => <button key={t.label} className="btn sm" onClick={() => newNote(t.body)}>{t.label}</button>)}
          <button className="btn sm primary" onClick={() => newNote()}><Icon name="plus" size={13} /> New note</button>
        </div>
      </div>

      <div className="toolbar">
        <div className="field grow"><label className="flabel" htmlFor="nb-q">Search notes</label><input id="nb-q" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, body, tags…" /></div>
        <div className="field"><label className="flabel" htmlFor="nb-folder">Folder</label>
          <ModernSelect id="nb-folder" ariaLabel="Folder filter" value={folder} onChange={setFolder} options={[{ value: 'all', label: 'All folders' }, ...folders.map((f) => ({ value: f, label: f }))]} /></div>
      </div>

      <div className="two-col" style={{ gridTemplateColumns: '1fr 1.6fr' }}>
        <div className="stack" style={{ gap: 8 }}>
          {filtered.length === 0 && <div className="card"><EmptyState icon="book" title="No notes found" text="Try another search term, or create a note from a template above." /></div>}
          {filtered.map((n) => (
            <button key={n.id} onClick={() => setActiveId(n.id)} aria-pressed={activeId === n.id} style={{ textAlign: 'left', background: activeId === n.id ? 'var(--panel2)' : 'var(--panel)', border: `1px solid ${activeId === n.id ? 'var(--teal)' : 'var(--border)'}`, borderRadius: 12, padding: '11px 13px', color: 'var(--text)', width: '100%' }}>
              <b className="small">{n.title}</b>
              <span className="tiny muted" style={{ display: 'block', marginTop: 2 }}>{n.folder} · {dateFmt(n.updatedAt)}{n.isDemo ? ' · sample' : ''}</span>
              <span className="tiny muted" style={{ display: 'block', marginTop: 3 }}>{excerpt(n.body, 90) || 'Empty note'}</span>
              {n.tags.length > 0 && <span className="hrow mt8" style={{ flexWrap: 'wrap' }}>{n.tags.map((t) => <span key={t} className="tagchip">{t}</span>)}</span>}
            </button>
          ))}
        </div>

        <div>
          {active && draft ? (
            <section className="card">
              <div className="field"><label className="flabel" htmlFor="nb-title">Title</label><input id="nb-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
              <div className="grid g3">
                <div className="field"><label className="flabel" htmlFor="nb-dfolder">Folder</label><input id="nb-dfolder" value={draft.folder} onChange={(e) => setDraft({ ...draft, folder: e.target.value })} placeholder="Journal" list="nb-folders" /><datalist id="nb-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist></div>
                <div className="field"><label className="flabel" htmlFor="nb-linktrade">Link a trade</label>
                  <ModernSelect id="nb-linktrade" ariaLabel="Link a trade" value={draft.linkedTradeId} onChange={(v) => setDraft({ ...draft, linkedTradeId: v })}
                    options={[{ value: '', label: 'None' }, ...[...state.trades].sort((a, b) => +new Date(b.exitTime) - +new Date(a.exitTime)).slice(0, 40).map((t) => ({ value: t.id, label: `${t.symbol} · ${dateFmt(t.exitTime)} · ${netPnl(t) >= 0 ? '+' : ''}${money(netPnl(t))}` }))]} /></div>
                <div className="field"><label className="flabel" htmlFor="nb-linkstrat">Link a strategy</label>
                  <ModernSelect id="nb-linkstrat" ariaLabel="Link a strategy" value={draft.linkedStrategyId} onChange={(v) => setDraft({ ...draft, linkedStrategyId: v })}
                    options={[{ value: '', label: 'None' }, ...state.strategies.map((s) => ({ value: s.id, label: s.name }))]} /></div>
              </div>
              <div className="field"><label className="flabel" htmlFor="nb-tags">Tags (comma-separated)</label><input id="nb-tags" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} placeholder="weekly, review" /></div>
              <div className="field">
                <label className="flabel">Body — text, formatting & pasted screenshots</label>
                <RichEditor
                  key={active.id}
                  value={draft.body}
                  onChange={(html) => setDraft({ ...draft, body: html })}
                  placeholder="Write your note — press Ctrl+V / ⌘V to paste a screenshot (chart, order flow, …)…"
                  label="Note body"
                />
              </div>
              <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
                <button className="btn primary" onClick={save}><Icon name="check" size={14} /> Save note</button>
                <button className="btn danger" onClick={remove}><Icon name="trash" size={14} /> Delete</button>
                <span style={{ flex: 1 }} />
                {draft.linkedTradeId && <button className="btn sm" onClick={() => go({ name: 'trade', param: draft.linkedTradeId })}>Open linked trade <Icon name="chevR" size={13} /></button>}
                <span className="tiny muted">Last updated {dateFmt(active.updatedAt)}</span>
              </div>
              <hr className="hr" />
              <div className="stat-label">Preview</div>
              <div className="note-preview mt8"><NoteHtml html={draft.body} /></div>
              <p className="tiny muted mt8">Screenshots you paste are JPEG-compressed and stored in this browser alongside the note (demo local storage). Export JSON from Settings → Data to keep them; a production build needs object storage with size/type quotas.</p>
            </section>
          ) : (
            <div className="card"><EmptyState icon="book" title="Select or create a note" text="Notes can link to a specific trade or strategy so the context is never lost." action={<button className="btn primary" onClick={() => newNote()}>New note</button>} /></div>
          )}
        </div>
      </div>
    </div>
  );
}
