import type { Account, AppState, JournalDay, Note, Settings, Strategy, Trade } from './types';
import { seededRandom } from './calc';

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

const START_PRICES: Record<string, number> = {
  AAPL: 262, NVDA: 178, SPY: 642, QQQ: 585, TSLA: 342, MSFT: 512,
  'ES=F': 6880, 'NQ=F': 24200, 'BTC/USD': 97400, 'ETH/USD': 3410, 'EUR/USD': 1.084, 'GBP/USD': 1.268, 'XAU/USD': 2650,
};

const SYMBOLS: { symbol: string; asset: Trade['assetClass']; price: number; qty: [number, number]; vol: number }[] = [
  { symbol: 'AAPL', asset: 'Stocks', price: 262, qty: [5, 60], vol: 0.006 },
  { symbol: 'NVDA', asset: 'Stocks', price: 178, qty: [10, 120], vol: 0.009 },
  { symbol: 'SPY', asset: 'Stocks', price: 642, qty: [2, 25], vol: 0.004 },
  { symbol: 'TSLA', asset: 'Stocks', price: 342, qty: [3, 40], vol: 0.012 },
  { symbol: 'MSFT', asset: 'Stocks', price: 512, qty: [2, 20], vol: 0.005 },
  { symbol: 'ES=F', asset: 'Futures', price: 6880, qty: [1, 4], vol: 0.0022 },
  { symbol: 'NQ=F', asset: 'Futures', price: 24200, qty: [1, 3], vol: 0.003 },
  { symbol: 'BTC/USD', asset: 'Crypto', price: 97400, qty: [0.02, 0.35], vol: 0.008 },
  { symbol: 'ETH/USD', asset: 'Crypto', price: 3410, qty: [0.4, 6], vol: 0.011 },
  { symbol: 'EUR/USD', asset: 'Forex', price: 1.084, qty: [10000, 90000], vol: 0.0016 },
  { symbol: 'XAU/USD', asset: 'Forex', price: 2650, qty: [2, 30], vol: 0.0035 },
  { symbol: 'SPY 640C', asset: 'Options', price: 3.4, qty: [1, 12], vol: 0.08 },
];

const EMOTIONS = ['Calm', 'Focused', 'FOMO', 'Anxious', 'Confident', 'Tired'];
const MISTAKES = ['', '', '', 'Chased entry', 'Oversized', 'Moved stop', 'Early exit', 'No plan'];
const TAG_POOL = ['A+ setup', 'news-driven', 'pullback', 'breakout', 'reversal', 'quick scalp', 'planned risk', 'reviewed', 'B setup', 'earnings'];
const STRATEGY_NAMES = ['Opening Range Breakout', 'VWAP Pullback', 'Momentum Continuation', 'Mean Reversion Fade'];

function iso(d: Date) { return d.toISOString(); }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function ymd(d: Date) { return d.toISOString().slice(0, 10); }

