import React, { useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store';
import { NavProvider, useNav } from './lib/nav';
import { FilterProvider } from './components/filters';
import { Icon, LogoMark } from './components/ui';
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
      { name: 'dashboard', label: 'Overview', icon: 'grid', route: 'dashboard' },
      { name: 'trades', label: 'Trade Log', icon: 'list', route: 'trades' },
      { name: 'calendar', label: 'Calendar', icon: 'cal', route: 'calendar' },
      { name: 'analytics', label: 'Analytics', icon: 'chart', route: 'analytics' },
    ],
  },
  {
    section: 'Improve',
    items: [
      { name: 'strategies', label: 'Strategies', icon: 'target', route: 'strategies' },
      { name: 'notebook', label: 'Journal / Notebook', icon: 'book', route: 'notebook' },
      { name: 'replay', label: 'Replay', icon: 'play', route: 'replay', badge: 'DEMO' },
      { name: 'backtest', label: 'Backtesting', icon: 'flask', route: 'backtest', badge: 'DEMO' },
    ],
  },
  {
    section: 'Accounts & AI',
    items: [
      { name: 'prop', label: 'Prop Accounts', icon: 'shield', route: 'prop' },
      { name: 'aicoach', label: 'AI Coach', icon: 'bot', route: 'aicoach', badge: 'DEMO' },
      { name: 'econ', label: 'Economic Calendar', icon: 'globe', route: 'econ', badge: 'DEMO' },
      { name: 'settings', label: 'Settings', icon: 'gear', route: 'settings' },
    ],
  },
];

const TITLES: Record<string, string> = {
  dashboard: 'Overview', trades: 'Trade Log', trade: 'Trade detail', calendar: 'Calendar',
  analytics: 'Analytics', strategies: 'Strategies', notebook: 'Notebook', replay: 'Replay',
  backtest: 'Backtesting', prop: 'Prop Accounts', aicoach: 'AI Coach', econ: 'Economic Calendar',
  settings: 'Settings', onboarding: 'Getting started',
};

function Shell() {
  const { route, go } = useNav();
  const { state, patch } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const theme = state.settings.theme;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = () => patch((s) => ({ ...s, settings: { ...s.settings, theme: s.settings.theme === 'dark' ? 'light' : 'dark' } }));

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
    <div className="shell">
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar${menuOpen ? ' open' : ''}`} aria-label="Primary">
        <div className="brand">
          <LogoMark />
          <div><div className="brand-name">Kyoraku Journal</div><div className="brand-sub">Journal · Analytics</div></div>
        </div>
        <nav className="nav">
          {NAV.map((sec) => (
            <div key={sec.section}>
              <div className="nav-label">{sec.section}</div>
              {sec.items.map((it) => {
                const active = route.name === it.name || (it.name === 'trades' && route.name === 'trade');
                return (
                  <button key={it.name} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}
                    onClick={() => { go({ name: it.route }); setMenuOpen(false); }}>
                    <Icon name={it.icon} size={17} /> {it.label}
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
          <button className="nav-item" style={{ marginTop: 8 }} onClick={() => { patch((s) => ({ ...s, user: null })); go({ name: 'landing' }); }}>
            <Icon name="user" size={16} /> {state.user ? `${state.user.name} · Sign out` : 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn hamburger" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Icon name="menu" size={17} /></button>
          <h1>{TITLES[route.name] ?? 'Kyoraku Journal'}</h1>
          <span className="pill amber">SAMPLE DATA</span>
          <span className="spacer" />
          <span className="small muted" style={{ display: 'none' }} id="topbar-note" />
          <button className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
          </button>
          <button className="btn sm" onClick={() => go({ name: 'trades', param: 'import' })}><Icon name="upload" size={13} /> Import</button>
          <button className="btn sm primary" onClick={() => go({ name: 'trades', param: 'new' })}><Icon name="plus" size={13} /> Add trade</button>
        </header>
        <main className="content" key={route.name + (route.param ?? '')}>{page}</main>
        <footer style={{ padding: '14px 20px', borderTop: '1px solid var(--border)' }}>
          <span className="tiny muted">Kyoraku Journal demo workspace · Original product — not affiliated with any other trading journal · Sample data only, not investment advice · Demo auth & data stay in this browser</span>
        </footer>
      </div>
    </div>
  );
}

function Root() {
  const [route, setRoute] = useState<Route>(() => {
    const h = window.location.hash.replace('#', '');
    const [name, param] = h.split('/');
    return name ? { name, param: param || undefined } : { name: 'landing' };
  });

  const go = (r: Route) => {
    setRoute(r);
    window.history.replaceState(null, '', `#${r.name}${r.param ? `/${r.param}` : ''}`);
    window.scrollTo({ top: 0 });
  };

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
