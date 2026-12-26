import React, { useMemo, useState } from 'react';
import { Icon, EmptyState, PnL, DirectionPill, useToast, ModernSelect } from '../components/ui';
import { AreaChart, BarChart, Donut } from '../components/charts';
import { FilterBar, useFilters, applyFilters } from '../components/filters';
import { useStore, money, moneySigned, int, download, toCsv } from '../lib/store';
import { computeMetrics, dailyPnl, netPnl, rMultiple, holdingMinutes, groupMetrics, streaks, type Metrics } from '../lib/calc';
import type { Trade } from '../lib/types';

const fmtPF = (m: Metrics) => (m.profitFactor === null ? '∞' : m.profitFactor.toFixed(2));

function TableBreakdown({ title, sub, rows, trades, exportName }: {
  title: string; sub: string; rows: { label: string; metrics: Metrics; counts: number }[]; trades: Trade[]; exportName: string;
}) {
  const { state } = useStore();
  const hidden = state.settings.metricMode === 'hidden';
  const exportCsv = () => {
    download(`${exportName}.csv`, toCsv(rows.map((r) => ({
      group: r.label, trades: r.metrics.count, netPnl: r.metrics.net.toFixed(2), winRate: r.metrics.winRate.toFixed(1),
      profitFactor: fmtPF(r.metrics), expectancy: r.metrics.expectancy.toFixed(2), avgWin: r.metrics.avgWin.toFixed(2),
      avgLoss: r.metrics.avgLoss.toFixed(2), avgR: r.metrics.avgR?.toFixed(2) ?? '', maxDrawdown: r.metrics.maxDrawdown.toFixed(2),
    }))), 'text/csv');
  };
  void trades; void state;
  return (
    <section className="card">
      <div className="hrow between"><div><h3>{title}</h3><div className="sub">{sub}</div></div><button className="btn sm" onClick={exportCsv}><Icon name="download" size={13} /> CSV</button></div>
      <div className="table-wrap mt8" style={{ border: 0 }}>
        <table aria-label={title}><thead><tr>
          <th>Group</th><th className="num">Trades</th><th className="num">Net P&L</th><th className="num">Win %</th>
          <th className="num" title="Gross wins ÷ gross losses">PF</th><th className="num" title="Average net P&L per trade">Expectancy</th>
          <th className="num">Avg R</th><th className="num">Max DD</th>
        </tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td style={{ fontWeight: 650 }}>{r.label}</td>
              <td className="num mono">{r.metrics.count}</td>
              <td className="num">{hidden ? '••••' : <PnL value={r.metrics.net} />}</td>
              <td className="num mono">{r.metrics.winRate.toFixed(1)}%</td>
              <td className="num mono">{hidden ? '••••' : fmtPF(r.metrics)}</td>
              <td className="num mono">{hidden ? '••••' : money(r.metrics.expectancy)}</td>
              <td className="num mono muted">{r.metrics.avgR !== null && !hidden ? `${r.metrics.avgR.toFixed(2)}R` : '—'}</td>
              <td className="num mono muted">{hidden ? '••••' : money(r.metrics.maxDrawdown)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8} className="muted">No data for this breakdown.</td></tr>}
        </tbody></table>
      </div>
    </section>
  );
}

