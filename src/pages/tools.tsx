import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, EmptyState, Switch, useToast, Meter, PnL, DirectionPill, ModernSelect } from '../components/ui';
import { CandleChart } from '../components/charts';
import { useStore, money, moneySigned, int, dateFmt, timeFmt, download, toCsv } from '../lib/store';
import { useNav } from '../lib/nav';
import { computeMetrics, consistencyScore, netPnl, rMultiple, demoCandles, groupMetrics, seededRandom } from '../lib/calc';
import { CHALLENGE_INSTRUMENT_OPTIONS, EVALUATION_PHASE_OPTIONS, challengeAccountStats, challengeCashStatus, challengeFinanceByCurrency, challengeInstrumentLabel, DRAWDOWN_TYPE_OPTIONS, drawdownLabel, drawdownTypeOf, evaluationPhaseLabel, isEvaluationPhaseRequired } from '../lib/prop';
import { uid, DEMO_START_PRICES } from '../lib/seed';
import { DASHBOARD_WIDGETS } from '../lib/widgets';
import {
  type EconEvent, type EconCache, type EconStatus, type Importance,
  IMP_LABEL, parseCalendarText, mergeEvents, loadEconCache, saveEconCache, clearEconCache,
  fetchForexFactory, fetchTradingView, fetchCustomFeed, sampleEvents, countdown, eventDate,
} from '../lib/econ';
import { stripHtml, looksLikeHtml, escapeHtml } from '../lib/noteHtml';
import type { Account, ChallengeInstrument, Direction, DrawdownType, EvaluationPhase, SimTrade } from '../lib/types';

/* ================= REPLAY ================= */
export function Replay() {
  const { state, patch } = useStore();
  const { go, route } = useNav();
  const [toast, toastEl] = useToast();
  const [tradeId, setTradeId] = useState<string>(() => state.trades.find((t) => t.id === route.param)?.id ?? state.trades[0]?.id ?? '');
  const [idx, setIdx] = useState(40);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [note, setNote] = useState('');
  const trade = state.trades.find((t) => t.id === tradeId);
  const timer = useRef<number | null>(null);

  const candles = useMemo(() => {
    if (!trade) return demoCandles('SPY', 7, 120, 642);
    const seed = [...trade.symbol].reduce((a, c) => a + c.charCodeAt(0), 0) * 31;
    return demoCandles(trade.symbol, seed, 120, trade.entryPrice);
  }, [trade?.symbol, trade?.entryPrice]);

  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      setIdx((i) => {
        if (i >= candles.length) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 450 / speed);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, speed, candles.length]);

  const markers = trade ? [
    { index: 30, type: trade.direction === 'Long' ? 'entry-long' as const : 'entry-short' as const, label: trade.direction === 'Long' ? `BUY ${trade.entryPrice}` : `SELL ${trade.entryPrice}` },
    { index: 78, type: 'exit' as const, label: `EXIT ${trade.exitPrice}` },
  ] : [];

  const saveNote = () => {
    if (!trade || !note.trim()) return;
    const day = trade.exitTime.slice(0, 10);
    patch((s) => {
      const existing = s.journalDays.find((j) => j.date === day);
      const entry = existing ?? { date: day, preMarketPlan: '', postSessionReview: '', lessons: '', tomorrowFocus: '' };
      const addition = `[Replay ${trade.symbol}] ${note.trim()}`;
      const prev = entry.postSessionReview;
      const joined = !prev
        ? addition
        : looksLikeHtml(prev)
          ? `${prev}<br>${escapeHtml(addition).replace(/\r?\n/g, '<br>')}`
          : `${prev}\n${addition}`;
      const updated = { ...entry, postSessionReview: joined };
      return { ...s, journalDays: [updated, ...s.journalDays.filter((j) => j.date !== day)] };
    });
    setNote('');
    toast('Replay note appended to that day’s journal.');
  };

  return (
    <div>
      {toastEl}
      <h2 className="page-title">Replay workspace</h2>
      <p className="page-sub">Step through a trade candle by candle, hide the future, and write what you see — before judging the outcome.</p>
      <div className="notice amber mt14" role="note"><Icon name="info" size={16} /><span><b>Demo chart data:</b> the candles below are a synthetic series generated in your browser for practice. Kyoraku Journal has no licensed historical market-data feed connected here, so it never fabricates “real” history. Connect a data provider to replay actual sessions.</span></div>

      <div className="toolbar mt14">
        <div className="field grow"><label className="flabel" htmlFor="rp-trade">Trade to replay</label>
          <ModernSelect id="rp-trade" ariaLabel="Trade to replay" value={tradeId} onChange={(v) => { setTradeId(v); setIdx(40); setPlaying(false); }}
            options={[...state.trades].sort((a, b) => +new Date(b.exitTime) - +new Date(a.exitTime)).slice(0, 60).map((t) => ({ value: t.id, label: `${t.symbol} · ${dateFmt(t.exitTime)} · ${t.direction} · ${netPnl(t) >= 0 ? '+' : ''}${money(netPnl(t))}` }))} /></div>
        <div className="field"><span className="flabel">Mode</span><div className="hrow"><span className="pill teal">Trade replay</span><button className="btn sm ghost" onClick={() => go({ name: 'calendar' })}>Day replay via calendar</button></div></div>
      </div>

      {trade ? (
        <div className="two-col">
          <section className="card">
            <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h3>{trade.symbol} — {trade.direction} · entry {trade.entryPrice} → exit {trade.exitPrice}</h3>
              <span className="pill amber">DEMO SERIES</span>
            </div>
            <div className="mt8 chart-box">
              <CandleChart candles={candles} visibleTo={idx} markers={markers} highlightIndex={Math.min(idx - 1, candles.length - 1)} />
            </div>
            <div className="timeline mt8">
              <button className="icon-btn" aria-label="Step back 5 candles" onClick={() => setIdx((i) => Math.max(5, i - 5))}><Icon name="back" size={15} /></button>
              <button className="btn primary sm" onClick={() => { if (idx >= candles.length) setIdx(5); setPlaying((p) => !p); }} aria-label={playing ? 'Pause replay' : 'Play replay'}>
                {playing ? <Icon name="pause" size={14} /> : <Icon name="play" size={14} />} {playing ? 'Pause' : idx >= candles.length ? 'Restart' : 'Play'}
              </button>
              <button className="icon-btn" aria-label="Step forward 1 candle" onClick={() => { setPlaying(false); setIdx((i) => Math.min(candles.length, i + 1)); }}><Icon name="fwd" size={15} /></button>
              <input type="range" min={5} max={candles.length} value={idx} aria-label="Replay position" onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }} style={{ flex: 1, minWidth: 140 }} />
              <span className="mono small muted">candle {idx}/{candles.length}</span>
              <div className="seg" role="group" aria-label="Replay speed">{[0.5, 1, 2, 4].map((s) => <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)} aria-pressed={speed === s}>{s}×</button>)}</div>
            </div>
            <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
              <span className="tiny muted">Tip: pause right before the exit marker and write your decision — only then reveal the outcome. That’s the point of replay.</span>
            </div>
          </section>

          <div className="stack">
            <section className="card">
              <h3>What happened</h3>
              <div className="detail-grid mt8" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="kv"><div className="k">Net P&L</div><div className="v"><PnL value={netPnl(trade)} /></div></div>
                <div className="kv"><div className="k">R-multiple</div><div className="v small">{rMultiple(trade) !== undefined ? `${rMultiple(trade)!.toFixed(2)}R` : '—'}</div></div>
                <div className="kv"><div className="k">Setup</div><div className="v small">{state.strategies.find((s) => s.id === trade.strategyId)?.name ?? '—'}</div></div>
                <div className="kv"><div className="k">Followed plan</div><div className="v small">{typeof trade.adheredToPlan === 'boolean' ? (trade.adheredToPlan ? 'Yes' : 'Deviation') : 'Not logged'}</div></div>
              </div>
              <p className="prose mt8">{trade.notes || 'No notes on this trade yet.'}</p>
            </section>
            <section className="card">
              <h3>Replay notes</h3><div className="sub">Appended to the day journal ({trade.exitTime.slice(0, 10)}).</div>
              <div className="field mt8"><label className="flabel" htmlFor="rp-note">Observation</label><textarea id="rp-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="At candle 55 I was… The stop was…" /></div>
              <button className="btn sm primary" disabled={!note.trim()} onClick={saveNote}><Icon name="check" size={13} /> Save to day journal</button>
              <hr className="hr" />
              <h4 style={{ margin: '0 0 6px' }}>Linked playbook checklist</h4>
              {(state.strategies.find((s) => s.id === trade.strategyId)?.checklist ?? []).map((c) => <div key={c} className="checkline"><Icon name="check" size={14} /><span className="small">{c}</span></div>)}
              {trade.tags.length > 0 && <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>{trade.tags.map((t) => <span key={t} className="tagchip">{t}</span>)}</div>}
            </section>
          </div>
        </div>
      ) : (
        <div className="card mt14"><EmptyState icon="play" title="No trades to replay" text="Import or add a trade first — replay needs at least one journal entry to anchor the markers." /></div>
      )}
    </div>
  );
}

/* ================= BACKTESTING ================= */
interface SimMetrics { count: number; net: number; winRate: number; pf: number | null; expectancy: number; maxDD: number; avgR: number | null }
function simMetrics(ts: SimTrade[]): SimMetrics {
  const pnls = ts.map((t) => t.netPnl);
  const wins = pnls.filter((p) => p > 0), losses = pnls.filter((p) => p < 0);
  const gw = wins.reduce((a, b) => a + b, 0), gl = Math.abs(losses.reduce((a, b) => a + b, 0));
  let cum = 0, peak = 0, dd = 0;
  for (const p of pnls) { cum += p; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); }
  const rs = ts.map((t) => t.rMultiple).filter((r): r is number => r !== undefined);
  return {
    count: ts.length, net: pnls.reduce((a, b) => a + b, 0),
    winRate: ts.length ? (wins.length / ts.length) * 100 : 0,
    pf: gl === 0 ? (gw > 0 ? null : 0) : gw / gl,
    expectancy: ts.length ? pnls.reduce((a, b) => a + b, 0) / ts.length : 0,
    maxDD: dd, avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
  };
}

