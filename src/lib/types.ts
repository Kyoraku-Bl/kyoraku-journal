export type AssetClass = 'Stocks' | 'Options' | 'Futures' | 'Forex' | 'Crypto' | 'Indices';
export type Direction = 'Long' | 'Short';
export type AccountType = 'Personal' | 'Evaluation' | 'Funded';
export type DrawdownType = 'static' | 'trailing-eod' | 'trailing-intraday';
export type ChallengeInstrument = 'Futures' | 'CFDs' | 'Perpetuals';
export type EvaluationPhase = '1' | '2';
export type SessionName = 'Asia' | 'London' | 'New York' | 'Pre-market' | 'After hours' | 'Unknown';

export interface Account {
  id: string;
  name: string;
  broker: string;
  type: AccountType;
  baseCurrency: string;
  startingBalance: number;
  /** Prop / challenge rules (user-configured; not an official interpretation of any firm's rules). */
  profitTarget?: number;
  dailyLossLimit?: number;
  maxDrawdown?: number;
  /** Explicit drawdown method. Older saved accounts may only have trailingDrawdown. */
  drawdownType?: DrawdownType;
  /** Legacy mirror for either trailing method; retained for saved-data compatibility. */
  trailingDrawdown?: boolean;
  /** Product used by the challenge; optional for older saved accounts. */
  challengeInstrument?: ChallengeInstrument;
  /** Required when challengeInstrument is CFDs; otherwise not applicable. */
  evaluationPhase?: EvaluationPhase;
  consistencyRule?: boolean;
  consistencyPct?: number;
  minTradingDays?: number;
  /** Other rules from the firm's contract, kept as user-entered reference notes. */
  rulesNotes?: string;
  /** Total amount paid to purchase this challenge, in baseCurrency. */
  challengeCost?: number;
  /** Total cash received from the prop firm for this account, in baseCurrency. */
  payoutsReceived?: number;
  payoutMilestone1?: number;
  createdAt: string;
}

export interface Execution {
  id: string;
  time: string;
  side: 'Entry' | 'Scale-in' | 'Partial exit' | 'Exit' | 'Stop adjust';
  price: number;
  quantity: number;
  note?: string;
}

export interface Trade {
  id: string;
  accountId: string;
  broker: string;
  symbol: string;
  assetClass: AssetClass;
  direction: Direction;
  entryTime: string; // ISO
  exitTime: string; // ISO
  timezone: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees: number;
  stopLoss?: number;
  targets?: number[];
  strategyId?: string;
  tags: string[];
  notes: string;
  status: 'Closed' | 'Open';
  emotion?: string;
  confidence?: number; // 1-5
  mistake?: string;
  marketCondition?: string;
  adheredToPlan?: boolean;
  session?: SessionName;
  currency: string;
  screenshotLabel?: string;
  screenshotUrl?: string; // compressed data URL (demo-local storage)
  executions: Execution[];
  importBatchId?: string;
  estimated?: boolean;
  isDemo?: boolean;
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  market: string;
  timeframe: string;
  entryRules: string;
  exitRules: string;
  riskRules: string;
  checklist: string[];
  archived?: boolean;
  color: string;
  isDemo?: boolean;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  folder: string;
  tags: string[];
  linkedTradeId?: string;
  linkedStrategyId?: string;
  linkedDate?: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface JournalDay {
  date: string; // yyyy-mm-dd
  preMarketPlan: string;
  postSessionReview: string;
  lessons: string;
  tomorrowFocus: string;
  mood?: string;
}

export interface BacktestSession {
  id: string;
  name: string;
  symbol: string;
  trades: SimTrade[];
  createdAt: string;
}

export interface SimTrade {
  id: string;
  entryIndex: number;
  exitIndex: number;
  direction: Direction;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  stopLoss?: number;
  target?: number;
  netPnl: number;
  rMultiple?: number;
  notes: string;
  strategyId?: string;
  tags: string[];
}

export interface ImportBatch {
  id: string;
  at: string;
  source: string;
  rows: number;
  tradeIds: string[];
}

export interface Settings {
  displayName: string;
  email: string;
  timezone: string;
  baseCurrency: string;
  theme: 'dark' | 'light';
  metricMode: 'currency' | 'percent' | 'r' | 'hidden';
  widgets: Record<string, boolean>;
  /** Optional user-ordered dashboard widget keys (missing keys fall back to defaults). */
  widgetOrder?: string[];
  notifications: { sessionRecap: boolean; drawdownWarning: boolean; weeklyReport: boolean };
  aiEnabled: boolean;
  aiProvider: string;
  onboarded: boolean;
  assetClasses: AssetClass[];
}

export interface AppState {
  trades: Trade[];
  accounts: Account[];
  strategies: Strategy[];
  notes: Note[];
  journalDays: JournalDay[];
  backtestSessions: BacktestSession[];
  importBatches: ImportBatch[];
  tags: string[];
  settings: Settings;
  user: { name: string; email: string } | null;
}
