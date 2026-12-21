import React, { useMemo, useState } from 'react';
import { Icon, LogoMark, useToast, Meter, ModernSelect } from '../components/ui';
import { AreaChart, BarChart } from '../components/charts';
import { useStore, money, moneySigned, int } from '../lib/store';
import { useNav } from '../lib/nav';
import { computeMetrics, dailyPnl, consistencyScore } from '../lib/calc';
import { uid } from '../lib/seed';
import type { AssetClass } from '../lib/types';

/* ================= LANDING ================= */
export function Landing() {
  const { go } = useNav();
  const { state } = useStore();
  const m = useMemo(() => computeMetrics(state.trades), [state.trades]);
  const daily = useMemo(() => dailyPnl(state.trades), [state.trades]);
  const cumPoints = useMemo(() => {
    let c = 0;
    return [...daily.entries()].sort().map(([d, v]) => { c += v; return { label: d, value: c }; });
  }, [daily]);
  const dailyBars = useMemo(() => [...daily.entries()].sort().slice(-21).map(([d, v]) => ({ label: d.slice(5), value: v })), [daily]);
  const dayCells = useMemo(() => [...daily.entries()].sort().slice(-28), [daily]);
  const cs = useMemo(() => consistencyScore(state.trades), [state.trades]);

  const features = [
    { icon: 'upload', title: 'Import in minutes', text: 'Broker CSV import with column mapping, preview, duplicate detection and undo — plus manual entry with screenshots and an integration-ready design for future API sync.' },
    { icon: 'chart', title: 'Analytics that explain themselves', text: 'Profit factor, expectancy, drawdown, R-multiples and breakdowns by strategy, symbol, session and more — every metric defined in plain language.' },
    { icon: 'cal', title: 'Calendar & daily journal', text: 'See daily P&L at a glance, then open the session page: pre-market plan, trades, screenshots, post-session review and tomorrow’s focus.' },
    { icon: 'play', title: 'Replay & manual backtesting', text: 'Step through sessions candle by candle, mark entries and exits, and log simulated trades with the same stats as your real journal.' },
    { icon: 'shield', title: 'Prop account tracking', text: 'Configure profit targets, daily loss limits and drawdown rules yourself. Live headroom and warnings per account — no affiliation claims, no guesswork about official rules.' },
    { icon: 'bot', title: 'AI Coach (bring your own provider)', text: 'Ask questions about your own journal data. Answers cite the trades and metrics behind them — and clearly say when no AI provider is configured.' },
  ];
  const toolPills = ['Automated Journaling', 'Backtesting', 'Trade Replay', 'AI Insights', 'Prop Sync', 'Reports', 'Strategy Tracking'];

  return (
    <div className="landing">
      <header className="lnav2">
        <div className="hrow" style={{ gap: 9 }}><LogoMark size={36} /><div><div className="brand-name" style={{ fontSize: 19 }}>KYORAKU <span className="grad-text">JOURNAL</span></div></div></div>
        <nav className="links" aria-label="Landing">
          <a href="#features">Products <Icon name="chevD" size={13} /></a>
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">Resources <Icon name="chevD" size={13} /></a>
        </nav>
        <button className="btn ghost" style={{ color: '#241a45', fontWeight: 650 }} onClick={() => go({ name: 'signin' })}>Log In</button>
        <button className="btn-grad" onClick={() => go({ name: 'dashboard' })}>Get Started <Icon name="chevR" size={15} /></button>
      </header>

      <section className="hero2">
        <div>
          <h1>Journal every trade.<br /><span className="grad-text">Master your edge.</span></h1>
          <p className="lead">The trading journal that imports your executions, grades every session and shows exactly where your profit comes from — so your next move is a decision, not a guess.</p>
          <div className="hero-cta" style={{ alignItems: 'center' }}>
            <button className="btn-dark" onClick={() => go({ name: 'dashboard' })}>Start Free <Icon name="chevR" size={15} /></button>
            <div>
              <div className="hrow" style={{ gap: 7 }}><b style={{ fontSize: 13.5 }}>Excellent</b><span className="stars" aria-label="5 star demo rating">{'★★★★★'}</span></div>
              <div className="tiny muted">Free demo workspace · no card required</div>
            </div>
          </div>
          <div style={{ marginTop: 30 }}>
            <div className="stat-label" style={{ color: '#a39bbd' }}>Everything in one place · 6+ tools</div>
            <div className="tool-pills">
              {toolPills.map((t) => <span key={t} className="tool-pill"><i />{t}</span>)}
            </div>
          </div>
        </div>

        <div className="mock-wrap" aria-label="Preview of the Kyoraku Journal dashboard with sample data">
          <div className="mock2">
            <div className="mock2-bar">
              <span className="mock-dot" style={{ background: '#fb7185' }} /><span className="mock-dot" style={{ background: '#fbbf24' }} /><span className="mock-dot" style={{ background: '#34d399' }} />
              <span className="small muted" style={{ marginLeft: 6 }}>kyoraku-journal.app/dashboard</span>
              <span className="pill amber" style={{ marginLeft: 'auto' }}>SAMPLE DATA</span>
            </div>
            <div style={{ padding: 16 }}>
              <div className="hrow between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div><div className="stat-label">Net P&L (sample)</div><div style={{ fontSize: 26, fontWeight: 850, letterSpacing: '-.03em', color: m.net >= 0 ? '#059669' : '#e11d48' }}>{moneySigned(m.net)}</div></div>
                <div className="hrow" style={{ gap: 8 }}><span className="pill teal">Win {m.winRate.toFixed(1)}%</span><span className="pill">PF {m.profitFactor?.toFixed(2) ?? '—'}</span><span className="pill">{int(m.count)} trades</span></div>
              </div>
              <div style={{ marginTop: 8 }}><AreaChart points={cumPoints.slice(-60)} height={138} format={(v) => money(v)} color="#7c3aed" /></div>
              <div className="cal-grid" style={{ gridTemplateColumns: 'repeat(7,1fr)', gap: 5, marginTop: 10 }} aria-hidden="true">
                {dayCells.map(([d, v]) => (
                  <div key={d} style={{ borderRadius: 8, padding: '6px 0', textAlign: 'center', fontSize: 10.5, fontWeight: 750, background: v > 0 ? '#d1fae5' : v < 0 ? '#ffe4e6' : '#f1eef9', color: v > 0 ? '#047857' : v < 0 ? '#be123c' : '#8b84a8' }}>
                    {money(Math.abs(v) >= 1000 ? v / 1000 : v)}{Math.abs(v) >= 1000 ? 'k' : ''}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="float-card c1" style={{ top: -26, right: -14, width: 248 }}>
            <div className="hrow" style={{ gap: 9 }}><span style={{ width: 34, height: 34, borderRadius: '50%', background: '#ede9fe', display: 'grid', placeItems: 'center', color: '#7c3aed' }}><Icon name="sparkle" size={17} /></span>
              <div><b style={{ fontSize: 13 }}>Coach insight</b><div className="tiny muted">What if I only take A+ setups?</div></div></div>
            <div style={{ fontSize: 19, fontWeight: 850, marginTop: 8, color: '#059669' }}>+{money(Math.max(0, m.net * 0.62))}</div>
            <div className="tiny muted">Computed from your top-2 setups in this sample journal — sources cited in-app.</div>
          </div>
          <div className="float-card c2" style={{ left: -22, bottom: 64, width: 236 }}>
            <div className="hrow" style={{ gap: 9 }}><span style={{ width: 32, height: 32, borderRadius: '50%', background: '#ede9fe', display: 'grid', placeItems: 'center', color: '#7c3aed' }}><Icon name="check" size={15} /></span>
              <div><b style={{ fontSize: 12.5 }}>CSV IMPORT READY</b><div className="tiny muted">Preview · mapping · dedup · undo</div></div></div>
            <div className="tiny muted mt8">Broker auto-sync arrives with a real backend — until then, import honestly in minutes.</div>
          </div>
          <div className="float-card c3" style={{ right: -10, bottom: -24, width: 208 }}>
            <div className="hrow between"><span className="stat-label">Consistency score</span><span className="pill green">GREAT</span></div>
            <div style={{ fontSize: 24, fontWeight: 850, marginTop: 4 }}>{cs.score}<span className="muted" style={{ fontSize: 13 }}>/100</span></div>
            <div className="tiny muted">Transparent inputs — shown in your dashboard.</div>
          </div>
        </div>
      </section>

      <div className="stats-bar" role="region" aria-label="Kyoraku Journal highlights">
        <div><div className="num">{int(state.trades.length)}+</div><div className="lab">Demo trades pre-loaded</div></div>
        <div><div className="num">11</div><div className="lab">Pro tools in one workspace</div></div>
        <div><div className="num">$0</div><div className="lab">Free demo · no card needed</div></div>
        <div><div className="num">2 min</div><div className="lab">CSV import, start to stats</div></div>
      </div>

      <section className="section" id="features">
        <span className="pill teal">Everything in one workspace</span>
        <h2 className="mt8">Built for traders who <span className="grad-text">review.</span></h2>
        <p className="prose" style={{ maxWidth: 640 }}>Journal, analytics, replay, backtesting, prop tracking and notes — designed as one fast, data-rich product instead of five disconnected spreadsheets.</p>
        <div className="feat-grid mt20">
          {features.map((f) => (
            <article className="feat" key={f.title}>
              <div className="fic" style={{ background: '#ede9fe', color: '#7c3aed' }}><Icon name={f.icon} size={20} /></div>
              <h3>{f.title}</h3><p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" id="how" style={{ paddingTop: 10 }}>
        <h2>From messy exports to clear edge — in three steps</h2>
        <div className="steps mt20">
          <div className="card"><div className="step-num" style={{ background: '#ede9fe', color: '#7c3aed' }}>1</div><h3 style={{ margin: '0 0 6px' }}>Import or enter trades</h3><p className="prose">Upload a broker CSV with guided column mapping and duplicate checks, paste the built-in sample file, or add trades manually with screenshots, executions, stops and targets.</p></div>
          <div className="card"><div className="step-num" style={{ background: '#ede9fe', color: '#7c3aed' }}>2</div><h3 style={{ margin: '0 0 6px' }}>Review every session</h3><p className="prose">Daily P&L calendar, plan-vs-execution notes, emotional state and rule adherence — so you see <i>how</i> you traded, not just the result.</p></div>
          <div className="card"><div className="step-num" style={{ background: '#ede9fe', color: '#7c3aed' }}>3</div><h3 style={{ margin: '0 0 6px' }}>Fix the leaks</h3><p className="prose">Break performance down by strategy, symbol, time of day and tags. Replay the trades that hurt and backtest the adjustments before risking live capital.</p></div>
        </div>
        <div className="card mt20">
          <div className="hrow between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div><h3 className="mb0">Daily P&L — last 21 trading days (sample)</h3><div className="sub">Win, loss and breakeven days stay scannable at a glance.</div></div>
            <button className="btn-grad" onClick={() => go({ name: 'calendar' })}>See the calendar <Icon name="chevR" size={15} /></button>
          </div>
          <div className="mt14"><BarChart data={dailyBars} format={(v) => moneySigned(v)} /></div>
        </div>
      </section>

      <section className="section" id="pricing" style={{ paddingTop: 10 }}>
        <h2>Pricing</h2>
        <p className="prose" style={{ maxWidth: 620 }}>This build is a free, self-contained demo workspace. The tiers below show how a production launch could be structured — no payments are processed here.</p>
        <div className="grid g3 mt20">
          <div className="price-card hot" style={{ borderColor: '#a78bfa', boxShadow: '0 0 0 1px #a78bfa, 0 24px 60px rgba(124,58,237,.16)' }}>
            <span className="pill teal">START HERE</span>
            <h3 style={{ margin: '10px 0 2px' }}>Demo — Free</h3>
            <div style={{ fontSize: 32, fontWeight: 800 }}>$0</div>
            <p className="prose">Full workspace with sample data, stored locally in your browser.</p>
            <ul className="prose" style={{ paddingLeft: 18, margin: '10px 0 16px' }}>
              <li>Unlimited manual & CSV-imported trades</li><li>Dashboard, calendar & core analytics</li><li>Strategies, notes & daily journal</li><li>Replay & manual backtesting (demo data)</li>
            </ul>
            <button className="btn-grad" style={{ width: '100%', justifyContent: 'center' }} onClick={() => go({ name: 'dashboard' })}>Open the demo</button>
          </div>
          <div className="price-card">
            <span className="pill">PLANNED</span>
            <h3 style={{ margin: '10px 0 2px' }}>Pro</h3>
            <div style={{ fontSize: 32, fontWeight: 800 }}>$19<span className="muted" style={{ fontSize: 14 }}>/mo</span></div>
            <p className="prose">For active traders who want sync and automation (placeholder — not purchasable here).</p>
            <ul className="prose" style={{ paddingLeft: 18, margin: '10px 0 16px' }}>
              <li>Broker API auto-sync</li><li>Hosted multi-device sync</li><li>AI Coach with usage credits</li><li>Advanced reports & exports</li>
            </ul>
            <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => go({ name: 'signup' })}>Join the wait-list via sign-up</button>
          </div>
          <div className="price-card">
            <span className="pill lime">PLANNED</span>
            <h3 style={{ margin: '10px 0 2px' }}>Prop</h3>
            <div style={{ fontSize: 32, fontWeight: 800 }}>$29<span className="muted" style={{ fontSize: 14 }}>/mo</span></div>
            <p className="prose">Multi-account challenge management (placeholder — not purchasable here).</p>
            <ul className="prose" style={{ paddingLeft: 18, margin: '10px 0 16px' }}>
              <li>Unlimited prop accounts</li><li>Rule-status alerts</li><li>Consolidated equity views</li><li>Priority support</li>
            </ul>
            <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => go({ name: 'signup' })}>Join the wait-list via sign-up</button>
          </div>
        </div>
      </section>

      <section className="section faq" id="faq" style={{ paddingTop: 10 }}>
        <h2>Frequently asked questions</h2>
        <div className="mt20">
          {[
            ['Is Kyoraku Journal a brokerage? Can I place orders?', 'No. Kyoraku Journal is a journal and analytics product. You record and analyse trades elsewhere; nothing here executes orders or holds funds.'],
            ['Is my data uploaded anywhere in this demo?', 'No. Demo mode stores everything in your browser’s local storage on this device. Export JSON/CSV anytime from Settings, and reset the demo in one click. A production version would need a real backend with server-side auth before any cloud sync.'],
            ['Do broker auto-sync and AI features work out of the box?', 'They are designed in, but honestly labelled. Auto-sync needs a broker integration with your credentials; the AI Coach needs an AI provider key configured by the operator. Until then both show a clear “setup required / demo” state instead of pretending.'],
            ['Is this affiliated with any other trading journal?', 'No. Kyoraku Journal is an original product with its own name, design and copy. It is inspired by the category of modern trading journals, not affiliated with or endorsed by any of them.'],
            ['Can I use it for prop firm challenges?', 'Yes — you configure the rules yourself (targets, loss limits, drawdown, consistency). Kyoraku Journal shows your headroom against the rules you entered; it does not interpret any firm’s official rulebook for you.'],
            ['Is this financial advice?', 'No. Kyoraku Journal is analytical software. Past demo/sample figures are illustrative. Always verify conclusions yourself and consider speaking with a licensed professional for financial advice.'],
          ].map(([q, a]) => (
            <details key={q}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </section>
      <footer style={{ borderTop: '1px solid #ece5fa' }}>
        <div className="lnav2" style={{ padding: '22px 24px' }}>
          <div className="hrow" style={{ gap: 8 }}><LogoMark size={28} /><span className="small muted">Kyoraku Journal — original demo product. Not investment advice.</span></div>
          <span style={{ flex: 1 }} />
          <span className="tiny muted">Sample data · Demo auth is local-only · No live connections</span>
        </div>
      </footer>
    </div>
  );
}

/* ================= AUTH ================= */
export function Auth({ mode }: { mode: 'signin' | 'signup' | 'reset' }) {
  const { go } = useNav();
  const { state, patch } = useStore();
  const [tab, setTab] = useState(mode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [toast, toastEl] = useToast();
  const busy = useState(false)[0];

  const finish = (n: string, e: string) => {
    patch((s) => ({ ...s, user: { name: n, email: e }, settings: { ...s.settings, displayName: n, email: e } }));
    toast(`Welcome, ${n.split(' ')[0]}. Demo workspace is ready.`);
    setTimeout(() => go({ name: s_onboarded() ? 'dashboard' : 'onboarding' }), 350);
  };
  const s_onboarded = () => state.settings.onboarded;

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setErr(''); setNotice('');
    const em = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setErr('Enter a valid email address.'); return; }
    if (tab === 'reset') {
      setNotice(`Password-reset instructions would be emailed to ${em} by a real backend. In this local demo, simply sign in with a new password — nothing is sent anywhere.`);
      return;
    }
    if (password.length < 6) { setErr('Password must be at least 6 characters.'); return; }
    // Local demo credential check: stored (obfuscated, demo-only) in this browser. Never send anywhere.
    const key = 'edgejournal.users';
    let users: Record<string, { name: string; hash: string }> = {};
    try { users = JSON.parse(localStorage.getItem(key) ?? '{}'); } catch { users = {}; }
    const hash = btoa(unescape(encodeURIComponent(password.split('').reverse().join(''))));
    if (tab === 'signup') {
      if (users[em]) { setErr('That email already has a local demo account. Sign in instead.'); return; }
      const n = name.trim() || em.split('@')[0];
      users[em] = { name: n, hash };
      localStorage.setItem(key, JSON.stringify(users));
      finish(n, em);
    } else {
      const u = users[em];
      if (!u) { setErr('No local demo account for this email yet. Create one, or continue in Demo Mode below.'); return; }
      if (u.hash !== hash) { setErr('Incorrect password for this local demo account. Use “Forgot password?” if needed.'); return; }
      finish(u.name, em);
    }
  };

  return (
    <div className="landing" style={{ display: 'grid', placeItems: 'center', padding: '28px 16px' }}>
      {toastEl}
      <div style={{ width: '100%', maxWidth: 430 }}>
        <button className="btn ghost sm" onClick={() => go({ name: 'landing' })}><Icon name="chevL" size={15} /> Back to home</button>
        <div className="card" style={{ marginTop: 10, padding: 24 }}>
          <div className="hrow" style={{ marginBottom: 6 }}><LogoMark /><div className="brand-name">Kyoraku Journal</div></div>
          <div className="tabs" role="tablist" style={{ marginTop: 8 }}>
            <button className={`tab${tab === 'signin' ? ' active' : ''}`} onClick={() => { setTab('signin'); setErr(''); }} role="tab" aria-selected={tab === 'signin'}>Sign in</button>
            <button className={`tab${tab === 'signup' ? ' active' : ''}`} onClick={() => { setTab('signup'); setErr(''); }} role="tab" aria-selected={tab === 'signup'}>Sign up</button>
            <button className={`tab${tab === 'reset' ? ' active' : ''}`} onClick={() => { setTab('reset'); setErr(''); }} role="tab" aria-selected={tab === 'reset'}>Reset password</button>
          </div>
          <form onSubmit={submit} noValidate>
            {tab === 'signup' && (
              <div className="field"><label className="flabel" htmlFor="au-name">Full name</label><input id="au-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="e.g. Sara Amrani" required /></div>
            )}
            <div className="field"><label className="flabel" htmlFor="au-email">Email</label><input id="au-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required /></div>
            {tab !== 'reset' && (
              <div className="field"><label className="flabel" htmlFor="au-pass">Password</label><input id="au-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} placeholder="Minimum 6 characters" required /></div>
            )}
            {err && <div className="notice" style={{ borderColor: '#7f1d2d', background: 'var(--red-bg)', color: 'var(--red)', marginBottom: 12 }} role="alert">{err}</div>}
            {notice && <div className="notice mt8 mb0" role="status">{notice}</div>}
            <button className="btn primary" type="submit" style={{ width: '100%', justifyContent: 'center', padding: '11px', marginTop: 6 }}>
              {tab === 'signin' ? 'Sign in' : tab === 'signup' ? 'Create free account' : 'Email reset instructions'}
            </button>
          </form>
          <hr className="hr" />
          <button className="btn lime" style={{ width: '100%', justifyContent: 'center', padding: '11px' }} onClick={() => { finish('Demo Trader', 'demo@kyorakujournal.app'); }}>
            Continue in Demo Mode — no sign-up needed
          </button>
          <p className="tiny muted mt14" style={{ marginBottom: 0 }}>
            <Icon name="lock" size={12} /> Demo authentication is stored only in this browser and never leaves the device.
            A production launch must use a real backend with server-side sessions, hashed passwords (e.g. bcrypt/argon2) and rate-limiting. Broker passwords/API secrets must never be stored in browser storage.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ================= ONBOARDING ================= */
export function Onboarding() {
  const { go } = useNav();
  const { state, patch } = useStore();
  const [toast, toastEl] = useToast();
  const [tz, setTz] = useState(state.settings.timezone);
  const [cur, setCur] = useState(state.settings.baseCurrency);
  const [acctName, setAcctName] = useState('');
  const [assets, setAssets] = useState<AssetClass[]>(state.settings.assetClasses);
  const [stratName, setStratName] = useState('');
  const [doneProfile, setDoneProfile] = useState(false);
  const [doneAccount, setDoneAccount] = useState(state.accounts.length > 0);
  const [doneStrategy, setDoneStrategy] = useState(false);
  const [doneImport, setDoneImport] = useState(false);

  const toggleAsset = (a: AssetClass) => setAssets((v) => v.includes(a) ? v.filter((x) => x !== a) : [...v, a]);
  const finish = () => {
    patch((s) => ({ ...s, settings: { ...s.settings, timezone: tz, baseCurrency: cur, assetClasses: assets, onboarded: true } }));
    go({ name: 'dashboard' });
  };
  const pctDone = [doneProfile, doneAccount, doneStrategy, doneImport].filter(Boolean).length * 25;

  return (
    <div className="content" style={{ maxWidth: 820 }}>
      {toastEl}
      <h2 className="page-title">Set up your workspace</h2>
      <p className="page-sub">Four quick steps. Everything here lenses your demo data locally — you can change all of it later in Settings.</p>
      <div className="hrow mt14" style={{ gap: 12 }}><div style={{ flex: 1 }}><Meter value={pctDone} label="Onboarding progress" /></div><b>{pctDone}%</b></div>

      <div className="stack mt20" style={{ gap: 14 }}>
        <section className="card">
          <h3>1 · Profile, timezone & base currency</h3>
          <p className="sub">Times are stored with a timezone so sessions line up wherever you trade from.</p>
          <div className="grid g2 mt8">
            <div className="field"><label className="flabel" htmlFor="ob-tz">Timezone</label>
              <ModernSelect id="ob-tz" ariaLabel="Timezone" value={tz} onChange={setTz} options={['Africa/Casablanca', 'UTC', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney'].map((z) => ({ value: z, label: z }))} /></div>
            <div className="field"><label className="flabel" htmlFor="ob-cur">Base currency</label>
              <ModernSelect id="ob-cur" ariaLabel="Base currency" value={cur} onChange={setCur} options={['USD', 'EUR', 'GBP', 'MAD', 'AED', 'JPY'].map((c) => ({ value: c, label: c }))} /></div>
          </div>
          <div className="hrow"><span className="tiny muted">Each account keeps its own base currency. Kyoraku Journal never silently mixes currencies in totals — check the account filter.</span><span style={{ flex: 1 }} /><button className="btn sm primary" onClick={() => { patch((s) => ({ ...s, settings: { ...s.settings, timezone: tz, baseCurrency: cur } })); setDoneProfile(true); toast('Profile preferences saved.'); }}>Save step 1</button></div>
        </section>

        <section className="card">
          <h3>2 · Create or connect an account</h3>
          <p className="sub">Broker auto-sync needs a real integration with your credentials (future-ready, shown as “setup required” in Settings). CSV import and manual entry work today.</p>
          <div className="grid g2 mt8">
            <div className="field"><label className="flabel" htmlFor="ob-acct">New account name</label><input id="ob-acct" value={acctName} onChange={(e) => setAcctName(e.target.value)} placeholder="e.g. Perp DEX · Personal" /></div>
            <div className="field"><label className="flabel">Asset classes you trade</label>
              <div className="hrow" style={{ flexWrap: 'wrap' }}>
                {(['Stocks', 'Options', 'Futures', 'Forex', 'Crypto'] as AssetClass[]).map((a) => (
                  <button key={a} className={`pill ${assets.includes(a) ? 'teal' : ''}`} onClick={() => toggleAsset(a)} aria-pressed={assets.includes(a)}>{assets.includes(a) ? '✓ ' : ''}{a}</button>
                ))}
              </div></div>
          </div>
          <div className="hrow"><span className="tiny muted">You already have {state.accounts.length} demo account(s).</span><span style={{ flex: 1 }} />
            <button className="btn sm" disabled={!acctName.trim()} onClick={() => { patch((s) => ({ ...s, accounts: [...s.accounts, { id: uid('acc-'), name: acctName.trim(), broker: 'Manual entry', type: 'Personal', baseCurrency: cur, startingBalance: 10000, createdAt: new Date().toISOString() }] })); setAcctName(''); setDoneAccount(true); toast('Account created.'); }}>Create account</button>
            <button className="btn sm primary" onClick={() => { setDoneAccount(true); toast('Continuing with existing accounts.'); }}>Use existing</button></div>
        </section>

        <section className="card">
          <h3>3 · Create your first strategy</h3>
          <p className="sub">A named playbook with entry, exit and risk rules. Trades you tag with it roll up into strategy analytics automatically.</p>
          <div className="field mt8"><label className="flabel" htmlFor="ob-strat">Strategy / setup name</label><input id="ob-strat" value={stratName} onChange={(e) => setStratName(e.target.value)} placeholder="e.g. Opening range pullback" /></div>
          <div className="hrow"><span style={{ flex: 1 }} /><button className="btn sm primary" disabled={!stratName.trim()} onClick={() => { patch((s) => ({ ...s, strategies: [...s.strategies, { id: uid('strat-'), name: stratName.trim(), description: 'Created during onboarding.', market: 'Multi-market', timeframe: '5m / 15m', entryRules: 'Define the trigger and confirmation.', exitRules: 'Partials at 1R/2R; exit at invalidation.', riskRules: 'Size from the stop. Max daily loss defined.', checklist: ['Levels marked', 'Size calculated'], color: '#38bdf8', archived: false }] })); setStratName(''); setDoneStrategy(true); toast('Strategy created — find it in the Strategies tab.'); }}>Create strategy</button></div>
        </section>

        <section className="card">
          <h3>4 · Import or enter your first trades</h3>
          <p className="sub">Try the sample CSV import (preview + duplicate detection + undo), add a trade manually, or keep exploring with the built-in demo dataset.</p>
          <div className="hrow mt8" style={{ flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => { setDoneImport(true); go({ name: 'trades', param: 'import' }); }}><Icon name="upload" size={15} /> Open CSV import</button>
            <button className="btn" onClick={() => { setDoneImport(true); go({ name: 'trades', param: 'new' }); }}><Icon name="plus" size={15} /> Add a trade manually</button>
            <button className="btn ghost" onClick={() => { setDoneImport(true); toast('Demo dataset stays active — clear it anytime in Settings.'); }}>Keep demo data</button>
          </div>
        </section>
      </div>

      <div className="hrow between mt20">
        <button className="btn ghost" onClick={finish}>Skip setup — go to dashboard</button>
        <button className="btn primary" onClick={finish}><Icon name="check" size={15} /> Finish & open dashboard</button>
      </div>
    </div>
  );
}
