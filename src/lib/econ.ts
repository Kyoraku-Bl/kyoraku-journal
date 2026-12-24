/**
 * Economic calendar data layer.
 *
 * Multi-source: real feeds are fetched in the browser where CORS allows it,
 * with public CORS relays as fallback; anything that can't be fetched live
 * can be imported by copy/paste (Forex Factory, Myfxbook, Investing.com …)
 * or CSV. Nothing here invents events — sample rows are clearly labelled.
 *
 * Pure parsing/normalising helpers are string-based so they stay unit-testable
 * in the Node test environment (no DOM).
 */

export type Importance = 0 | 1 | 2 | 3; // 0 holiday · 1 low · 2 medium · 3 high

export interface EconEvent {
  /** Dedupe key: date|time|currency|title */
  key: string;
  date: string; // yyyy-mm-dd (browser-local)
  time: string; // HH:mm (browser-local) or '' for all-day
  title: string;
  currency: string; // USD, EUR … (best effort)
  country?: string;
  importance: Importance;
  actual?: string;
  forecast?: string;
  previous?: string;
  source: string;
  url?: string;
}

export const eventKey = (e: Pick<EconEvent, 'date' | 'time' | 'currency' | 'title'>): string =>
  `${e.date}|${e.time}|${e.currency}|${e.title.toLowerCase().replace(/\s+/g, ' ').trim()}`;

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

const COUNTRY_CURRENCY: Record<string, string> = {
  US: 'USD', EU: 'EUR', GB: 'GBP', JP: 'JPY', CH: 'CHF', CA: 'CAD', AU: 'AUD', NZ: 'NZD',
  CN: 'CNY', IN: 'INR', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', RU: 'RUB', TR: 'TRY', SE: 'SEK',
  NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', BG: 'BGN', UA: 'UAH',
  SG: 'SGD', HK: 'HKD', KR: 'KRW', TW: 'TWD', ID: 'IDR', MY: 'MYR', TH: 'THB', PH: 'PHP',
  VN: 'VND', PK: 'PKR', BD: 'BDT', LK: 'LKR', KZ: 'KZT', IL: 'ILS', SA: 'SAR', AE: 'AED',
  QA: 'QAR', EG: 'EGP', NG: 'NGN', KE: 'KES', GH: 'GHS', AR: 'ARS', CL: 'CLP', CO: 'COP',
  PE: 'PEN', UY: 'UYU', RS: 'RSD', IS: 'ISK', EE: 'EUR', LV: 'EUR', LT: 'EUR', SK: 'EUR',
  SI: 'EUR', GR: 'EUR', PT: 'EUR', ES: 'EUR', IT: 'EUR', FR: 'EUR', DE: 'EUR', NL: 'EUR',
  IE: 'EUR', FI: 'EUR', AT: 'EUR', BE: 'EUR', CY: 'EUR', MT: 'EUR', WW: 'USD', G: 'USD',
};

export function currencyForCountry(code?: string): string {
  if (!code) return '';
  const c = code.trim().toUpperCase();
  return COUNTRY_CURRENCY[c] ?? (c.length === 3 ? c : '');
}

/** Map an importance label/code to 0..3. Strings first, so "3" still means high. */
export function importanceFromLabel(v: unknown): Importance {
  if (v === undefined || v === null || v === '') return 1;
  if (typeof v === 'number') {
    if (v >= 3) return 3;
    if (v === 2) return 2;
    if (v === 1) return 1;
    if (v <= 0) return 0; // 0 / -1 → holiday-ish when numeric; string path handles words
    return 1;
  }
  const s = String(v).trim().toLowerCase();
  if (['high', 'high impact', '3', 'red', 'major'].includes(s)) return 3;
  if (['medium', 'med', 'moderate', '2', 'orange', 'middle'].includes(s)) return 2;
  if (['low', '1', 'yellow', 'minor'].includes(s)) return 1;
  if (['holiday', 'holidays', '0', 'none', 'bank holiday', 'non-economic', 'speech'].includes(s)) return 0;
  const n = Number(s);
  if (Number.isFinite(n) && s !== '') return importanceFromLabel(n);
  return 1;
}

