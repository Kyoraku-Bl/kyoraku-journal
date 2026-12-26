import React, { useMemo, useState } from 'react';
import { Icon, StatCard, PnL, DirectionPill, Meter, EmptyState, Switch, useToast } from '../components/ui';
import { AreaChart, BarChart, Donut, RadarChart, RingProgress, PFGauge, WinLossBar } from '../components/charts';
import { FilterBar, useFilters, applyFilters } from '../components/filters';
import { useStore, money, moneySigned, int, dateFmt } from '../lib/store';
import { useNav } from '../lib/nav';
import {
  computeMetrics, dailyPnl, consistencyScore, netPnl, streaks, groupMetrics,
  dayStats, performanceScore, prevRange, avgHoldMinutes, tradeFrequency,
  weekdayIndex, WEEKDAY_LABELS,
} from '../lib/calc';
import { DASHBOARD_WIDGETS, WIDGET_LABELS, orderedWidgetKeys } from '../lib/widgets';
import { excerpt, looksLikeHtml, escapeHtml, sanitizeHtml } from '../lib/noteHtml';
import { RichEditor } from '../components/editor';
import type { Trade } from '../lib/types';

/* ================= DASHBOARD ================= */
export function Dashboard() {
  const { state, patch } = useStore();
  const { f } = useFilters();
  const { go } = useNav();
  const [toast, toastEl] = useToast();
  const [showWidgets, setShowWidgets] = useState(false);
  const hidden = state.settings.metricMode === 'hidden';
  const cur = state.settings.baseCurrency;

  // One filtered dataset feeds every widget, chart and KPI on this page.
  const trades = useMemo(() => applyFilters(state.trades, f), [state.trades, f]);
  const m = useMemo(() => computeMetrics(trades), [trades]);
  const daily = useMemo(() => dailyPnl(trades), [trades]);
  const cs = useMemo(() => consistencyScore(trades), [trades]);
  const st = useMemo(() => streaks(trades), [trades]);
  const ds = useMemo(() => dayStats(trades), [trades]);
  const ps = useMemo(() => performanceScore(trades), [trades]);

  // Previous period: equally-long window before the active range, same non-date filters.
  const prev = useMemo(() => {
    const r = prevRange(f.from, f.to);
    if (!r) return null;
    const pm = computeMetrics(applyFilters(state.trades, { ...f, from: r.from, to: r.to, range: 'custom' }));
    return pm.count > 0 ? pm : null;
  }, [state.trades, f]);

  const cumPoints = useMemo(() => {
    let c = 0;
    return [...daily.entries()].sort().map(([d, v]) => { c += v; return { label: d, value: c }; });
  }, [daily]);
  const dailyBars = useMemo(() => [...daily.entries()].sort().map(([d, v]) => ({ label: d.slice(5), value: v })), [daily]);
  const dayRange = useMemo(() => {
    const entries = [...daily.entries()];
    if (entries.length === 0) return { best: undefined, worst: undefined };
    let best = entries[0];
    let worst = entries[0];
    for (const e of entries) {
      if (e[1] > best[1]) best = e;
      if (e[1] < worst[1]) worst = e;
    }
    return { best, worst };
  }, [daily]);

  const strategyName = (t: Trade) => state.strategies.find((s) => s.id === t.strategyId)?.name ?? 'Unassigned';
  const byStrategy = useMemo(() => groupMetrics(trades, strategyName).slice(0, 6), [trades, state.strategies]);
  const bySymbol = useMemo(() => groupMetrics(trades, (t) => t.symbol).slice(0, 6), [trades]);
  const byDow = useMemo(() => {
    const buckets = WEEKDAY_LABELS.map((label) => ({ label, net: 0, count: 0, wins: 0 }));
    for (const t of trades) {
      if (t.status !== 'Closed') continue;
      const b = buckets[weekdayIndex(t.exitTime)]!;
      b.net += netPnl(t);
      b.count++;
      if (netPnl(t) > 0) b.wins++;
    }
    return buckets;
  }, [trades]);

  const openPositions = useMemo(() => trades.filter((t) => t.status === 'Open')
    .sort((a, b) => +new Date(b.entryTime) - +new Date(a.entryTime)).slice(0, 5), [trades]);
  const recent = useMemo(() => [...trades].filter((t) => t.status === 'Closed')
    .sort((a, b) => +new Date(b.exitTime) - +new Date(a.exitTime)).slice(0, 6), [trades]);
  const recentNotes = state.notes.slice(0, 4);
  const propAccounts = state.accounts.filter((a) => a.type !== 'Personal');

  const widget = (key: string) => state.settings.widgets[key] !== false;
  const setWidget = (key: string, v: boolean) =>
    patch((s) => ({ ...s, settings: { ...s.settings, widgets: { ...s.settings.widgets, [key]: v } } }));
  const order = useMemo(() => orderedWidgetKeys(state.settings.widgetOrder), [state.settings.widgetOrder]);
  const moveWidget = (key: string, dir: -1 | 1) => {
    const next = [...order];
    const i = next.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    patch((s) => ({ ...s, settings: { ...s.settings, widgetOrder: next } }));
  };
  const resetLayout = () => {
    patch((s) => ({ ...s, settings: { ...s.settings, widgets: {}, widgetOrder: undefined } }));
    setShowWidgets(false);
    toast('Dashboard layout reset to defaults.');
  };

  const metricValue = (currencyVal: number, pctVal: string, rVal: string) => {
    if (hidden) return '••••••';
    if (state.settings.metricMode === 'percent') return pctVal;
    if (state.settings.metricMode === 'r') return rVal;
    return money(currencyVal, cur);
  };
  const fmt = (v: number) => money(v, cur, hidden);

  const monthName = new Date().toLocaleString('en-GB', { month: 'long' });
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (state.settings.displayName || state.user?.name || '').trim().split(/\s+/)[0];
  const lastImport = state.importBatches[0];

  /* ---- Trading insights: real observations from the filtered dataset ---- */
  const insights = useMemo(() => {
    const out: { icon: string; text: string }[] = [];
    if (!m.count) return out;
    const sess = groupMetrics(trades, (t) => t.session ?? 'Unknown');
    const bestSess = sess.find((g) => g.counts >= 3 && g.metrics.net > 0);
    if (bestSess) out.push({ icon: 'clock', text: `${bestSess.label} is your strongest recorded session — ${moneySigned(bestSess.metrics.net, cur)} across ${bestSess.counts} trades.` });
    const bestDow = byDow.filter((b) => b.count >= 3 && b.net > 0).sort((a, b) => b.net - a.net)[0];
    if (bestDow) out.push({ icon: 'cal', text: `${bestDow.label}days have been your most profitable — ${moneySigned(bestDow.net, cur)} from ${bestDow.count} trades.` });
    const withA = trades.filter((t) => typeof t.adheredToPlan === 'boolean');
    if (withA.length >= 3) {
      const followed = withA.filter((t) => t.adheredToPlan).length;
      out.push({ icon: 'check', text: `Plan followed on ${Math.round((followed / withA.length) * 100)}% of ${withA.length} logged trades.` });
    }
    if (st.current.length > 0) out.push({ icon: 'zap', text: `Current run: ${st.current.length} ${st.current.type}${st.current.type === 'win' ? ' win' : ' loss'}${st.current.length === 1 ? '' : 's'} in a row.` });
    const hold = avgHoldMinutes(trades);
    if (hold !== null) out.push({ icon: 'clock', text: `Average hold time ${hold >= 60 ? `${Math.floor(hold / 60)}h ${hold % 60}m` : `${hold}m`} across closed trades.` });
    const freq = tradeFrequency(trades);
    if (freq) out.push({ icon: 'refresh', text: `Trade frequency ≈ ${freq.perWeek.toFixed(1)} per week over ${freq.spanDays} days.` });
    const closed = trades.filter((t) => t.status === 'Closed');
    const withStop = closed.filter((t) => t.stopLoss !== undefined).length;
    if (closed.length >= 3) out.push({ icon: 'shield', text: `Stop loss defined on ${Math.round((withStop / closed.length) * 100)}% of ${closed.length} closed trades.` });
    if (m.count >= 5) out.push({ icon: 'trend', text: `Expectancy ${moneySigned(m.expectancy, cur)} per trade · max drawdown ${money(m.maxDrawdown, cur)}.` });
    return out.slice(0, 5);
  }, [m, trades, byDow, st, cur]);

  const prevHint = (label: string, val: string) =>
    prev ? `${label} ${val}` : 'No trades in the previous period';

  /* ---- widget renderers ---- */
  const renderWidget = (key: string): React.ReactNode => {
    const spanCls = `span-${DASHBOARD_WIDGETS.find((w) => w.key === key)?.span ?? 2}`;
    switch (key) {
      case 'kpi':
        return (
          <div className={spanCls} key={key}>
            <div className="grid g5 kpi-row">
              <StatCard icon="trend" label="Net P&L"
                value={metricValue(m.net, `${m.net >= 0 ? '+' : ''}${m.net.toFixed(0)}`, m.avgR !== null ? `${m.avgR.toFixed(2)}R` : '—')}
                delta={prev ? <>Prev period <span className="mono">{moneySigned(prev.net, cur, hidden)}</span></> : 'No previous-period data'}
                deltaTone={prev ? (prev.net >= 0 ? 'pos' : 'neg') : 'muted'}
                hint={`Gross ${hidden ? '••••' : moneySigned(m.gross, cur)} · fees ${hidden ? '••••' : money(m.fees, cur)}`}>
                {cumPoints.length > 1 && (
                  <AreaChart points={cumPoints.slice(-30)} height={44} labels={false}
                    color={m.net >= 0 ? 'var(--green)' : 'var(--red)'} format={fmt} />
                )}
              </StatCard>

              <StatCard icon="target" label="Trade win rate"
                value={hidden ? '••••' : `${m.winRate.toFixed(1)}%`}
                delta={<>{m.wins}W · {m.losses}L{m.count - m.wins - m.losses > 0 ? ` · ${m.count - m.wins - m.losses} BE` : ''}</>}
                hint={prev ? prevHint('Previous period:', hidden ? '••••' : `${prev.winRate.toFixed(1)}%`) : undefined}>
                <RingProgress value={m.winRate} size={58} ariaLabel={`Trade win rate ${m.winRate.toFixed(1)} percent`} />
              </StatCard>

              <StatCard icon="chart" label="Profit factor"
                value={hidden ? '••••' : m.profitFactor === null ? '∞' : m.profitFactor.toFixed(2)}
                delta={m.profitFactor !== null && m.profitFactor >= 1 ? 'Gross wins exceed gross losses' : 'Gross losses exceed gross wins'}
                deltaTone={m.profitFactor === null || (m.profitFactor ?? 0) >= 1 ? 'pos' : 'neg'}
                hint={prev ? prevHint('Previous period:', hidden ? '••••' : prev.profitFactor === null ? '∞' : prev.profitFactor.toFixed(2)) : undefined}>
                <PFGauge pf={m.profitFactor} size={86} />
              </StatCard>

              <StatCard icon="cal" label="Day win rate"
                value={hidden ? '••••' : `${ds.dayWinRate.toFixed(1)}%`}
                delta={`${ds.profitableDays} green · ${ds.losingDays} red · ${ds.breakevenDays} flat days`}
                hint={`Share of ${ds.tradingDays} trading days that closed up — not the trade win rate (${hidden ? '••••' : `${m.winRate.toFixed(1)}%`}).`}>
                <RingProgress value={ds.dayWinRate} size={58} color="var(--teal)" ariaLabel={`Day win rate ${ds.dayWinRate.toFixed(1)} percent`} />
              </StatCard>

              <StatCard icon="wallet" label="Avg win / loss"
                value={hidden ? '••••••' : (() => {
                  const ratio = m.avgLoss !== 0 ? m.avgWin / Math.abs(m.avgLoss) : null;
                  return ratio !== null && Number.isFinite(ratio) ? `${ratio.toFixed(2)}×` : '—';
                })()}
                delta={<>Avg win <span className="mono pos">{hidden ? '••••' : money(m.avgWin, cur)}</span> · avg loss <span className="mono neg">{hidden ? '••••' : money(m.avgLoss, cur)}</span></>}
                hint="Payoff ratio: average winner ÷ average loser.">
                <WinLossBar avgWin={m.avgWin} avgLoss={m.avgLoss} format={fmt} />
              </StatCard>
            </div>
          </div>
        );

      case 'score':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Performance score</h3><div className="sub">Win rate · avg W/L · profit factor</div></div>
              <span className="pill teal">EXPLAINED</span>
            </div>
            {ps.score === null ? (
              <div className="empty" style={{ padding: '26px 14px' }}>
                <div className="empty-ico"><Icon name="target" size={22} sw={1.7} /></div>
                <div className="big">Not enough data</div>
                <p className="tiny" style={{ maxWidth: 260, margin: '0 auto' }}>{ps.insufficientReason}</p>
              </div>
            ) : (
              <>
                <div className="mt8">
                  <RadarChart axes={[
                    { label: 'Win rate', norm: ps.winRateNorm, display: `${ps.winRate.toFixed(1)}%` },
                    { label: 'Avg W/L', norm: ps.avgWinLossNorm, display: ps.avgWinLossRatio !== null ? `${ps.avgWinLossRatio.toFixed(2)}×` : '—' },
                    { label: 'Profit factor', norm: ps.pfNorm, display: ps.profitFactor !== null ? ps.profitFactor.toFixed(2) : '∞' },
                  ]} />
                </div>
                <div className="score-num"><b>{ps.score}</b><span>/100</span></div>
                <p className="tiny muted" style={{ marginTop: 4 }}>{ps.note}</p>
              </>
            )}
          </section>
        );

      case 'cumulative':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Net cumulative P&amp;L</h3><div className="sub">Equity curve over the filtered range</div></div>
              <button className="btn sm ghost" onClick={() => go({ name: 'analytics' })}>Reports <Icon name="chevR" size={13} /></button>
            </div>
            <div className="mt8">
              <AreaChart points={cumPoints} height={230} format={fmt}
                color={m.net >= 0 ? 'var(--green)' : 'var(--red)'} yFormat={(v) => money(v, cur, hidden)} />
            </div>
          </section>
        );

      case 'dailyChart':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Net daily P&amp;L</h3><div className="sub">Green = profit day · red = loss day</div></div>
              <button className="btn sm ghost" onClick={() => go({ name: 'analytics' })}>All reports</button>
            </div>
            <div className="mt8"><BarChart data={dailyBars} format={(v) => moneySigned(v, cur, hidden)} /></div>
            {dayRange.best && (
              <div className="hrow mt8 tiny muted" style={{ gap: 14, flexWrap: 'wrap' }}>
                <span>Strongest: <b className="pos mono">{dateFmt(dayRange.best[0])} · {hidden ? '••••' : moneySigned(dayRange.best[1], cur)}</b></span>
                <span>Weakest: <b className="neg mono">{dateFmt(dayRange.worst![0])} · {hidden ? '••••' : moneySigned(dayRange.worst![1], cur)}</b></span>
              </div>
            )}
          </section>
        );

      case 'recentTrades':
        return (
          <section className={`card ${spanCls}`} key={key} style={{ padding: 0, overflow: 'hidden' }}>
            <div className="hrow between" style={{ padding: '14px 16px 6px' }}>
              <h3>Recent trades</h3>
              <button className="btn sm ghost" onClick={() => go({ name: 'trades' })}>Trade log <Icon name="chevR" size={13} /></button>
            </div>
            {openPositions.length > 0 && (
              <div className="px16">
                <div className="tiny muted" style={{ fontWeight: 650, marginBottom: 4 }}>OPEN POSITIONS ({openPositions.length})</div>
                {openPositions.map((t) => (
                  <button key={t.id} className="open-row" onClick={() => go({ name: 'trade', param: t.id })}>
                    <span className="mono" style={{ fontWeight: 700 }}>{t.symbol}</span>
                    <DirectionPill dir={t.direction} />
                    <span className="tiny muted mono">in {t.entryPrice} · {dateFmt(t.entryTime)}</span>
                  </button>
                ))}
              </div>
            )}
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
                  {!recent.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 18 }}>No closed trades in this range.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        );

      case 'calendar':
        return <div className={spanCls} key={key}><MiniCalendar trades={trades} onOpenDay={() => go({ name: 'calendar' })} /></div>;

      case 'byStrategy':
      case 'bySymbol': {
        const rows = (key === 'byStrategy' ? byStrategy : bySymbol).map((g) => ({ label: g.label, net: g.metrics.net, count: g.counts, winRate: g.metrics.winRate }));
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>{key === 'byStrategy' ? 'By strategy' : 'By symbol'}</h3>
                <div className="sub">Net P&amp;L across the filtered range</div></div>
              <button className="btn sm ghost" onClick={() => go({ name: 'analytics' })}>Details</button>
            </div>
            {rows.length ? (
              <div className="mt8">
                <NetBars rows={rows} hidden={hidden} cur={cur} />
              </div>
            ) : <p className="muted small mt8">No closed trades in this range.</p>}
          </section>
        );
      }

      case 'winLoss':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Win / loss</h3><div className="sub">{m.wins}W · {m.losses}L · {m.count - m.wins - m.losses}BE in view</div></div>
            </div>
            <div className="hrow mt12" style={{ justifyContent: 'center', gap: 20, flexWrap: 'wrap' }}>
              <Donut winPct={m.winRate} size={120} />
              <div className="small">
                <div><span className="legend-dot" style={{ background: 'var(--green)' }} /> Wins <b className="pos">{int(m.wins)}</b></div>
                <div className="mt8"><span className="legend-dot" style={{ background: 'var(--red)' }} /> Losses <b className="neg">{int(m.losses)}</b></div>
                <div className="mt8 muted">Best win streak {st.winStreak} · worst loss streak {st.lossStreak}</div>
              </div>
            </div>
          </section>
        );

      case 'consistency':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Consistency score</h3><div className="sub">Original composite — inputs shown</div></div>
              <span className="pill teal">EXPLAINED</span>
            </div>
            <div className="hrow mt12" style={{ alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'center' }}>
                <div className="score-num" style={{ marginTop: 0 }}><b>{hidden ? '•' : cs.score}</b><span>/100</span></div>
                <div style={{ width: 130, marginTop: 6 }}><Meter value={cs.score} tone={cs.score < 40 ? 'red' : cs.score < 65 ? 'amber' : ''} label="Consistency score" /></div>
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                {([
                  ['Profit-factor health (30%)', cs.profitFactorHealth],
                  ['Drawdown control (25%)', cs.drawdownControl],
                  ['Plan adherence (20%)', cs.adherence],
                  ['Win-rate balance (15%)', cs.winRateBalance],
                  ['Sample confidence (10%)', cs.sampleConfidence],
                ] as const).map(([label, v]) => (
                  <div key={label} className="hrow" style={{ marginBottom: 6 }}>
                    <span className="tiny" style={{ width: 168 }}>{label}</span>
                    <span style={{ flex: 1 }}><Meter value={v} /></span>
                    <span className="mono tiny" style={{ width: 34, textAlign: 'right' }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
            <p className="tiny muted mt8">{cs.note}</p>
          </section>
        );

      case 'recentNotes':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between"><h3>Journal notes</h3><button className="btn sm ghost" onClick={() => go({ name: 'notebook' })}>Notebook</button></div>
            <div className="stack mt8" style={{ gap: 8 }}>
              {recentNotes.map((n) => (
                <button key={n.id} className="note-row" onClick={() => go({ name: 'notebook', param: n.id })}>
                  <Icon name="note" size={15} />
                  <span><b className="small">{n.title}</b><br /><span className="tiny muted">{dateFmt(n.updatedAt)} · {n.folder}{excerpt(n.body, 42) ? ` · ${excerpt(n.body, 42)}` : ''}</span></span>
                </button>
              ))}
              {!recentNotes.length && <p className="muted small">No notes yet. Your weekly recap will land here.</p>}
            </div>
          </section>
        );

      case 'insights':
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between"><div><h3>Trading insights</h3><div className="sub">Computed from your filtered journal</div></div><Icon name="sparkle" size={16} /></div>
            {insights.length ? (
              <div className="stack mt8" style={{ gap: 9 }}>
                {insights.map((it, i) => (
                  <div key={i} className="insight-row">
                    <span className="stat-ico" style={{ width: 26, height: 26 }}><Icon name={it.icon} size={13} sw={2.2} /></span>
                    <span className="tiny" style={{ color: 'var(--text)', lineHeight: 1.5 }}>{it.text}</span>
                  </div>
                ))}
              </div>
            ) : <p className="muted small mt8">Not enough closed trades in this range to derive insights yet.</p>}
          </section>
        );

      case 'propProgress':
        if (!propAccounts.length) return null;
        return (
          <section className={`card ${spanCls}`} key={key}>
            <div className="hrow between">
              <div><h3>Prop challenges — {monthName}</h3><div className="sub">Rules you configured yourself. Not an official rule interpretation. Progress uses date &amp; market filters per account.</div></div>
              <button className="btn sm ghost" onClick={() => go({ name: 'prop' })}>Manage <Icon name="chevR" size={13} /></button>
            </div>
            <div className="grid g3 mt8">
              {propAccounts.map((a) => {
                const at = applyFilters(state.trades, { ...f, accountId: a.id, range: 'custom' });
                const pnl = at.filter((t) => t.status === 'Closed').reduce((s, t) => s + netPnl(t), 0);
                const target = a.profitTarget ?? 0;
                const pctv = target ? Math.min(100, Math.max(0, (pnl / target) * 100)) : 0;
                return (
                  <div key={a.id} className="prop-tile">
                    <div className="hrow between"><span className="small" style={{ fontWeight: 700 }}>{a.name}</span>
                      <span className="mono small"><PnL value={pnl} hidden={hidden} /></span></div>
                    <div className="mt8"><Meter value={pctv} tone={pnl < 0 ? 'red' : ''} label={`${a.name} progress`} /></div>
                    <div className="tiny muted mt4">{target ? `${pctv.toFixed(0)}% of ${money(target, a.baseCurrency)} target` : 'No profit target configured'}</div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      default:
        return null;
    }
  };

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
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div><h3>Dashboard widgets</h3><p className="sub">Show, hide and reorder — the grid reflows automatically. Preferences save to this browser.</p></div>
            <button className="btn sm" onClick={resetLayout}><Icon name="refresh" size={13} /> Reset layout</button>
          </div>
          <div className="widget-list mt10">
            {order.map((key, i) => (
              <div key={key} className="widget-row">
                <Switch checked={widget(key)} onChange={(v) => setWidget(key, v)} label={WIDGET_LABELS[key]} />
                <span className="small grow">{WIDGET_LABELS[key]}</span>
                <button className="icon-btn" aria-label={`Move ${WIDGET_LABELS[key]} up`} disabled={i === 0}
                  onClick={() => moveWidget(key, -1)}><span className="rot90"><Icon name="chevL" size={14} /></span></button>
                <button className="icon-btn" aria-label={`Move ${WIDGET_LABELS[key]} down`} disabled={i === order.length - 1}
                  onClick={() => moveWidget(key, 1)}><span className="rot90"><Icon name="chevR" size={14} /></span></button>
              </div>
            ))}
          </div>
        </div>
      )}

      <FilterBar />

      {m.count === 0 && !openPositions.length ? (
        <div className="card"><EmptyState icon="chart" title="Nothing matches these filters" text="No closed trades fall inside the current account, market and date filters. Widen the range, clear the symbol search, or import trades." action={<button className="btn primary" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={15} /> Import trades</button>} /></div>
      ) : (
        <div className="dash-grid">
          {order.filter((k) => widget(k)).map(renderWidget)}
        </div>
      )}
    </div>
  );
}