export function Analytics() {
  const { state } = useStore();
  const { f } = useFilters();
  const [tab, setTab] = useState('overview');
  const [toast, toastEl] = useToast();
  const [crossA, setCrossA] = useState('strategy');
  const [crossB, setCrossB] = useState('session');
  const hidden = state.settings.metricMode === 'hidden';

  const trades = useMemo(() => applyFilters(state.trades, f), [state.trades, f]);
  const m = useMemo(() => computeMetrics(trades), [trades]);
  const daily = useMemo(() => dailyPnl(trades), [trades]);
  const st = useMemo(() => streaks(trades), [trades]);
  const strategyName = (t: Trade) => state.strategies.find((s) => s.id === t.strategyId)?.name ?? 'Untagged';
  const accountName = (t: Trade) => state.accounts.find((a) => a.id === t.accountId)?.name ?? '—';

  const cumPoints = useMemo(() => {
    let c = 0; const pts: { label: string; value: number }[] = [];
    for (const [d, v] of [...daily.entries()].sort()) { c += v; pts.push({ label: d, value: c }); }
    return pts;
  }, [daily]);

  // drawdown curve from cumulative
  const ddPoints = useMemo(() => {
    let peak = -Infinity; let c = 0;
    return [...daily.entries()].sort().map(([d, v]) => { c += v; peak = Math.max(peak, c); return { label: d, value: -(peak - c) }; });
  }, [daily]);

  const byStrategy = useMemo(() => groupMetrics(trades, strategyName), [trades, state.strategies]);
  const bySymbol = useMemo(() => groupMetrics(trades, (t) => t.symbol), [trades]);
  const byAsset = useMemo(() => groupMetrics(trades, (t) => t.assetClass), [trades]);
  const byAccount = useMemo(() => groupMetrics(trades, accountName), [trades, state.accounts]);
  const byDirection = useMemo(() => groupMetrics(trades, (t) => t.direction), [trades]);
  const bySession = useMemo(() => groupMetrics(trades, (t) => t.session ?? 'Unknown'), [trades]);
  const byMonth = useMemo(() => groupMetrics(trades, (t) => t.exitTime.slice(0, 7)), [trades]);
  const byTag = useMemo(() => {
    const expanded: Trade[] = [];
    for (const t of trades) (t.tags.length ? t.tags : ['(no tags)']).forEach((tg) => expanded.push({ ...t, _tag: tg } as Trade));
    return groupMetrics(expanded, (t) => (t as Trade & { _tag?: string })._tag ?? '—');
  }, [trades]);

  const dowData = useMemo(() => {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const buckets = Array.from({ length: 7 }, () => [] as Trade[]);
    for (const t of trades) buckets[new Date(t.exitTime).getDay()].push(t);
    return buckets.map((ts, i) => ({ label: names[i], value: computeMetrics(ts).net, count: ts.length }));
  }, [trades]);

  const hourData = useMemo(() => {
    const labels = ['00–06', '06–09', '09–12', '12–15', '15–18', '18–21', '21–24'];
    const buckets = labels.map(() => [] as Trade[]);
    for (const t of trades) { const h = new Date(t.entryTime).getHours(); buckets[h < 6 ? 0 : h < 9 ? 1 : h < 12 ? 2 : h < 15 ? 3 : h < 18 ? 4 : h < 21 ? 5 : 6].push(t); }
    return buckets.map((ts, i) => ({ label: labels[i], value: computeMetrics(ts).net, count: ts.length }));
  }, [trades]);

  const holdingData = useMemo(() => {
    const labels = ['<15m', '15–60m', '1–4h', '4h+'];
    const buckets = labels.map(() => [] as Trade[]);
    for (const t of trades) { const mins = holdingMinutes(t); buckets[mins < 15 ? 0 : mins < 60 ? 1 : mins < 240 ? 2 : 3].push(t); }
    return buckets.map((ts, i) => ({ label: labels[i], value: computeMetrics(ts).net, count: ts.length }));
  }, [trades]);

  const rDist = useMemo(() => {
    const buckets = [
      { label: '< -1R', min: -Infinity, max: -1 }, { label: '-1–0R', min: -1, max: 0 },
      { label: '0–1R', min: 0, max: 1 }, { label: '1–2R', min: 1, max: 2 }, { label: '2R+', min: 2, max: Infinity },
    ];
    return buckets.map((b) => {
      const rows = trades.map(rMultiple).filter((r): r is number => r !== undefined && r >= b.min && r < b.max);
      return { label: b.label, value: rows.length };
    });
  }, [trades]);

  const worstDays = useMemo(() => [...daily.entries()].sort((a, b) => a[1] - b[1]).slice(0, 5), [daily]);
  const plannedVsRealized = useMemo(() => {
    const withStop = trades.filter((t) => rMultiple(t) !== undefined);
    const planned = withStop.filter((t) => (rMultiple(t) ?? 0) < 0).length;
    return { withStop: withStop.length, plannedLosses: planned, worseThanPlanned: withStop.filter((t) => (rMultiple(t) ?? 0) < -1).length, betterThanPlanned: withStop.filter((t) => (rMultiple(t) ?? 0) > 0).length };
  }, [trades]);

  const crossKey = (dim: string, t: Trade): string => dim === 'strategy' ? strategyName(t) : dim === 'session' ? (t.session ?? 'Unknown') : dim === 'symbol' ? t.symbol : dim === 'direction' ? t.direction : dim === 'asset' ? t.assetClass : dim === 'emotion' ? (t.emotion ?? 'Not logged') : '—';
  const crossRows = useMemo(() => groupMetrics(trades, (t) => `${crossKey(crossA, t)} × ${crossKey(crossB, t)}`), [trades, crossA, crossB, state.strategies]);

  const exportAll = () => {
    download(`kyoraku-journal-analytics-${f.from}-${f.to}.csv`, toCsv([
      { metric: 'Net P&L', value: m.net.toFixed(2) }, { metric: 'Gross P&L', value: m.gross.toFixed(2) },
      { metric: 'Win rate %', value: m.winRate.toFixed(1) }, { metric: 'Profit factor', value: fmtPF(m) },
      { metric: 'Expectancy', value: m.expectancy.toFixed(2) }, { metric: 'Trades', value: m.count },
      { metric: 'Max drawdown', value: m.maxDrawdown.toFixed(2) }, { metric: 'Avg win', value: m.avgWin.toFixed(2) },
      { metric: 'Avg loss', value: m.avgLoss.toFixed(2) },
    ]), 'text/csv');
    toast('Summary metrics exported to CSV.');
  };

  if (!trades.length) {
    return (
      <div>
        <h2 className="page-title">Analytics</h2><p className="page-sub">Reports need trades. Nothing matches the current filters yet.</p>
        <FilterBar compact />
        <div className="card"><EmptyState icon="chart" title="Insufficient data" text="Widen the date range or check the account filter. Analytics never invents numbers from thin air." /></div>
      </div>
    );
  }

  const TABS = [['overview', 'Overview'], ['risk', 'Risk & drawdown'], ['breakdowns', 'Breakdowns'], ['strategies', 'Strategy comparison'], ['cross', 'Cross-analysis'], ['definitions', 'Metric definitions']] as const;

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div><h2 className="page-title" style={{ margin: 0 }}>Analytics & reports</h2><p className="page-sub" style={{ margin: '3px 0 0' }}>{int(m.count)} trades · {f.from} → {f.to} · filters below apply to every report</p></div>
        <div className="hrow">
          <button className="btn" onClick={exportAll}><Icon name="download" size={14} /> Export summary CSV</button>
          <button className="btn" onClick={() => window.print()}><Icon name="note" size={14} /> Print report</button>
        </div>
      </div>
      <FilterBar compact />

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card" style={{ padding: 14 }}><div className="stat-label">Net P&L</div><div className="stat-value" style={{ fontSize: 20 }}><PnL value={m.net} hidden={hidden} /></div></div>
        <div className="card" style={{ padding: 14 }}><div className="stat-label">Profit factor</div><div className="stat-value" style={{ fontSize: 20 }}>{hidden ? '••••' : fmtPF(m)}</div></div>
        <div className="card" style={{ padding: 14 }}><div className="stat-label">Expectancy</div><div className="stat-value" style={{ fontSize: 20 }}>{hidden ? '••••' : money(m.expectancy)}</div><div className="tiny muted">per trade</div></div>
        <div className="card" style={{ padding: 14 }}><div className="stat-label">Max drawdown</div><div className="stat-value neg" style={{ fontSize: 20 }}>{hidden ? '••••' : money(m.maxDrawdown)}</div><div className="tiny muted">peak-to-trough</div></div>
      </div>

      <div className="tabs" role="tablist" aria-label="Analytics sections">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === 'overview' && (
        <div className="stack">
          <div className="two-col">
            <section className="card"><h3>Cumulative P&L curve</h3><div className="sub">Running net P&L over the filtered range.</div><div className="mt8"><AreaChart points={cumPoints} format={(v) => moneySigned(v)} color={m.net >= 0 ? '#0A9763' : '#E5484D'} /></div></section>
            <section className="card">
              <h3>Win vs loss</h3><div className="sub">Distribution of outcomes in this view.</div>
              <div className="hrow mt14" style={{ justifyContent: 'center', gap: 20, flexWrap: 'wrap' }}>
                <Donut winPct={m.winRate} />
                <div className="small">
                  <div>Avg win <b className="pos">{hidden ? '••••' : money(m.avgWin)}</b></div>
                  <div className="mt8">Avg loss <b className="neg">{hidden ? '••••' : money(m.avgLoss)}</b></div>
                  <div className="mt8 muted">Best streak {st.winStreak}W · worst {st.lossStreak}L</div>
                  <div className="mt8 muted">Biggest win {hidden ? '••••' : money(m.best)} · biggest loss <span className="neg">{hidden ? '••••' : money(m.worst)}</span></div>
                </div>
              </div>
            </section>
          </div>
          <div className="two-col">
            <section className="card"><h3>Performance by day of week</h3><div className="sub">Net P&L grouped by exit weekday.</div><div className="mt8"><BarChart data={dowData} format={(v) => moneySigned(v)} /></div></section>
            <section className="card"><h3>Performance by time of day</h3><div className="sub">Net P&L grouped by entry hour (journal timezone).</div><div className="mt8"><BarChart data={hourData} format={(v) => moneySigned(v)} /></div></section>
          </div>
          <div className="two-col">
            <section className="card"><h3>Holding-time analysis</h3><div className="sub">Where does the money come from — quick scalps or longer holds?</div><div className="mt8"><BarChart data={holdingData} format={(v) => moneySigned(v)} /></div></section>
            <section className="card"><h3>R-multiple distribution</h3><div className="sub">Only trades with a stop loss defined ({plannedVsRealized.withStop} of {m.count}).</div><div className="mt8">{
              plannedVsRealized.withStop
                ? <BarChart data={rDist.map((r) => ({ label: r.label, value: r.value }))} format={(v) => `${v} trades`} />
                : <p className="muted small mt8">No trade in this view has a stop loss, so R-multiples can’t be computed. Add stops on the trade page to unlock this report.</p>
            }</div></section>
          </div>
        </div>
      )}

      {tab === 'risk' && (
        <div className="stack">
          <div className="two-col">
            <section className="card"><h3>Drawdown curve</h3><div className="sub">Distance below the running peak. Max drawdown here: <b>{hidden ? '••••' : money(m.maxDrawdown)}</b>.</div><div className="mt8"><AreaChart points={ddPoints} format={(v) => moneySigned(v)} color="#E5484D" /></div></section>
            <section className="card">
              <h3>Planned vs realised risk</h3>
              <p className="prose mt8">Of <b>{plannedVsRealized.withStop}</b> trades with a defined stop: <b>{plannedVsRealized.worseThanPlanned}</b> lost more than −1R (slippage, moved stops or oversized exits), <b>{plannedVsRealized.betterThanPlanned}</b> finished profitable. Planned risk is |entry − stop| × quantity; realised R is net P&L ÷ planned risk.</p>
              <hr className="hr" />
              <h4 style={{ margin: '0 0 8px' }}>Worst days by daily P&L</h4>
              {worstDays.map(([d, v]) => (
                <div key={d} className="hrow between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span className="small mono">{d}</span><PnL value={v} hidden={hidden} />
                </div>
              ))}
              {!worstDays.length && <p className="muted small">No daily data in this range.</p>}
              <p className="tiny muted mt8">Daily-loss discipline: compare each day against your own max-loss rule in the journal — Kyoraku Journal reports, it does not enforce.</p>
            </section>
          </div>
          <TableBreakdown title="Drawdown & expectancy by account" sub="Separate accounts are never silently blended — filter or compare them here." rows={byAccount} trades={trades} exportName="by-account" />
        </div>
      )}

      {tab === 'breakdowns' && (
        <div className="stack">
          <TableBreakdown title="By instrument / symbol" sub="Every symbol with a trade in view." rows={bySymbol} trades={trades} exportName="by-symbol" />
          <div className="two-col">
            <TableBreakdown title="By asset class" sub="Stocks, options, futures, forex, crypto, indices." rows={byAsset} trades={trades} exportName="by-asset" />
            <TableBreakdown title="By direction" sub="Long vs short outcomes." rows={byDirection} trades={trades} exportName="by-direction" />
          </div>
          <div className="two-col">
            <TableBreakdown title="By session" sub="Session recorded on each trade." rows={bySession} trades={trades} exportName="by-session" />
            <TableBreakdown title="By month" sub="Monthly net and consistency." rows={byMonth} trades={trades} exportName="by-month" />
          </div>
          <TableBreakdown title="By tag" sub="A trade with several tags appears under each one." rows={byTag} trades={trades} exportName="by-tag" />
        </div>
      )}

      {tab === 'strategies' && (
        <div className="stack">
          <TableBreakdown title="Strategy comparison" sub="Trade count, net P&L, win rate, profit factor, expectancy, average R and drawdown per strategy." rows={byStrategy} trades={trades} exportName="by-strategy" />
          <section className="card">
            <h3>Rule adherence by strategy</h3>
            <p className="sub">Share of trades where you marked “followed the plan”.</p>
            <div className="mt8">
              {state.strategies.filter((s) => !s.archived).map((s) => {
                const ts = trades.filter((t) => t.strategyId === s.id);
                const logged = ts.filter((t) => typeof t.adheredToPlan === 'boolean');
                const pctv = logged.length ? Math.round((logged.filter((t) => t.adheredToPlan).length / logged.length) * 100) : null;
                return (
                  <div key={s.id} className="bar-row">
                    <span><span className="legend-dot" style={{ background: s.color, marginRight: 7 }} />{s.name}</span>
                    <span className="meter"><i style={{ width: `${pctv ?? 0}%` }} /></span>
                    <span className="mono small" style={{ textAlign: 'right' }}>{pctv === null ? 'not logged' : `${pctv}% (${logged.length})`}</span>
                  </div>
                );
              })}
              {!state.strategies.length && <p className="muted small">No strategies defined yet.</p>}
            </div>
          </section>
        </div>
      )}

      {tab === 'cross' && (
        <div className="stack">
          <section className="card">
            <h3>Cross-analysis</h3><div className="sub">Combine two dimensions to find pockets of edge — or leaks hiding inside averages.</div>
            <div className="hrow mt14" style={{ flexWrap: 'wrap' }}>
              <div className="field" style={{ marginBottom: 0 }}><label className="flabel" htmlFor="cx-a">Dimension A</label>
                <ModernSelect id="cx-a" ariaLabel="Dimension A" value={crossA} onChange={setCrossA} options={['strategy', 'session', 'symbol', 'direction', 'asset', 'emotion'].map((d) => ({ value: d, label: d }))} /></div>
              <span className="muted" style={{ paddingTop: 18 }}>×</span>
              <div className="field" style={{ marginBottom: 0 }}><label className="flabel" htmlFor="cx-b">Dimension B</label>
                <ModernSelect id="cx-b" ariaLabel="Dimension B" value={crossB} onChange={setCrossB} options={['strategy', 'session', 'symbol', 'direction', 'asset', 'emotion'].map((d) => ({ value: d, label: d }))} /></div>
            </div>
          </section>
          <TableBreakdown title={`${crossA} × ${crossB}`} sub="Each cell is its own mini-report. Small cells are noisy — treat them as leads, not proof." rows={crossRows} trades={trades} exportName={`cross-${crossA}-${crossB}`} />
          <div className="notice"><Icon name="info" size={15} /><span>Sample-size caution: a cell with 3 trades can look amazing or terrible by chance. Prefer cells with 20+ trades before changing rules.</span></div>
        </div>
      )}

      {tab === 'definitions' && (
        <section className="card">
          <h3>Metric definitions</h3>
          <div className="prose mt8" style={{ display: 'grid', gap: 10 }}>
            {[
              ['Net P&L', 'Gross P&L minus all recorded fees/commissions for closed trades in the filtered view.'],
              ['Win rate', 'Share of closed trades with net P&L > 0. Breakeven trades (exactly 0) count as neither wins nor losses in streaks.'],
              ['Profit factor', 'Gross profit ÷ gross loss (absolute). Above 1.0 means wins outweigh losses in money terms. “∞” appears only when there are wins and zero losses.'],
              ['Expectancy', 'Mean net P&L per trade in the view. Positive expectancy is necessary but not sufficient — variance and drawdown matter too.'],
              ['Average win / loss', 'Mean net P&L of winning trades / losing trades respectively.'],
              ['Max drawdown', 'Largest peak-to-trough decline of the cumulative net P&L curve, ordered by exit time.'],
              ['R-multiple', 'Net P&L ÷ planned risk, where planned risk = |entry − stop loss| × quantity. Undefined when no stop is recorded — never guessed.'],
              ['Holding time', 'Exit timestamp minus entry timestamp, bucketed for the holding-time report.'],
              ['Consistency Score', 'Kyoraku Journal’s original composite (dashboard): profit-factor health 30%, drawdown control 25%, plan adherence 20%, win-rate balance 15%, sample confidence 10%. It describes past journal data only.'],
            ].map(([k, v]) => <div key={k}><b>{k}.</b> {v}</div>)}
          </div>
        </section>
      )}
    </div>
  );
}

export { DirectionPill as _DirectionPill };
