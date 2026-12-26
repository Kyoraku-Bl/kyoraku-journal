import React, { useCallback, useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store';
import { NavProvider, useNav } from './lib/nav';
import { FilterProvider, useFilters } from './components/filters';
import { Icon, LogoMark, ModernSelect } from './components/ui';
import { Landing, Auth, Onboarding } from './pages/public';
import { Dashboard, CalendarPage } from './pages/dashboard';
import { TradeLog, TradeDetail } from './pages/trades';
import { Analytics } from './pages/analytics';
import { Strategies, Notebook } from './pages/workspace';
import { Replay, Backtest, PropAccounts, AiCoach, EconCalendar, Settings } from './pages/tools';

export interface Route { name: string; param?: string }

const NAV: { section: string; items: { name: string; label: string; icon: string; route: string; badge?: string }[] }[] = [
  {
    section: 'Workspace',
    items: [
      { name: 'dashboard', label: 'Dashboard', icon: 'grid', route: 'dashboard' },
      { name: 'calendar', label: 'Daily Journal', icon: 'cal', route: 'calendar' },
      { name: 'trades', label: 'Trade Log', icon: 'list', route: 'trades' },
      { name: 'analytics', label: 'Reports', icon: 'chart', route: 'analytics' },
    ],
  },
  {
    section: 'Improve',
    items: [
      { name: 'strategies', label: 'Playbook', icon: 'target', route: 'strategies' },
      { name: 'notebook', label: 'Notebook', icon: 'book', route: 'notebook' },
      { name: 'replay', label: 'Trade Replay', icon: 'play', route: 'replay', badge: 'DEMO' },
      { name: 'backtest', label: 'Backtesting', icon: 'flask', route: 'backtest', badge: 'DEMO' },
    ],
  },
  {
    section: 'Accounts & AI',
    items: [
      { name: 'prop', label: 'Prop Accounts', icon: 'shield', route: 'prop' },
      { name: 'aicoach', label: 'AI Coach', icon: 'bot', route: 'aicoach', badge: 'DEMO' },
      { name: 'econ', label: 'Economic Calendar', icon: 'globe', route: 'econ' },
      { name: 'settings', label: 'Settings', icon: 'gear', route: 'settings' },
    ],
  },
];

/** Every nav item, flattened — the sidebar renders a single flat list like the reference design. */
const NAV_FLAT = NAV.flatMap((s) => s.items);

const TITLES: Record<string, string> = {
  dashboard: 'Dashboard', trades: 'Trade Log', trade: 'Trade detail', calendar: 'Daily Journal',
  analytics: 'Reports', strategies: 'Playbook', notebook: 'Notebook', replay: 'Trade Replay',
  backtest: 'Backtesting', prop: 'Prop Accounts', aicoach: 'AI Coach', econ: 'Economic Calendar',
  settings: 'Settings', onboarding: 'Getting started',
};

/** Open the Add Trade form — works from anywhere in the app (also bound to the "N" key). */
export function openAddTrade(): void {
  window.dispatchEvent(new CustomEvent('kj-add-trade'));
}

function Shell() {
  const { route, go } = useNav();
  const { state, patch } = useStore();
  const { f, setF } = useFilters();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sysToast, setSysToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const theme = state.settings.theme;
  const collapsed = state.settings.widgets.sidebarCollapsed === true;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // ── Keyboard shortcut: N → Add Trade (ignored while typing or with a dialog open) ──
  const openTrade = useCallback(() => {
    if (document.querySelector('.modal-back')) return; // a dialog is already open
    if (route.name !== 'trades') go({ name: 'trades', param: 'new' });
    else openAddTrade(); // already on the trade log — the page listens for this event
  }, [route.name, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      if (document.querySelector('.modal-back')) return;
      e.preventDefault();
      openTrade();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openTrade]);

  // ── Storage quota warnings (e.g. after pasting many screenshots) ──
  useEffect(() => {
    const onQuota = () => setSysToast({ msg: 'Browser storage is full — this change was NOT saved. Export your data from Settings → Data, then remove some pasted images or notes.', err: true });
    window.addEventListener('kj-storage-error', onQuota);
    return () => window.removeEventListener('kj-storage-error', onQuota);
  }, []);
  useEffect(() => {
    if (!sysToast) return;
    const t = setTimeout(() => setSysToast(null), 7000);
    return () => clearTimeout(t);
  }, [sysToast]);

  const toggleTheme = () => patch((s) => ({ ...s, settings: { ...s.settings, theme: s.settings.theme === 'dark' ? 'light' : 'dark' } }));
  const toggleCollapse = () => patch((s) => ({ ...s, settings: { ...s.settings, widgets: { ...s.settings.widgets, sidebarCollapsed: !collapsed } } }));

  const page = (() => {
    switch (route.name) {
      case 'dashboard': return <Dashboard />;
      case 'trades': return <TradeLog />;
      case 'trade': return <TradeDetail id={route.param ?? ''} />;
      case 'calendar': return <CalendarPage />;
      case 'analytics': return <Analytics />;
      case 'strategies': return <Strategies />;
      case 'notebook': return <Notebook />;
      case 'replay': return <Replay />;
      case 'backtest': return <Backtest />;
      case 'prop': return <PropAccounts />;
      case 'aicoach': return <AiCoach />;
      case 'econ': return <EconCalendar />;
      case 'settings': return <Settings />;
      case 'onboarding': return <Onboarding />;
      default: return <Dashboard />;
    }
  })();

  const todayPnlNote = (() => {
    const today = new Date().toISOString().slice(0, 10);
    return state.trades.filter((t) => t.exitTime.slice(0, 10) === today).length;
  })();

  return (
    <div className={`shell${collapsed ? ' collapsed' : ''}`}>
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar${menuOpen ? ' open' : ''}`} aria-label="Primary">
        <div className="brand">
          <LogoMark />
          <div><div className="brand-name">Kyoraku Journal</div><div className="brand-sub">Journal · Analytics</div></div>
        </div>
        <div className="sidebar-cta">
          <button className="sidebar-add" onClick={() => { openTrade(); setMenuOpen(false); }}>
            <Icon name="plus" size={16} sw={2.4} /> <span className="nav-txt">Add Trade</span>
            <kbd className="kbd kbd-on-dark" title="Press N anywhere to add a trade">N</kbd>
          </button>
        </div>
        <nav className="nav" aria-label="Sections">
          {NAV.map((sec) => (
            <div className="nav-group" key={sec.section}>
              <div className="nav-label">{sec.section}</div>
              {sec.items.map((it) => {
                const active = route.name === it.name || (it.name === 'trades' && route.name === 'trade');
                return (
                  <button key={it.name} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}
                    title={it.label}
                    onClick={() => { go({ name: it.route }); setMenuOpen(false); }}>
                    <Icon name={it.icon} size={17} /> <span className="nav-txt">{it.label}</span>
                    {it.badge && <span className="nav-badge">{it.badge}</span>}
                    {it.name === 'trades' && todayPnlNote > 0 && <span className="nav-badge">{todayPnlNote} today</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="demo-pill"><Icon name="flask" size={15} /><span><b>Demo mode.</b> Sample data, local storage only. Export anytime in Settings.</span></div>
          <button className="nav-item" onClick={() => { patch((s) => ({ ...s, user: null })); go({ name: 'landing' }); }}>
            <Icon name="user" size={16} /> <span className="nav-txt">{state.user ? `${state.user.name} · Sign out` : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn hamburger" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Icon name="menu" size={17} /></button>
          <button className="icon-btn nav-collapse" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleCollapse}>
            <Icon name={collapsed ? 'chevR' : 'chevL'} size={16} />
          </button>
          <h1>{TITLES[route.name] ?? 'Kyoraku Journal'}</h1>
          <span className="pill amber">SAMPLE DATA</span>
          <span className="spacer" />
          <span className="topbar-acct" title="Account filter (synced with the filter bar)">
            <ModernSelect ariaLabel="Account filter" value={f.accountId} onChange={(v) => setF({ accountId: v })}
              options={[{ value: 'all', label: 'All accounts' }, ...state.accounts.map((a) => ({ value: a.id, label: a.name }))]} />
          </span>
          <button className="icon-btn" aria-label="Notifications" title="Notifications"
            onClick={() => setSysToast({ msg: 'No new notifications yet — imports, prop-risk warnings and session reminders will appear here.' })}>
            <Icon name="bell" size={16} />
          </button>
          <button className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
          </button>
          <button className="btn sm" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={13} /> Import</button>
          <button className="btn sm primary" onClick={openTrade} title="Add trade — shortcut: N">
            <Icon name="plus" size={13} /> Add trade <kbd className="kbd kbd-in-btn">N</kbd>
          </button>
        </header>
        <main className="content" key={route.name + (route.param ?? '')}>{page}</main>
        <footer className="app-foot">
          <span className="tiny muted">Kyoraku Journal demo workspace · Original product — not affiliated with any other trading journal · Sample data only, not investment advice · Demo auth & data stay in this browser</span>
        </footer>
      </div>
      {sysToast && <div className={`toast${sysToast.err ? ' err' : ''}`} role="alert">{sysToast.msg}</div>}
    </div>
  );
}

function Root() {
  const [route, setRoute] = useState<Route>(() => {
    const h = window.location.hash.replace('#', '');
    const [name, param] = h.split('/');
    return name ? { name, param: param || undefined } : { name: 'landing' };
  });

  const go = useCallback((r: Route, scroll = true) => {
    setRoute(r);
    window.history.replaceState(null, '', `#${r.name}${r.param ? `/${r.param}` : ''}`);
    if (scroll) window.scrollTo({ top: 0 });
  }, []);

  const publicRoutes = ['landing', 'signin', 'signup', 'reset'];
  const inner = publicRoutes.includes(route.name) ? (
    route.name === 'landing' ? <Landing />
    : <Auth mode={route.name as 'signin' | 'signup' | 'reset'} />
  ) : <Shell />;

  return (
    <NavProvider route={route} go={go}>
      {inner}
    </NavProvider>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <FilterProvider>
        <Root />
      </FilterProvider>
    </StoreProvider>
  );
}
