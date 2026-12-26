import type { Trade } from './types';

export const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'string' ? parseFloat(v.replace(/[$,%\s]/g, '')) : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function grossPnl(t: Pick<Trade, 'direction' | 'entryPrice' | 'exitPrice' | 'quantity'>): number {
  const sign = t.direction === 'Long' ? 1 : -1;
  return sign * (t.exitPrice - t.entryPrice) * t.quantity;
}

export function netPnl(t: Pick<Trade, 'direction' | 'entryPrice' | 'exitPrice' | 'quantity' | 'fees'>): number {
  return grossPnl(t) - (t.fees ?? 0);
}

export function plannedRisk(t: Pick<Trade, 'direction' | 'entryPrice' | 'stopLoss' | 'quantity'>): number | undefined {
  if (t.stopLoss === undefined || t.stopLoss === null || !Number.isFinite(t.stopLoss)) return undefined;
  const risk = Math.abs(t.entryPrice - t.stopLoss) * t.quantity;
  return risk > 0 ? risk : undefined;
}

export function rMultiple(t: Trade): number | undefined {
  const risk = plannedRisk(t);
  if (!risk) return undefined;
  return netPnl(t) / risk;
}

export function rewardRisk(t: Trade): number | undefined {
  const risk = plannedRisk(t);
  if (!risk || !t.targets?.length) return undefined;
  const target = t.targets[0];
  const reward = Math.abs(target - t.entryPrice) * t.quantity;
  return reward / risk;
}

export interface Metrics {
  count: number;
  wins: number;
  losses: number;
  gross: number;
  net: number;
  fees: number;
  winRate: number; // 0-100
  profitFactor: number | null; // null = undefined (no losses)
  expectancy: number;
  avgWin: number;
  avgLoss: number; // negative
  avgR: number | null;
  maxDrawdown: number; // positive magnitude
  best: number;
  worst: number;
  totalRisk: number;
}

export function computeMetrics(trades: Trade[]): Metrics {
  const closed = trades.filter((t) => t.status === 'Closed');
  const pnls = closed.map(netPnl);
  const sum = pnls.reduce((a, b) => a + b, 0);
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const gross = closed.reduce((a, t) => a + grossPnl(t), 0);
  const fees = closed.reduce((a, t) => a + (t.fees ?? 0), 0);
  const grossWin = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  const rs = closed.map(rMultiple).filter((r): r is number => r !== undefined);
  // Peak-to-trough drawdown on cumulative curve ordered by exit time.
  const ordered = [...closed].sort((a, b) => +new Date(a.exitTime) - +new Date(b.exitTime));
  let cum = 0, peak = 0, maxDD = 0;
  for (const t of ordered) {
    cum += netPnl(t);
    peak = Math.max(peak, cum);
    maxDD = Math.max(maxDD, peak - cum);
  }
  return {
    count: closed.length,
    wins: wins.length,
    losses: losses.length,
    gross,
    net: sum,
    fees,
    winRate: closed.length ? (wins.length / closed.length) * 100 : 0,
    profitFactor: grossLoss === 0 ? (grossWin > 0 ? null : 0) : grossWin / grossLoss,
    expectancy: closed.length ? sum / closed.length : 0,
    avgWin: wins.length ? grossWin / wins.length : 0,
    avgLoss: losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : 0,
    avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    maxDrawdown: maxDD,
    best: pnls.length ? Math.max(...pnls) : 0,
    worst: pnls.length ? Math.min(...pnls) : 0,
    totalRisk: closed.reduce((a, t) => a + (plannedRisk(t) ?? 0), 0),
  };
}

/** Daily P&L map: yyyy-mm-dd -> net pnl (by exit date). */
export function dailyPnl(trades: Trade[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of trades) {
    if (t.status !== 'Closed') continue;
    const key = t.exitTime.slice(0, 10);
    m.set(key, (m.get(key) ?? 0) + netPnl(t));
  }
  return m;
}

/**
 * Trading Consistency Score (original composite, explained in UI).
 * Components (each 0-100): Profit factor health, Win rate balance,
 * Drawdown control, Plan adherence, Sample confidence.
 * Score is an internal organisational aid — never a guarantee of future results.
 */
export interface ConsistencyBreakdown {
  score: number;
  profitFactorHealth: number;
  winRateBalance: number;
  drawdownControl: number;
  adherence: number;
  sampleConfidence: number;
  note: string;
}

