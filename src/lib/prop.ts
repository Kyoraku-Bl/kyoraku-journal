import type { Account, ChallengeInstrument, DrawdownType, EvaluationPhase, Trade } from './types';
import { dailyPnl, netPnl } from './calc';

export const DRAWDOWN_TYPE_OPTIONS: { value: DrawdownType; label: string }[] = [
  { value: 'static', label: 'Static' },
  { value: 'trailing-eod', label: 'Trailing (EOD)' },
  { value: 'trailing-intraday', label: 'Trailing (Intraday)' },
];

export const CHALLENGE_INSTRUMENT_OPTIONS: { value: ChallengeInstrument; label: string }[] = [
  { value: 'Futures', label: 'Futures' },
  { value: 'CFDs', label: 'CFDs' },
  { value: 'Perpetuals', label: 'Perpetuals' },
];

export const EVALUATION_PHASE_OPTIONS: { value: EvaluationPhase; label: string }[] = [
  { value: '1', label: '1 Phase Evaluation' },
  { value: '2', label: '2 Phase Evaluation' },
];

/** Read both the new field and the legacy boolean used by existing saved accounts. */
export function drawdownTypeOf(a: Pick<Account, 'drawdownType' | 'trailingDrawdown'>): DrawdownType {
  if (a.drawdownType === 'static' || a.drawdownType === 'trailing-eod' || a.drawdownType === 'trailing-intraday') return a.drawdownType;
  return a.trailingDrawdown ? 'trailing-eod' : 'static';
}

export function drawdownLabel(a: Pick<Account, 'drawdownType' | 'trailingDrawdown'>): string {
  return DRAWDOWN_TYPE_OPTIONS.find((o) => o.value === drawdownTypeOf(a))?.label ?? 'Static';
}

export function challengeInstrumentLabel(a: Pick<Account, 'challengeInstrument'>): string {
  return CHALLENGE_INSTRUMENT_OPTIONS.find((o) => o.value === a.challengeInstrument)?.label ?? 'Not set';
}

export function evaluationPhaseLabel(phase: EvaluationPhase | undefined): string {
  return phase ? `${phase} Phase Evaluation` : 'Not set';
}

/** A funded CFD account has already passed evaluation, so no phase applies. */
export function isEvaluationPhaseRequired(a: Pick<Account, 'type' | 'challengeInstrument'>): boolean {
  return a.type === 'Evaluation' && a.challengeInstrument === 'CFDs';
}

export interface ChallengeAccountStats {
  pnl: number;
  equity: number;
  peak: number;
  drawdownNow: number;
  /** Maximum loss below the starting balance (static interpretation). */
  maxDDFromStart: number;
  /** Maximum peak-to-trough drawdown using end-of-day equity (trailing interpretation). */
  maxTrailingEod: number;
  /** Maximum peak-to-trough drawdown using every logged closed-trade equity point. */
  maxTrailingIntraday: number;
  /** The drawdown measure selected by the account's configured method. */
  maxDrawdown: number;
  todayPnl: number;
  tradingDays: number;
  bestDayPnl: number;
  count: number;
  drawdownType: DrawdownType;
}

/**
 * Account progress from closed trades only. Static uses the starting-balance
 * floor; Trailing (EOD) uses day-end equity peaks; Trailing (Intraday) uses
 * every logged closed-trade equity point. These are calculations from the
 * user's chosen labels, not an interpretation of any firm's contract.
 */
export function challengeAccountStats(a: Account, allTrades: Trade[]): ChallengeAccountStats {
  const ts = allTrades
    .filter((t) => t.accountId === a.id && t.status === 'Closed')
    .sort((x, y) => +new Date(x.exitTime) - +new Date(y.exitTime));

  let cum = a.startingBalance;
  let peak = cum;
  let maxDDFromStart = 0;
  let trailingPeak = cum;
  let maxTrailingEod = 0;
  let maxTrailingIntraday = 0;
  let currentDay: string | null = null;
  let dayEndEquity = cum;

  const closeDay = () => {
    if (currentDay === null) return;
    trailingPeak = Math.max(trailingPeak, dayEndEquity);
    maxTrailingEod = Math.max(maxTrailingEod, trailingPeak - dayEndEquity);
  };

  for (const t of ts) {
    const day = t.exitTime.slice(0, 10);
    if (currentDay !== null && day !== currentDay) {
      closeDay();
      currentDay = day;
    } else if (currentDay === null) {
      currentDay = day;
    }
    cum += netPnl(t);
    dayEndEquity = cum;
    peak = Math.max(peak, cum);
    maxTrailingIntraday = Math.max(maxTrailingIntraday, peak - cum);
    maxDDFromStart = Math.max(maxDDFromStart, a.startingBalance - cum);
  }
  closeDay();

  const type = drawdownTypeOf(a);
  const daily = dailyPnl(ts);
  const today = new Date().toISOString().slice(0, 10);
  return {
    pnl: cum - a.startingBalance,
    equity: cum,
    peak,
    drawdownNow: peak - cum,
    maxDDFromStart,
    maxTrailingEod,
    maxTrailingIntraday,
    maxDrawdown: type === 'trailing-eod' ? maxTrailingEod : type === 'trailing-intraday' ? maxTrailingIntraday : maxDDFromStart,
    todayPnl: ts.filter((t) => t.exitTime.slice(0, 10) === today).reduce((s, t) => s + netPnl(t), 0),
    tradingDays: new Set(ts.map((t) => t.exitTime.slice(0, 10))).size,
    bestDayPnl: daily.size ? Math.max(...daily.values()) : 0,
    count: ts.length,
    drawdownType: type,
  };
}