/** TradingView uses importance codes 1 / 0 / -1 (high / medium / low). */
export function importanceFromTradingView(v: unknown): Importance {
  if (v === 1 || v === '1' || String(v).toLowerCase() === 'high') return 3;
  if (v === 0 || v === '0' || String(v).toLowerCase() === 'medium') return 2;
  if (v === -1 || v === '-1' || String(v).toLowerCase() === 'low') return 1;
  return importanceFromLabel(v);
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Parse a clock time out of a string ("3:30am", "15:30", "5:00 PM"). */
export function parseClock(text: string): string | null {
  const m = text.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (m) {
    let h = Number(m[1]);
    const ap = m[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (!ap && h > 23) return null;
    return `${pad(h)}:${m[2]}`;
  }
  const only = text.match(/^(\d{1,2})\s*(am|pm)$/i);
  if (only) {
    let h = Number(only[1]);
    const pm = only[2].toLowerCase() === 'pm';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    return `${pad(h)}:00`;
  }
  return null;
}

/**
 * Parse a date (and often a time) out of free text.
 * Returns browser-local yyyy-mm-dd / HH:mm pieces, or an empty object.
 */
export function parseWhen(text: string): { date?: string; time?: string } {
  const raw = text.trim();
  if (!raw) return {};
  const clock = parseClock(raw);

  // Full ISO timestamp with offset/Z — convert into the browser timezone.
  if (/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})/.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return { date: ymd(d), time: hm(d) };
  }

  // YYYY-MM-DD [HH:mm]
  const ymdPart = raw.match(/(\d{4}-\d{2}-\d{2})/);
  if (ymdPart) return { date: ymdPart[1], time: clock ?? undefined };

  // MM/DD/YYYY or DD/MM/YYYY — US sites lead with the month.
  const slash = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (slash) {
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    const a = Number(slash[1]), b = Number(slash[2]);
    if (a <= 12 && b <= 31) return { date: `${year}-${pad(a)}-${pad(b)}`, time: clock ?? undefined };
    if (b <= 12 && a <= 31) return { date: `${year}-${pad(b)}-${pad(a)}`, time: clock ?? undefined };
  }

  const now = new Date();
  const build = (monthIdx: number, day: number, year?: number) => {
    let y = year ?? now.getFullYear();
    const d = new Date(y, monthIdx, day);
    if (!year && monthIdx < now.getMonth() - 2) d.setFullYear(y + 1);
    return { date: ymd(d), time: clock ?? undefined };
  };

  // "Dec 22" / "Dec 22, 2026" / "22 Dec 2026" — (?!\d) stops "Dec 2026" reading day=20
  const named = raw.match(/([A-Za-z]{3,})\.?\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?/);
  if (named) {
    const mi = MONTHS.indexOf(named[1].slice(0, 3).toLowerCase());
    if (mi >= 0) {
      const y = raw.match(/(\d{4})/);
      return build(mi, Number(named[2]), y ? Number(y[1]) : undefined);
    }
  }
  const namedRev = raw.match(/(\d{1,2})(?!\d)(?:st|nd|rd|th)?\s+([A-Za-z]{3,})\.?/);
  if (namedRev) {
    const mi = MONTHS.indexOf(namedRev[2].slice(0, 3).toLowerCase());
    if (mi >= 0) {
      const y = raw.match(/(\d{4})/);
      return build(mi, Number(namedRev[1]), y ? Number(y[1]) : undefined);
    }
  }

  // 22.12.2026 (European dots)
  const dot = raw.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (dot) {
    let year = Number(dot[3]);
    if (year < 100) year += 2000;
    return { date: `${year}-${pad(Number(dot[2]))}-${pad(Number(dot[1]))}`, time: clock ?? undefined };
  }

  if (clock) return { time: clock };
  return {};
}

const decodeEntities = (s: string): string =>
  s
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<br\s*\/?>/gi, ' ');

