import { describe, it, expect } from 'vitest';
import { netPnl, grossPnl, rMultiple, plannedRisk, computeMetrics, consistencyScore, dailyPnl } from './calc';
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
