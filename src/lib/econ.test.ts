import { describe, it, expect } from 'vitest';
import {
  parseCalendarText, normalizeFeed, mergeEvents, dedupe, importanceFromLabel,
  importanceFromTradingView, currencyForCountry, parseClock, parseWhen,
  eventKey, countdown, sampleEvents, type EconEvent,
} from './econ';

describe('parseClock', () => {
  it('parses 12-hour clocks', () => {
    expect(parseClock('3:30am')).toBe('03:30');
    expect(parseClock('3:30pm')).toBe('15:30');
    expect(parseClock('12:00am')).toBe('00:00');
    expect(parseClock('12:00pm')).toBe('12:00');
  });
  it('parses 24-hour clocks and rejects junk', () => {
    expect(parseClock('13:30')).toBe('13:30');
    expect(parseClock('no clock here')).toBeNull();
    expect(parseClock('9')).toBeNull();
  });
});

describe('parseWhen', () => {
  it('parses ISO timestamps with offsets into local parts', () => {
    const w = parseWhen('2026-12-22T13:30:00-05:00');
    expect(w.date).toBe('2026-12-22');
    expect(w.time).toBe('18:30'); // -05:00 → UTC (tests run with TZ=UTC)
  });
  it('parses plain dates', () => {
    expect(parseWhen('2026-12-22').date).toBe('2026-12-22');
    expect(parseWhen('Dec 22, 2026').date).toBe('2026-12-22');
    expect(parseWhen('22 Dec 2026').date).toBe('2026-12-22');
    expect(parseWhen('12/22/2026').date).toBe('2026-12-22');
    expect(parseWhen('22.12.2026').date).toBe('2026-12-22');
  });
  it('pairs a date with a clock', () => {
    const w = parseWhen('Dec 22, 2026 3:30pm');
    expect(w.date).toBe('2026-12-22');
    expect(w.time).toBe('15:30');
  });
});

describe('importance mapping', () => {
  it('maps labels', () => {
    expect(importanceFromLabel('High')).toBe(3);
    expect(importanceFromLabel('medium')).toBe(2);
    expect(importanceFromLabel('Low')).toBe(1);
    expect(importanceFromLabel('Holiday')).toBe(0);
    expect(importanceFromLabel(undefined)).toBe(1);
  });
  it('maps tradingview codes 1/0/-1', () => {
    expect(importanceFromTradingView(1)).toBe(3);
    expect(importanceFromTradingView(0)).toBe(2);
    expect(importanceFromTradingView(-1)).toBe(1);
  });
  it('maps countries to currencies', () => {
    expect(currencyForCountry('US')).toBe('USD');
    expect(currencyForCountry('EU')).toBe('EUR');
    expect(currencyForCountry('GB')).toBe('GBP');
    expect(currencyForCountry('xx')).toBe('');
  });
});

describe('parseCalendarText — Forex Factory style HTML', () => {
  const ff = `
    <table>
      <tr><th>Time</th><th>Currency</th><th>Impact</th><th>Event</th><th>Actual</th><th>Forecast</th><th>Previous</th></tr>
      <tr class="daybreak"><td colspan="7">Dec 22</td></tr>
      <tr>
        <td class="time first">3:30pm</td>
        <td class="currency">USD</td>
        <td class="impact high"></td>
        <td class="event">Core PCE Price Index (MoM)</td>
        <td class="actual">0.3%</td>
        <td class="forecast">0.3%</td>
        <td class="previous">0.2%</td>
      </tr>
      <tr>
        <td class="time">8:30am</td>
        <td class="currency">CAD</td>
        <td class="impact medium"></td>
        <td class="event">GDP (MoM)</td>
        <td class="actual"></td>
        <td class="forecast">0.1%</td>
        <td class="previous">0.2%</td>
      </tr>
    </table>`;

  it('maps class-based rows and carries the day context', () => {
    const rows = parseCalendarText(ff, 'Forex Factory');
    expect(rows.length).toBe(2);
    // rows sort by time within the day (08:30 before 15:30)
    const cad = rows.find((r) => r.currency === 'CAD')!;
    const usd = rows.find((r) => r.currency === 'USD')!;
    const expectedDay = `${new Date().getFullYear()}-12-22`; // "Dec 22" without a year
    expect(usd.currency).toBe('USD');
    expect(usd.importance).toBe(3);
    expect(usd.title).toContain('Core PCE');
    expect(usd.time).toBe('15:30');
    expect(usd.date).toBe(expectedDay);
    expect(usd.actual).toBe('0.3%');
    expect(usd.forecast).toBe('0.3%');
    expect(usd.previous).toBe('0.2%');
    expect(cad.currency).toBe('CAD');
    expect(cad.importance).toBe(2);
    expect(cad.time).toBe('08:30');
    expect(cad.date).toBe(expectedDay); // day context carried from the separator row
    expect(cad.actual).toBeUndefined();
    expect(rows.every((r) => r.source === 'Forex Factory')).toBe(true);
  });
});