export function consistencyScore(trades: Trade[]): ConsistencyBreakdown {
  const m = computeMetrics(trades);
  const pf = m.profitFactor ?? (m.net > 0 ? 2.5 : 0.5);
  const pfHealth = Math.max(0, Math.min(100, (Math.min(pf, 2.5) / 2.5) * 100));
  // Balanced win rate around 45-60% scores high; avoids rewarding reckless high-frequency wins alone.
  const wr = m.winRate;
  const winRateBalance = Math.max(0, 100 - Math.abs(wr - 52) * 1.6);
  const ddBase = Math.max(m.net, 1);
  const drawdownControl = Math.max(0, Math.min(100, 100 - (m.maxDrawdown / ddBase) * 80));
  const withAdherence = trades.filter((t) => typeof t.adheredToPlan === 'boolean');
  const adherence = withAdherence.length
    ? (withAdherence.filter((t) => t.adheredToPlan).length / withAdherence.length) * 100
    : 62; // neutral prior when not logged
  const sampleConfidence = Math.max(0, Math.min(100, (m.count / 60) * 100));
  const score = Math.round(
    pfHealth * 0.3 + winRateBalance * 0.15 + drawdownControl * 0.25 + adherence * 0.2 + sampleConfidence * 0.1,
  );
  return {
    score: m.count ? score : 0,
    profitFactorHealth: Math.round(pfHealth),
    winRateBalance: Math.round(winRateBalance),
    drawdownControl: Math.round(drawdownControl),
    adherence: Math.round(adherence),
    sampleConfidence: Math.round(sampleConfidence),
    note: 'Composite of profit-factor health (30%), drawdown control (25%), plan adherence (20%), win-rate balance (15%) and sample confidence (10%). It summarises past journal data only.',
  };
}

export function holdingMinutes(t: Trade): number {
  const ms = +new Date(t.exitTime) - +new Date(t.entryTime);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 60000)) : 0;
}

export function streaks(trades: Trade[]): { winStreak: number; lossStreak: number; current: { type: 'win' | 'loss'; length: number } } {
  const ordered = [...trades].filter((t) => t.status === 'Closed').sort((a, b) => +new Date(a.exitTime) - +new Date(b.exitTime));
  let bestW = 0, bestL = 0, cw = 0, cl = 0;
  for (const t of ordered) {
    const p = netPnl(t);
    if (p > 0) { cw++; cl = 0; } else if (p < 0) { cl++; cw = 0; } else { cw = 0; cl = 0; }
    bestW = Math.max(bestW, cw); bestL = Math.max(bestL, cl);
  }
  // current streak from the end
  let cur: { type: 'win' | 'loss'; length: number } = { type: 'win', length: 0 };
  if (ordered.length) {
    const last = netPnl(ordered[ordered.length - 1]);
    const type = last > 0 ? 'win' : last < 0 ? 'loss' : 'win';
    let len = 0;
    for (let i = ordered.length - 1; i >= 0; i--) {
      const p = netPnl(ordered[i]);
      if ((type === 'win' && p > 0) || (type === 'loss' && p < 0)) len++; else break;
    }
    cur = { type, length: len };
  }
  return { winStreak: bestW, lossStreak: bestL, current: cur };
}

export function groupMetrics<T extends Trade>(trades: Trade[], key: (t: T) => string): { label: string; metrics: Metrics; counts: number }[] {
  const map = new Map<string, Trade[]>();
  for (const t of trades as T[]) {
    const k = key(t) || '—';
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(t);
  }
  return [...map.entries()].map(([label, ts]) => ({ label, metrics: computeMetrics(ts), counts: ts.length }))
    .sort((a, b) => b.metrics.net - a.metrics.net);
}

/* ---------- session / calendar / scoring helpers ---------- */

/** Entry-hour session bucket used for hour-based session analytics. */
export type PerfSession = 'Asia' | 'London' | 'New York' | 'Late';
export function sessionOf(entryTime: string): PerfSession {
  const h = Number(entryTime.slice(11, 13));
  if (!Number.isFinite(h)) return 'Late';
  return h < 8 ? 'Asia' : h < 13 ? 'London' : h < 21 ? 'New York' : 'Late';
}

export const SESSION_LABELS: Record<PerfSession, string> = {
  Asia: '00–08 · Asia',
  London: '08–13 · London',
  'New York': '13–21 · New York',
  Late: '21–24 · Late',
};

