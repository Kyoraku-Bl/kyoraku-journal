import { describe, it, expect } from 'vitest';
import {
  netPnl, grossPnl, rMultiple, plannedRisk, computeMetrics, consistencyScore, dailyPnl,
  sessionOf, dayStats, performanceScore, prevRange, avgHoldMinutes, tradeFrequency, weekdayIndex,
} from './calc';
import type { Trade } from './types';

const mk = (p: Partial<Trade>): Trade => ({
  id: Math.random().toString(36).slice(2), accountId: 'a1', broker: 'Demo', symbol: 'TEST',
  assetClass: 'Stocks', direction: 'Long', entryTime: '2026-11-03T10:00:00Z', exitTime: '2026-11-03T11:00:00Z',
  timezone: 'UTC', entryPrice: 100, exitPrice: 110, quantity: 10, fees: 5, stopLoss: 95,
  targets: [120], tags: [], notes: '', status: 'Closed', currency: 'USD', executions: [], ...p,
});

describe('gross / net P&L', () => {
  it('long profit minus fees', () => {
    const t = mk({});
    expect(grossPnl(t)).toBe(100);
    expect(netPnl(t)).toBe(95);
  });
  it('short profit', () => {
    const t = mk({ direction: 'Short', entryPrice: 110, exitPrice: 100 });
    expect(netPnl(t)).toBe(95);
  });
  it('loss', () => {
    expect(netPnl(mk({ exitPrice: 95 }))).toBe(-55);
  });
});

describe('risk / R-multiple', () => {
  it('planned risk = |entry-stop| * qty', () => {
    expect(plannedRisk(mk({}))).toBe(50);
  });
  it('R-multiple = net / planned risk', () => {
    expect(rMultiple(mk({}))).toBeCloseTo(1.9);
  });
  it('R undefined without stop', () => {
    expect(rMultiple(mk({ stopLoss: undefined }))).toBeUndefined();
  });
});

describe('computeMetrics', () => {
  const trades = [
    mk({ exitPrice: 110 }), // +95
    mk({ exitPrice: 105 }), // +45
    mk({ exitPrice: 95 }),  // -55
    mk({ exitPrice: 90 }),  // -105
  ];
  it('win rate, profit factor, expectancy', () => {
    const m = computeMetrics(trades);
    expect(m.count).toBe(4);
    expect(m.winRate).toBe(50);
    expect(m.profitFactor).toBeCloseTo(140 / 160);
    expect(m.expectancy).toBeCloseTo(-5);
    expect(m.avgWin).toBe(70);
    expect(m.avgLoss).toBe(-80);
  });
  it('max drawdown is peak-to-trough on cumulative curve', () => {
    const m = computeMetrics([
      mk({ exitTime: '2026-11-03T10:00:00Z', exitPrice: 115 }), // +145
      mk({ exitTime: '2026-11-04T10:00:00Z', exitPrice: 90 }),  // -105
      mk({ exitTime: '2026-11-05T10:00:00Z', exitPrice: 95 }),  // -55
      mk({ exitTime: '2026-11-06T10:00:00Z', exitPrice: 120 }), // +195
    ]);
    expect(m.maxDrawdown).toBe(160);
  });
  it('empty trades are safe', () => {
    const m = computeMetrics([]);
    expect(m.count).toBe(0);
    expect(m.winRate).toBe(0);
    expect(m.expectancy).toBe(0);
    expect(m.maxDrawdown).toBe(0);
  });
  it('open trades excluded from metrics', () => {
    expect(computeMetrics([mk({ status: 'Open' })]).count).toBe(0);
  });
});

describe('consistency score & daily pnl', () => {
  it('score 0 with no trades, bounded 0-100 otherwise', () => {
    expect(consistencyScore([]).score).toBe(0);
    const s = consistencyScore([mk({}), mk({ exitPrice: 92 })]);
    expect(s.score).toBeGreaterThanOrEqual(0);
    expect(s.score).toBeLessThanOrEqual(100);
  });
  it('daily pnl groups by exit date', () => {
    const m = dailyPnl([mk({}), mk({ exitTime: '2026-11-05T11:00:00Z', exitPrice: 90 })]);
    expect(m.get('2026-11-03')).toBe(95);
    expect(m.get('2026-11-05')).toBe(-105);
  });
});