export function Backtest() {
  const { state, patch } = useStore();
  const [toast, toastEl] = useToast();
  const [symbol, setSymbol] = useState('SPY');
  const [idx, setIdx] = useState(30);
  const [qty, setQty] = useState('10');
  const [stopPct, setStopPct] = useState('0.8');
  const [targetPct, setTargetPct] = useState('2.0');
  const [simTrades, setSimTrades] = useState<SimTrade[]>([]);
  const [strategyId, setStrategyId] = useState('');
  const [openPos, setOpenPos] = useState<null | { direction: Direction; entryIndex: number; entryPrice: number; stopLoss: number; target: number; quantity: number }>(null);
  const [sessionName, setSessionName] = useState('');
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);

  const candles = useMemo(() => demoCandles(symbol, 99 + symbol.length * 13, 140, DEMO_START_PRICES[symbol] ?? 180), [symbol]);
  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => setIdx((i) => { if (i >= candles.length) { setPlaying(false); return i; } return i + 1; }), 380);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, candles.length]);

  const cur = candles[Math.min(idx - 1, candles.length - 1)];
  const m = simMetrics(simTrades);

  const open = (dir: Direction) => {
    if (openPos) { toast('Close the open simulation position first.'); return; }
    const price = cur.close, q = parseFloat(qty) || 1;
    const sp = parseFloat(stopPct) || 0.8, tp = parseFloat(targetPct) || 2;
    const stopLoss = dir === 'Long' ? price * (1 - sp / 100) : price * (1 + sp / 100);
    const target = dir === 'Long' ? price * (1 + tp / 100) : price * (1 - tp / 100);
    setOpenPos({ direction: dir, entryIndex: idx - 1, entryPrice: price, stopLoss, target, quantity: q });
    toast(`Simulated ${dir} opened at ${price.toFixed(2)} · stop ${stopLoss.toFixed(2)} · target ${target.toFixed(2)}`);
  };

  const close = (reason: string) => {
    if (!openPos) return;
    const exitPrice = cur.close;
    const sign = openPos.direction === 'Long' ? 1 : -1;
    const net = sign * (exitPrice - openPos.entryPrice) * openPos.quantity;
    const risk = Math.abs(openPos.entryPrice - openPos.stopLoss) * openPos.quantity;
    const t: SimTrade = {
      id: uid('sim-'), entryIndex: openPos.entryIndex, exitIndex: idx - 1, direction: openPos.direction,
      entryPrice: openPos.entryPrice, exitPrice, quantity: openPos.quantity, stopLoss: openPos.stopLoss, target: openPos.target,
      netPnl: Math.round(net * 100) / 100, rMultiple: risk ? Math.round((net / risk) * 100) / 100 : undefined,
      notes: reason, strategyId: strategyId || undefined, tags: ['backtest'],
    };
    setSimTrades((v) => [...v, t]);
    setOpenPos(null);
    toast(`Closed: ${net >= 0 ? '+' : ''}${money(net)} (${t.rMultiple !== undefined ? `${t.rMultiple}R` : 'no R'}) — ${reason}`);
  };

  const markers: { index: number; type: 'entry-long' | 'entry-short' | 'exit'; label: string }[] = [
    ...(openPos ? [{ index: openPos.entryIndex, type: (openPos.direction === 'Long' ? 'entry-long' : 'entry-short') as 'entry-long' | 'entry-short', label: `${openPos.direction} ${openPos.entryPrice.toFixed(2)}` }] : []),
    ...simTrades.flatMap((t) => [
      { index: t.entryIndex, type: (t.direction === 'Long' ? 'entry-long' : 'entry-short') as 'entry-long' | 'entry-short', label: t.direction },
      { index: t.exitIndex, type: 'exit' as const, label: `${t.netPnl >= 0 ? '+' : ''}${Math.round(t.netPnl)}` },
    ]),
  ];

  const saveSession = () => {
    if (!simTrades.length) { toast('Log at least one simulated trade before saving a session.'); return; }
    const name = sessionName.trim() || `${symbol} manual run · ${new Date().toLocaleDateString()}`;
    patch((s) => ({ ...s, backtestSessions: [{ id: uid('bt-'), name, symbol, trades: simTrades, createdAt: new Date().toISOString() }, ...s.backtestSessions] }));
    setSessionName('');
    toast(`Saved backtest session “${name}”.`);
  };

  return (
    <div>
      {toastEl}
      <h2 className="page-title">Manual backtesting</h2>
      <p className="page-sub">Advance the chart candle by candle, enter simulated trades with stops and targets, and read the same stats as your real journal.</p>
      <div className="notice amber mt14" role="note"><Icon name="info" size={16} /><span><b>Data/provider required for real history:</b> this workspace runs on a clearly labelled <b>synthetic demo series</b>. No multi-year historical dataset or automated rule execution is connected — connect a licensed data provider to backtest real markets. Nothing here claims otherwise.</span></div>

      <div className="toolbar mt14">
        <div className="field"><label className="flabel" htmlFor="bt-sym">Symbol (demo series)</label>
          <ModernSelect id="bt-sym" ariaLabel="Symbol" value={symbol} onChange={(v) => { setSymbol(v); setIdx(30); setOpenPos(null); setSimTrades([]); }}
            options={Object.keys(DEMO_START_PRICES).filter((s) => !s.includes('=')).map((s) => ({ value: s, label: s }))} /></div>
        <div className="field"><label className="flabel" htmlFor="bt-qty">Quantity</label><input id="bt-qty" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} style={{ width: 100 }} /></div>
        <div className="field"><label className="flabel" htmlFor="bt-stop">Stop distance %</label><input id="bt-stop" type="number" step="0.1" value={stopPct} onChange={(e) => setStopPct(e.target.value)} style={{ width: 110 }} /></div>
        <div className="field"><label className="flabel" htmlFor="bt-tgt">Target distance %</label><input id="bt-tgt" type="number" step="0.1" value={targetPct} onChange={(e) => setTargetPct(e.target.value)} style={{ width: 110 }} /></div>
        <div className="field"><label className="flabel" htmlFor="bt-strat">Link strategy</label>
          <ModernSelect id="bt-strat" ariaLabel="Link strategy" value={strategyId} onChange={setStrategyId}
            options={[{ value: '', label: 'None' }, ...state.strategies.filter((s) => !s.archived).map((s) => ({ value: s.id, label: s.name }))]} /></div>
      </div>

      <div className="two-col">
        <section className="card">
          <div className="hrow between"><h3>{symbol} · demo candles</h3><span className="pill amber">SYNTHETIC — NOT MARKET DATA</span></div>
          <div className="mt8 chart-box"><CandleChart candles={candles} visibleTo={idx} markers={markers} highlightIndex={idx - 1} onClickCandle={(i) => { setPlaying(false); setIdx(i + 1); }} /></div>
          <p className="tiny muted">Click any visible candle to jump the playhead. Current close: <b className="mono">{cur.close.toFixed(2)}</b> · {new Date(cur.time).toLocaleString()}</p>
          <div className="timeline mt8">
            <button className="icon-btn" aria-label="Step back" onClick={() => setIdx((i) => Math.max(5, i - 1))}><Icon name="back" size={15} /></button>
            <button className="btn sm" onClick={() => { if (idx >= candles.length) setIdx(5); setPlaying((p) => !p); }}>{playing ? <><Icon name="pause" size={13} /> Pause</> : <><Icon name="play" size={13} /> Play</>}</button>
            <button className="icon-btn" aria-label="Step forward" onClick={() => setIdx((i) => Math.min(candles.length, i + 1))}><Icon name="fwd" size={15} /></button>
            <input type="range" min={5} max={candles.length} value={idx} aria-label="Backtest position" onChange={(e) => setIdx(Number(e.target.value))} style={{ flex: 1, minWidth: 120 }} />
            <span className="mono small muted">{idx}/{candles.length}</span>
          </div>
          <hr className="hr" />
          {openPos ? (
            <div>
              <div className="hrow" style={{ flexWrap: 'wrap' }}>
                <DirectionPill dir={openPos.direction} />
                <span className="small">Entry <b className="mono">{openPos.entryPrice.toFixed(2)}</b> · Stop <b className="mono neg">{openPos.stopLoss.toFixed(2)}</b> · Target <b className="mono pos">{openPos.target.toFixed(2)}</b> · Qty <b>{openPos.quantity}</b></span>
                <span style={{ flex: 1 }} />
                <button className="btn sm lime" onClick={() => close('manual close at market')}><Icon name="check" size={13} /> Close at {cur.close.toFixed(2)}</button>
                <button className="btn sm danger" onClick={() => close('closed at stop (simulated)')}><Icon name="x" size={13} /> Hit stop</button>
                <button className="btn sm primary" onClick={() => close('target reached (simulated)')}><Icon name="target" size={13} /> Hit target</button>
              </div>
              <p className="tiny muted mt8">Floating (demo): <b className="mono">{moneySigned(((openPos.direction === 'Long' ? 1 : -1) * (cur.close - openPos.entryPrice) * openPos.quantity), state.settings.baseCurrency)}</b> — no fees/slippage model in demo.</p>
            </div>
          ) : (
            <div className="hrow" style={{ flexWrap: 'wrap' }}>
              <button className="btn lime" onClick={() => open('Long')}><Icon name="trend" size={14} /> Buy at {cur.close.toFixed(2)}</button>
              <button className="btn danger" onClick={() => open('Short')}><Icon name="trend" size={14} /> Sell at {cur.close.toFixed(2)}</button>
              <span className="tiny muted">Entries use the current candle close. Stop/target distances come from the % fields above.</span>
            </div>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <h3>Backtest results</h3><div className="sub">Simulated trades only — never mixed into your live journal stats.</div>
            <div className="detail-grid mt8" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="kv"><div className="k">Net P&L (sim)</div><div className="v"><PnL value={m.net} /></div></div>
              <div className="kv"><div className="k">Trades · Win rate</div><div className="v small">{m.count} · {m.winRate.toFixed(1)}%</div></div>
              <div className="kv"><div className="k">Profit factor</div><div className="v small">{m.pf === null ? '∞' : m.pf.toFixed(2)}</div></div>
              <div className="kv"><div className="k">Expectancy · Avg R</div><div className="v small">{money(m.expectancy)} · {m.avgR !== null ? `${m.avgR.toFixed(2)}R` : '—'}</div></div>
              <div className="kv"><div className="k">Max drawdown (sim)</div><div className="v small">{money(m.maxDD)}</div></div>
              <div className="kv"><div className="k">R distribution</div><div className="v small">{simTrades.filter((t) => (t.rMultiple ?? 0) >= 1).length} ≥1R · {simTrades.filter((t) => (t.rMultiple ?? 0) < 0).length} &lt;0R</div></div>
            </div>
            <hr className="hr" />
            <div className="hrow">
              <input aria-label="Backtest session name" placeholder="Session name…" value={sessionName} onChange={(e) => setSessionName(e.target.value)} style={{ flex: 1 }} />
              <button className="btn sm primary" onClick={saveSession}>Save session</button>
              <button className="btn sm ghost" onClick={() => { setSimTrades([]); setOpenPos(null); }}>Clear run</button>
            </div>
          </section>
          <section className="card">
            <h3>Simulated trade log</h3>
            {simTrades.length === 0 ? <p className="muted small mt8">No simulated trades yet. Open a position, advance the chart, then close it.</p> : (
              <div className="table-wrap mt8" style={{ border: 0 }}><table aria-label="Simulated trades"><thead><tr><th>Dir.</th><th className="num">Entry → Exit</th><th className="num">Net</th><th className="num">R</th></tr></thead>
                <tbody>{simTrades.map((t) => (
                  <tr key={t.id}><td><DirectionPill dir={t.direction} /></td>
                    <td className="num mono small">{t.entryPrice.toFixed(2)} → {t.exitPrice.toFixed(2)}</td>
                    <td className="num"><PnL value={t.netPnl} /></td><td className="num mono muted">{t.rMultiple !== undefined ? `${t.rMultiple}R` : '—'}</td></tr>
                ))}</tbody></table></div>
            )}
          </section>
        </div>
      </div>

      {state.backtestSessions.length > 0 && (
        <section className="card mt14">
          <h3>Saved sessions — compare runs</h3>
          <div className="table-wrap mt8"><table aria-label="Saved backtest sessions"><thead><tr><th>Session</th><th className="num">Trades</th><th className="num">Net (sim)</th><th className="num">Win %</th><th className="num">PF</th><th className="num">Expectancy</th><th className="num">Max DD</th><th /></tr></thead>
            <tbody>{state.backtestSessions.map((s) => { const sm = simMetrics(s.trades); return (
              <tr key={s.id}><td><b>{s.name}</b><br /><span className="tiny muted">{s.symbol} · {dateFmt(s.createdAt)}</span></td>
                <td className="num mono">{sm.count}</td><td className="num"><PnL value={sm.net} /></td><td className="num mono">{sm.winRate.toFixed(1)}%</td>
                <td className="num mono">{sm.pf === null ? '∞' : sm.pf.toFixed(2)}</td><td className="num mono">{money(sm.expectancy)}</td><td className="num mono">{money(sm.maxDD)}</td>
                <td className="num"><button className="btn sm ghost" aria-label={`Load ${s.name}`} onClick={() => { setSymbol(s.symbol); setSimTrades(s.trades); toast(`Loaded “${s.name}” into the results panel.`); }}>Load</button></td></tr>
            ); })}</tbody></table></div>
        </section>
      )}
    </div>
  );
}

/* ================= PROP ACCOUNTS ================= */
function accountStats(state: ReturnType<typeof Object>, a: Account) { void state; return a; }

