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
});