export function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/* ------------------------------------------------------------------ */
/* paste / CSV import                                                  */
/* ------------------------------------------------------------------ */

interface Cell { text: string; cls: string }

const HEADER_MAP: Record<string, string> = {
  date: 'date', day: 'date', datetime: 'date', 'date/time': 'date',
  time: 'time', heure: 'time',
  currency: 'currency', ccy: 'currency', devise: 'currency', 'currency/zone': 'currency',
  impact: 'importance', importance: 'importance', 'impact level': 'importance', severity: 'importance',
  event: 'title', events: 'title', title: 'title', name: 'title', indicator: 'title', subject: 'title',
  actual: 'actual', 'actual release': 'actual', released: 'actual',
  forecast: 'forecast', consensus: 'forecast', expected: 'forecast', fcst: 'forecast',
  previous: 'previous', prior: 'previous', 'revised previous': 'previous',
};

/** Which column role does this header cell describe? (exact first, then loose). */
export function headerRole(text: string): string | null {
  const t = decodeEntities(text).toLowerCase().replace(/[^a-z/ ]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (HEADER_MAP[t]) return HEADER_MAP[t];
  if (/\bdate\b/.test(t)) return 'date';
  if (/\btime\b/.test(t)) return 'time';
  if (/\bcurr/.test(t)) return 'currency';
  if (/\bimpact\b|\bimportance\b|\bseverity\b/.test(t)) return 'importance';
  if (/\bforecast\b|\bconsensus\b|\bexpected\b/.test(t)) return 'forecast';
  if (/\bprevious\b|\bprior\b/.test(t)) return 'previous';
  if (/\bactual\b|\breleased\b/.test(t)) return 'actual';
  if (/\bevent\b|\btitle\b|\bindicator\b|\bsubject\b/.test(t)) return 'title';
  return null;
}

const isCurrencyCell = (t: string) => /^[A-Z]{3}$/.test(t.trim().toUpperCase());

const cleanValue = (v: string): string => {
  const s = stripTags(v);
  return s === '—' || s === '-' || s === '–' ? '' : s;
};

function buildEvent(p: {
  date?: string; time?: string; title: string; currency?: string; importance?: Importance;
  actual?: string; forecast?: string; previous?: string; source: string; country?: string; url?: string;
}): EconEvent | null {
  const title = p.title.trim();
  if (!title || title.length < 2) return null;
  if (headerRole(title)) return null; // repeated header rows
  const ev: EconEvent = {
    key: '',
    date: p.date ?? ymd(new Date()),
    time: p.time ?? '',
    title,
    currency: (p.currency ?? '').trim().toUpperCase().slice(0, 3),
    importance: p.importance ?? 1,
    source: p.source,
  };
  if (p.actual) ev.actual = p.actual;
  if (p.forecast) ev.forecast = p.forecast;
  if (p.previous) ev.previous = p.previous;
  if (p.country) ev.country = p.country;
  if (p.url) ev.url = p.url;
  ev.key = eventKey(ev);
  return ev;
}

/** Does this row look like a column-header row? (≥3 recognisable roles incl. a title col) */
function looksLikeHeader(cells: string[]): boolean {
  const roles = cells.map(headerRole);
  return roles.filter(Boolean).length >= 3 && roles.includes('title');
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Parse events from pasted content: an HTML table copied from Forex Factory /
 * Myfxbook / Investing.com, or CSV / TSV rows.
 *
 * Dates repeat once per day-group on most calendars, so a running "day context"
 * is carried down the rows; times are read per row.
 */
export function parseCalendarText(text: string, source = 'Paste import'): EconEvent[] {
  const raw = text.trim();
  if (!raw) return [];
  const out: EconEvent[] = [];
  let dayCtx: string | undefined; // yyyy-mm-dd seen so far
  const holder: DayHolder = {
    get day() { return dayCtx; },
    set day(v: string | undefined) { dayCtx = v; },
  };

  const isHtml = /<\s*(table|tr|tbody)\b/i.test(raw);
  if (isHtml) {
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    const cellRe = /<t([dh])\b([^>]*)>([\s\S]*?)<\/t\1>/gi;
    let tr: RegExpExecArray | null;
    let headerRoles: (string | null)[] | null = null;

    while ((tr = trRe.exec(raw))) {
      cellRe.lastIndex = 0;
      const cells: Cell[] = [];
      let c: RegExpExecArray | null;
      while ((c = cellRe.exec(tr[1]))) {
        const cls = (c[2].match(/class=["']([^"']*)["']/i)?.[1] ?? '').split(/\s+/).filter(Boolean).join(' ');
        cells.push({ text: stripTags(c[3]), cls });
      }
      if (!cells.length) continue;
      const texts = cells.map((x) => x.text).filter(Boolean);

      // Day-separator row ("Dec 22" / "2026-12-22" alone) → update the day context.
      if (cells.length <= 3 && !cells.some((x) => x.cls)) {
        const joined = texts.join(' ');
        const w = parseWhen(joined);
        if (w.date && !parseClock(joined)) { dayCtx = w.date; continue; }
      }

      // Column-header row.
      if (looksLikeHeader(texts)) {
        headerRoles = texts.map(headerRole);
        continue;
      }

      // Header-mapped path (Investing.com / Myfxbook style tables).
      if (headerRoles && headerRoles.length >= cells.length - 2) {
        const pick = (role: string) => {
          const i = headerRoles!.indexOf(role);
          return i >= 0 && cells[i] ? cells[i].text : '';
        };
        const dateT = pick('date'), timeT = pick('time');
        const w = parseWhen(dateT);
        if (w.date) dayCtx = w.date;
        const time = parseClock(timeT) ?? (dateT ? parseWhen(dateT).time : undefined);
        // Impact is often pure CSS ("impact high" class, empty text) → fall back to class tokens.
        const impIdx = headerRoles!.indexOf('importance');
        const impCell = impIdx >= 0 ? cells[impIdx] : undefined;
        const impLevel = impCell
          ? impCell.cls.toLowerCase().split(/\s+/).find((t) => ['high', 'medium', 'low', 'holiday'].includes(t)) ?? ''
          : '';
        const impText = pick('importance');
        const ev = buildEvent({
          date: dayCtx, time: time ?? '', title: pick('title'), currency: pick('currency'),
          importance: impLevel ? importanceFromLabel(impLevel) : impText ? importanceFromLabel(impText) : undefined,
          actual: cleanValue(pick('actual')), forecast: cleanValue(pick('forecast')),
          previous: cleanValue(pick('previous')), source,
        });
        if (ev) out.push(ev);
        continue;
      }

      // Forex Factory style: class-mapped cells (time/currency/impact/event/…).
      // Impact is often drawn with CSS bars, so the level can live in the class
      // ("impact high") while the cell text stays empty.
      const clsMap = new Map<string, string>();
      let impactLevel = '';
      for (const cell of cells) {
        const tokens = cell.cls.toLowerCase().split(/\s+/);
        for (const token of tokens) {
          if (['time', 'currency', 'impact', 'event', 'actual', 'forecast', 'previous', 'date'].includes(token) && !clsMap.has(token)) {
            clsMap.set(token, cell.text);
          }
          if (['high', 'medium', 'low', 'holiday'].includes(token) && !impactLevel) impactLevel = token;
        }
      }
      if (clsMap.has('event') && (clsMap.has('time') || clsMap.has('currency'))) {
        const timeT = clsMap.get('time') ?? '';
        const w = parseWhen(timeT);
        if (w.date) dayCtx = w.date;
        const dateT = clsMap.get('date') ?? '';
        if (dateT) { const wd = parseWhen(dateT); if (wd.date) dayCtx = wd.date; }
        const impText = (clsMap.get('impact') ?? '').trim();
        const ev = buildEvent({
          date: dayCtx, time: w.time ?? '', title: clsMap.get('event') ?? '',
          currency: clsMap.get('currency') ?? '',
          importance: impactLevel ? importanceFromLabel(impactLevel) : impText ? importanceFromLabel(impText) : undefined,
          actual: cleanValue(clsMap.get('actual') ?? ''), forecast: cleanValue(clsMap.get('forecast') ?? ''),
          previous: cleanValue(clsMap.get('previous') ?? ''), source,
        });
        if (ev) out.push(ev);
        continue;
      }

      // Last resort: column guessing.
      const ev = heuristicRow(cells.map((x) => x.text), holder, source);
      if (ev) out.push(ev);
    }
    return dedupe(out);
  }

  // CSV / TSV lines
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(',') ? ',' : null;
  if (!delim) return [];
  const grid = lines.map((l) => splitCsvLine(l, delim).map((s) => s.trim()));

  let headerRoles: (string | null)[] | null = looksLikeHeader(grid[0]) ? grid[0].map(headerRole) : null;
  const start = headerRoles ? 1 : 0;

  for (let i = start; i < grid.length; i++) {
    const row = grid[i];
    if (!row.length) continue;
    if (headerRoles) {
      const pick = (role: string) => {
        const idx = headerRoles!.indexOf(role);
        return idx >= 0 && row[idx] ? row[idx] : '';
      };
      const dateT = pick('date'), timeT = pick('time');
      const w = parseWhen(dateT);
      if (w.date) dayCtx = w.date;
      const time = parseClock(timeT) ?? (dateT ? parseWhen(dateT).time : undefined);
      const ev = buildEvent({
        date: dayCtx, time: time ?? '', title: pick('title'), currency: pick('currency'),
        importance: pick('importance') ? importanceFromLabel(pick('importance')) : undefined,
        actual: cleanValue(pick('actual')), forecast: cleanValue(pick('forecast')),
        previous: cleanValue(pick('previous')), source,
      });
      if (ev) out.push(ev);
    } else {
      const ev = heuristicRow(row, holder, source);
      if (ev) out.push(ev);
    }
  }
  return dedupe(out);
}

interface DayHolder { day: string | undefined }

/** Column-role guessing for headerless rows (currency token, impact word, clock, numbers). */
function heuristicRow(textsIn: string[], holder: DayHolder, source: string): EconEvent | null {
  const texts = textsIn.map((t) => t.trim()).filter(Boolean);
  if (texts.length < 2) return null;
  let currency = '', impact = '', title = '';
  const nums: string[] = [];
  const numericish = (t: string) => /^[-+]?[\d.,]+%?$|^—$|^-$|^–$/.test(t.trim());

  for (const t of texts) {
    const up = t.toUpperCase();
    if (!currency && isCurrencyCell(up)) { currency = up; continue; }
    if (!impact && /^(high|medium|med|low|holiday)$/i.test(t)) { impact = t; continue; }
    if (parseClock(t) && t.length <= 14) continue; // a bare clock cell (time inherited per row below)
    if (!holder.day && parseWhen(t).date && t.length <= 30) {
      const w = parseWhen(t);
      if (w.date) { holder.day = w.date; continue; }
    }
    if (numericish(t)) { nums.push(t.trim()); continue; }
    if (t.length > title.length && !/^\d+[.:]\d+$/.test(t)) title = t;
  }
  // Time may live in the same cell as the date or stand alone.
  let time = '';
  for (const t of texts) {
    const c = parseClock(t);
    if (c) { time = c; break; }
  }
  if (!title) return null;
  const ev = buildEvent({
    date: holder.day, time, title, currency,
    importance: impact ? (impact.toLowerCase() === 'holiday' ? 0 : importanceFromLabel(impact)) : undefined,
    actual: nums[0], forecast: nums[1], previous: nums[2], source,
  });
  return ev;
}

/* ------------------------------------------------------------------ */
/* live feed normalising                                               */
/* ------------------------------------------------------------------ */

type FeedKind = 'generic' | 'tradingview';

function pickField(o: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

const asStr = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return String(v);
  return String(v).trim();
};

/** Normalise an arbitrary JSON feed (array or {result|events|data|items: [...]}) into events. */
export function normalizeFeed(json: unknown, source: string, kind: FeedKind = 'generic'): EconEvent[] {
  let arr: unknown[] = [];
  if (Array.isArray(json)) arr = json;
  else if (json && typeof json === 'object') {
    const o = json as Record<string, unknown>;
    for (const k of ['result', 'events', 'data', 'items', 'rows', 'list', 'calendar']) {
      if (Array.isArray(o[k])) { arr = o[k] as unknown[]; break; }
    }
  }
  const out: EconEvent[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const title = asStr(pickField(o, ['title', 'event', 'name', 'indicator', 'subject', 'eventName']));
    if (!title) continue;

    const dateRaw = asStr(pickField(o, ['date', 'datetime', 'dateTimeUtc', 'dateLocal', 'timestamp', 'when', 'dateString', 'releaseDate']));
    const timeRaw = asStr(pickField(o, ['time', 'localTime', 'timeLocal', 'timeUtc']));
    let w = parseWhen(`${dateRaw} ${timeRaw}`.trim());
    if (!w.date) w = parseWhen(dateRaw || timeRaw);
    if (!w.time && timeRaw) {
      const tc = parseClock(timeRaw);
      if (tc) w = { ...w, time: tc };
    }

    const country = asStr(pickField(o, ['country', 'countryCode', 'region', 'nation'])).toUpperCase();
    const currency = asStr(pickField(o, ['currency', 'ccy', 'curr'])).toUpperCase() || currencyForCountry(country);

    const impRaw = pickField(o, ['importance', 'impact', 'impactLevel', 'severity', 'importanceCode']);
    const importance: Importance = kind === 'tradingview' ? importanceFromTradingView(impRaw) : importanceFromLabel(impRaw);

    const ev = buildEvent({
      date: w.date, time: w.time ?? '', title, currency, importance, source, country: country || undefined,
      actual: asStr(pickField(o, ['actual', 'actualValue', 'value', 'release'])),
      forecast: asStr(pickField(o, ['forecast', 'forecastValue', 'consensus', 'expected'])),
      previous: asStr(pickField(o, ['previous', 'previousValue', 'prior', 'revised'])),
      url: asStr(pickField(o, ['url', 'link', 'detailUrl'])),
    });
    if (ev) out.push(ev);
  }
  return dedupe(out);
}

/** Merge lists, keeping one row per key (prefers rows that already carry an actual). */
export function dedupe(list: EconEvent[]): EconEvent[] {
  const map = new Map<string, EconEvent>();
  for (const e of list) {
    if (!e.title || !e.date) continue;
    const k = e.key || eventKey(e);
    const prev = map.get(k);
    if (!prev) map.set(k, { ...e, key: k });
    else if (!prev.actual && e.actual) map.set(k, { ...e, key: k });
  }
  return [...map.values()].sort((a, b) =>
    a.date === b.date ? (a.time || '99:99').localeCompare(b.time || '99:99') : a.date.localeCompare(b.date));
}

export const mergeEvents = (...lists: EconEvent[][]): EconEvent[] => dedupe(lists.flat());

/* ------------------------------------------------------------------ */
/* fetching (browser)                                                  */
/* ------------------------------------------------------------------ */

export const FF_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
export const TV_EVENTS_URL = 'https://economic-calendar.tradingview.com/events';

/** Public CORS relays — only ever used for these public calendar feeds, never personal data. */
const RELAYS: { label: string; build: (u: string) => string }[] = [
  { label: 'direct', build: (u) => u },
  { label: 'allorigins relay', build: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
  { label: 'corsproxy relay', build: (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}` },
];

export interface FetchOutcome { data: unknown; via: string }

async function fetchJsonVia(url: string, timeoutMs = 12000): Promise<FetchOutcome> {
  let lastErr: unknown = null;
  for (const relay of RELAYS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(relay.build(url), { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = JSON.parse(await res.text());
      return { data: json, via: relay.label };
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Feed unreachable');
}

/** Forex Factory's public weekly JSON feed (this week only, no key). */
export async function fetchForexFactory(): Promise<FetchOutcome & { events: EconEvent[] }> {
  const out = await fetchJsonVia(FF_WEEK_URL);
  return { ...out, events: normalizeFeed(out.data, 'Forex Factory') };
}

/** TradingView's public economic-calendar endpoint (the one their own widget uses). */
export async function fetchTradingView(from = new Date(), days = 7): Promise<FetchOutcome & { events: EconEvent[] }> {
  const to = new Date(from.getTime() + days * 86400000);
  const url = `${TV_EVENTS_URL}?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
  const out = await fetchJsonVia(url);
  return { ...out, events: normalizeFeed(out.data, 'TradingView', 'tradingview') };
}

/** Any user-configured JSON feed (their own proxy, an API endpoint, …). */
export async function fetchCustomFeed(url: string, label = 'Custom feed'): Promise<FetchOutcome & { events: EconEvent[] }> {
  const out = await fetchJsonVia(url);
  return { ...out, events: normalizeFeed(out.data, label) };
}

/* ------------------------------------------------------------------ */
/* cache (localStorage)                                                */
/* ------------------------------------------------------------------ */

export interface EconStatus { name: string; ok: boolean; error?: string; at: number; via?: string; count?: number }

export interface EconCache {
  savedAt: number;
  live: EconEvent[];
  pasted: EconEvent[];
  customUrl?: string;
  status: EconStatus[];
}

const CACHE_KEY = 'kj.econ.v1';

export function loadEconCache(): EconCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EconCache;
    if (parsed && Array.isArray(parsed.live)) return parsed;
  } catch { /* corrupted */ }
  return null;
}

export function saveEconCache(c: EconCache): void {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* quota */ }
}

export function clearEconCache(): void {
  try { localStorage.removeItem(CACHE_KEY); } catch { /* noop */ }
}

/* ------------------------------------------------------------------ */
/* clearly-labelled sample events (fallback only)                      */
/* ------------------------------------------------------------------ */

export function sampleEvents(): EconEvent[] {
  const today = new Date();
  const at = (offsetDays: number, time: string) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays);
    return { date: ymd(d), time };
  };
  const base = [
    { ...at(1, '13:30'), title: 'US Core PCE Price Index (MoM)', currency: 'USD', importance: 3 as const, previous: '0.3%' },
    { ...at(1, '13:30'), title: 'US Durable Goods Orders', currency: 'USD', importance: 2 as const, previous: '-0.6%' },
    { ...at(2, '10:00'), title: 'UK GDP (QoQ, final)', currency: 'GBP', importance: 2 as const, previous: '0.1%' },
    { ...at(3, '07:00'), title: 'EU Consumer Confidence', currency: 'EUR', importance: 1 as const, previous: '-19' },
    { ...at(4, '00:30'), title: 'Japan CPI (YoY)', currency: 'JPY', importance: 2 as const, previous: '2.9%' },
    { ...at(6, '15:00'), title: 'US Pending Home Sales', currency: 'USD', importance: 1 as const, previous: '1.9%' },
    { ...at(7, '19:00'), title: 'FOMC Meeting Minutes', currency: 'USD', importance: 3 as const, previous: '—' },
    { ...at(9, '09:45'), title: 'US Manufacturing PMI (final)', currency: 'USD', importance: 2 as const, previous: '48.2' },
  ];
  return base.map((b) => {
    const ev: EconEvent = { key: '', ...b, source: 'Sample' };
    ev.key = eventKey(ev);
    return ev;
  });
}

export const IMP_LABEL: Record<Importance, string> = { 0: 'Holiday', 1: 'Low', 2: 'Medium', 3: 'High' };

/** Human countdown: "in 45s" / "in 2h 14m" / "in 3d 4h". */
export function countdown(ms: number): string {
  if (ms <= 0) return 'now';
  const s = Math.round(ms / 1000);
  if (s < 60) return `in ${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `in ${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `in ${d}d ${h % 24}h`;
}

/** Combine an event's date+time (local) into a Date for sorting/countdowns. */
export function eventDate(e: EconEvent): Date {
  const [y, m, d] = e.date.split('-').map(Number);
  const [hh, mm] = (e.time || '00:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
}
