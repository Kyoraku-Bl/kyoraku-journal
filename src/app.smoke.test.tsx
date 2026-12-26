/**
 * @vitest-environment jsdom
 *
 * App smoke test: renders the real app shell and exercises the new features —
 * the "N" keyboard shortcut for Add Trade, the flat sidebar with its Add Trade
 * CTA, the rich note editor (paste target), and the multi-source economic
 * calendar (live fetches are stubbed offline → sample data + error chips).
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import App from './App';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

let container: HTMLDivElement;
let root: Root | undefined;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {}; // jsdom does not implement scrolling
  // All network feeds fail fast — the calendar must fall back to labelled sample rows.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline test')));
  window.localStorage.clear();
});

afterEach(() => {
  if (root) {
    const r = root;
    act(() => r.unmount());
    root = undefined;
  }
  container?.remove();
  window.localStorage.clear();
  window.location.hash = '';
});

const render = async (hash: string) => {
  window.location.hash = hash;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root!.render(<App />); });
  // drain the microtask queue (feed fetches are stubbed to reject immediately)
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

const clickNav = async (label: string) => {
  const item = Array.from(document.querySelectorAll('.nav-item'))
    .find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
  expect(item, `nav item "${label}" should exist`).toBeTruthy();
  await act(async () => { item!.click(); });
};

describe('app shell', () => {
  it('renders the dashboard with the sidebar Add Trade CTA and topbar shortcut hint', async () => {
    await render('#dashboard');
    expect(container.querySelector('.sidebar-add')).toBeTruthy();
    expect(container.querySelector('.sidebar-add')!.textContent).toContain('Add Trade');
    // topbar Add trade button carries the N kbd hint
    const topAdd = Array.from(document.querySelectorAll('.topbar .btn'))
      .find((b) => b.textContent?.includes('Add trade'));
    expect(topAdd).toBeTruthy();
    expect(topAdd!.querySelector('.kbd')?.textContent).toBe('N');
    // flat reference-style nav
    expect(document.querySelectorAll('.nav-item').length).toBeGreaterThanOrEqual(10);
    // greeting header (reference design)
    expect(container.querySelector('.page-title')!.textContent).toMatch(/Good (morning|afternoon|evening)/);
  });

  it('pressing N opens the Add Trade form', async () => {
    await render('#dashboard');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    });
    expect(document.querySelector('.modal-back'), 'N should open the add-trade dialog').toBeTruthy();
  });

  it('N is ignored while typing in a field', async () => {
    await render('#dashboard');
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    });
    expect(document.querySelector('.modal-back')).toBeNull();
    input.remove();
  });

  it('sidebar Add Trade button opens the form', async () => {
    await render('#dashboard');
    await act(async () => { (document.querySelector('.sidebar-add') as HTMLButtonElement).click(); });
    expect(document.querySelector('.modal-back')).toBeTruthy();
  });
});

describe('notebook rich editor', () => {
  it('renders a contenteditable note body with a formatting toolbar', async () => {
    await render('#notebook');
    await clickNav('Notebook');
    const area = document.querySelector('.rich-area') as HTMLElement | null;
    expect(area, 'rich note editor should render').toBeTruthy();
    expect(area!.getAttribute('contenteditable')).toBe('true');
    expect(document.querySelector('.rich-bar')).toBeTruthy();
    // toolbar exposes bold / image insert controls
    const titles = Array.from(document.querySelectorAll('.rich-btn')).map((b) => b.getAttribute('title'));
    expect(titles).toContain('Bold');
    expect(titles.some((t) => t?.includes('Insert image'))).toBe(true);
    // pasting plain text does not crash and keeps the editor mounted
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { files: [], items: [], getData: (t: string) => (t === 'text/plain' ? 'Pasted line one\nline two' : ''), types: ['text/plain'] },
    });
    await act(async () => { area!.dispatchEvent(paste); });
    expect(document.querySelector('.rich-area')).toBeTruthy();
  });
});

describe('daily journal', () => {
  it('opening a day shows four rich editors (screenshots can be pasted into the journal)', async () => {
    await render('#calendar');
    await clickNav('Daily Journal');
    const cell = document.querySelector('.cal-cell') as HTMLButtonElement;
    expect(cell).toBeTruthy();
    await act(async () => { cell.click(); });
    const areas = document.querySelectorAll('.rich-area');
    expect(areas.length, 'plan / review / lessons / focus should all be rich editors').toBe(4);
    expect(document.querySelector('.rich-bar')).toBeTruthy();
    // templates still insert into the editor (external value sync)
    const tpl = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Pre-session checklist') as HTMLButtonElement;
    expect(tpl).toBeTruthy();
    await act(async () => { tpl.click(); });
    expect(document.querySelector('.rich-area')!.innerHTML.length).toBeGreaterThan(0);
  });
});

describe('economic calendar', () => {
  it('falls back to clearly-labelled sample rows when feeds are unreachable, with error chips', async () => {
    await render('#econ');
    await clickNav('Economic Calendar');
    // status chips show the failed live sources
    const chips = Array.from(document.querySelectorAll('.src-chip')).map((c) => c.textContent ?? '');
    expect(chips.some((c) => c.includes('Forex Factory'))).toBe(true);
    expect(chips.some((c) => c.includes('TradingView'))).toBe(true);
    expect(document.querySelector('.src-chip.err')).toBeTruthy();
    expect(container.textContent).toContain('SAMPLE DATA');
    // sample events are rendered grouped by day
    expect(document.querySelector('.econ-day')).toBeTruthy();
    expect(document.querySelectorAll('.imp-dots').length).toBeGreaterThan(0);
    // sources tab exposes paste import
    const sourcesTab = Array.from(document.querySelectorAll('.tab')).find((t) => t.textContent?.includes('Sources'));
    await act(async () => { (sourcesTab as HTMLButtonElement).click(); });
    expect(container.textContent).toContain('Copy & paste');
    expect(container.textContent).toContain('forexfactory.com');
    expect(container.textContent).toContain('myfxbook.com');
    expect(container.textContent).toContain('investing.com');
  });

  it('imports pasted calendar rows through the parse helper', async () => {
    await render('#econ');
    await clickNav('Economic Calendar');
    const sourcesTab = Array.from(document.querySelectorAll('.tab')).find((t) => t.textContent?.includes('Sources')) as HTMLButtonElement;
    await act(async () => { sourcesTab.click(); });
    const ta = document.querySelector('textarea[aria-label*="Paste calendar"]') as HTMLTextAreaElement;
    expect(ta).toBeTruthy();
    const html = `<table><tr><th>Time</th><th>Currency</th><th>Impact</th><th>Event</th><th>Forecast</th><th>Previous</th></tr>
      <tr><td class="time">3:30pm</td><td class="currency">USD</td><td class="impact high"></td><td class="event">Core PCE Price Index</td><td class="forecast">0.3%</td><td class="previous">0.2%</td></tr></table>`;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(ta, html);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const importBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Parse & import')) as HTMLButtonElement;
    await act(async () => { importBtn.click(); });
    // pasted rows merge in and the calendar tab shows them
    expect(container.textContent).toContain('pasted');
    const calTab = Array.from(document.querySelectorAll('.tab')).find((t) => t.textContent?.startsWith('Calendar')) as HTMLButtonElement;
    await act(async () => { calTab.click(); });
    expect(container.textContent).toContain('Core PCE Price Index');
  });

  it('widget manager: hides, reorders and resets the layout', async () => {
    await render('#dashboard');
    const qa = (sel: string) => Array.from(container.querySelectorAll(sel));
    const btnByText = (text: string) => qa('button').find((b) => (b.textContent ?? '').includes(text)) as HTMLElement | undefined;
    const btnByLabel = (label: string) => qa('button').find((b) => b.getAttribute('aria-label') === label) as HTMLElement | undefined;

    const edit = btnByText('Edit widgets');
    expect(edit).toBeTruthy();
    await act(async () => { edit!.click(); });
    expect(container.querySelector('.widget-list')).toBeTruthy();

    // hide a widget → its card disappears; re-show → back
    const toggle = qa('input[type="checkbox"]').find((i) => i.closest('label')?.getAttribute('aria-label') === 'Equity curve — cumulative P&L') as HTMLInputElement | undefined;
    expect(toggle).toBeTruthy();
    await act(async () => { toggle!.click(); });
    expect(qa('h3').some((h) => h.textContent === 'Net cumulative P&L')).toBe(false);
    await act(async () => { toggle!.click(); });
    expect(qa('h3').some((h) => h.textContent === 'Net cumulative P&L')).toBe(true);

    // reorder: move Performance score down → Cumulative P&L becomes the first manager row
    const down = btnByLabel('Move KPI cards down');
    expect(down).toBeTruthy();
    await act(async () => { down!.click(); });
    expect(container.querySelector('.widget-list .widget-row .small')?.textContent).toBe('Performance score (radar)');

    // reset restores the default order and closes the panel
    const reset = btnByText('Reset layout');
    expect(reset).toBeTruthy();
    await act(async () => { reset!.click(); });
    expect(container.querySelector('.widget-list')).toBeNull();
    expect(container.querySelector('.widget-list')).toBeNull();
    expect(qa('h3').some((h) => h.textContent === 'Net cumulative P&L')).toBe(true);
  });

  it('calendar: session filter selects Asia and day cells carry hover tooltips', async () => {
    await render('#calendar');
    expect(container.querySelector('.cal-cell')).toBeTruthy();

    // TradeZella-style hover tooltip present with the day's trade count
    const tip = container.querySelector('.cal-cell .cal-tip');
    expect(tip).toBeTruthy();
    expect(tip!.textContent).toContain('trades');

    // global session filter: open, pick Asia, value persists
    const sessionBtn = Array.from(container.querySelectorAll('button'))
      .find((b) => b.getAttribute('aria-label') === 'Trading session filter') as HTMLElement | undefined;
    expect(sessionBtn).toBeTruthy();
    await act(async () => { sessionBtn!.click(); });
    const asia = Array.from(container.querySelectorAll('[role="option"]'))
      .find((o) => o.textContent?.trim() === 'Asia') as HTMLElement | undefined;
    expect(asia).toBeTruthy();
    await act(async () => { asia!.click(); });
    expect(container.querySelector('button[aria-label="Trading session filter"]')!.textContent).toContain('Asia');
  });
});

describe('prop challenge accounts', () => {
  const setField = async (selector: string, value: string) => {
    const el = container.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null;
    expect(el, `field ${selector} should exist`).toBeTruthy();
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
      el!.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const choose = async (selector: string, label: string) => {
    const button = container.querySelector(selector) as HTMLButtonElement | null;
    expect(button, `select ${selector} should exist`).toBeTruthy();
    await act(async () => { button!.click(); });
    const option = Array.from(container.querySelectorAll('[role="option"]'))
      .find((o) => o.textContent?.trim() === label) as HTMLElement | undefined;
    expect(option, `option ${label} should exist`).toBeTruthy();
    await act(async () => { option!.click(); });
  };

  it('saves drawdown rules and cash fields and shows the cash profit verdict', async () => {
    await render('#prop');
    await setField('#pr-challengeCost', '100');
    await setField('#pr-payoutsReceived', '500');
    await setField('#pr-rules-notes', 'Floating loss limit; max risk per trade: 0.5%.');
    await choose('#pr-drawdown-type', 'Trailing (Intraday)');
    await choose('#pr-instrument', 'CFDs');
    await choose('#pr-evaluation-phase', '1 Phase Evaluation');
    const save = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Save rules')) as HTMLButtonElement;
    await act(async () => { save.click(); });

    expect(container.textContent).toContain('Floating loss limit');
    expect(container.textContent).toContain('Trailing (Intraday)');
    expect(container.textContent).toContain('CFDs');
    expect(container.textContent).toContain('1 Phase Evaluation');
    expect(container.textContent).toContain('PROFITABLE');
    expect(container.textContent).toContain('$400.00');
  });

  it('creates a CFD challenge with Trailing (EOD), phase, notes, cost and payouts', async () => {
    await render('#prop');
    const create = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('New challenge account')) as HTMLButtonElement;
    await act(async () => { create.click(); });
    await setField('#pc-name', 'Test challenge');
    await setField('#pc-cost', '250');
    await setField('#pc-payouts', '100');
    await setField('#pc-rules', 'Floating loss limit and risk per trade notes.');
    await choose('#pc-currency', 'MAD');
    expect(container.querySelector('#pc-evaluation-phase')).toBeNull();
    await choose('#pc-instrument', 'CFDs');
    expect(container.querySelector('#pc-evaluation-phase')).toBeTruthy();
    await choose('#pc-evaluation-phase', '2 Phase Evaluation');
    await choose('#pc-dd-type', 'Trailing (EOD)');
    const submit = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Create account')) as HTMLButtonElement;
    await act(async () => { submit.click(); });

    const card = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Test challenge')) as HTMLButtonElement | undefined;
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('MAD');
    expect(card!.textContent).toContain('CFDs');
    expect(card!.textContent).toContain('2 Phase Evaluation');
    await act(async () => { card!.click(); });
    expect((container.querySelector('#pr-rules-notes') as HTMLTextAreaElement).value).toContain('Floating loss limit');
    expect((container.querySelector('#pr-challengeCost') as HTMLInputElement).value).toBe('250');
    expect((container.querySelector('#pr-payoutsReceived') as HTMLInputElement).value).toBe('100');
  });

  it('does not require an evaluation phase for a funded CFD account', async () => {
    await render('#prop');
    const create = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('New challenge account')) as HTMLButtonElement;
    await act(async () => { create.click(); });
    await setField('#pc-name', 'Funded CFD');
    await setField('#pc-cost', '0');
    await setField('#pc-payouts', '0');
    await choose('#pc-type', 'Funded');
    await choose('#pc-instrument', 'CFDs');
    expect(container.querySelector('#pc-evaluation-phase')).toBeNull();
    expect(container.textContent).toContain('Funded CFD accounts do not require an evaluation phase.');
    const submit = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Create account')) as HTMLButtonElement;
    await act(async () => { submit.click(); });

    const card = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Funded CFD')) as HTMLButtonElement | undefined;
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('Funded');
    expect(card!.textContent).toContain('CFDs');
    await act(async () => { card!.click(); });
    expect(container.querySelector('#pr-evaluation-phase')).toBeNull();
    expect(container.textContent).toContain('Not applicable — funded');
  });
});

describe('manual trade asset classes', () => {
  it('offers and selects Indices', async () => {
    await render('#dashboard');
    await act(async () => { (document.querySelector('.sidebar-add') as HTMLButtonElement).click(); });
    const asset = document.querySelector('#tf-asset') as HTMLButtonElement | null;
    expect(asset).toBeTruthy();
    await act(async () => { asset!.click(); });
    const indices = Array.from(document.querySelectorAll('[role="option"]'))
      .find((o) => o.textContent?.trim() === 'Indices') as HTMLElement | undefined;
    expect(indices).toBeTruthy();
    await act(async () => { indices!.click(); });
    expect(document.querySelector('#tf-asset')!.textContent).toContain('Indices');
  });
});