export function seedState(): AppState {
  const rand = seededRandom(20261121);
  const today = new Date();
  const accounts: Account[] = [
    { id: 'acc-main', name: 'Main · IBKR Paper', broker: 'Interactive Brokers (demo)', type: 'Personal', baseCurrency: 'USD', startingBalance: 50000, createdAt: iso(addDays(today, -120)) },
    { id: 'acc-prop', name: 'Eval · 50K Challenge', broker: 'Prop firm (user-configured)', type: 'Evaluation', baseCurrency: 'USD', startingBalance: 50000, profitTarget: 3000, dailyLossLimit: 2500, maxDrawdown: 2500, drawdownType: 'static', trailingDrawdown: false, consistencyRule: true, consistencyPct: 40, minTradingDays: 5, payoutMilestone1: 1500, createdAt: iso(addDays(today, -60)) },
    { id: 'acc-crypto', name: 'Crypto · Spot', broker: 'Exchange (manual entry)', type: 'Personal', baseCurrency: 'USD', startingBalance: 12000, createdAt: iso(addDays(today, -90)) },
  ];

  const strategies: Strategy[] = STRATEGY_NAMES.map((name, i) => ({
    id: `strat-${i + 1}`, name, isDemo: true,
    description: `Sample playbook: ${name.toLowerCase()} — clear triggers, defined invalidation, and capped risk per trade.`,
    market: ['Stocks · US equities', 'Stocks · US equities', 'Futures · ES/NQ', 'Stocks & crypto'][i],
    timeframe: ['5m / 15m', '5m', '15m / 1h', '5m / daily'][i],
    entryRules: 'Wait for the trigger candle to close. Enter on confirmation, not anticipation. Size from the stop distance.',
    exitRules: 'Take partials at 1R and 2R. Move stop to breakeven after 1R. Exit fully at target or thesis invalidation.',
    riskRules: 'Max 0.5% definitions-style risk per trade in this sample. Daily stop after two full-risk losses.',
    checklist: ['Pre-market levels marked', 'Invalidation price defined', 'Position size calculated', 'No earnings surprise risk ignored'],
    color: ['#7C6CFF', '#10B981', '#38bdf8', '#F5A524'][i],
  }));

  const trades: Trade[] = [];
  let n = 0;
  // ~85 trading days back, 1-4 trades/day
  for (let dayOffset = 84; dayOffset >= 0; dayOffset--) {
    const day = addDays(today, -dayOffset);
    const dow = day.getDay();
    if (dow === 0 || dow === 6) continue;
    if (rand() < 0.12) continue; // no-trade days give calendar realism
    const count = 1 + Math.floor(rand() * 3.4);
    for (let k = 0; k < count; k++) {
      n++;
      const meta = SYMBOLS[Math.floor(rand() * SYMBOLS.length)];
      const accountId = meta.asset === 'Crypto' ? 'acc-crypto' : rand() < 0.72 ? 'acc-main' : 'acc-prop';
      const strategy = strategies[Math.floor(rand() * strategies.length)];
      const direction = rand() < 0.62 ? 'Long' : 'Short';
      const entryPrice = meta.price * (1 + (rand() - 0.5) * 0.06);
      const edge = (rand() - 0.44); // slight positive expectancy in demo sample
      const movePct = edge * meta.vol * 2.6 * (direction === 'Long' ? 1 : -1);
      const exitPrice = Math.max(entryPrice * 0.2, entryPrice * (1 + movePct));
      const stopDist = entryPrice * meta.vol * (0.9 + rand());
      const stopLoss = direction === 'Long' ? entryPrice - stopDist : entryPrice + stopDist;
      const target = direction === 'Long' ? entryPrice + stopDist * (1.6 + rand() * 1.4) : entryPrice - stopDist * (1.6 + rand() * 1.4);
      const quantity = Math.round((meta.qty[0] + rand() * (meta.qty[1] - meta.qty[0])) * (meta.asset === 'Crypto' || meta.asset === 'Forex' ? 100 : 1)) / (meta.asset === 'Crypto' ? 100 : 1);
      const fees = Math.round((0.35 + rand() * 1.6 + (meta.asset === 'Options' ? 1.3 : 0)) * 100) / 100;
      const hour = 9 + Math.floor(rand() * 7);
      const entry = new Date(day); entry.setHours(hour, Math.floor(rand() * 50), Math.floor(rand() * 50), 0);
      const exit = new Date(entry.getTime() + (4 + Math.floor(rand() * 260)) * 60000);
      const net = (direction === 'Long' ? 1 : -1) * (exitPrice - entryPrice) * quantity - fees;
      const emotion = EMOTIONS[Math.floor(rand() * EMOTIONS.length)];
      const mistake = MISTAKES[Math.floor(rand() * MISTAKES.length)];
      const tags = [...new Set([TAG_POOL[Math.floor(rand() * TAG_POOL.length)], TAG_POOL[Math.floor(rand() * TAG_POOL.length)]])];
      if (net > 0 && rand() < 0.5) tags.push('A+ setup');
      if (mistake) tags.push(mistake.toLowerCase());
      const session = hour < 10 ? 'Pre-market' : hour < 13 ? 'New York' : hour < 16 ? 'New York' : 'After hours';
      trades.push({
        id: `demo-${1000 + n}`, accountId, broker: accountId === 'acc-crypto' ? 'Exchange (manual)' : accountId === 'acc-prop' ? 'Prop platform (demo)' : 'Interactive Brokers (demo)',
        symbol: meta.symbol, assetClass: meta.asset, direction,
        entryTime: iso(entry), exitTime: iso(exit), timezone: 'America/New_York',
        entryPrice: Math.round(entryPrice * 10000) / 10000, exitPrice: Math.round(exitPrice * 10000) / 10000,
        quantity, fees, stopLoss: Math.round(stopLoss * 10000) / 10000, targets: [Math.round(target * 10000) / 10000],
        strategyId: strategy.id, tags, notes: net > 0 ? 'Followed the plan. Scaled out at the first target and trailed the rest.' : 'Trade reviewed — check sizing and patience on the entry trigger.',
        status: 'Closed', emotion, confidence: 2 + Math.floor(rand() * 4), mistake: mistake || undefined,
        marketCondition: [' trending', 'range-bound', 'volatile open', 'quiet'][Math.floor(rand() * 4)].trim(),
        adheredToPlan: !mistake || rand() < 0.35, session: session as Trade['session'], currency: 'USD',
        screenshotLabel: rand() < 0.4 ? 'chart-screenshot.png' : undefined, isDemo: true,
        executions: [
          { id: `ex-${n}-1`, time: iso(entry), side: 'Entry', price: Math.round(entryPrice * 10000) / 10000, quantity },
          { id: `ex-${n}-2`, time: iso(exit), side: 'Exit', price: Math.round(exitPrice * 10000) / 10000, quantity },
        ],
      });
    }
  }

  const notes: Note[] = [
    { id: 'note-1', title: 'Weekly recap — what actually worked', folder: 'Reviews', tags: ['weekly', 'review'], body: '## Wins\n- A+ setups only. Best R-multiples came from planned pullbacks.\n\n## Leaks\n- Two oversized trades after back-to-back losses.\n\n## Focus next week\n- First trade of the day decides the tone. Protect the first hour.', linkedStrategyId: 'strat-2', updatedAt: iso(addDays(today, -2)), isDemo: true },
    { id: 'note-2', title: 'Pre-session checklist (template)', folder: 'Templates', tags: ['checklist', 'template'], body: '- [ ] Levels marked (PDH/PDL, pre-market high/low)\n- [ ] Max daily loss written down\n- [ ] A+ setups only today\n- [ ] News / earnings risks checked', updatedAt: iso(addDays(today, -5)), isDemo: true },
    { id: 'note-3', title: 'Rules I keep breaking', folder: 'Journal', tags: ['discipline'], body: 'Moving stops wider after entry. Fix: if the stop is touched, the idea is wrong — exit and log it honestly.', updatedAt: iso(addDays(today, -9)), isDemo: true },
  ];

  const journalDays: JournalDay[] = [];
  for (let i = 0; i < 10; i++) {
    const d = addDays(today, -i * 2 - 1);
    journalDays.push({
      date: ymd(d), preMarketPlan: 'Focus on A+ pullbacks near VWAP. Max daily loss: 1%.', mood: 'Calm',
      postSessionReview: 'Followed the plan on the first two trades. Third trade was a chase — logged as a mistake.',
      lessons: 'Patience on entries; size down after a loss.', tomorrowFocus: 'One setup only until the first winner.',
    });
  }

  const settings: Settings = {
    displayName: 'Demo Trader', email: 'demo@kyorakujournal.app', timezone: 'Africa/Casablanca', baseCurrency: 'USD',
    theme: 'light', metricMode: 'currency',
    widgets: { summary: true, dailyChart: true, cumulative: true, calendar: true, consistency: true, recentTrades: true, recentNotes: true, propProgress: true },
    notifications: { sessionRecap: true, drawdownWarning: true, weeklyReport: false },
    aiEnabled: false, aiProvider: 'Not configured', onboarded: false,
    assetClasses: ['Stocks', 'Futures', 'Crypto', 'Forex', 'Options', 'Indices'],
  };

  return { trades, accounts, strategies, notes, journalDays, backtestSessions: [], importBatches: [], tags: ['A+ setup', 'breakout', 'pullback', 'FOMO', 'oversized', 'B setup', 'news-driven', 'reviewed'], settings, user: null };
}

export const DEMO_START_PRICES = START_PRICES;