describe('session buckets', () => {
  it('maps entry hour to Asia / London / New York / Late', () => {
    expect(sessionOf('2026-11-03T02:30:00Z')).toBe('Asia');
    expect(sessionOf('2026-11-03T09:00:00Z')).toBe('London');
    expect(sessionOf('2026-11-03T15:00:00Z')).toBe('New York');
    expect(sessionOf('2026-11-03T22:00:00Z')).toBe('Late');
  });
});

describe('day stats (day win rate ≠ trade win rate)', () => {
  it('counts profitable / losing / breakeven days from daily net', () => {
    const trades = [
      mk({ exitTime: '2026-11-03T11:00:00Z', exitPrice: 110 }),  // day 1: +95
      mk({ exitTime: '2026-11-03T14:00:00Z', exitPrice: 108 }),  // day 1: +75 → still one green day
      mk({ exitTime: '2026-11-04T11:00:00Z', exitPrice: 90 }),   // day 2: -105
      mk({ exitTime: '2026-11-05T11:00:00Z', exitPrice: 99 }),   // day 3: gross -10 → net -15 losing
    ];
    const d = dayStats(trades);
    expect(d.tradingDays).toBe(3);
    expect(d.profitableDays).toBe(1);
    expect(d.losingDays).toBe(2);
    expect(d.dayWinRate).toBeCloseTo((1 / 3) * 100);
  });
  it('empty input → zeros', () => {
    const d = dayStats([]);
    expect(d.tradingDays).toBe(0);
    expect(d.dayWinRate).toBe(0);
  });
});

describe('performance score', () => {
  const sample = [
    mk({ exitPrice: 115 }), // +145
    mk({ exitPrice: 112 }), // +115
    mk({ exitPrice: 108 }), // +75
    mk({ exitPrice: 96 }),  // -45
    mk({ exitPrice: 94 }),  // -65
  ];
  it('normalises all three inputs and weights them 40/30/30', () => {
    const s = performanceScore(sample);
    expect(s.score).not.toBeNull();
    // win rate 60% → 0.6; ratio = avgWin(111.67)/|avgLoss(55)| ≈ 2.03 → clamped 1; PF = 335/110 ≈ 3.05 → clamped 1
    expect(s.winRateNorm).toBeCloseTo(0.6, 5);
    expect(s.avgWinLossNorm).toBeCloseTo(1, 5);
    expect(s.pfNorm).toBeCloseTo(1, 5);
    expect(s.score).toBe(Math.round(100 * (0.4 * 0.6 + 0.3 * 1 + 0.3 * 1)));
    expect(s.insufficientReason).toBeNull();
    expect(s.note).toContain('40%');
  });
  it('refuses small samples with an explicit reason', () => {
    const s = performanceScore(sample.slice(0, 3));
    expect(s.score).toBeNull();
    expect(s.insufficientReason).toContain('at least 5');
  });
  it('refuses all-win / all-loss samples', () => {
    const s = performanceScore([mk({}), mk({}), mk({}), mk({}), mk({})]);
    expect(s.score).toBeNull();
    expect(s.insufficientReason).toContain('winning and losing');
  });
});

describe('prevRange', () => {
  it('returns the equally-long window before the current one', () => {
    const p = prevRange('2026-11-01', '2026-11-30');
    expect(p).not.toBeNull();
    expect(p!.to).toBe('2026-10-31');
    expect(p!.from).toBe('2026-10-02'); // 29-day span before Oct 31
  });
  it('rejects inverted or invalid ranges', () => {
    expect(prevRange('2026-11-30', '2026-11-01')).toBeNull();
    expect(prevRange('nope', '2026-11-01')).toBeNull();
  });
});

describe('holding time & trade frequency', () => {
  it('averages holding minutes over closed trades only', () => {
    const avg = avgHoldMinutes([mk({}), mk({ status: 'Open' })]);
    expect(avg).toBe(60);
    expect(avgHoldMinutes([])).toBeNull();
  });
  it('computes trades per week across the observed span', () => {
    const f = tradeFrequency([
      mk({ exitTime: '2026-11-03T11:00:00Z' }),
      mk({ exitTime: '2026-11-17T11:00:00Z' }),
    ]);
    expect(f).not.toBeNull();
    expect(f!.spanDays).toBe(14);
    expect(f!.perWeek).toBeCloseTo(1); // 2 trades / 14 days × 7
    expect(tradeFrequency([mk({})])).toBeNull();
  });
});

describe('weekdayIndex', () => {
  it('is Monday-first (2026-11-02 is a Monday)', () => {
    expect(weekdayIndex('2026-11-02')).toBe(0);
    expect(weekdayIndex('2026-11-08')).toBe(6);
  });
});
