import React, { useMemo, useState } from 'react';
import { Icon, StatCard, PnL, DirectionPill, Meter, EmptyState, Switch, useToast } from '../components/ui';
import { AreaChart, BarChart, Donut } from '../components/charts';
import { FilterBar, useFilters, applyFilters } from '../components/filters';
import { useStore, money, moneySigned, int, dateFmt } from '../lib/store';
import { useNav } from '../lib/nav';
import { computeMetrics, dailyPnl, consistencyScore, netPnl, streaks } from '../lib/calc';
import { excerpt, looksLikeHtml, escapeHtml, sanitizeHtml } from '../lib/noteHtml';
import { RichEditor } from '../components/editor';

/* ================= DASHBOARD ================= */
export function Dashboard() {
  const { state, patch } = useStore();
  const { f } = useFilters();
  const { go } = useNav();
  const [toast, toastEl] = useToast();
  const [showWidgets, setShowWidgets] = useState(false);
  const hidden = state.settings.metricMode === 'hidden';
  const cur = state.settings.baseCurrency;

  const trades = useMemo(() => applyFilters(state.trades, f), [state.trades, f]);
  const m = useMemo(() => computeMetrics(trades), [trades]);
  const daily = useMemo(() => dailyPnl(trades), [trades]);
  const cs = useMemo(() => consistencyScore(trades), [trades]);
  const st = useMemo(() => streaks(trades), [trades]);

  const cumPoints = useMemo(() => {
    let c = 0;
    return [...daily.entries()].sort().map(([d, v]) => { c += v; return { label: d, value: c }; });
  }, [daily]);
  const dailyBars = useMemo(() => [...daily.entries()].sort().map(([d, v]) => ({ label: d.slice(5), value: v })), [daily]);

  const recent = [...trades].sort((a, b) => +new Date(b.exitTime) - +new Date(a.exitTime)).slice(0, 6);
  const recentNotes = state.notes.slice(0, 4);
  const propAccounts = state.accounts.filter((a) => a.type !== 'Personal');

  const widget = (key: string) => state.settings.widgets[key] !== false;
  const setWidget = (key: string, v: boolean) =>
    patch((s) => ({ ...s, settings: { ...s.settings, widgets: { ...s.settings.widgets, [key]: v } } }));

  const metricValue = (currencyVal: number, pctVal: string, rVal: string) => {
    if (hidden) return '••••••';
    if (state.settings.metricMode === 'percent') return pctVal;
    if (state.settings.metricMode === 'r') return rVal;
    return money(currencyVal, cur);
  };

  const monthName = new Date().toLocaleString('en-GB', { month: 'long' });
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (state.settings.displayName || state.user?.name || '').trim().split(/\s+/)[0];
  const lastImport = state.importBatches[0];

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>{greet}{firstName ? `, ${firstName}` : ''}!</h2>
          <p className="page-sub" style={{ margin: '3px 0 0' }}>
            {int(m.count)} trades in view · {f.from} → {f.to} · Sample demo data
            {lastImport ? ` · Last import was made: ${dateFmt(lastImport.at)} ${new Date(lastImport.at).toLocaleTimeString()}` : ''}
          </p>
        </div>
        <div className="hrow" style={{ flexWrap: 'wrap' }}>
          <div className="seg" role="group" aria-label="Metric display mode">
            {([['currency', 'Currency'], ['percent', '%'], ['r', 'R'], ['hidden', 'Hidden']] as const).map(([k, label]) => (
              <button key={k} className={state.settings.metricMode === k ? 'active' : ''} aria-pressed={state.settings.metricMode === k}
                onClick={() => patch((s) => ({ ...s, settings: { ...s.settings, metricMode: k } }))}>{label}</button>
            ))}
          </div>
          <button className="btn sm" onClick={() => setShowWidgets((v) => !v)} aria-expanded={showWidgets}><Icon name="grid" size={14} /> Edit widgets</button>
          <button className="btn sm primary" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={14} /> Import trades</button>
        </div>
      </div>

      {showWidgets && (
        <div className="card mb0" style={{ marginBottom: 14 }}>
          <h3>Dashboard widgets</h3><p className="sub">Toggle sections on or off. Layout reflows automatically on smaller screens.</p>
          <div className="grid g4 mt8">
            {Object.entries({ summary: 'Summary cards', dailyChart: 'Daily P&L chart', cumulative: 'Cumulative P&L', calendar: 'Performance calendar', consistency: 'Consistency score', recentTrades: 'Recent trades', recentNotes: 'Recent notes', propProgress: 'Prop progress' }).map(([k, label]) => (
              <label key={k} className="hrow" style={{ gap: 8 }}><Switch checked={widget(k)} onChange={(v) => setWidget(k, v)} label={label} /><span className="small">{label}</span></label>
            ))}
          </div>
        </div>
      )}

      <FilterBar />

      {m.count === 0 ? (
        <div className="card"><EmptyState icon="chart" title="Nothing matches these filters" text="No closed trades fall inside the current account, market and date filters. Widen the range, clear the symbol search, or import trades." action={<button className="btn primary" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={15} /> Import trades</button>} /></div>
      ) : (
        <>
          {widget('summary') && (
            <div className="grid g4" style={{ marginBottom: 14 }}>
              <StatCard label="Net P&L" icon="trend" value={metricValue(m.net, `${m.net >= 0 ? '+' : ''}${m.net.toFixed(0)}`, m.avgR !== null ? `${m.avgR.toFixed(2)}R avg` : '—')}
                delta={<><PnL value={m.net} currency={cur} hidden={hidden} /> · gross {hidden ? '••••' : moneySigned(m.gross, cur)}</>} deltaTone={m.net >= 0 ? 'pos' : 'neg'} />
              <StatCard label="Win rate" icon="target" value={hidden ? '••••' : `${m.winRate.toFixed(1)}%`}
                delta={<>{m.wins}W · {m.losses}L{m.count - m.wins - m.losses > 0 ? ` · ${m.count - m.wins - m.losses} BE` : ''}</>} hint={`Current streak: ${st.current.length} ${st.current.type}${st.current.length ? 's' : ''}`.replace('s', st.current.type === 'win' ? ' wins' : ' losses')} />
              <StatCard label="Profit factor" icon="chart" value={hidden ? '••••' : m.profitFactor === null ? '∞ (no losses)' : m.profitFactor.toFixed(2)}
                delta={m.profitFactor !== null && m.profitFactor >= 1 ? 'Gross wins exceed gross losses' : 'Gross losses exceed gross wins'} deltaTone={m.profitFactor === null || (m.profitFactor ?? 0) >= 1 ? 'pos' : 'neg'} />
              <StatCard label="Expectancy / trade" icon="zap" value={metricValue(m.expectancy, `${m.expectancy >= 0 ? '+' : ''}${m.expectancy.toFixed(0)}`, m.avgR !== null ? `${m.avgR.toFixed(2)}R` : '—')}
                delta={`Avg win ${hidden ? '••••' : money(m.avgWin, cur)} · Avg loss ${hidden ? '••••' : money(m.avgLoss, cur)}`} />
              <StatCard label="Max drawdown" icon="shield" value={metricValue(m.maxDrawdown, '—', '—')}
                delta="Peak-to-trough on the cumulative curve" hint="Worst peak-to-trough decline in this view." />
              <StatCard label="Trades" icon="list" value={int(m.count)} delta={`Fees paid ${hidden ? '••••' : money(m.fees, cur)}`} />
              <StatCard label="Best / worst trade" icon="trend" value={hidden ? '••••' : money(m.best, cur)} delta={<>Worst: <span className="neg mono">{money(m.worst, cur)}</span></>} />
              <StatCard label="Avg R-multiple" icon="target" value={m.avgR === null || hidden ? '—' : `${m.avgR.toFixed(2)}R`} delta="Only trades with a stop loss defined" hint="R = net P&L ÷ planned risk from the stop." />
            </div>
          )}

          <div className="two-col" style={{ marginBottom: 14 }}>
            {widget('dailyChart') && (
              <section className="card">
                <div className="hrow between"><div><h3>Daily P&L</h3><div className="sub">Net P&L per trading day (by exit date)</div></div><button className="btn sm ghost" onClick={() => go({ name: 'analytics' })}>All reports <Icon name="chevR" size={13} /></button></div>
                <div className="mt8"><BarChart data={dailyBars} format={(v) => moneySigned(v, cur, hidden)} /></div>
              </section>
            )}
            {widget('cumulative') && (
              <section className="card">
                <h3>Cumulative P&L</h3><div className="sub">Running net P&L across the selected range — drawdowns are the dips.</div>
                <div className="mt8"><AreaChart points={cumPoints} format={(v) => money(v, cur, hidden)} color={m.net >= 0 ? '#6156d8' : '#f04438'} /></div>
              </section>
            )}
          </div>

          <div className="two-col" style={{ marginBottom: 14 }}>
            {widget('consistency') && (
              <section className="card">
                <div className="hrow between"><div><h3>Trading Consistency Score</h3><div className="sub">Original composite — inputs shown, never a guarantee.</div></div><span className="pill teal">EXPLAINED</span></div>
                <div className="hrow mt14" style={{ alignItems: 'flex-start', gap: 18, flexWrap: 'wrap' }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}>{hidden ? '•' : cs.score}</div>
                    <div className="tiny muted">/ 100</div>
                    <div style={{ width: 150, marginTop: 8 }}><Meter value={cs.score} tone={cs.score < 40 ? 'red' : cs.score < 65 ? 'amber' : ''} label="Consistency score" /></div>
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    {([
                      ['Profit-factor health (30%)', cs.profitFactorHealth],
                      ['Drawdown control (25%)', cs.drawdownControl],
                      ['Plan adherence (20%)', cs.adherence],
                      ['Win-rate balance (15%)', cs.winRateBalance],
                      ['Sample confidence (10%)', cs.sampleConfidence],
                    ] as const).map(([label, v]) => (
                      <div key={label} className="hrow" style={{ marginBottom: 7 }}>
                        <span className="small" style={{ width: 190 }}>{label}</span>
                        <span style={{ flex: 1 }}><Meter value={v} /></span>
                        <span className="mono small" style={{ width: 40, textAlign: 'right' }}>{v}</span>
                      </div>
                    ))}
                    <p className="tiny muted" style={{ marginTop: 8 }}>{cs.note} With few trades, sample confidence stays low on purpose.</p>
                  </div>
                </div>
              </section>
            )}
            <section className="card">
              <div className="hrow between"><div><h3>Win / loss</h3><div className="sub">{m.wins} wins vs {m.losses} losses in view</div></div><button className="btn sm ghost" onClick={() => go({ name: 'analytics' })}>Breakdowns</button></div>
              <div className="hrow mt14" style={{ justifyContent: 'center', gap: 22, flexWrap: 'wrap' }}>
                <Donut winPct={m.winRate} />
                <div className="small">
                  <div><span className="legend-dot" style={{ background: '#34d399' }} /> Wins <b className="pos">{int(m.wins)}</b></div>
                  <div className="mt8"><span className="legend-dot" style={{ background: '#fb7185' }} /> Losses <b className="neg">{int(m.losses)}</b></div>
                  <div className="mt8 muted">Best win streak {st.winStreak} · worst loss streak {st.lossStreak}</div>
                </div>
              </div>
            </section>
          </div>

          <div className="two-col">
            <div className="stack">
              {widget('recentTrades') && (
                <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div className="hrow between" style={{ padding: '14px 16px 6px' }}><h3>Recent trades</h3><button className="btn sm ghost" onClick={() => go({ name: 'trades' })}>Open trade log <Icon name="chevR" size={13} /></button></div>
                  <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
                    <table aria-label="Recent trades">
                      <thead><tr><th>Symbol</th><th>Setup</th><th>Direction</th><th className="num">Net P&L</th><th className="num">R</th></tr></thead>
                      <tbody>
                        {recent.map((t) => {
                          const strat = state.strategies.find((s) => s.id === t.strategyId);
                          const risk = t.stopLoss ? Math.abs(t.entryPrice - t.stopLoss) * t.quantity : 0;
                          const r = risk ? netPnl(t) / risk : undefined;
                          return (
                            <tr key={t.id} className="clickable" onClick={() => go({ name: 'trade', param: t.id })}>
                              <td className="mono" style={{ fontWeight: 700 }}>{t.symbol}</td>
                              <td className="muted">{strat?.name ?? '—'}</td>
                              <td><DirectionPill dir={t.direction} /></td>
                              <td className="num"><PnL value={netPnl(t)} currency={t.currency} hidden={hidden} /></td>
                              <td className="num mono muted">{!hidden && r !== undefined ? `${r.toFixed(2)}R` : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              {widget('propProgress') && propAccounts.length > 0 && (
                <section className="card">
                  <div className="hrow between"><div><h3>Prop challenges — {monthName}</h3><div className="sub">Rules you configured yourself. Not an official rule interpretation.</div></div><button className="btn sm ghost" onClick={() => go({ name: 'prop' })}>Manage <Icon name="chevR" size={13} /></button></div>
                  <div className="stack mt8" style={{ gap: 10 }}>
                    {propAccounts.map((a) => {
                      const at = state.trades.filter((t) => t.accountId === a.id && t.status === 'Closed');
                      const pnl = at.reduce((s, t) => s + netPnl(t), 0);
                      const target = a.profitTarget ?? 0;
                      const pctv = target ? Math.min(100, Math.max(0, (pnl / target) * 100)) : 0;
                      return (
                        <div key={a.id}>
                          <div className="hrow between"><span className="small" style={{ fontWeight: 700 }}>{a.name}</span><span className="mono small"><PnL value={pnl} hidden={hidden} /> {target ? `of ${money(target, a.baseCurrency)} target` : ''}</span></div>
                          <div className="mt8"><Meter value={pctv} tone={pnl < 0 ? 'red' : ''} label={`${a.name} progress`} /></div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
            <div className="stack">
              {widget('calendar') && <MiniCalendar onOpenDay={() => go({ name: 'calendar' })} />}
              {widget('recentNotes') && (
                <section className="card">
                  <div className="hrow between"><h3>Recent journal notes</h3><button className="btn sm ghost" onClick={() => go({ name: 'notebook' })}>Notebook</button></div>
                  <div className="stack mt8" style={{ gap: 8 }}>
                    {recentNotes.map((n) => (
                      <button key={n.id} className="hrow" style={{ textAlign: 'left', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '9px 11px', color: 'var(--text)', width: '100%' }} onClick={() => go({ name: 'notebook', param: n.id })}>
                        <Icon name="note" size={15} /><span><b className="small">{n.title}</b><br /><span className="tiny muted">{dateFmt(n.updatedAt)} · {n.folder}{excerpt(n.body, 42) ? ` · ${excerpt(n.body, 42)}` : ''}</span></span>
                      </button>
                    ))}
                    {!recentNotes.length && <p className="muted small">No notes yet. Your weekly recap will land here.</p>}
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- mini month calendar reused on dashboard ---------- */
export function MiniCalendar({ onOpenDay }: { onOpenDay?: (date: string) => void }) {
  const { state } = useStore();
  const hidden = state.settings.metricMode === 'hidden';
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const daily = useMemo(() => dailyPnl(state.trades), [state.trades]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of state.trades) if (t.status === 'Closed') m.set(t.exitTime.slice(0, 10), (m.get(t.exitTime.slice(0, 10)) ?? 0) + 1);
    return m;
  }, [state.trades]);
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday start
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(new Date(year, month, -startOffset + i + 1));
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7) cells.push(new Date(year, month + 1, cells.length % 7 === 0 ? 1 : cells[cells.length - 1]!.getDate() + 1));
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthLabel = cursor.toLocaleString('en-GB', { month: 'long', year: 'numeric' });
  return (
    <section className="card">
      <div className="hrow between">
        <div><h3>Performance calendar</h3><div className="sub">{monthLabel} · click a day to journal it</div></div>
        <div className="hrow">
          <button className="icon-btn" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}><Icon name="chevL" size={15} /></button>
          <button className="icon-btn" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}><Icon name="chevR" size={15} /></button>
        </div>
      </div>
      <div className="cal-grid mt8" role="grid" aria-label={`Calendar ${monthLabel}`}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-head">{d}</div>)}
        {cells.map((d, i) => {
          const key = d!.toISOString().slice(0, 10);
          const pnl = daily.get(key);
          const cnt = counts.get(key) ?? 0;
          const cls = pnl === undefined ? '' : pnl > 0.005 ? 'win' : pnl < -0.005 ? 'loss' : 'be';
          const other = d!.getMonth() !== month;
          return (
            <button key={i} className={`cal-cell ${cls}${key === todayStr ? ' today' : ''}${other ? ' other-month' : ''}`}
              onClick={() => onOpenDay?.(key)} aria-label={`${key}${pnl !== undefined ? `, P&L ${pnl}` : ''}`}>
              <span className="d">{d!.getDate()}</span>
              {pnl !== undefined && (
                <>
                  <div className={`pnl ${pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted'}`}>{hidden ? '••••' : moneySigned(pnl, state.settings.baseCurrency)}</div>
                  <div className="cnt">{cnt} trade{cnt === 1 ? '' : 's'}</div>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ================= CALENDAR + DAILY JOURNAL ================= */

/** Append a template block to a journal body — as HTML when the body already is, as text otherwise. */
const appendBody = (current: string, addition: string): string => {
  if (!current) return addition;
  if (looksLikeHtml(current)) return `${current}<br><br>${escapeHtml(addition).replace(/\r?\n/g, '<br>')}`;
  return `${current}\n\n${addition}`;
};

export function CalendarPage() {
  const { state, patch } = useStore();
  const { go } = useNav();
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, toastEl] = useToast();
  const hidden = state.settings.metricMode === 'hidden';
  const daily = useMemo(() => dailyPnl(state.trades), [state.trades]);
  const dayTrades = useMemo(() => selected ? state.trades.filter((t) => t.exitTime.slice(0, 10) === selected || t.entryTime.slice(0, 10) === selected) : [], [selected, state.trades]);
  const m = useMemo(() => computeMetrics(dayTrades.filter((t) => t.exitTime.slice(0, 10) === selected)), [dayTrades, selected]);
  const entry = state.journalDays.find((j) => j.date === selected);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const val = (k: string, fallback = '') => draft[k] ?? (entry as unknown as Record<string, string> | undefined)?.[k] ?? fallback;

  const save = () => {
    if (!selected) return;
    const clean = (v: string) => (looksLikeHtml(v) ? sanitizeHtml(v) : v);
    const next = {
      date: selected,
      preMarketPlan: clean(val('preMarketPlan')), postSessionReview: clean(val('postSessionReview')),
      lessons: clean(val('lessons')), tomorrowFocus: clean(val('tomorrowFocus')), mood: val('mood'),
    };
    patch((s) => ({ ...s, journalDays: [...s.journalDays.filter((j) => j.date !== selected), next].sort((a, b) => b.date.localeCompare(a.date)) }));
    setDraft({});
    toast(`Journal saved for ${selected}.`);
  };

  // Weekly / monthly recap computed on the fly
  const recap = useMemo(() => {
    const now = new Date();
    const isoWeek = (d: Date) => { const t = new Date(d); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); const w = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t.getTime() - w.getTime()) / 86400000 - 3 - ((w.getDay() + 6) % 7)) / 604800000); };
    const weekTrades = state.trades.filter((t) => { const d = new Date(t.exitTime); return d.getFullYear() === now.getFullYear() && isoWeek(d) === isoWeek(now); });
    const monthTrades = state.trades.filter((t) => t.exitTime.slice(0, 7) === now.toISOString().slice(0, 7));
    return { week: computeMetrics(weekTrades), month: computeMetrics(monthTrades) };
  }, [state.trades]);

  const templates: Record<string, { label: string; body: string }[]> = {
    preMarketPlan: [{ label: 'Pre-session checklist', body: 'Levels marked (PDH/PDL · pre-market high/low)\nMax daily loss: ___%\nA+ setups only today\nNews/earnings risks checked ☐' }],
    postSessionReview: [{ label: 'Trade review', body: 'Best trade: why did it work?\nWorst trade: what was the leak?\nDid I follow the plan? ◯ yes ◯ no' }],
    lessons: [{ label: 'Weekly recap prompts', body: 'What repeated this week?\nWhich setup earned its keep?\nOne habit to fix next week:' }],
    tomorrowFocus: [{ label: 'Tomorrow focus', body: 'One setup. One size rule. First-hour patience.' }],
  };

  return (
    <div>
      {toastEl}
      <h2 className="page-title">Calendar & daily journal</h2>
      <p className="page-sub">Daily, weekly and monthly P&L at a glance. Open any day to write the plan, review the session and log lessons.</p>

      <div className="grid g3 mt14 mb0" style={{ marginBottom: 14 }}>
        <div className="card"><div className="stat-label">This week (net)</div><div className="stat-value"><PnL value={recap.week.net} hidden={hidden} /></div><div className="tiny muted">{recap.week.count} trades · win rate {recap.week.winRate.toFixed(1)}%</div></div>
        <div className="card"><div className="stat-label">This month (net)</div><div className="stat-value"><PnL value={recap.month.net} hidden={hidden} /></div><div className="tiny muted">{recap.month.count} trades · profit factor {recap.month.profitFactor?.toFixed(2) ?? '—'}</div></div>
        <div className="card"><div className="stat-label">Journalled days</div><div className="stat-value">{state.journalDays.length}</div><div className="tiny muted">Sessions with a written plan or review</div></div>
      </div>

      <div className="two-col">
        <MiniCalendar onOpenDay={(d) => { setSelected(d); setDraft({}); }} />
        <div className="stack">
          <section className="card">
            <h3>Session recap — custom range</h3>
            <RecapRange />
          </section>
          <section className="card">
            <h3>Templates</h3>
            <p className="sub">Insert a starter template into the open day’s fields below, then edit freely.</p>
            <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
              {Object.entries(templates).flatMap(([field, list]) => list.map((t) => (
                <button key={t.label} className="btn sm" disabled={!selected}
                  onClick={() => setDraft((d) => ({ ...d, [field]: appendBody(val(field), t.body) }))}>{t.label}</button>
              )))}
            </div>
            {!selected && <p className="tiny muted mt8">Select a day on the calendar first.</p>}
          </section>
        </div>
      </div>

      {selected && (
        <section className="card mt14 anim-in" aria-label={`Journal for ${selected}`}>
          <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div><h3 style={{ fontSize: 16 }}>{dateFmt(selected)} — session journal</h3><div className="sub">{m.count ? `${m.count} closed trades · ` : 'No closed trades exited this day.'}{m.count ? <PnL value={m.net} hidden={hidden} /> : null} · win rate {m.winRate.toFixed(1)}%</div></div>
            <div className="hrow">
              <button className="btn sm" onClick={() => go({ name: 'replay', param: selected })}><Icon name="play" size={13} /> Replay day</button>
              <button className="btn sm primary" onClick={save}><Icon name="check" size={13} /> Save journal</button>
            </div>
          </div>
          {dayTrades.length > 0 && (
            <div className="table-wrap mt14" style={{ marginBottom: 14 }}>
              <table aria-label="Trades for selected day"><thead><tr><th>Symbol</th><th>Setup</th><th>Direction</th><th className="num">Net P&L</th><th>Emotion</th><th>Plan?</th></tr></thead>
                <tbody>{dayTrades.map((t) => (
                  <tr key={t.id} className="clickable" onClick={() => go({ name: 'trade', param: t.id })}>
                    <td className="mono" style={{ fontWeight: 700 }}>{t.symbol}</td>
                    <td className="muted">{state.strategies.find((s) => s.id === t.strategyId)?.name ?? '—'}</td>
                    <td><DirectionPill dir={t.direction} /></td>
                    <td className="num"><PnL value={netPnl(t)} hidden={hidden} /></td>
                    <td className="muted">{t.emotion ?? '—'}</td>
                    <td>{typeof t.adheredToPlan === 'boolean' ? (t.adheredToPlan ? <span className="pill green">Followed</span> : <span className="pill red">Deviation</span>) : '—'}</td>
                  </tr>))}
                </tbody></table>
            </div>
          )}
          <div className="grid g2">
            {([
              ['preMarketPlan', 'Pre-market plan', 'Levels, bias, A+ setups, max daily loss… — paste a chart with Ctrl/⌘+V'],
              ['postSessionReview', 'Post-session review', 'What happened vs the plan? Paste your charts here…'],
              ['lessons', 'Lessons learned', 'One lesson, written plainly…'],
              ['tomorrowFocus', 'Tomorrow’s focus', 'Single focus for the next session…'],
            ] as const).map(([k, label, ph]) => (
              <div className="field" key={k}>
                <label className="flabel">{label}</label>
                <RichEditor
                  key={`${selected}-${k}`}
                  value={val(k)}
                  onChange={(html) => setDraft((d) => ({ ...d, [k]: html }))}
                  placeholder={ph}
                  minHeight={150}
                  label={label}
                />
              </div>
            ))}
          </div>
          <div className="field" style={{ maxWidth: 240 }}><label className="flabel" htmlFor="j-mood">Mood / state</label>
            <select id="j-mood" value={val('mood')} onChange={(e) => setDraft((d) => ({ ...d, mood: e.target.value }))}>
              <option value="">Not logged</option>{['Calm', 'Focused', 'Tired', 'Anxious', 'Confident', 'Frustrated'].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="notice"><Icon name="info" size={15} /><span><b>Screenshots:</b> paste chart images straight into the fields above (Ctrl/⌘+V or drag &amp; drop) — they are compressed and stored in this browser with the day’s journal. Trade-level screenshots still attach on the individual trade page.</span></div>
        </section>
      )}
      {!selected && <div className="notice mt14"><Icon name="cal" size={16} /><span>Select any day above to open its session journal — plan, trades and review in one place.</span></div>}
    </div>
  );
}

function RecapRange() {
  const { state } = useStore();
  const [from, setFrom] = useState(() => new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const hidden = state.settings.metricMode === 'hidden';
  const trades = state.trades.filter((t) => t.exitTime.slice(0, 10) >= from && t.exitTime.slice(0, 10) <= to);
  const m = computeMetrics(trades);
  const bestDay = [...dailyPnl(trades).entries()].sort((a, b) => b[1] - a[1])[0];
  const worstDay = [...dailyPnl(trades).entries()].sort((a, b) => a[1] - b[1])[0];
  return (
    <div>
      <div className="grid g2">
        <div className="field"><label className="flabel" htmlFor="rc-from">From</label><input id="rc-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="rc-to">To</label><input id="rc-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      <div className="detail-grid" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
        <div className="kv"><div className="k">Net P&L</div><div className="v"><PnL value={m.net} hidden={hidden} /></div></div>
        <div className="kv"><div className="k">Trades · Win rate</div><div className="v">{m.count} · {m.winRate.toFixed(1)}%</div></div>
        <div className="kv"><div className="k">Best day</div><div className="v small">{bestDay ? `${bestDay[0]} · ${moneySigned(bestDay[1])}` : '—'}</div></div>
        <div className="kv"><div className="k">Worst day</div><div className="v small">{worstDay ? `${worstDay[0]} · ${moneySigned(worstDay[1])}` : '—'}</div></div>
      </div>
      <p className="tiny muted mt8">Use this for weekly/monthly recaps over any custom range — the numbers recompute live from your journal.</p>
    </div>
  );
}