export interface DayStats {
  tradingDays: number;
  profitableDays: number;
  losingDays: number;
  breakevenDays: number;
  dayWinRate: number; // % of trading days that closed green (0-100)
}
/** Day-level statistics — distinct from trade win rate. */
export function dayStats(trades: Trade[]): DayStats {
  const daily = dailyPnl(trades);
  let profitableDays = 0, losingDays = 0, breakevenDays = 0;
  for (const v of daily.values()) {
    if (v > 0.005) profitableDays++;
    else if (v < -0.005) losingDays++;
    else breakevenDays++;
  }
  const tradingDays = daily.size;
  return {
    tradingDays,
    profitableDays,
    losingDays,
    breakevenDays,
    dayWinRate: tradingDays ? (profitableDays / tradingDays) * 100 : 0,
  };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export interface PerformanceScore {
  /** 0–100 composite, or null when the sample cannot support it. */
  score: number | null;
  winRateNorm: number;   // 0–1
  avgWinLossNorm: number; // 0–1
  pfNorm: number;        // 0–1
  winRate: number;       // raw %
  avgWinLossRatio: number | null; // avgWin / |avgLoss|
  profitFactor: number | null;
  insufficientReason: string | null;
  note: string;
}

/**
 * Zella-inspired performance score — fully transparent methodology:
 *   score = 100 × ( 0.40 × normalised win rate
 *                  + 0.30 × normalised avg win/loss ratio  (0× → 0, 2×+ → 1)
 *                  + 0.30 × normalised profit factor       (0 → 0, 3.0+ → 1) )
 * Every input is clamped to 0–1 before weighting. Requires ≥5 closed trades
 * with at least one win AND one loss (otherwise the ratio/PF are undefined).
 * Summarises past journal data only — never a forecast.
 */
export function performanceScore(trades: Trade[]): PerformanceScore {
  const m = computeMetrics(trades);
  const note = 'Score = 40% × win rate + 30% × average win/loss ratio (0× → 0, 2×+ → full) + 30% × profit factor (0 → 0, 3.0+ → full). Each input is normalised to 0–1 before weighting. Needs ≥5 closed trades with both wins and losses. Past data only — not a prediction.';
  const base = {
    winRate: m.winRate,
    avgWinLossRatio: m.wins && m.losses && m.avgLoss !== 0 ? m.avgWin / Math.abs(m.avgLoss) : null,
    profitFactor: m.profitFactor,
    note,
  };
  if (m.count < 5) {
    return { ...base, score: null, winRateNorm: 0, avgWinLossNorm: 0, pfNorm: 0,
      insufficientReason: `Only ${m.count} closed trade${m.count === 1 ? '' : 's'} in view — at least 5 are required for a stable score.` };
  }
  if (m.wins === 0 || m.losses === 0) {
    return { ...base, score: null, winRateNorm: clamp01(m.winRate / 100), avgWinLossNorm: 0, pfNorm: 0,
      insufficientReason: 'The score needs both winning and losing trades so average win vs average loss can be compared.' };
  }
  const ratio = m.avgWin / Math.abs(m.avgLoss);
  const winRateNorm = clamp01(m.winRate / 100);
  const avgWinLossNorm = clamp01(ratio / 2);
  const pfNorm = clamp01((m.profitFactor ?? 0) / 3);
  const score = Math.round(100 * (0.4 * winRateNorm + 0.3 * avgWinLossNorm + 0.3 * pfNorm));
  return { ...base, score, winRateNorm, avgWinLossNorm, pfNorm, insufficientReason: null };
}

/** The equally-long window immediately before [from, to] (yyyy-mm-dd). */
export function prevRange(from: string, to: string): { from: string; to: string } | null {
  const f = Date.parse(from), t = Date.parse(to);
  if (!Number.isFinite(f) || !Number.isFinite(t) || t < f) return null;
  const len = t - f;
  const pTo = f - 86400000;
  const pFrom = pTo - len;
  if (!Number.isFinite(pFrom)) return null;
  return { from: new Date(pFrom).toISOString().slice(0, 10), to: new Date(pTo).toISOString().slice(0, 10) };
}

/** Average holding time in minutes across closed trades (null when empty). */
export function avgHoldMinutes(trades: Trade[]): number | null {
  const closed = trades.filter((t) => t.status === 'Closed');
  if (!closed.length) return null;
  return Math.round(closed.reduce((s, t) => s + holdingMinutes(t), 0) / closed.length);
}

/** Closed trades per week over the observed span (null when <2 trades). */
export function tradeFrequency(trades: Trade[]): { perWeek: number; spanDays: number } | null {
  const closed = trades.filter((t) => t.status === 'Closed')
    .sort((a, b) => +new Date(a.exitTime) - +new Date(b.exitTime));
  if (closed.length < 2) return null;
  const spanMs = +new Date(closed[closed.length - 1].exitTime) - +new Date(closed[0].exitTime);
  const spanDays = Math.max(1, Math.round(spanMs / 86400000));
  return { perWeek: (closed.length / spanDays) * 7, spanDays };
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
/** 0 = Monday … 6 = Sunday (matches the calendar's Monday-first grid). */
export function weekdayIndex(iso: string): number {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return (d.getDay() + 6) % 7;
}

/** Deterministic pseudo-random generator (seeded) for demo chart series. */
export function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface Candle { open: number; high: number; low: number; close: number; volume: number; time: string }

/** Synthetic DEMO price series — clearly labelled, not real market history. */
export function demoCandles(symbol: string, seed = 42, count = 120, startPrice = 180): Candle[] {
  const rand = seededRandom(seed + symbol.length * 977);
  const candles: Candle[] = [];
  let price = startPrice;
  const base = new Date('2026-11-02T09:30:00');
  for (let i = 0; i < count; i++) {
    const drift = Math.sin(i / 11) * 0.55 + (rand() - 0.48) * 1.7;
    const open = price;
    const close = Math.max(1, open + drift);
    const high = Math.max(open, close) + rand() * 0.9;
    const low = Math.min(open, close) - rand() * 0.9;
    const t = new Date(base.getTime() + i * 5 * 60000);
    candles.push({ open, high, low, close, volume: Math.round(800 + rand() * 9000), time: t.toISOString() });
    price = close;
  }
  return candles;
}