describe('parseCalendarText — header-mapped table (Investing.com / Myfxbook style)', () => {
  const inv = `
    <table>
      <thead><tr><th>Date</th><th>Time</th><th>Currency</th><th>Impact</th><th>Event</th><th>Actual</th><th>Forecast</th><th>Previous</th></tr></thead>
      <tbody>
        <tr><td>Dec 23, 2026</td><td>10:00</td><td>EUR</td><td>High</td><td>German IFO Business Climate</td><td>—</td><td>86.4</td><td>86.3</td></tr>
        <tr><td>Dec 23, 2026</td><td>15:00</td><td>GBP</td><td>Low</td><td>BOE Speech</td><td></td><td></td><td></td></tr>
      </tbody>
    </table>`;
  it('uses header names for column roles', () => {
    const rows = parseCalendarText(inv, 'Paste import');
    expect(rows.length).toBe(2);
    expect(rows[0].title).toBe('German IFO Business Climate');
    expect(rows[0].currency).toBe('EUR');
    expect(rows[0].importance).toBe(3);
    expect(rows[0].forecast).toBe('86.4');
    expect(rows[0].previous).toBe('86.3');
    expect(rows[0].actual).toBeUndefined(); // "—" is not a value
    expect(rows[0].date).toBe('2026-12-23');
    expect(rows[1].importance).toBe(1);
    expect(rows[1].time).toBe('15:00');
  });
});

describe('parseCalendarText — CSV / TSV', () => {
  it('parses a headered CSV', () => {
    const csv = [
      'Date,Time,Currency,Impact,Event,Actual,Forecast,Previous',
      '2026-12-24,13:30,USD,High,Non-Farm Payrolls,227K,200K,212K',
      '2026-12-24,15:00,USD,Medium,ISM Services PMI,,52.1,52.5',
    ].join('\n');
    const rows = parseCalendarText(csv, 'CSV import');
    expect(rows.length).toBe(2);
    expect(rows[0].title).toBe('Non-Farm Payrolls');
    expect(rows[0].actual).toBe('227K');
    expect(rows[0].importance).toBe(3);
    expect(rows[1].forecast).toBe('52.1');
    expect(rows[1].actual).toBeUndefined();
    expect(rows[1].currency).toBe('USD');
  });

  it('parses a headerless TSV with heuristics', () => {
    const tsv = [
      'Dec 25\tUSD\tHigh\tRetail Sales m/m\t0.8%\t0.6%\t0.4%',
      'Dec 25\tEUR\tLow\tGerman Consumer Confidence\t-21\t-20\t-22',
    ].join('\n');
    const rows = parseCalendarText(tsv, 'Paste import');
    expect(rows.length).toBe(2);
    expect(rows[0].currency).toBe('USD');
    expect(rows[0].importance).toBe(3);
    expect(rows[0].title).toContain('Retail Sales');
    expect(rows[0].actual).toBe('0.8%');
    expect(rows[0].forecast).toBe('0.6%');
    expect(rows[0].previous).toBe('0.4%');
    expect(rows[0].date).toBe(`${new Date().getFullYear()}-12-25`);
    expect(rows[1].currency).toBe('EUR');
    expect(rows[1].importance).toBe(1);
  });

  it('returns an empty list for garbage input', () => {
    expect(parseCalendarText('')).toEqual([]);
    expect(parseCalendarText('just some text with no table or delimiters')).toEqual([]);
  });
});