export function PropAccounts() {
  const { state, patch } = useStore();
  const [toast, toastEl] = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Account>>({});
  const hidden = state.settings.metricMode === 'hidden';

  const personal = state.accounts.filter((a) => a.type === 'Personal');
  const challenges = state.accounts.filter((a) => a.type !== 'Personal');
  const sel = state.accounts.find((a) => a.id === selectedId) ?? challenges[0] ?? null;
  const financeRows = challengeFinanceByCurrency(challenges, state.trades);
  const statsFor = (a: Account) => challengeAccountStats(a, state.trades);
  const instrumentSummary = (a: Account) => `${challengeInstrumentLabel(a)}${isEvaluationPhaseRequired(a) ? ` · ${evaluationPhaseLabel(a.evaluationPhase)}` : ''}`;

  const saveRules = () => {
    if (!sel) return;
    const next = { ...sel, ...draft, id: sel.id };
    const invalidCashValue = (v: number | undefined) => v !== undefined && (!Number.isFinite(v) || v < 0);
    if (invalidCashValue(next.challengeCost) || invalidCashValue(next.payoutsReceived)) {
      toast('Challenge cost and payouts received must be non-negative numbers.');
      return;
    }
    if (isEvaluationPhaseRequired(next) && next.evaluationPhase !== '1' && next.evaluationPhase !== '2') {
      toast('Select 1 Phase or 2 Phase Evaluation for a CFD challenge.');
      return;
    }
    const nextType = next.drawdownType ?? drawdownTypeOf(next);
    patch((s) => ({
      ...s,
      accounts: s.accounts.map((a) => a.id === sel.id ? {
        ...a, ...draft, id: a.id,
        drawdownType: nextType,
        trailingDrawdown: nextType !== 'static',
        challengeInstrument: next.challengeInstrument,
        evaluationPhase: isEvaluationPhaseRequired(next) ? next.evaluationPhase : undefined,
      } : a),
    }));
    setDraft({});
    toast(`Rules updated for “${sel.name}”. Kyoraku Journal applies exactly the numbers you entered — it does not interpret any firm’s official rulebook.`);
  };

  const statusLabel = (status: ReturnType<typeof challengeCashStatus>) => ({
    'NO DATA': 'ADD CASH DATA', INCOMPLETE: 'INCOMPLETE', PROFITABLE: 'PROFITABLE',
    'NOT PROFITABLE': 'NOT PROFITABLE', 'BREAK-EVEN': 'BREAK-EVEN',
  }[status]);
  const statusClass = (status: ReturnType<typeof challengeCashStatus>) =>
    status === 'PROFITABLE' ? 'green' : status === 'NOT PROFITABLE' ? 'red' : status === 'BREAK-EVEN' || status === 'INCOMPLETE' ? 'amber' : '';

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div><h2 className="page-title" style={{ margin: 0 }}>Prop accounts</h2><p className="page-sub" style={{ margin: '3px 0 0' }}>Personal and evaluation/funded accounts tracked separately, with your own configured rules.</p></div>
        <button className="btn primary" onClick={() => setShowCreate(true)}><Icon name="plus" size={14} /> New challenge account</button>
      </div>
      <div className="notice" role="note"><Icon name="shield" size={16} /><span><b>Your rules, your responsibility:</b> Kyoraku Journal has no affiliation with any prop firm. Enter the limits from your own contract — “Static”, “Trailing (EOD)” and “Trailing (Intraday)” are labels for your chosen calculation method, not official rule interpretations.</span></div>

      {challenges.length === 0 ? (
        <div className="card mt14"><EmptyState icon="shield" title="No challenge accounts yet" text="Create an evaluation account with a profit target, daily loss limit and drawdown cap to start tracking headroom live." action={<button className="btn primary" onClick={() => setShowCreate(true)}>Create challenge</button>} /></div>
      ) : (
        <>
          <div className="grid g3 mt14">
            {challenges.map((a) => {
              const s = statsFor(a);
              const targetPct = a.profitTarget ? Math.max(0, Math.min(100, (s.pnl / a.profitTarget) * 100)) : 0;
              const ddUsed = a.maxDrawdown ? Math.max(0, Math.min(100, (s.maxDrawdown / a.maxDrawdown) * 100)) : 0;
              const status = a.maxDrawdown && s.maxDrawdown >= a.maxDrawdown ? 'BREACHED'
                : a.dailyLossLimit && s.todayPnl <= -a.dailyLossLimit ? 'DAILY LIMIT HIT'
                : a.maxDrawdown && ddUsed > 80 ? 'WARNING'
                : a.profitTarget && s.pnl >= a.profitTarget ? 'TARGET REACHED' : 'ON TRACK';
              return (
                <button key={a.id} onClick={() => { setSelectedId(a.id); setDraft({}); }} aria-pressed={sel?.id === a.id} style={{ textAlign: 'left', background: 'var(--panel)', border: `1px solid ${sel?.id === a.id ? 'var(--teal)' : 'var(--border)'}`, borderRadius: 12, padding: 16, color: 'var(--text)', width: '100%' }}>
                  <span className="hrow between"><b>{a.name}</b><span className={`pill ${status === 'ON TRACK' || status === 'TARGET REACHED' ? 'green' : status === 'WARNING' ? 'amber' : 'red'}`}>{status}</span></span>
                  <span className="tiny muted" style={{ display: 'block', marginTop: 3 }}>{a.type} · {drawdownLabel(a)} · {instrumentSummary(a)} · start {money(a.startingBalance, a.baseCurrency, hidden)} · equity <b className="mono">{money(s.equity, a.baseCurrency, hidden)}</b></span>
                  <span className="tiny muted" style={{ display: 'block', marginTop: 5 }}>Challenge cost: {a.challengeCost !== undefined ? money(a.challengeCost, a.baseCurrency, hidden) : '—'} · Payouts received: {a.payoutsReceived !== undefined ? money(a.payoutsReceived, a.baseCurrency, hidden) : '—'}</span>
                  <span style={{ display: 'block', marginTop: 12 }}>
                    <span className="hrow between small"><span>Profit target</span><span className="mono">{moneySigned(s.pnl, a.baseCurrency, hidden)} / {a.profitTarget ? money(a.profitTarget, a.baseCurrency, hidden) : '—'}</span></span>
                    <Meter value={targetPct} tone={s.pnl < 0 ? 'red' : ''} label={`${a.name} target progress`} />
                  </span>
                  <span style={{ display: 'block', marginTop: 10 }}>
                    <span className="hrow between small"><span>Drawdown used · {drawdownLabel(a)}</span><span className="mono">{money(s.maxDrawdown, a.baseCurrency, hidden)} / {a.maxDrawdown ? money(a.maxDrawdown, a.baseCurrency, hidden) : '—'}</span></span>
                    <Meter value={ddUsed} tone={ddUsed > 80 ? 'red' : ddUsed > 55 ? 'amber' : ''} label={`${a.name} drawdown used`} />
                  </span>
                  <span className="tiny muted" style={{ display: 'block', marginTop: 10 }}>Trading days logged: {s.tradingDays}{a.minTradingDays ? ` / ${a.minTradingDays} min` : ''} · {s.count} trades</span>
                </button>
              );
            })}
          </div>

          <div className="two-col mt14">
            <section className="card">
              <h3>Consolidated overview</h3>
              <div className="detail-grid mt8" style={{ gridTemplateColumns: '1fr 1fr' }}>
                {financeRows.map((row) => (
                  <React.Fragment key={row.currency}>
                    <div className="kv"><div className="k">{row.currency} · challenge equity</div><div className="v">{money(row.equity, row.currency, hidden)}</div></div>
                    <div className="kv"><div className="k">{row.currency} · trading P&amp;L</div><div className="v"><PnL value={row.tradingPnl} currency={row.currency} hidden={hidden} /></div></div>
                  </React.Fragment>
                ))}
                <div className="kv"><div className="k">Personal accounts</div><div className="v small">{personal.map((a) => a.name).join(' · ') || '—'}</div></div>
                <div className="kv"><div className="k">Accounts tracked</div><div className="v">{challenges.length} challenge · {personal.length} personal</div></div>
              </div>
              <p className="tiny muted mt8">Totals are kept per currency. Trading P&amp;L comes from closed trades and is not added to payouts, because a payout may already be a withdrawal of those profits.</p>
            </section>

            {sel && (
              <section className="card">
                <h3>{sel.name} — rule detail</h3>
                <div className="sub">Edit the numbers to match your contract, then save. Warnings recompute instantly.</div>
                {(() => {
                  const s = statsFor(sel);
                  const ddHeadroom = sel.maxDrawdown ? Math.max(0, sel.maxDrawdown - s.maxDrawdown) : undefined;
                  const dailyHeadroom = sel.dailyLossLimit ? sel.dailyLossLimit + s.todayPnl : undefined;
                  const consistencyOk = !sel.consistencyRule || !sel.consistencyPct || s.bestDayPnl <= (s.pnl / (sel.consistencyPct / 100) || Infinity);
                  return (
                    <div className="detail-grid mt14" style={{ gridTemplateColumns: '1fr 1fr' }}>
                      <div className="kv"><div className="k">Distance to target</div><div className="v small">{sel.profitTarget ? money(Math.max(0, sel.profitTarget - s.pnl), sel.baseCurrency, hidden) : 'No target set'}</div></div>
                      <div className="kv"><div className="k">Drawdown headroom · {drawdownLabel(sel)}</div><div className="v small">{ddHeadroom !== undefined ? money(ddHeadroom, sel.baseCurrency, hidden) : 'No DD limit set'}</div></div>
                      <div className="kv"><div className="k">Today’s loss headroom</div><div className="v small">{dailyHeadroom !== undefined ? money(dailyHeadroom, sel.baseCurrency, hidden) : 'No daily limit set'}</div></div>
                      <div className="kv"><div className="k">Consistency (best day)</div><div className="v small">{sel.consistencyRule ? `${money(s.bestDayPnl, sel.baseCurrency, hidden)} — ${consistencyOk ? 'within your rule' : 'check your rule'}` : 'Not enabled'}</div></div>
                      <div className="kv"><div className="k">Instrument</div><div className="v small">{challengeInstrumentLabel(sel)}</div></div>
                      <div className="kv"><div className="k">CFD evaluation phase</div><div className="v small">{isEvaluationPhaseRequired(sel) ? evaluationPhaseLabel(sel.evaluationPhase) : sel.challengeInstrument === 'CFDs' ? 'Not applicable — funded' : 'Not applicable'}</div></div>
                    </div>
                  );
                })()}
                {sel.rulesNotes && <div className="notice mt14"><Icon name="note" size={15} /><span><b>Firm rules / notes</b><div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{sel.rulesNotes}</div></span></div>}
                <hr className="hr" />
                <div className="grid g2">
                  {([
                    ['startingBalance', 'Starting balance'],
                    ['profitTarget', 'Profit target'],
                    ['dailyLossLimit', 'Daily loss limit'],
                    ['maxDrawdown', 'Total max drawdown'],
                    ['minTradingDays', 'Min trading days'],
                    ['consistencyPct', 'Consistency % (best day)'],
                    ['challengeCost', 'Challenge purchase cost'],
                    ['payoutsReceived', 'Payouts received (total)'],
                    ['payoutMilestone1', 'Payout milestone 1'],
                  ] as [keyof Account, string][]).map(([k, label]) => (
                    <div className="field" key={k}><label className="flabel" htmlFor={`pr-${k}`}>{label}</label>
                      <input id={`pr-${k}`} type="number" min={k === 'startingBalance' || k === 'challengeCost' || k === 'payoutsReceived' ? '0' : undefined} step="any" value={String(draft[k] ?? sel[k] ?? '')} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value === '' ? undefined : Number(e.target.value) }))} placeholder="—" /></div>
                  ))}
                  <div className="field"><label className="flabel" htmlFor="pr-drawdown-type">Drawdown type</label>
                    <ModernSelect id="pr-drawdown-type" ariaLabel="Drawdown type" value={draft.drawdownType ?? drawdownTypeOf(sel)} onChange={(v) => setDraft((d) => ({ ...d, drawdownType: v as DrawdownType }))} options={DRAWDOWN_TYPE_OPTIONS} /></div>
                  <div className="field"><label className="flabel" htmlFor="pr-instrument">Instrument</label>
                    <ModernSelect id="pr-instrument" ariaLabel="Challenge instrument" value={draft.challengeInstrument ?? sel.challengeInstrument ?? ''} placeholder="Select instrument" options={CHALLENGE_INSTRUMENT_OPTIONS} onChange={(v) => {
                      const instrument = v as ChallengeInstrument;
                      setDraft((d) => ({ ...d, challengeInstrument: instrument, evaluationPhase: instrument === 'CFDs' ? d.evaluationPhase : undefined }));
                    }} /></div>
                  {sel.type === 'Evaluation' && (draft.challengeInstrument ?? sel.challengeInstrument) === 'CFDs' && <div className="field"><label className="flabel" htmlFor="pr-evaluation-phase">CFD evaluation phase</label>
                    <ModernSelect id="pr-evaluation-phase" ariaLabel="CFD evaluation phase" value={draft.evaluationPhase ?? sel.evaluationPhase ?? ''} placeholder="Select phase" options={EVALUATION_PHASE_OPTIONS} onChange={(v) => setDraft((d) => ({ ...d, evaluationPhase: v as EvaluationPhase }))} /></div>}
                </div>
                <div className="field mt8">
                  <label className="flabel" htmlFor="pr-rules-notes">Additional firm rules / notes</label>
                  <textarea id="pr-rules-notes" rows={3} value={draft.rulesNotes ?? sel.rulesNotes ?? ''} onChange={(e) => setDraft((d) => ({ ...d, rulesNotes: e.target.value }))} placeholder="Floating loss limit, risk per trade, news trading, consistency…" />
                  <p className="tiny muted mt4">Reference notes for rules not covered by the numeric fields. Only the numeric limits above drive the app’s warnings.</p>
                </div>
                <div className="hrow" style={{ flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
                  <label className="hrow small"><Switch checked={draft.consistencyRule ?? !!sel.consistencyRule} onChange={(v) => setDraft((d) => ({ ...d, consistencyRule: v }))} label="Consistency rule" /> Consistency rule</label>
                  <span style={{ flex: 1 }} />
                  <button className="btn primary sm" onClick={saveRules}><Icon name="check" size={13} /> Save rules</button>
                </div>
                <p className="tiny muted mt8">Static, Trailing (EOD) and Trailing (Intraday) are saved as your chosen labels. EOD uses day-end equity; Intraday uses logged closed-trade equity points. Confirm the exact mechanics in your firm’s contract.</p>
              </section>
            )}
          </div>

          <section className="card mt14">
            <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div><h3>Challenge profitability</h3><div className="sub">Cash result = payouts received − challenge purchase costs. Trading P&amp;L is shown separately.</div></div>
              <span className="tiny muted">Per currency · closed trades only for trading P&amp;L</span>
            </div>
            <div className="stack mt8" style={{ gap: 10 }}>
              {financeRows.map((row) => {
                const status = challengeCashStatus(row);
                const returnText = hidden ? '••••' : row.returnPct === null ? '—' : `${row.returnPct >= 0 ? '+' : ''}${row.returnPct.toFixed(1)}%`;
                return (
                  <div key={row.currency} className="prop-tile">
                    <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <b>{row.currency} · cash result</b>
                      <span className={`pill ${statusClass(status)}`}>{statusLabel(status)}</span>
                    </div>
                    <div className="grid g3 mt8">
                      <div className="kv"><div className="k">Challenge costs</div><div className="v">{row.hasCashData ? money(row.challengeCost, row.currency, hidden) : '—'}</div></div>
                      <div className="kv"><div className="k">Payouts received</div><div className="v">{row.hasCashData ? money(row.payoutsReceived, row.currency, hidden) : '—'}</div></div>
                      <div className="kv"><div className="k">Cash result</div><div className="v">{row.hasCashData ? <PnL value={row.cashResult} currency={row.currency} hidden={hidden} /> : '—'}</div></div>
                      <div className="kv"><div className="k">Trading P&amp;L (separate)</div><div className="v"><PnL value={row.tradingPnl} currency={row.currency} hidden={hidden} /></div></div>
                      <div className="kv"><div className="k">Return on challenge spend</div><div className="v small">{returnText}</div></div>
                      <div className="kv"><div className="k">Challenges</div><div className="v">{row.challengeCount}</div></div>
                    </div>
                    {row.hasCashData && row.missingCashData > 0 && <p className="tiny muted mt8">Some accounts have a blank cost or payout field. The amounts above are known subtotals, not a final verdict; complete those fields in rule detail.</p>}
                    {!row.hasCashData && <p className="tiny muted mt8">Add challenge purchase costs and payouts received in rule detail to calculate your cash profitability.</p>}
                  </div>
                );
              })}
            </div>
            <p className="tiny muted mt8">Cash result measures money received minus money paid for challenges. It does not add evaluation-account trading P&amp;L, avoiding double-counting when payouts are withdrawals of account profits.</p>
          </section>
        </>
      )}

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New challenge account" sub="Enter your firm’s rules exactly as written in your contract." wide>
        <CreateChallengeForm onClose={() => setShowCreate(false)} onToast={toast} />
      </Modal>
    </div>
  );
}