/* ---------- horizontal net-P&L bars (strategy / symbol widgets) ---------- */
function NetBars({ rows, hidden, cur }: { rows: { label: string; net: number; count: number; winRate: number }[]; hidden: boolean; cur: string }) {
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.net)), 1);
  return (
    <div>
      {rows.map((r) => (
        <div className="net-bar" key={r.label}>
          <div className="hrow between" style={{ gap: 8 }}>
            <span className="small" style={{ fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
            <span className="mono tiny" style={{ flex: 'none', color: r.net > 0 ? 'var(--green)' : r.net < 0 ? 'var(--red)' : 'var(--muted)' }}>
              {hidden ? '••••' : moneySigned(r.net, cur)}
            </span>
          </div>
          <div className="wl-track mt4"><i className={r.net >= 0 ? 'wl-win' : 'wl-loss'} style={{ width: `${(Math.abs(r.net) / maxAbs) * 100}%` }} /></div>
          <div className="tiny muted">{r.count} trades · win rate {r.winRate.toFixed(0)}%</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- mini month calendar reused on dashboard & calendar page ---------- */
export function MiniCalendar({ onOpenDay, selected, trades: tradesProp, cursor: cursorProp, onCursorChange }:
  { onOpenDay?: (date: string) => void; selected?: string | null; trades?: Trade[]; cursor?: Date; onCursorChange?: (d: Date) => void }) {
  const { state } = useStore();
  const hidden = state.settings.metricMode === 'hidden';
  const [innerCursor, setInnerCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const cursor = cursorProp ?? innerCursor;
  const setCursor = (d: Date) => { setInnerCursor(d); onCursorChange?.(d); };
  const trades = tradesProp ?? state.trades;
  const daily = useMemo(() => dailyPnl(trades), [trades]);
  const dayInfo = useMemo(() => {
    const info = new Map<string, { count: number; wins: number }>();
    for (const t of trades) {
      if (t.status !== 'Closed') continue;
      const k = t.exitTime.slice(0, 10);
      const e = info.get(k) ?? { count: 0, wins: 0 };
      e.count++;
      if (netPnl(t) > 0) e.wins++;
      info.set(k, e);
    }
    return info;
  }, [trades]);
  const journaled = useMemo(() => new Set(state.journalDays.map((j) => j.date)), [state.journalDays]);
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
  const jumpToday = () => { const n = new Date(); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); };
  return (
    <section className="card cal-wrap">
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><h3>Performance calendar</h3><div className="sub">{monthLabel} · click a day to open its journal</div></div>
        <div className="hrow">
          <button className="btn sm" onClick={jumpToday}>Today</button>
          <button className="icon-btn" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}><Icon name="chevL" size={15} /></button>
          <button className="icon-btn" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}><Icon name="chevR" size={15} /></button>
        </div>
      </div>
      <div className="cal-grid mt8 anim-in" key={monthLabel} role="grid" aria-label={`Calendar ${monthLabel}`}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-head">{d}</div>)}
        {cells.map((d, i) => {
          const key = d!.toISOString().slice(0, 10);
          const pnl = daily.get(key);
          const info = dayInfo.get(key);
          const cnt = info?.count ?? 0;
          const cls = pnl === undefined ? '' : pnl > 0.005 ? 'win' : pnl < -0.005 ? 'loss' : 'be';
          const other = d!.getMonth() !== month;
          return (
            <button key={i} className={`cal-cell ${cls}${key === todayStr ? ' today' : ''}${selected === key ? ' selected' : ''}${other ? ' other-month' : ''}`}
              onClick={() => onOpenDay?.(key)} aria-label={`${dateFmt(key)}${pnl !== undefined ? `, net ${pnl.toFixed(2)}, ${cnt} trades` : ', no closed trades'}${journaled.has(key) ? ', journaled' : ''}`}>
              <span className="d">{d!.getDate()}</span>
              {journaled.has(key) && <span className="n" aria-label="Journaled day" />}
              {pnl !== undefined && (
                <>
                  <div className={`pnl ${pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted'}`}>{hidden ? '••••' : moneySigned(pnl, state.settings.baseCurrency)}</div>
                  <div className="cnt">{cnt} trade{cnt === 1 ? '' : 's'}</div>
                </>
              )}
              <span className="cal-tip" aria-hidden="true">
                <b>{dateFmt(key)}</b>
                <span className="mono">{pnl !== undefined ? (hidden ? 'P&L hidden' : moneySigned(pnl, state.settings.baseCurrency)) : 'No closed trades'}</span>
                {info && <span>{cnt} trade{cnt === 1 ? '' : 's'} · {info.wins}W / {cnt - info.wins}L</span>}
                {journaled.has(key) && <span className="cal-tip-j">Journaled ✓</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="hrow mt10 tiny muted" style={{ gap: 14, flexWrap: 'wrap' }}>
        <span><span className="legend-dot" style={{ background: 'var(--green)' }} />Profit day</span>
        <span><span className="legend-dot" style={{ background: 'var(--red)' }} />Loss day</span>
        <span><span className="legend-dot" style={{ background: 'var(--teal)', borderRadius: '50%' }} />Journaled</span>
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
  const { f } = useFilters();
  const { go } = useNav();
  const [selected, setSelected] = useState<string | null>(null);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [toast, toastEl] = useToast();
  const hidden = state.settings.metricMode === 'hidden';

  // Same global filter set as the dashboard — cells and statistics follow it.
  const trades = useMemo(() => applyFilters(state.trades, f), [state.trades, f]);
  const daily = useMemo(() => dailyPnl(trades), [trades]);
  const dayTrades = useMemo(() => selected ? trades.filter((t) => t.exitTime.slice(0, 10) === selected || t.entryTime.slice(0, 10) === selected) : [], [selected, trades]);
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

  /* ---- statistics scoped to the displayed month + current week (filtered) ---- */
  const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
  const monthTrades = useMemo(() => trades.filter((t) => t.exitTime.slice(0, 7) === monthKey), [trades, monthKey]);
  const monthM = useMemo(() => computeMetrics(monthTrades), [monthTrades]);
  const monthDaily = useMemo(() => [...dailyPnl(monthTrades).entries()].sort((a, b) => b[1] - a[1]), [monthTrades]);
  const monthDs = useMemo(() => dayStats(monthTrades), [monthTrades]);
  const monthJournalled = useMemo(
    () => state.journalDays.filter((j) => j.date.startsWith(monthKey)).length,
    [state.journalDays, monthKey],
  );
  const noTradeDays = useMemo(() => {
    const now = new Date();
    const isCurrent = now.getFullYear() === cursor.getFullYear() && now.getMonth() === cursor.getMonth();
    const elapsed = isCurrent ? now.getDate() : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return Math.max(0, elapsed - monthDs.tradingDays);
  }, [monthDs, cursor]);

  const weekM = useMemo(() => {
    const now = new Date();
    const isoWeek = (d: Date) => { const t = new Date(d); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); const w = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t.getTime() - w.getTime()) / 86400000 - 3 - ((w.getDay() + 6) % 7)) / 604800000); };
    const weekTrades = trades.filter((t) => { const d = new Date(t.exitTime); return d.getFullYear() === now.getFullYear() && isoWeek(d) === isoWeek(now); });
    return computeMetrics(weekTrades);
  }, [trades]);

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
      <p className="page-sub">Daily, weekly and monthly P&amp;L at a glance. Open any day to write the plan, review the session and log lessons. All statistics follow your global filters.</p>

      <div className="mt14" style={{ marginBottom: 14 }}><FilterBar compact /></div>

      <div className="grid g5 mb0" style={{ marginBottom: 10 }}>
        <StatCard icon="clock" label="This week (net)" value={<PnL value={weekM.net} hidden={hidden} />}
          hint={`${weekM.count} trades · win rate ${weekM.winRate.toFixed(1)}%`} />
        <StatCard icon="cal" label={`${cursor.toLocaleString('en-GB', { month: 'long' })} net`}
          value={<PnL value={monthM.net} hidden={hidden} />}
          hint={`${monthM.count} trades · profit factor ${monthM.profitFactor?.toFixed(2) ?? '—'}`} />
        <StatCard icon="zap" label="Best trading day" value={monthDaily[0] ? <PnL value={monthDaily[0][1]} hidden={hidden} /> : '—'}
          hint={monthDaily[0] ? dateFmt(monthDaily[0][0]) : 'No closed trades this month'} />
        <StatCard icon="shield" label="Worst trading day" value={monthDaily[monthDaily.length - 1] ? <PnL value={monthDaily[monthDaily.length - 1][1]} hidden={hidden} /> : '—'}
          hint={monthDaily.length ? dateFmt(monthDaily[monthDaily.length - 1][0]) : 'No closed trades this month'} />
        <StatCard icon="book" label="Journalled days" value={monthJournalled}
          hint={`${monthKey} · plan or review written`} />
      </div>
      <div className="grid g4 mb0" style={{ marginBottom: 14 }}>
        <StatCard icon="list" label="Total trades" value={int(monthM.count)}
          delta={`Win rate ${monthM.winRate.toFixed(1)}%`} deltaTone={monthM.winRate >= 50 ? 'pos' : 'muted'}
          hint={`Fees ${hidden ? '••••' : money(monthM.fees, state.settings.baseCurrency)}`} />
        <StatCard icon="trend" label="Profitable days" value={int(monthDs.profitableDays)}
          hint={`of ${monthDs.tradingDays} trading days this month`} />
        <StatCard icon="info" label="Losing days" value={int(monthDs.losingDays)}
          hint={`${monthDs.breakevenDays} breakeven day${monthDs.breakevenDays === 1 ? '' : 's'} included`} />
        <StatCard icon="cal" label="No-trade days" value={int(noTradeDays)}
          hint="Elapsed month days without a closed trade" />
      </div>

      <div className="two-col">
        <MiniCalendar trades={trades} cursor={cursor} onCursorChange={setCursor}
          onOpenDay={(d) => { setSelected(d); setDraft({}); }} selected={selected} />
        <div className="stack">
          <section className="card">
            <h3>Trading session summary</h3>
            <p className="sub">Net P&amp;L and trade count grouped by entry hour — when your edge actually shows up.</p>
            <SessionSummary trades={trades} />
          </section>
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
            <div><h3 style={{ fontSize: 16 }}>{dateFmt(selected)} — session journal</h3><div className="sub">{m.count ? `${m.count} closed trades · ` : 'No closed trades exited this day.'}{m.count ? <PnL value={m.net} hidden={hidden} /> : null} · win rate {m.winRate.toFixed(1)}%{dayTrades.length > m.count ? ` · ${dayTrades.length - m.count} open` : ''}</div></div>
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
      {!selected && <div className="notice mt14"><Icon name="cal" size={16} /><span>Select any day above to open its session journal — plan, trades and review in one place. Statistics update with the month selector and your global filters.</span></div>}
    </div>
  );
}

function SessionSummary({ trades }: { trades: Trade[] }) {
  const { state } = useStore();
  const hidden = state.settings.metricMode === 'hidden';
  const rows = useMemo(() => {
    const buckets: Record<string, { n: number; pnl: number }> = {
      '00–08 · Asia': { n: 0, pnl: 0 },
      '08–13 · London': { n: 0, pnl: 0 },
      '13–21 · New York': { n: 0, pnl: 0 },
      '21–24 · Late': { n: 0, pnl: 0 },
    };
    for (const t of trades) {
      if (t.status !== 'Closed') continue;
      const h = Number(t.entryTime.slice(11, 13));
      const k = h < 8 ? '00–08 · Asia' : h < 13 ? '08–13 · London' : h < 21 ? '13–21 · New York' : '21–24 · Late';
      const b = buckets[k]!;
      b.n += 1;
      b.pnl += netPnl(t);
    }
    return Object.entries(buckets);
  }, [trades]);
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r[1].pnl)), 1);
  const total = rows.reduce((s, r) => s + r[1].n, 0);
  if (!total) return <p className="muted small mt8">No closed trades in this range.</p>;
  return (
    <div className="mt8">
      {rows.map(([label, b]) => (
        <div className="bar-row mt8" key={label}>
          <span className="small" style={{ width: 118, flex: 'none' }}>{label}</span>
          <span className="track"><i style={{
            width: `${Math.round((Math.abs(b.pnl) / maxAbs) * 100)}%`,
            background: b.pnl > 0 ? 'var(--green)' : b.pnl < 0 ? 'var(--red)' : 'var(--muted2)',
          }} /></span>
          <span className="mono small" style={{ width: 128, textAlign: 'right', flex: 'none', color: b.pnl > 0 ? 'var(--green)' : b.pnl < 0 ? 'var(--red)' : 'var(--muted)' }}>
            {b.n} trade{b.n === 1 ? '' : 's'} · {hidden ? '••••' : moneySigned(b.pnl)}
          </span>
        </div>
      ))}
      <p className="tiny muted mt8">{total} closed trades bucketed by entry hour — bars scale to the largest session.</p>
    </div>
  );
}

function RecapRange() {
  const { state } = useStore();
  const { f } = useFilters();
  const [from, setFrom] = useState(() => new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const hidden = state.settings.metricMode === 'hidden';
  // Own range on top of the global non-date filters — one consistent dataset.
  const trades = useMemo(
    () => applyFilters(state.trades, { ...f, from, to, range: 'custom' }),
    [state.trades, f, from, to],
  );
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
        <div className="kv"><div className="k">Avg R-multiple</div><div className="v small">{m.avgR !== null ? `${m.avgR.toFixed(2)}R` : '—'}</div></div>
        <div className="kv"><div className="k">Expectancy / trade</div><div className="v small">{m.count ? moneySigned(m.expectancy) : '—'}</div></div>
        <div className="kv"><div className="k">Best day</div><div className="v small">{bestDay ? `${bestDay[0]} · ${moneySigned(bestDay[1])}` : '—'}</div></div>
        <div className="kv"><div className="k">Worst day</div><div className="v small">{worstDay ? `${worstDay[0]} · ${moneySigned(worstDay[1])}` : '—'}</div></div>
      </div>
      <p className="tiny muted mt8">Use this for weekly/monthly recaps over any custom range — the numbers recompute live from your journal and respect the global filters.</p>
    </div>
  );
}
