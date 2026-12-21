import { num } from './calc';

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

/** Minimal RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF). Runs 100% in-browser. */
export function parseCsv(text: string): ParsedCsv {
  const rows: string[][] = [];
  let row: string[] = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!clean.length) return { headers: [], rows: [] };
  const headers = clean[0].map((h) => h.trim());
  return {
    headers,
    rows: clean.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))),
  };
}

export const FIELD_TARGETS = [
  { key: 'symbol', label: 'Symbol' },
  { key: 'entryTime', label: 'Entry date/time' },
  { key: 'exitTime', label: 'Exit date/time' },
  { key: 'direction', label: 'Direction (Long/Short)' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'entryPrice', label: 'Entry price' },
  { key: 'exitPrice', label: 'Exit price' },
  { key: 'fees', label: 'Fees / commissions' },
  { key: 'stopLoss', label: 'Stop loss' },
  { key: 'assetClass', label: 'Asset class' },
  { key: 'notes', label: 'Notes' },
] as const;

const guesses: Record<string, string[]> = {
  symbol: ['symbol', 'ticker', 'instrument'],
  entryTime: ['entrytime', 'entry datetime', 'entry date', 'open time', 'entry'],
  exitTime: ['exittime', 'exit datetime', 'exit date', 'close time', 'exit'],
  direction: ['direction', 'side', 'long/short'],
  quantity: ['quantity', 'qty', 'size', 'shares', 'contracts'],
  entryPrice: ['entryprice', 'entry price', 'avg entry', 'open price'],
  exitPrice: ['exitprice', 'exit price', 'avg exit', 'close price'],
  fees: ['fees', 'commission', 'commissions', 'fees/commissions'],
  stopLoss: ['stoploss', 'stop loss', 'stop'],
  assetClass: ['assetclass', 'asset class', 'asset', 'market'],
  notes: ['notes', 'note', 'comment'],
};

export function suggestMapping(headers: string[]): Record<string, string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').trim();
  const out: Record<string, string> = {};
  for (const [target, aliases] of Object.entries(guesses)) {
    const hit = headers.find((h) => aliases.includes(norm(h)) || aliases.some((a) => norm(h).includes(a)));
    if (hit) out[target] = hit;
  }
  return out;
}

export function cellNum(row: Record<string, string>, col?: string): number | undefined {
  if (!col) return undefined;
  const v = row[col];
  if (v === undefined || v === '') return undefined;
  return num(v, NaN);
}

export function duplicateKey(t: { symbol: string; entryTime: string; quantity: number; entryPrice: number }): string {
  return `${t.symbol.toUpperCase()}|${new Date(t.entryTime).toISOString().slice(0, 16)}|${t.quantity}|${t.entryPrice}`;
}

export const SAMPLE_CSV = `Symbol,Entry Date,Exit Date,Direction,Quantity,Entry Price,Exit Price,Fees,Stop Loss,Asset Class,Notes
AAPL,2026-11-20 09:45,2026-11-20 11:20,Long,40,261.20,264.80,1.40,258.90,Stocks,Breakout retest
ES=F,2026-11-21 10:15,2026-11-21 12:40,Long,2,6881.50,6902.25,4.50,6872.00,Futures,VWAP pullback
BTC/USD,2026-11-22 14:05,2026-11-22 18:30,Short,0.12,97840,96920,6.20,98410,Crypto,Range fade`;