export interface ChallengeFinanceRow {
  currency: string;
  challengeCount: number;
  startingBalance: number;
  equity: number;
  /** Closed-trade net P&L, deliberately separate from cash payouts. */
  tradingPnl: number;
  challengeCost: number;
  payoutsReceived: number;
  /** Cash result = payouts received - challenge purchase costs. */
  cashResult: number;
  /** Cash result / challenge costs, only when the cash data is complete. */
  returnPct: number | null;
  hasCashData: boolean;
  /** Number of accounts with a missing cost or payout field. */
  missingCashData: number;
}

const finiteOrZero = (v: number | undefined): number => typeof v === 'number' && Number.isFinite(v) ? v : 0;
const isFiniteNumber = (v: number | undefined): boolean => typeof v === 'number' && Number.isFinite(v);

/**
 * Summarise challenges without adding different currencies together. Blank
 * cost/payout fields are counted as missing and surfaced by the UI rather than
 * being presented as a complete profitability verdict.
 */
export function challengeFinanceByCurrency(accounts: Account[], trades: Trade[]): ChallengeFinanceRow[] {
  const rows = new Map<string, ChallengeFinanceRow>();
  const accountRows = new Map<string, ChallengeFinanceRow>();

  for (const a of accounts) {
    const currency = a.baseCurrency || 'USD';
    let row = rows.get(currency);
    if (!row) {
      row = {
        currency, challengeCount: 0, startingBalance: 0, equity: 0, tradingPnl: 0,
        challengeCost: 0, payoutsReceived: 0, cashResult: 0, returnPct: null,
        hasCashData: false, missingCashData: 0,
      };
      rows.set(currency, row);
    }
    row.challengeCount += 1;
    row.startingBalance += finiteOrZero(a.startingBalance);
    row.challengeCost += finiteOrZero(a.challengeCost);
    row.payoutsReceived += finiteOrZero(a.payoutsReceived);
    const costKnown = isFiniteNumber(a.challengeCost);
    const payoutKnown = isFiniteNumber(a.payoutsReceived);
    if (costKnown || payoutKnown) row.hasCashData = true;
    if (!costKnown || !payoutKnown) row.missingCashData += 1;
    accountRows.set(a.id, row);
  }

  for (const t of trades) {
    if (t.status !== 'Closed') continue;
    const row = accountRows.get(t.accountId);
    if (row) row.tradingPnl += netPnl(t);
  }

  return [...rows.values()].map((row) => {
    const cashResult = row.payoutsReceived - row.challengeCost;
    const complete = row.hasCashData && row.missingCashData === 0;
    return {
      ...row,
      equity: row.startingBalance + row.tradingPnl,
      cashResult,
      returnPct: complete && row.challengeCost > 0 ? (cashResult / row.challengeCost) * 100 : null,
    };
  });
}

export type ChallengeCashStatus = 'NO DATA' | 'INCOMPLETE' | 'PROFITABLE' | 'NOT PROFITABLE' | 'BREAK-EVEN';

export function challengeCashStatus(row: Pick<ChallengeFinanceRow, 'hasCashData' | 'missingCashData' | 'cashResult'>): ChallengeCashStatus {
  if (!row.hasCashData) return 'NO DATA';
  if (row.missingCashData > 0) return 'INCOMPLETE';
  if (row.cashResult > 0.005) return 'PROFITABLE';
  if (row.cashResult < -0.005) return 'NOT PROFITABLE';
  return 'BREAK-EVEN';
}
