import { describe, expect, it } from 'vitest';
import {
  challengeAccountStats, challengeCashStatus, challengeFinanceByCurrency,
  drawdownTypeOf,
} from './prop';
import type { Account, Trade } from './types';

const account = (p: Partial<Account> = {}): Account => ({
  id: 'a1', name: 'Challenge', broker: 'Firm', type: 'Evaluation', baseCurrency: 'USD',
  startingBalance: 1000, createdAt: '2026-01-01T00:00:00Z', ...p,
});

const trade = (p: Partial<Trade> = {}): Trade => ({
  id: Math.random().toString(36).slice(2), accountId: 'a1', broker: 'Firm', symbol: 'TEST',
  assetClass: 'Stocks', direction: 'Long', entryTime: '2026-01-01T10:00:00Z',
  exitTime: '2026-01-01T11:00:00Z', timezone: 'UTC', entryPrice: 100, exitPrice: 100,
  quantity: 1, fees: 0, tags: [], notes: '', status: 'Closed', currency: 'USD', executions: [],
  ...p,
});

// Ten units make the test P&L easy to read: exit 120 -> +200, exit 70 -> -300.
const pnlTrade = (day: string, pnl: number, accountId = 'a1') => trade({
  accountId, entryTime: `${day}T10:00:00Z`, exitTime: `${day}T11:00:00Z`,
  entryPrice: 100, exitPrice: 100 + pnl / 10, quantity: 10, fees: 0,
});

describe('prop challenge drawdown methods', () => {
  const trades = [pnlTrade('2026-01-01', 200), pnlTrade('2026-01-02', -300), pnlTrade('2026-01-03', 100)];

  it('uses the starting-balance floor for Static', () => {
    const s = challengeAccountStats(account({ drawdownType: 'static' }), trades);
    expect(s.maxDDFromStart).toBeCloseTo(100);
    expect(s.maxTrailingEod).toBeCloseTo(300);
    expect(s.maxDrawdown).toBeCloseTo(100);
    expect(s.pnl).toBeCloseTo(0);
  });

  it('uses end-of-day equity peaks for Trailing (EOD)', () => {
    const s = challengeAccountStats(account({ drawdownType: 'trailing-eod' }), trades);
    expect(s.maxTrailingEod).toBeCloseTo(300);
    expect(s.maxDrawdown).toBeCloseTo(300);
  });

  it('uses every logged equity point for Trailing (Intraday)', () => {
    const intradayTrades = [
      pnlTrade('2026-01-01', 200),
      { ...pnlTrade('2026-01-02', -500), exitTime: '2026-01-02T12:00:00Z' },
      { ...pnlTrade('2026-01-02', 400), exitTime: '2026-01-02T13:00:00Z' },
    ];
    const s = challengeAccountStats(account({ drawdownType: 'trailing-intraday' }), intradayTrades);
    expect(s.maxTrailingIntraday).toBeCloseTo(500);
    expect(s.maxTrailingEod).toBeCloseTo(100);
    expect(s.maxDrawdown).toBeCloseTo(500);
  });

  it('keeps old saved trailing flags compatible and lets explicit type win', () => {
    expect(drawdownTypeOf(account({ trailingDrawdown: true }))).toBe('trailing-eod');
    expect(drawdownTypeOf(account({ trailingDrawdown: true, drawdownType: 'static' }))).toBe('static');
  });
});

describe('challenge cash profitability', () => {
  it('calculates payouts minus costs, return on spend, and closed-trade P&L by currency', () => {
    const accounts = [
      account({ id: 'usd-1', challengeCost: 250, payoutsReceived: 1000 }),
      account({ id: 'usd-2', startingBalance: 2000, challengeCost: 150, payoutsReceived: 0 }),
      account({ id: 'eur-1', baseCurrency: 'EUR', startingBalance: 500, challengeCost: 100, payoutsReceived: 50 }),
    ];
    const trades = [
      pnlTrade('2026-01-01', 100, 'usd-1'),
      pnlTrade('2026-01-02', -50, 'usd-2'),
      pnlTrade('2026-01-03', 25, 'eur-1'),
      trade({ accountId: 'usd-1', status: 'Open', exitPrice: 1000 }),
    ];
    const rows = challengeFinanceByCurrency(accounts, trades);
    const usd = rows.find((r) => r.currency === 'USD')!;
    const eur = rows.find((r) => r.currency === 'EUR')!;
    expect(usd.challengeCost).toBe(400);
    expect(usd.payoutsReceived).toBe(1000);
    expect(usd.cashResult).toBe(600);
    expect(usd.returnPct).toBe(150);
    expect(usd.tradingPnl).toBe(50);
    expect(usd.equity).toBe(3050);
    expect(challengeCashStatus(usd)).toBe('PROFITABLE');
    expect(eur.cashResult).toBe(-50);
    expect(eur.returnPct).toBe(-50);
    expect(challengeCashStatus(eur)).toBe('NOT PROFITABLE');
  });

  it('does not hide missing cash fields behind a final verdict', () => {
    const rows = challengeFinanceByCurrency([
      account({ challengeCost: 100, payoutsReceived: 100 }),
      account({ id: 'a2' }),
    ], []);
    expect(rows[0].hasCashData).toBe(true);
    expect(rows[0].missingCashData).toBe(1);
    expect(rows[0].returnPct).toBeNull();
    expect(challengeCashStatus(rows[0])).toBe('INCOMPLETE');
  });

  it('distinguishes no cash data and break-even', () => {
    const noData = challengeFinanceByCurrency([account()], [])[0];
    expect(challengeCashStatus(noData)).toBe('NO DATA');
    const breakEven = challengeFinanceByCurrency([account({ challengeCost: 100, payoutsReceived: 100 })], [])[0];
    expect(breakEven.cashResult).toBe(0);
    expect(challengeCashStatus(breakEven)).toBe('BREAK-EVEN');
  });
});