function CreateChallengeForm({ onClose, onToast }: { onClose: () => void; onToast: (m: string) => void }) {
  const { patch } = useStore();
  const [f, setF] = useState({ name: '', broker: '', type: 'Evaluation', baseCurrency: 'USD', startingBalance: '50000', profitTarget: '3000', dailyLossLimit: '2500', maxDrawdown: '2500', minTradingDays: '5', consistencyPct: '40', challengeCost: '', payoutsReceived: '', rulesNotes: '', challengeInstrument: '', evaluationPhase: '' });
  const [drawdownType, setDrawdownType] = useState<DrawdownType>('static');
  const [consistency, setConsistency] = useState(true);
  const [err, setErr] = useState('');
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const numOrUndef = (v: string) => { const n = Number(v); return v !== '' && Number.isFinite(n) && n >= 0 ? n : undefined; };
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (!f.name.trim()) return setErr('Account name is required.');
      if (!CHALLENGE_INSTRUMENT_OPTIONS.some((o) => o.value === f.challengeInstrument)) return setErr('Select Futures, CFDs or Perpetuals.');
      if (f.type === 'Evaluation' && f.challengeInstrument === 'CFDs' && f.evaluationPhase !== '1' && f.evaluationPhase !== '2') return setErr('Select 1 Phase or 2 Phase Evaluation for CFDs.');
      const challengeCost = numOrUndef(f.challengeCost);
      const payoutsReceived = numOrUndef(f.payoutsReceived);
      if (challengeCost === undefined) return setErr('Enter the challenge purchase cost as a non-negative number (use 0 if not paid yet).');
      if (payoutsReceived === undefined) return setErr('Enter payouts received as a non-negative number (use 0 if none yet).');
      const a: Account = {
        id: uid('acc-'), name: f.name.trim(), broker: f.broker.trim() || 'Prop firm (user-configured)',
        type: f.type as Account['type'], baseCurrency: f.baseCurrency,
        startingBalance: numOrUndef(f.startingBalance) ?? 0, profitTarget: numOrUndef(f.profitTarget),
        dailyLossLimit: numOrUndef(f.dailyLossLimit), maxDrawdown: numOrUndef(f.maxDrawdown),
        drawdownType, trailingDrawdown: drawdownType !== 'static',
        challengeInstrument: f.challengeInstrument as ChallengeInstrument,
        evaluationPhase: f.type === 'Evaluation' && f.challengeInstrument === 'CFDs' ? f.evaluationPhase as EvaluationPhase : undefined,
        consistencyRule: consistency, consistencyPct: numOrUndef(f.consistencyPct),
        minTradingDays: numOrUndef(f.minTradingDays), challengeCost, payoutsReceived,
        rulesNotes: f.rulesNotes.trim(), createdAt: new Date().toISOString(),
      };
      patch((s) => ({ ...s, accounts: [...s.accounts, a] }));
      onToast(`Challenge account “${a.name}” created with your rules.`);
      onClose();
    }}>
      {err && <div className="notice red" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
      <div className="grid g2">
        <div className="field"><label className="flabel" htmlFor="pc-name">Account name *</label><input id="pc-name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Eval · 50K Challenge" required /></div>
        <div className="field"><label className="flabel" htmlFor="pc-type">Type</label><ModernSelect id="pc-type" ariaLabel="Account type" value={f.type} onChange={(v) => setF((o) => ({ ...o, type: v, evaluationPhase: v === 'Funded' ? '' : o.evaluationPhase }))} options={['Evaluation', 'Funded'].map((x) => ({ value: x, label: x }))} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-broker">Firm / platform (label only)</label><input id="pc-broker" value={f.broker} onChange={(e) => set('broker', e.target.value)} placeholder="Your prop firm name" /></div>
        <div className="field"><label className="flabel" htmlFor="pc-currency">Base currency</label><ModernSelect id="pc-currency" ariaLabel="Challenge base currency" value={f.baseCurrency} onChange={(v) => set('baseCurrency', v)} options={['USD', 'EUR', 'GBP', 'MAD', 'AED', 'JPY'].map((c) => ({ value: c, label: c }))} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-instrument">Challenge instrument *</label><ModernSelect id="pc-instrument" ariaLabel="Challenge instrument" value={f.challengeInstrument} placeholder="Select instrument" options={CHALLENGE_INSTRUMENT_OPTIONS} onChange={(v) => {
          const instrument = v as ChallengeInstrument;
          setF((o) => ({ ...o, challengeInstrument: instrument, evaluationPhase: instrument === 'CFDs' ? o.evaluationPhase : '' }));
        }} /></div>
        {f.type === 'Evaluation' && f.challengeInstrument === 'CFDs' && <div className="field"><label className="flabel" htmlFor="pc-evaluation-phase">CFD evaluation phase *</label><ModernSelect id="pc-evaluation-phase" ariaLabel="CFD evaluation phase" value={f.evaluationPhase} placeholder="Select phase" options={EVALUATION_PHASE_OPTIONS} onChange={(v) => set('evaluationPhase', v)} /></div>}
        <div className="field"><label className="flabel" htmlFor="pc-bal">Starting balance</label><input id="pc-bal" type="number" min="0" step="any" value={f.startingBalance} onChange={(e) => set('startingBalance', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-target">Profit target</label><input id="pc-target" type="number" min="0" step="any" value={f.profitTarget} onChange={(e) => set('profitTarget', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-daily">Daily loss limit</label><input id="pc-daily" type="number" min="0" step="any" value={f.dailyLossLimit} onChange={(e) => set('dailyLossLimit', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-dd">Total drawdown limit</label><input id="pc-dd" type="number" min="0" step="any" value={f.maxDrawdown} onChange={(e) => set('maxDrawdown', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-dd-type">Drawdown type</label><ModernSelect id="pc-dd-type" ariaLabel="Drawdown type" value={drawdownType} onChange={(v) => setDrawdownType(v as DrawdownType)} options={DRAWDOWN_TYPE_OPTIONS} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-days">Minimum trading days</label><input id="pc-days" type="number" min="0" step="any" value={f.minTradingDays} onChange={(e) => set('minTradingDays', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-cons">Consistency % (best day max)</label><input id="pc-cons" type="number" min="0" step="any" value={f.consistencyPct} onChange={(e) => set('consistencyPct', e.target.value)} /></div>
        <div className="field"><label className="flabel" htmlFor="pc-cost">Challenge purchase cost *</label><input id="pc-cost" type="number" min="0" step="any" required value={f.challengeCost} onChange={(e) => set('challengeCost', e.target.value)} placeholder="0 if not paid yet" /></div>
        <div className="field"><label className="flabel" htmlFor="pc-payouts">Payouts received (total) *</label><input id="pc-payouts" type="number" min="0" step="any" required value={f.payoutsReceived} onChange={(e) => set('payoutsReceived', e.target.value)} placeholder="0 if none yet" /></div>
      </div>
      {f.type === 'Funded' && f.challengeInstrument === 'CFDs' && <p className="tiny muted mt4">Funded CFD accounts do not require an evaluation phase.</p>}
      <div className="field mt8">
        <label className="flabel" htmlFor="pc-rules">Additional firm rules / notes</label>
        <textarea id="pc-rules" rows={3} value={f.rulesNotes} onChange={(e) => set('rulesNotes', e.target.value)} placeholder="Floating loss limit, risk per trade, news trading, consistency…" />
        <p className="tiny muted mt4">Add the other rules from your prop firm’s contract here. They are reference notes; only the numeric limits above drive warnings.</p>
      </div>
      <div className="hrow" style={{ flexWrap: 'wrap', gap: 16, marginTop: 10 }}>
        <label className="hrow small"><Switch checked={consistency} onChange={setConsistency} label="Consistency rule" /> Consistency rule</label>
      </div>
      <p className="tiny muted mt8">Cost and payout amounts use the account’s base currency. Cash result = payouts received − challenge purchase costs; trading P&amp;L is tracked separately to avoid double-counting payouts.</p>
      <div className="hrow mt14" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn primary"><Icon name="check" size={14} /> Create account</button></div>
    </form>
  );
}

/* ================= AI COACH ================= */
interface CoachMsg { role: 'user' | 'bot'; text: string; sources?: string[] }

export function AiCoach() {
  const { state, patch } = useStore();
  const [toast, toastEl] = useToast();
  const { go } = useNav();
  const [msgs, setMsgs] = useState<CoachMsg[]>([
    { role: 'bot', text: 'Hi — I’m the Kyoraku Journal Coach in DEMO mode. I analyse only the trades in your journal below and cite the numbers behind every answer. No AI provider is configured, so nothing leaves this browser and I won’t invent market news, broker status or facts. Try a suggested question.', sources: [] },
  ]);
  const [q, setQ] = useState('');
  const [autoTagOn, setAutoTagOn] = useState(true);
  const [reviewOn, setReviewOn] = useState(true);
  const [planOn, setPlanOn] = useState(false);

  const trades = state.trades;
  const m = computeMetrics(trades);
  const cs = consistencyScore(trades);

  const answer = (raw: string): CoachMsg => {
    const text = raw.toLowerCase();
    const stratName = (id?: string) => state.strategies.find((s) => s.id === id)?.name ?? 'Untagged';
    const cite = (list: typeof trades) => list.slice(0, 5).map((t) => `${t.symbol} ${dateFmt(t.exitTime)} (${moneySigned(netPnl(t))})`);
    if (/best|strategy|strategies|setup/.test(text)) {
      const rows = groupMetrics(trades, (t) => stratName(t.strategyId)).filter((r) => r.metrics.count >= 3);
      const best = rows[0];
      if (!best) return { role: 'bot', text: 'No strategy has enough trades (3+) yet to rank safely. Link trades to strategies and the comparison sharpens.', sources: [] };
      const worst = rows[rows.length - 1];
      return {
        role: 'bot',
        text: `By net P&L, your strongest setup is “${best.label}”: ${moneySigned(best.metrics.net)} over ${best.metrics.count} trades (win rate ${best.metrics.winRate.toFixed(1)}%, profit factor ${best.metrics.profitFactor?.toFixed(2) ?? '∞'}). Weakest: “${worst.label}” at ${moneySigned(worst.metrics.net)}. Treat small samples as leads, not proof — check row counts in Analytics → Strategy comparison.`,
        sources: cite(trades.filter((t) => stratName(t.strategyId) === best.label)),
      };
    }
    if (/drawdown|risk|lose|losing|worst/.test(text)) {
      const worst = [...trades].sort((a, b) => netPnl(a) - netPnl(b)).slice(0, 4);
      return {
        role: 'bot',
        text: `Your largest peak-to-trough drawdown in the journal is ${money(m.maxDrawdown)} (net ${moneySigned(m.net)} across ${m.count} closed trades). Biggest single losses: ${worst.map((t) => `${t.symbol} ${moneySigned(netPnl(t))}`).join(', ')}. Your consistency score is ${cs.score}/100 — drawdown control contributes ${cs.drawdownControl}/100. Review those specific trades before sizing up.`,
        sources: cite(worst),
      };
    }
    if (/time|hour|session|morning|afternoon|day/.test(text)) {
      const rows = groupMetrics(trades, (t) => t.session ?? 'Unknown');
      const best = rows[0];
      return {
        role: 'bot',
        text: best ? `By session tag, “${best.label}” leads with ${moneySigned(best.metrics.net)} over ${best.metrics.count} trades. Sessions are taken from your own trade tags — if many trades say “Unknown”, backfill them for a cleaner read (Analytics → Breakdowns shows every session).` : 'No session data logged yet.',
        sources: cite(trades.filter((t) => (t.session ?? 'Unknown') === best?.label)),
      };
    }
    if (/symbol|instrument|stock|crypto|ticker/.test(text)) {
      const rows = groupMetrics(trades, (t) => t.symbol);
      const best = rows[0], worst = rows[rows.length - 1];
      return {
        role: 'bot',
        text: best ? `Your top symbol by net P&L is ${best.label} (${moneySigned(best.metrics.net)}, ${best.metrics.count} trades, win rate ${best.metrics.winRate.toFixed(1)}%). The weakest is ${worst.label} (${moneySigned(worst.metrics.net)}). Concentration check: if one symbol dominates, know that one bad week there dominates your curve too.` : 'No symbol data yet.',
        sources: cite(trades.filter((t) => t.symbol === best?.label)),
      };
    }
    if (/mistake|emotion|fomo|discipline|plan|psychology/.test(text)) {
      const withMistake = trades.filter((t) => t.mistake);
      const logged = trades.filter((t) => typeof t.adheredToPlan === 'boolean');
      const adh = logged.length ? Math.round((logged.filter((t) => t.adheredToPlan).length / logged.length) * 100) : null;
      const byMistake = groupMetrics(withMistake, (t) => t.mistake ?? '—')[0];
      return {
        role: 'bot',
        text: `You marked a mistake on ${withMistake.length} trades${byMistake ? `; most costly label: “${byMistake.label}” (${moneySigned(byMistake.metrics.net)} over ${byMistake.metrics.count} trades)` : ''}. Plan adherence on logged trades: ${adh === null ? 'not logged yet — start marking it, it feeds your Consistency Score' : `${adh}%`}. Emotion tags to review first: ${[...new Set(trades.map((t) => t.emotion).filter(Boolean))].slice(0, 5).join(', ') || 'none logged'}.`,
        sources: cite(withMistake.slice(0, 5).length ? withMistake : trades),
      };
    }
    if (/consistency|score|improve|better/.test(text)) {
      return {
        role: 'bot',
        text: `Your Consistency Score is ${cs.score}/100. Inputs — profit-factor health ${cs.profitFactorHealth}, drawdown control ${cs.drawdownControl}, plan adherence ${cs.adherence}, win-rate balance ${cs.winRateBalance}, sample confidence ${cs.sampleConfidence}. The fastest honest lever is usually the weakest input: ${[['drawdown control', cs.drawdownControl], ['plan adherence', cs.adherence], ['profit-factor health', cs.profitFactorHealth]].sort((a, b) => (a[1] as number) - (b[1] as number))[0][0]}.`,
        sources: [`${m.count} closed trades in journal`, `Net ${moneySigned(m.net)} · PF ${m.profitFactor?.toFixed(2) ?? '∞'}`],
      };
    }
    if (/win rate|winrate|expectancy|profit factor|stats|summary|how am i/.test(text)) {
      return {
        role: 'bot',
        text: `Journal summary (all accounts, closed trades): net ${moneySigned(m.net)}, win rate ${m.winRate.toFixed(1)}% (${m.wins}W/${m.losses}L), profit factor ${m.profitFactor?.toFixed(2) ?? '∞'}, expectancy ${money(m.expectancy)} per trade, average win ${money(m.avgWin)} vs average loss ${money(m.avgLoss)}, max drawdown ${money(m.maxDrawdown)}. These are computed live from your ${m.count} logged trades — open Analytics for breakdowns.`,
        sources: cite([...trades].sort((a, b) => Math.abs(netPnl(b)) - Math.abs(netPnl(a)))),
      };
    }
    return {
      role: 'bot',
      text: `I can analyse your journal, but I don’t have a configured AI language model — so I answer from computed metrics only, and I won’t guess beyond them. Ask about: best strategy, drawdown/risk, symbols, sessions/times, mistakes & emotions, consistency score, or your overall stats. Underneath: ${m.count} trades, net ${moneySigned(m.net)}, win rate ${m.winRate.toFixed(1)}%.`,
      sources: cite(trades),
    };
  };

  const ask = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setMsgs((v) => [...v, { role: 'user', text: t }, answer(t)]);
    setQ('');
  };

  const runAgent = (kind: 'tag' | 'review' | 'plan') => {
    if (kind === 'tag') {
      const candidates = trades.filter((t) => t.emotion === 'FOMO' && !t.tags.includes('FOMO'));
      if (!candidates.length) { toast('Auto-tagging (rule-based demo): no FOMO trades are missing the FOMO tag right now.'); return; }
      patch((s) => ({ ...s, trades: s.trades.map((t) => candidates.some((c) => c.id === t.id) ? { ...t, tags: [...t.tags, 'FOMO'] } : t) }));
      toast(`Auto-tag rule applied: added “FOMO” to ${candidates.length} trade(s) whose emotion field says FOMO. Rules are yours — edit them in Settings when a real provider is connected.`);
      setMsgs((v) => [...v, { role: 'bot', text: `Auto-tagging agent (deterministic demo rule, no model called): tagged ${candidates.length} trade(s) with emotion = FOMO. Sources: ${candidates.slice(0, 4).map((t) => `${t.symbol} ${dateFmt(t.exitTime)}`).join(', ')}.`, sources: candidates.slice(0, 4).map((t) => `${t.symbol} · ${dateFmt(t.exitTime)} · emotion FOMO`) }]);
    } else if (kind === 'review') {
      const day = trades[0]?.exitTime.slice(0, 10);
      const dayTrades = trades.filter((t) => t.exitTime.slice(0, 10) === day);
      const dm = computeMetrics(dayTrades);
      const dev = dayTrades.filter((t) => t.adheredToPlan === false).length;
      setMsgs((v) => [...v, { role: 'bot', text: `Post-session review (demo, computed from your journal): latest session ${day} — ${dm.count} trades, net ${moneySigned(dm.net)}, win rate ${dm.winRate.toFixed(1)}%. ${dev} trade(s) were marked as plan deviations. ${dm.net >= 0 ? 'Protect what worked: check the winning setups’ tags before changing anything.' : 'With a red session, write tomorrow’s max-loss rule in the day journal before the open.'} Verify against your own day journal — ${day ? 'open the Calendar page for ' + day : ''}.`, sources: dayTrades.slice(0, 5).map((t) => `${t.symbol} ${moneySigned(netPnl(t))}`) }]);
      toast('Post-session review generated from your latest journal day.');
    } else {
      setMsgs((v) => [...v, { role: 'bot', text: `Pre-session plan (demo, from journal stats): expectancy is ${money(m.expectancy)} over ${m.count} trades at a ${m.winRate.toFixed(1)}% win rate — set size from your stop, cap the day at your written max loss, and only take your A+ setup. Consistency score ${cs.score}/100 (drawdown control ${cs.drawdownControl}). This is a planning prompt, not advice: adjust to your own risk limits and current market conditions, which I cannot see.`, sources: [`Net ${moneySigned(m.net)}`, `Max DD ${money(m.maxDrawdown)}`] }]);
      toast('Pre-session plan generated from your journal stats.');
    }
  };

  const SUGGESTIONS = ['What’s my best strategy?', 'How is my win rate and expectancy?', 'Where is my drawdown coming from?', 'Which symbols make / lose money?', 'What mistakes repeat most?', 'How can I improve my consistency score?', 'Which sessions work best for me?'];

  return (
    <div>
      {toastEl}
      <h2 className="page-title">AI Coach</h2>
      <p className="page-sub">Ask about your own journal. Answers cite the trades and metrics behind them — demo mode computes locally, nothing is invented.</p>

      {!state.settings.aiEnabled ? (
        <div className="notice amber mt14" role="note">
          <Icon name="bot" size={17} />
          <span><b>No AI provider configured (demo mode).</b> The Coach below uses transparent local calculations over your journal — useful, but not a language model. To enable real AI answers, an operator must connect a provider server-side (API key + feature flags in Settings). I will never pretend an AI action ran when it didn’t, and I never invent account data, news or broker status. <b>Analytical software only — not investment advice. Verify conclusions yourself.</b></span>
        </div>
      ) : (
        <div className="notice mt14" role="note"><Icon name="bot" size={17} /><span>Provider: <b>{state.settings.aiProvider}</b>. In this static demo build, answers are still computed locally from your journal (no external call is made from the browser — keys must never live in client storage). Wire the provider server-side for generative answers.</span></div>
      )}

      <div className="grid g3 mt14">
        <div className="card">
          <div className="hrow between"><h3>Auto-tagging agent</h3><span className={`pill ${autoTagOn ? 'green' : ''}`}>{autoTagOn ? 'ON' : 'OFF'}</span></div>
          <p className="sub mt8">Demo rule: trades with emotion = FOMO get the FOMO tag. Real version: your rules + a model, with previews.</p>
          <div className="hrow mt8"><Switch checked={autoTagOn} onChange={setAutoTagOn} label="Enable auto-tagging" /><button className="btn sm" disabled={!autoTagOn} onClick={() => runAgent('tag')}><Icon name="zap" size={13} /> Run now</button></div>
        </div>
        <div className="card">
          <div className="hrow between"><h3>Post-session review agent</h3><span className={`pill ${reviewOn ? 'green' : ''}`}>{reviewOn ? 'ON' : 'OFF'}</span></div>
          <p className="sub mt8">Compares your latest session against the plan flags you logged.</p>
          <div className="hrow mt8"><Switch checked={reviewOn} onChange={setReviewOn} label="Enable post-session review" /><button className="btn sm" disabled={!reviewOn} onClick={() => runAgent('review')}><Icon name="zap" size={13} /> Run now</button></div>
        </div>
        <div className="card">
          <div className="hrow between"><h3>Pre-session plan agent</h3><span className={`pill ${planOn ? 'teal' : ''}`}>{planOn ? 'ON' : 'OFF'}</span></div>
          <p className="sub mt8">Builds a planning prompt from your expectancy and drawdown profile.</p>
          <div className="hrow mt8"><Switch checked={planOn} onChange={setPlanOn} label="Enable pre-session plan" /><button className="btn sm" disabled={!planOn} onClick={() => runAgent('plan')}><Icon name="zap" size={13} /> Run now</button></div>
        </div>
      </div>

      <div className="two-col mt14">
        <section className="card">
          <h3>Coach conversation (demo analysis)</h3>
          <div className="stack mt8" style={{ gap: 10, maxHeight: 520, overflowY: 'auto', paddingRight: 4 }} aria-live="polite">
            {msgs.map((msg, i) => (
              <div key={i} className={`chat-msg ${msg.role}`.replace('user', 'user').replace('bot', 'bot')}>
                <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt8" style={{ borderTop: '1px solid var(--border)', paddingTop: 7 }}>
                    <div className="tiny muted" style={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.07em' }}>Sources in your journal</div>
                    {msg.sources.map((s, j) => <div key={j} className="tiny mono muted">• {s}</div>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <form className="hrow mt14" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
            <input aria-label="Ask the AI Coach a question about your journal" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about your trades, strategy, drawdown…" style={{ flex: 1 }} />
            <button className="btn primary" type="submit" disabled={!q.trim()}><Icon name="sparkle" size={14} /> Ask</button>
          </form>
          <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
            {SUGGESTIONS.map((s) => <button key={s} className="tagchip" style={{ cursor: 'pointer' }} onClick={() => ask(s)}>{s}</button>)}
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <h3>What the Coach can (and can’t) see</h3>
            <div className="prose mt8" style={{ display: 'grid', gap: 8 }}>
              <div>✅ Your journal trades, accounts, strategies, tags, emotions and journal days in this browser.</div>
              <div>❌ Live market news, broker balances, or anything not in your journal. It will say so instead of guessing.</div>
              <div>⚠️ Demo answers are deterministic calculations (see Sources). A connected provider would add language — never new facts.</div>
            </div>
          </section>
          <section className="card">
            <h3>Usage</h3>
            <p className="prose mt8">Demo mode: unlimited local questions, <b>0 credits</b> — there is no credit system because no external model is called. A production deployment should meter provider usage server-side and show real counters here.</p>
            <button className="btn sm mt8" onClick={() => go({ name: 'settings' })}><Icon name="gear" size={13} /> Provider & feature flags in Settings</button>
          </section>
          <div className="notice"><Icon name="info" size={15} /><span><b>Not investment advice.</b> The Coach summarises your past journal. Markets change; verify every conclusion and your own risk rules before trading.</span></div>
        </div>
      </div>
    </div>
  );
}

/* ================= ECONOMIC CALENDAR ================= */

const emptyCache = (): EconCache => ({ savedAt: 0, live: [], pasted: [], status: [] });

function ImpactDots({ level }: { level: Importance }) {
  if (level === 0) return <span className="tiny muted" title="Holiday / non-economic">Holiday</span>;
  return (
    <span className="imp-dots" role="img" aria-label={`Impact: ${IMP_LABEL[level]}`} title={`${IMP_LABEL[level]} impact`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? (level === 3 ? 'hi' : level === 2 ? 'md' : 'lo') : ''} />
      ))}
    </span>
  );
}

const shortErr = (reason: unknown): string => {
  const msg = reason instanceof Error ? reason.message : String(reason ?? 'unknown error');
  if (/Failed to fetch|NetworkError|load failed/i.test(msg)) return 'blocked — CORS or offline (use paste import)';
  if (/429|rate/i.test(msg)) return 'rate-limited (HTTP 429) — retry later';
  if (/404/i.test(msg)) return 'feed not found (404)';
  return msg.slice(0, 60);
};

export function EconCalendar() {
  const [toast, toastEl] = useToast();
  const [tab, setTab] = useState<'calendar' | 'sources'>('calendar');
  const [cache, setCache] = useState<EconCache>(() => loadEconCache() ?? emptyCache());
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all'>('7d');
  const [imp, setImp] = useState('all');
  const [curF, setCurF] = useState('all');
  const [q, setQ] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [customUrl, setCustomUrl] = useState(() => loadEconCache()?.customUrl ?? '');
  const [now, setNow] = useState(() => Date.now());

  // countdown tick
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const persist = (next: EconCache) => { setCache(next); saveEconCache(next); };

  const refresh = async (manual: boolean, c: EconCache = cache) => {
    const thirtyMin = 30 * 60 * 1000;
    if (!manual && c.live.length > 0 && Date.now() - c.savedAt < thirtyMin) return;
    setLoading(true);
    try {
      const tasks: Promise<{ name: string; ok: boolean; events: EconEvent[]; via?: string; error?: string }>[] = [
        fetchForexFactory().then((r) => ({ name: 'Forex Factory', ok: true, events: r.events, via: r.via }))
          .catch((err) => ({ name: 'Forex Factory', ok: false, events: [], error: shortErr(err) })),
        fetchTradingView().then((r) => ({ name: 'TradingView', ok: true, events: r.events, via: r.via }))
          .catch((err) => ({ name: 'TradingView', ok: false, events: [], error: shortErr(err) })),
      ];
      if (c.customUrl) {
        tasks.push(
          fetchCustomFeed(c.customUrl, 'Custom feed').then((r) => ({ name: 'Custom feed', ok: true, events: r.events, via: r.via }))
            .catch((err) => ({ name: 'Custom feed', ok: false, events: [], error: shortErr(err) })),
        );
      }
      const results = await Promise.all(tasks);
      const status: EconStatus[] = results.map((r) => ({
        name: r.name, ok: r.ok, at: Date.now(), via: r.via, count: r.events.length, error: r.error,
      }));
      const fetched = results.filter((r) => r.ok).flatMap((r) => r.events);
      const anyOk = results.some((r) => r.ok);
      const next: EconCache = {
        ...c,
        live: anyOk ? mergeEvents(c.live, fetched) : c.live,
        status,
        savedAt: anyOk ? Date.now() : c.savedAt,
      };
      persist(next);
      if (anyOk) {
        const via = results.filter((r) => r.ok).map((r) => `${r.name} (${r.via})`).join(', ');
        toast(`Calendar updated — ${fetched.length} event(s) from ${via}.`);
      } else {
        toast('Live feeds unreachable — check the Sources tab; paste import still works.');
      }
    } finally {
      setLoading(false);
    }
  };

  // First mount: use the cache immediately, refresh if stale.
  const didMount = useRef(false);
  useEffect(() => {
    if (didMount.current) return;
    didMount.current = true;
    void refresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usingSample = cache.live.length === 0 && cache.pasted.length === 0;
  const events = useMemo(
    () => (usingSample ? sampleEvents() : mergeEvents(cache.live, cache.pasted)),
    [usingSample, cache.live, cache.pasted],
  );

  // ── filters ── (local calendar days — events are stored as browser-local dates)
  const localYmd = (ms: number) => {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const todayStr = localYmd(now);
  const endStr = localYmd(now + (range === '7d' ? 7 : range === '30d' ? 30 : 0) * 86400000);
  const currencies = useMemo(() => [...new Set(events.map((e) => e.currency).filter(Boolean))].sort(), [events]);
  const filtered = events.filter((e) => {
    if (range === 'today' && e.date !== todayStr) return false;
    if (range !== 'today' && range !== 'all' && (e.date < todayStr || e.date > endStr)) return false;
    if (imp === '3' && e.importance !== 3) return false;
    if (imp === '2' && e.importance < 2) return false;
    if (curF !== 'all' && e.currency !== curF) return false;
    if (q && !e.title.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const groups = useMemo(() => {
    const m = new Map<string, EconEvent[]>();
    for (const e of filtered) {
      const list = m.get(e.date) ?? [];
      list.push(e);
      m.set(e.date, list);
    }
    return [...m.entries()];
  }, [filtered]);

  // next upcoming event (with a clock time)
  const next = useMemo(() => {
    const t = Date.now();
    return events.find((e) => e.time && eventDate(e).getTime() > t) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, Math.floor(now / 1000)]);

  const importPaste = () => {
    const parsed = parseCalendarText(pasteText, 'Paste import');
    if (!parsed.length) { toast('Nothing recognisable found — copy the whole event table (with headers if shown) and try again.'); return; }
    persist({ ...cache, pasted: mergeEvents(cache.pasted, parsed) });
    setPasteText('');
    setTab('calendar');
    toast(`Imported ${parsed.length} event(s) from your paste — merged with existing rows.`);
  };

  const importCsvFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCalendarText(String(reader.result ?? ''), 'CSV import');
      if (!parsed.length) { toast('No events found in that file — expected CSV/TSV with Date, Time, Currency, Event columns.'); return; }
      persist({ ...cache, pasted: mergeEvents(cache.pasted, parsed) });
      toast(`Imported ${parsed.length} event(s) from ${file.name}.`);
    };
    reader.readAsText(file);
  };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const lastOk = cache.status.find((s) => s.ok);

  return (
    <div>
      {toastEl}
      <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>Economic calendar</h2>
          <p className="page-sub" style={{ margin: '3px 0 0' }}>
            Real macro news — Forex Factory & TradingView fetched live, plus copy/paste import from Myfxbook, Investing.com and any other calendar. Times shown in your timezone ({tz}).
          </p>
        </div>
        <div className="hrow">
          {cache.savedAt > 0 && <span className="tiny muted">Updated {new Date(cache.savedAt).toLocaleTimeString()}</span>}
          <button className="btn" onClick={() => void refresh(true)} disabled={loading} aria-label="Refresh live feeds">
            {loading ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <Icon name="refresh" size={14} />} Refresh
          </button>
        </div>
      </div>

      {/* source status strip */}
      <div className="hrow" style={{ gap: 8, flexWrap: 'wrap', margin: '12px 0 0' }}>
        {cache.status.map((s) => (
          <span key={s.name} className={`src-chip ${s.ok ? 'ok' : 'err'}`} title={s.ok ? `Fetched via ${s.via ?? 'direct'} · ${s.count ?? 0} events` : s.error}>
            <i /> {s.name} — {s.ok ? `live · ${s.count ?? 0} events` : s.error}
          </span>
        ))}
        {usingSample && <span className="pill amber">SAMPLE DATA — no live feed yet</span>}
        {!usingSample && cache.pasted.length > 0 && <span className="pill teal">{cache.pasted.length} pasted</span>}
        {!usingSample && cache.live.length > 0 && <span className="pill green">{cache.live.length} live</span>}
      </div>

      {/* next upcoming event */}
      {next && (
        <section className="card nextup anim-in" aria-label="Next upcoming event">
          <div className="hrow between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="hrow" style={{ gap: 14 }}>
              <div style={{ textAlign: 'center', minWidth: 74 }}>
                <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 700 }}>Next up</div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 800 }}>{next.time}</div>
                <div className="tiny muted">{next.date}</div>
              </div>
              <div style={{ borderLeft: '1px solid var(--border)', paddingLeft: 14 }}>
                <div className="hrow" style={{ gap: 8 }}>
                  <span className="pill">{next.currency || '—'}</span>
                  <ImpactDots level={next.importance} />
                  <span className="tiny muted">{next.source}</span>
                </div>
                <div style={{ fontWeight: 750, fontSize: 15, marginTop: 3 }}>{next.title}</div>
                {(next.forecast || next.previous) && (
                  <div className="tiny muted mono">Forecast {next.forecast ?? '—'} · Previous {next.previous ?? '—'}</div>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="stat-value" style={{ color: next.importance === 3 ? 'var(--red)' : 'var(--teal)' }}>{countdown(eventDate(next).getTime() - now)}</div>
              <div className="tiny muted">until release · {new Date(next.date).toLocaleDateString(undefined, { weekday: 'long' })}</div>
            </div>
          </div>
        </section>
      )}

      <div className="tabs mt14" role="tablist" aria-label="Economic calendar sections">
        <button role="tab" aria-selected={tab === 'calendar'} className={`tab${tab === 'calendar' ? ' active' : ''}`} onClick={() => setTab('calendar')}>Calendar</button>
        <button role="tab" aria-selected={tab === 'sources'} className={`tab${tab === 'sources' ? ' active' : ''}`} onClick={() => setTab('sources')}>
          Sources &amp; import{cache.pasted.length > 0 ? ` (${cache.pasted.length})` : ''}
        </button>
      </div>

      {tab === 'calendar' && (
        <>
          <div className="toolbar">
            <div className="field"><span className="flabel">Range</span>
              <div className="seg" role="group" aria-label="Date range">
                {([['today', 'Today'], ['7d', 'Next 7 days'], ['30d', 'Next 30 days'], ['all', 'All']] as const).map(([k, l]) => (
                  <button key={k} className={range === k ? 'active' : ''} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>
                ))}
              </div>
            </div>
            <div className="field"><label className="flabel" htmlFor="ec-imp">Impact</label>
              <ModernSelect id="ec-imp" ariaLabel="Impact" value={imp} onChange={setImp}
                options={[{ value: 'all', label: 'All levels' }, { value: '3', label: 'High only' }, { value: '2', label: 'Medium+' }]} /></div>
            <div className="field"><label className="flabel" htmlFor="ec-cur">Currency</label>
              <ModernSelect id="ec-cur" ariaLabel="Currency" value={curF} onChange={setCurF}
                options={[{ value: 'all', label: 'All currencies' }, ...currencies.map((c) => ({ value: c, label: c }))]} /></div>
            <div className="field grow"><label className="flabel" htmlFor="ec-q">Search</label>
              <input id="ec-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search event name…" /></div>
          </div>

          {groups.length === 0 ? (
            <div className="card"><EmptyState icon="globe" title="No events match these filters"
              text="Widen the range or impact filter — or load real data from the Sources & import tab (live feeds, paste from Forex Factory / Myfxbook / Investing.com, CSV)."
              action={<button className="btn primary" onClick={() => setTab('sources')}><Icon name="upload" size={15} /> Load real events</button>} /></div>
          ) : (
            <div className="table-wrap">
              <table aria-label="Economic calendar">
                <thead><tr>
                  <th>Time</th><th>Currency</th><th>Event</th><th>Impact</th>
                  <th className="num">Actual</th><th className="num">Forecast</th><th className="num">Previous</th>
                </tr></thead>
                <tbody>
                  {groups.map(([date, rows]) => (
                    <React.Fragment key={date}>
                      <tr><td colSpan={7} className="econ-day">
                        {new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                        {date === todayStr && <span className="pill teal" style={{ marginLeft: 8 }}>TODAY</span>}
                        <span className="tiny muted" style={{ marginLeft: 8 }}>{rows.length} event{rows.length === 1 ? '' : 's'}</span>
                      </td></tr>
                      {rows.map((e) => (
                        <tr key={e.key} title={e.source}>
                          <td className="mono small">{e.time || '—'}</td>
                          <td><span className="pill">{e.currency || '—'}</span></td>
                          <td style={{ fontWeight: 650 }}>
                            {e.title}
                            {e.url && <a href={e.url} target="_blank" rel="noopener noreferrer" className="tiny" style={{ marginLeft: 6 }}>↗</a>}
                            <span className="tiny muted" style={{ display: 'block', fontWeight: 400 }}>{e.source}{e.country ? ` · ${e.country}` : ''}</span>
                          </td>
                          <td><ImpactDots level={e.importance} /></td>
                          <td className="num mono" style={{ fontWeight: e.actual ? 700 : 400 }}>{e.actual || '—'}</td>
                          <td className="num mono muted">{e.forecast || '—'}</td>
                          <td className="num mono muted">{e.previous || '—'}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="tiny muted mt8">
            Blanks are honest — a value only appears when the source provided it (Forex Factory’s weekly feed carries forecast/previous but no actuals; released actuals come from TradingView or a paste after the release). Nothing is invented.
          </p>
        </>
      )}

      {tab === 'sources' && (
        <div className="stack">
          <section className="card">
            <div className="hrow between"><div><h3>Live feeds</h3><div className="sub">Fetched straight from this browser; refresh at most every 30 minutes (feeds rate-limit aggressive polling).</div></div>
              <button className="btn sm primary" onClick={() => void refresh(true)} disabled={loading}>{loading ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <Icon name="refresh" size={13} />} Refresh now</button></div>
            <div className="stack mt8" style={{ gap: 10 }}>
              <div className="hrow between" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div><b className="small">Forex Factory — weekly JSON feed</b><div className="tiny muted">Real events for the current week from nfs.faireconomy.media (forecast/previous). Fetched direct, then via a public CORS relay if the browser blocks it.</div></div>
                {statusChip(cache.status.find((s) => s.name === 'Forex Factory'))}
              </div>
              <div className="hrow between" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div><b className="small">TradingView — economic calendar</b><div className="tiny muted">Seven days ahead with importance codes and released actuals (the endpoint their own widget uses).</div></div>
                {statusChip(cache.status.find((s) => s.name === 'TradingView'))}
              </div>
            </div>
            <div className="notice mt14"><Icon name="info" size={15} /><span><b>Why relays?</b> Forex Factory and TradingView don’t send CORS headers, so a plain browser fetch is blocked. The app retries through public CORS relays (allorigins / corsproxy) for these <i>public calendar files only</i> — no personal data ever goes through them. If a relay is down, use paste import below.</span></div>
          </section>

          <section className="card">
            <h3>Copy &amp; paste from any calendar site</h3>
            <div className="sub">Works with <b>forexfactory.com/calendar</b>, <b>myfxbook.com/economic-calendar</b>, <b>investing.com/economic-calendar</b> and most others: select the event table on the site, copy it (Ctrl/Cmd+C), paste it here (Ctrl/Cmd+V), then import. Header names and Forex Factory’s class-based cells are both recognised; day separators carry the date down their rows.</div>
            <textarea
              aria-label="Paste calendar rows from Forex Factory, Myfxbook or Investing.com"
              rows={7} value={pasteText} onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Paste the copied table here — e.g.\nDate        Time   Currency  Impact  Event                    Actual  Forecast  Previous\nDec 24, 2026 13:30  USD       High    Non-Farm Payrolls         227K    200K      212K'}
              style={{ marginTop: 10, fontFamily: 'var(--mono)', fontSize: 12.5 }}
            />
            <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
              <button className="btn primary" disabled={!pasteText.trim()} onClick={importPaste}><Icon name="check" size={14} /> Parse &amp; import</button>
              <label className="btn" style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={14} /> Import CSV file
                <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" hidden
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsvFile(f); e.target.value = ''; }} />
              </label>
              {cache.pasted.length > 0 && (
                <button className="btn danger" onClick={() => { persist({ ...cache, pasted: [] }); toast('Pasted events cleared.'); }}>
                  <Icon name="trash" size={14} /> Clear pasted ({cache.pasted.length})
                </button>
              )}
            </div>
          </section>

          <section className="card">
            <h3>Custom JSON feed</h3>
            <div className="sub">Any URL that returns a JSON array of events (or an object with <code>result</code>/<code>events</code>/<code>data</code>/<code>items</code>) — your own CORS-enabled proxy, a self-hosted scraper output, an API endpoint. Field names like date/time/title/event/currency/impact/importance/actual/forecast/previous are auto-detected.</div>
            <div className="hrow mt8">
              <input aria-label="Custom JSON feed URL" placeholder="https://your-proxy.example/calendar.json" value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)} style={{ flex: 1 }} />
              <button className="btn primary" disabled={!/^https?:\/\//.test(customUrl)} onClick={() => { const next = { ...cache, customUrl: customUrl.trim() }; persist(next); void refresh(true, next); }}>Save &amp; fetch</button>
              {cache.customUrl && <button className="btn ghost" onClick={() => { const url = cache.customUrl; persist({ ...cache, customUrl: undefined }); setCustomUrl(''); toast(`Custom feed ${url} removed.`); }}>Remove</button>}
            </div>
            <p className="tiny muted mt8">Never paste secret API keys into a URL stored in the browser — proxy through your own backend and keep keys server-side.</p>
          </section>

          <section className="card">
            <h3>Stored data</h3>
            <div className="detail-grid mt8" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
              <div className="kv"><div className="k">Live events</div><div className="v">{cache.live.length}</div></div>
              <div className="kv"><div className="k">Pasted / CSV</div><div className="v">{cache.pasted.length}</div></div>
              <div className="kv"><div className="k">Last refresh</div><div className="v small">{cache.savedAt ? new Date(cache.savedAt).toLocaleString() : 'never'}</div></div>
            </div>
            <button className="btn sm mt8" onClick={() => { clearEconCache(); setCache(emptyCache()); setCustomUrl(''); toast('Calendar cache cleared — sample rows shown until a feed is loaded again.'); }}>
              <Icon name="trash" size={13} /> Clear calendar cache
            </button>
          </section>

          <div className="notice amber"><Icon name="info" size={15} /><span><b>Sources &amp; honesty:</b> Forex Factory and TradingView data is fetched live from their public endpoints (via relay when CORS blocks a direct call); pasted rows come from whatever you copied. When nothing is loaded the calendar shows clearly labelled <b>sample</b> rows. Always verify high-impact releases with the source site — this is not investment advice.</span></div>
        </div>
      )}
    </div>
  );
}

function statusChip(s?: EconStatus) {
  if (!s) return <span className="pill">NOT FETCHED</span>;
  if (s.ok) return <span className="pill green" title={`via ${s.via ?? 'direct'} · ${new Date(s.at).toLocaleTimeString()}`}>LIVE · {s.count ?? 0}</span>;
  return <span className="pill red" title={s.error}>FAILED</span>;
}

/* ================= SETTINGS ================= */
export function Settings() {
  const { state, patch, resetDemo, exportJson } = useStore();
  const [toast, toastEl] = useToast();
  const { go } = useNav();
  const [tab, setTab] = useState('profile');
  const [profile, setProfile] = useState({ name: state.settings.displayName, email: state.settings.email, timezone: state.settings.timezone, baseCurrency: state.settings.baseCurrency });
  const [newTag, setNewTag] = useState('');
  const [newAcct, setNewAcct] = useState({ name: '', broker: '', type: 'Personal', baseCurrency: 'USD' });
  const [confirmWipe, setConfirmWipe] = useState(false);
  const s = state.settings;

  const saveProfile = () => {
    patch((st) => ({ ...st, settings: { ...st.settings, displayName: profile.name, email: profile.email, timezone: profile.timezone, baseCurrency: profile.baseCurrency } }));
    toast('Profile & preferences saved (this browser only in demo mode).');
  };
  const patchSettings = (p: Partial<typeof s>) => patch((st) => ({ ...st, settings: { ...st.settings, ...p } }));

  const exportTradesCsv = () => {
    download('kyoraku-journal-all-trades.csv', toCsv(state.trades.map((t) => ({
      symbol: t.symbol, account: state.accounts.find((a) => a.id === t.accountId)?.name ?? '', assetClass: t.assetClass, direction: t.direction,
      entryTime: t.entryTime, exitTime: t.exitTime, quantity: t.quantity, entryPrice: t.entryPrice, exitPrice: t.exitPrice,
      fees: t.fees, netPnl: netPnl(t).toFixed(2), rMultiple: rMultiple(t)?.toFixed(2) ?? '', strategy: state.strategies.find((x) => x.id === t.strategyId)?.name ?? '',
      tags: t.tags.join(';'), emotion: t.emotion ?? '', notes: t.notes,
    }))), 'text/csv');
    toast(`Exported ${state.trades.length} trades to CSV.`);
  };

  const TABS = [['profile', 'Profile & preferences'], ['accounts', 'Accounts & currencies'], ['integrations', 'Integrations & imports'], ['tags', 'Tags & custom fields'], ['appearance', 'Appearance & widgets'], ['data', 'Data & privacy']] as const;

  return (
    <div>
      {toastEl}
      <h2 className="page-title">Settings</h2>
      <p className="page-sub">Profile, accounts, imports, tags, appearance and data controls — demo settings persist in this browser.</p>
      <div className="tabs mt14" role="tablist" aria-label="Settings sections">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === 'profile' && (
        <div className="two-col">
          <section className="card">
            <h3>Profile</h3>
            <div className="field mt8"><label className="flabel" htmlFor="st-name">Display name</label><input id="st-name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
            <div className="field"><label className="flabel" htmlFor="st-email">Email</label><input id="st-email" type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></div>
            <div className="grid g2">
              <div className="field"><label className="flabel" htmlFor="st-tz">Timezone</label>
                <ModernSelect id="st-tz" ariaLabel="Timezone" value={profile.timezone} onChange={(v) => setProfile({ ...profile, timezone: v })} options={['Africa/Casablanca', 'UTC', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney'].map((z) => ({ value: z, label: z }))} /></div>
              <div className="field"><label className="flabel" htmlFor="st-cur">Base currency</label>
                <ModernSelect id="st-cur" ariaLabel="Base currency" value={profile.baseCurrency} onChange={(v) => setProfile({ ...profile, baseCurrency: v })} options={['USD', 'EUR', 'GBP', 'MAD', 'AED', 'JPY'].map((c) => ({ value: c, label: c }))} /></div>
            </div>
            <button className="btn primary" onClick={saveProfile}><Icon name="check" size={14} /> Save profile</button>
            <p className="tiny muted mt8">Account identity in demo mode is local. Production: change password / sessions / 2FA belong in a real auth backend — never client-only checks around sensitive actions.</p>
          </section>
          <section className="card">
            <h3>Notifications (preferences)</h3>
            <div className="stack mt8" style={{ gap: 10 }}>
              {([['sessionRecap', 'Session recap reminder'], ['drawdownWarning', 'Drawdown warnings on prop accounts'], ['weeklyReport', 'Weekly report digest']] as const).map(([k, label]) => (
                <label key={k} className="hrow between"><span className="small">{label}</span><Switch checked={s.notifications[k]} onChange={(v) => patchSettings({ notifications: { ...s.notifications, [k]: v } })} label={label} /></label>
              ))}
            </div>
            <p className="tiny muted mt8">Preferences only in this demo — delivery needs a backend (email/push) with consent records.</p>
            <hr className="hr" />
            <div className="hrow between"><span className="small">Onboarding completed</span><span className={`pill ${s.onboarded ? 'green' : 'amber'}`}>{s.onboarded ? 'DONE' : 'PENDING'}</span></div>
            <button className="btn sm mt8" onClick={() => go({ name: 'onboarding' })}>Reopen onboarding checklist</button>
          </section>
        </div>
      )}

      {tab === 'accounts' && (
        <div className="stack">
          <section className="card">
            <h3>Trading accounts</h3><div className="sub">Each account keeps its own base currency. Totals never silently mix currencies — use the account filter to isolate them.</div>
            <div className="table-wrap mt8" style={{ border: 0 }}><table aria-label="Accounts"><thead><tr><th>Name</th><th>Type</th><th>Broker / source</th><th>Base ccy</th><th className="num">Trades</th><th className="num">Net P&L</th><th /></tr></thead>
              <tbody>{state.accounts.map((a) => {
                const ts = state.trades.filter((t) => t.accountId === a.id);
                return (
                  <tr key={a.id}><td style={{ fontWeight: 650 }}>{a.name}</td><td><span className="pill">{a.type}</span></td><td className="muted small">{a.broker}</td>
                    <td><select aria-label={`Base currency for ${a.name}`} value={a.baseCurrency} style={{ width: 86, padding: '4px 8px' }} onChange={(e) => { patch((st) => ({ ...st, accounts: st.accounts.map((x) => x.id === a.id ? { ...x, baseCurrency: e.target.value } : x), trades: st.trades.map((t) => t.accountId === a.id ? { ...t, currency: e.target.value } : t) })); toast(`“${a.name}” base currency set to ${e.target.value}. Historical amounts are relabelled, not converted — set FX rates server-side for true conversion.`); }}>
                      {['USD', 'EUR', 'GBP', 'MAD', 'AED', 'JPY'].map((c) => <option key={c}>{c}</option>)}</select></td>
                    <td className="num mono">{ts.length}</td><td className="num"><PnL value={ts.reduce((sum, t) => sum + netPnl(t), 0)} currency={a.baseCurrency} /></td>
                    <td className="num">{a.type !== 'Personal' ? <button className="btn sm ghost" onClick={() => go({ name: 'prop' })}>Rules</button> : null}</td></tr>
                );
              })}</tbody></table></div>
          </section>
          <section className="card">
            <h3>Add account</h3>
            <div className="grid g3 mt8">
              <div className="field"><label className="flabel" htmlFor="na-name">Name</label><input id="na-name" value={newAcct.name} onChange={(e) => setNewAcct({ ...newAcct, name: e.target.value })} placeholder="Futures · AMP demo" /></div>
              <div className="field"><label className="flabel" htmlFor="na-broker">Broker / source</label><input id="na-broker" value={newAcct.broker} onChange={(e) => setNewAcct({ ...newAcct, broker: e.target.value })} placeholder="Manual entry" /></div>
              <div className="field"><label className="flabel" htmlFor="na-type">Type</label><ModernSelect id="na-type" ariaLabel="Account type" value={newAcct.type} onChange={(v) => setNewAcct({ ...newAcct, type: v })} options={['Personal', 'Evaluation', 'Funded'].map((x) => ({ value: x, label: x }))} /></div>
            </div>
            <button className="btn primary sm" disabled={!newAcct.name.trim()} onClick={() => { patch((st) => ({ ...st, accounts: [...st.accounts, { id: uid('acc-'), name: newAcct.name.trim(), broker: newAcct.broker || 'Manual entry', type: newAcct.type as Account['type'], baseCurrency: newAcct.baseCurrency, startingBalance: 10000, createdAt: new Date().toISOString() }] })); setNewAcct({ name: '', broker: '', type: 'Personal', baseCurrency: 'USD' }); toast('Account added.'); }}><Icon name="plus" size={13} /> Add account</button>
            <p className="tiny muted mt8">Currency conversion: a production build needs stored FX rates with timestamps. This demo intentionally does <b>not</b> convert — it labels each account’s currency so totals stay honest.</p>
          </section>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="stack">
          <div className="grid g3">
            {[
              { icon: 'refresh', title: 'API / auto-sync', state: 'SETUP REQUIRED', cls: 'amber', text: 'Broker connections need a real backend integration and your credentials (stored server-side, encrypted — never in browser storage). Designed as future-ready; not live in this demo.' },
              { icon: 'upload', title: 'CSV import', state: 'AVAILABLE', cls: 'green', text: 'Working today: upload or paste CSV, map columns, preview, de-duplicate, undo batches. See the Trade Log → Import CSV.' },
              { icon: 'edit', title: 'Manual entry', state: 'AVAILABLE', cls: 'green', text: 'Full manual trade form with executions, stops, targets, emotions and rule-adherence fields.' },
            ].map((c) => (
              <div className="card" key={c.title}>
                <div className="hrow between"><span className="fic" style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--teal-dim)', display: 'grid', placeItems: 'center', color: 'var(--teal)' }}><Icon name={c.icon} size={18} /></span><span className={`pill ${c.cls}`}>{c.state}</span></div>
                <h3 className="mt8">{c.title}</h3><p className="prose">{c.text}</p>
              </div>
            ))}
          </div>
          <section className="card">
            <h3>Import mappings & history</h3>
            <p className="prose mt8">Column mapping is suggested automatically on each import (symbol, times, direction, quantity, prices, fees, stop, asset class, notes) and is fully adjustable in the preview. Every import is recorded as a batch with one-click undo — see Trade Log → Import CSV → Import history ({state.importBatches.length} batch(es) so far), and Settings → Data for full exports.</p>
            <button className="btn sm mt8" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={13} /> Open importer</button>
          </section>
          <section className="card">
            <h3>AI provider (feature flags)</h3>
            <div className="grid g2 mt8">
              <div className="field"><label className="flabel" htmlFor="ai-prov">Provider</label>
                <ModernSelect id="ai-prov" ariaLabel="AI provider" value={s.aiProvider} onChange={(v) => patchSettings({ aiProvider: v })}
                  options={['Not configured', 'OpenAI (server-side)', 'Anthropic (server-side)', 'Self-hosted (server-side)'].map((x) => ({ value: x, label: x }))} /></div>
              <div className="field"><label className="flabel">Feature flag</label>
                <label className="hrow small mt8"><Switch checked={s.aiEnabled} onChange={(v) => patchSettings({ aiEnabled: v })} label="Enable AI features" /> Enable AI features (demo still computes locally)</label></div>
            </div>
            <div className="notice"><Icon name="lock" size={15} /><span><b>Never paste a real API key into this page.</b> Keys belong in server environment variables. This demo stores only the provider <i>label</i> and flag above; generative calls must be proxied through your backend with usage metering.</span></div>
          </section>
        </div>
      )}

      {tab === 'tags' && (
        <div className="two-col">
          <section className="card">
            <h3>Tag library</h3><div className="sub">Used across trades, bulk actions and tag analytics.</div>
            <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
              {state.tags.map((t) => (
                <span key={t} className="tagchip">{t} <button aria-label={`Delete tag ${t}`} style={{ background: 'none', border: 0, color: 'var(--red)', fontWeight: 800, cursor: 'pointer', padding: 0 }} onClick={() => patch((st) => ({ ...st, tags: st.tags.filter((x) => x !== t) }))}>×</button></span>
              ))}
            </div>
            <div className="hrow mt14">
              <input aria-label="New tag name" placeholder="New tag…" value={newTag} onChange={(e) => setNewTag(e.target.value)} style={{ flex: 1 }} />
              <button className="btn sm primary" disabled={!newTag.trim()} onClick={() => { const t = newTag.trim(); patch((st) => ({ ...st, tags: st.tags.includes(t) ? st.tags : [...st.tags, t] })); setNewTag(''); toast(`Tag “${t}” added.`); }}>Add tag</button>
            </div>
            <p className="tiny muted mt8">Deleting a library tag does not rewrite history on trades — it only removes the suggestion.</p>
          </section>
          <section className="card">
            <h3>Custom review fields (built-in)</h3>
            <p className="prose mt8">Every trade can carry: emotional state, confidence (1–5), followed-the-plan, mistake, market condition, session, screenshots and free tags — editable on the trade page. Tag groups in practice:</p>
            <div className="stack mt8" style={{ gap: 6 }}>
              {[
                ['Setups', 'A+ setup · B setup · breakout · pullback'],
                ['Emotions', 'FOMO · anxious · calm (also the emotion field)'],
                ['Mistakes', 'chased entry · oversized · moved stop'],
                ['Market conditions', 'trending · range-bound · volatile open'],
                ['Review outcomes', 'reviewed · lesson logged'],
              ].map(([k, v]) => <div key={k} className="hrow"><span className="pill teal" style={{ minWidth: 130 }}>{k}</span><span className="small muted">{v}</span></div>)}
            </div>
            <p className="tiny muted mt8">Production custom-fields need a schema registry (name, type, validation) — the fields above are the built-in set this demo validates.</p>
          </section>
        </div>
      )}

      {tab === 'appearance' && (
        <div className="two-col">
          <section className="card">
            <h3>Appearance & metric modes</h3>
            <div className="stack mt8" style={{ gap: 12 }}>
              <div className="hrow between"><span className="small">Theme</span>
                <div className="seg" role="group" aria-label="Theme">
                  <button className={s.theme === 'dark' ? 'active' : ''} onClick={() => patchSettings({ theme: 'dark' })}><Icon name="moon" size={13} /> Dark</button>
                  <button className={s.theme === 'light' ? 'active' : ''} onClick={() => patchSettings({ theme: 'light' })}><Icon name="sun" size={13} /> Light</button>
                </div></div>
              <div className="hrow between"><span className="small">Metric display mode</span>
                <div className="seg" role="group" aria-label="Metric mode">
                  {([['currency', 'Currency'], ['percent', '%'], ['r', 'R-multiple'], ['hidden', 'Hidden']] as const).map(([k, l]) => (
                    <button key={k} className={s.metricMode === k ? 'active' : ''} onClick={() => patchSettings({ metricMode: k })}>{l}</button>
                  ))}
                </div></div>
            </div>
            <p className="tiny muted mt8">Hidden mode masks money values everywhere (shoulder-surfing friendly). Percent/R modes change headline cards on the dashboard.</p>
          </section>
          <section className="card">
            <h3>Dashboard widgets</h3>
            <p className="sub">Show or hide Overview widgets — reorder them with the arrows in the dashboard’s “Edit widgets” panel.</p>
            <div className="stack mt8" style={{ gap: 9 }}>
              {DASHBOARD_WIDGETS.map((w) => (
                <label key={w.key} className="hrow between"><span className="small">{w.label}</span><Switch checked={s.widgets[w.key] !== false} onChange={(v) => patchSettings({ widgets: { ...s.widgets, [w.key]: v } })} label={w.label} /></label>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'data' && (
        <div className="two-col">
          <section className="card">
            <h3>Your data in this demo</h3>
            <p className="prose mt8">Everything (trades, accounts, strategies, notes, journals, backtests) is stored in <b>this browser’s local storage</b> under one key — nothing is uploaded. Export regularly; clearing site data erases the demo workspace.</p>
            <div className="hrow mt14" style={{ flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => { download('kyoraku-journal-workspace.json', exportJson(), 'application/json'); toast('Full workspace exported as JSON.'); }}><Icon name="download" size={14} /> Export JSON (full workspace)</button>
              <button className="btn" onClick={exportTradesCsv}><Icon name="download" size={14} /> Export trades CSV</button>
              <button className="btn" onClick={() => { const day = new Date().toISOString().slice(0, 10); download(`kyoraku-journal-journal-${day}.csv`, toCsv(state.journalDays.map((j) => ({ date: j.date, preMarketPlan: stripHtml(j.preMarketPlan), postSessionReview: stripHtml(j.postSessionReview), lessons: stripHtml(j.lessons), tomorrowFocus: stripHtml(j.tomorrowFocus), mood: j.mood ?? '' }))), 'text/csv'); toast('Day journals exported to CSV.'); }}><Icon name="download" size={14} /> Export journals CSV</button>
            </div>
            <hr className="hr" />
            <dl className="detail-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="kv"><div className="k">Trades stored</div><div className="v">{int(state.trades.length)}</div></div>
              <div className="kv"><div className="k">Sample (demo) trades</div><div className="v">{int(state.trades.filter((t) => t.isDemo).length)}</div></div>
            </dl>
          </section>
          <section className="card" style={{ borderColor: 'var(--red)' }}>
            <h3 style={{ color: 'var(--red)' }}>Danger zone</h3>
            <p className="prose mt8">Reset restores the original sample dataset (your edits are lost). Delete-all removes every trade, note and journal entry but keeps accounts/settings. Export first if unsure.</p>
            <div className="hrow mt14" style={{ flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => { resetDemo(); toast('Demo workspace reset to the sample dataset.'); }}><Icon name="refresh" size={14} /> Reset demo data</button>
              {!confirmWipe ? (
                <button className="btn danger" onClick={() => setConfirmWipe(true)}><Icon name="trash" size={14} /> Delete all journal data…</button>
              ) : (
                <>
                  <span className="small neg" role="alert">Are you sure? This cannot be undone.</span>
                  <button className="btn danger" onClick={() => { patch((st) => ({ ...st, trades: [], notes: [], journalDays: [], importBatches: [], backtestSessions: [] })); setConfirmWipe(false); toast('All journal data deleted. Accounts and settings kept.'); }}>Yes, delete everything</button>
                  <button className="btn ghost" onClick={() => setConfirmWipe(false)}>Cancel</button>
                </>
              )}
            </div>
            <p className="tiny muted mt8">Production deletion must be a server-side, verified request with an audit trail — a confirm button in the browser is only a demo safeguard.</p>
          </section>
        </div>
      )}
    </div>
  );
}

export { accountStats as _accountStats };
export { seededRandom as _seededRandom };