describe('normalizeFeed', () => {
  it('normalises a Forex-Factory-style JSON array', () => {
    const ff = [
      {
        title: 'Core PCE Price Index (MoM)', country: 'US', currency: 'USD',
        date: '2026-12-22T13:30:00-05:00', forecast: '0.3%', previous: '0.2%', impact: 'High',
      },
      {
        title: 'CB Consumer Confidence', country: 'US', currency: 'USD',
        date: '2026-12-22T15:00:00-05:00', forecast: '112.0', previous: '111.7', impact: 'Medium',
      },
    ];
    const rows = normalizeFeed(ff, 'Forex Factory');
    expect(rows.length).toBe(2);
    expect(rows[0].importance).toBe(3);
    expect(rows[0].forecast).toBe('0.3%');
    expect(rows[0].date).toBe('2026-12-22');
    expect(rows[0].time).toBe('18:30'); // -05:00 → UTC (sandbox tz)
    expect(rows[1].importance).toBe(2);
    expect(rows[1].source).toBe('Forex Factory');
  });

  it('normalises TradingView {result:[…]} with importance codes and country→currency', () => {
    const tv = {
      result: [
        { id: '1', title: 'Non Farm Payrolls', country: 'US', date: '2026-12-24T13:30:00.000Z', importance: 1, actual: null, previous: '212' },
        { id: '2', title: 'German IFO Business Climate', country: 'DE', date: '2026-12-24T09:00:00.000Z', importance: 0, previous: '86.3' },
      ],
    };
    const rows = normalizeFeed(tv, 'TradingView', 'tradingview');
    expect(rows.length).toBe(2);
    // sorted by time: 09:00 (DE) before 13:30 (US)
    const ifo = rows.find((r) => r.currency === 'EUR')!;
    const nfp = rows.find((r) => r.currency === 'USD')!;
    expect(nfp.importance).toBe(3);
    expect(nfp.title).toBe('Non Farm Payrolls');
    expect(ifo.importance).toBe(2);
    expect(ifo.forecast).toBeUndefined();
    expect(ifo.previous).toBe('86.3');
  });

  it('accepts date + time as separate fields', () => {
    const rows = normalizeFeed([{ event: 'Jobless Claims', date: '2026-12-24', time: '13:30', impact: 'low' }], 'Custom');
    expect(rows[0].date).toBe('2026-12-24');
    expect(rows[0].time).toBe('13:30');
    expect(rows[0].importance).toBe(1);
  });

  it('ignores rows without a title', () => {
    expect(normalizeFeed([{ date: '2026-12-24' }, null, 'x'], 'Custom')).toEqual([]);
  });
});

describe('merge / dedupe', () => {
  const mk = (over: Partial<EconEvent> & { title: string }): EconEvent => {
    const e: EconEvent = { key: '', date: '2026-12-24', time: '13:30', currency: 'USD', source: 'X', importance: 2, ...over };
    return { ...e, key: eventKey(e) };
  };
  it('keeps one row per key and prefers rows with an actual', () => {
    const a = mk({ title: 'CPI (YoY)' });
    const b = mk({ title: 'CPI (YoY)', actual: '3.1%', source: 'Live' });
    const c = mk({ title: 'GDP (QoQ)', time: '15:00' });
    const merged = mergeEvents([a], [b, c]);
    expect(merged.length).toBe(2);
    const cpi = merged.find((e) => e.title === 'CPI (YoY)')!;
    expect(cpi.actual).toBe('3.1%');
    expect(cpi.source).toBe('Live');
  });
  it('sorts by date then time', () => {
    const rows = dedupe([
      mk({ title: 'B', date: '2026-12-25', time: '10:00' }),
      mk({ title: 'A', date: '2026-12-24', time: '15:00' }),
      mk({ title: 'C', date: '2026-12-24', time: '09:00' }),
    ]);
    expect(rows.map((r) => r.title)).toEqual(['C', 'A', 'B']);
  });
});

describe('sample events + countdown', () => {
  it('sample rows are labelled and dated in the future', () => {
    const s = sampleEvents();
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((e) => e.source === 'Sample')).toBe(true);
    const today = new Date().toISOString().slice(0, 10);
    expect(s.every((e) => e.date >= today)).toBe(true);
  });
  it('formats countdowns', () => {
    expect(countdown(45_000)).toBe('in 45s');
    expect(countdown(2 * 3600_000 + 14 * 60_000)).toBe('in 2h 14m');
    expect(countdown(-5)).toBe('now');
  });
});
