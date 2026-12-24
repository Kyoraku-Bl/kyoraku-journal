# Kyoraku Journal — Trading Journal & Performance Analytics (Demo)

An **original** trading journal and analytics web app (own name, design, copy and icons), built as a free, self-contained demo. It is a journal/analytics product — **not a brokerage**, no live orders, and not affiliated with any other trading journal product.

## Run it

```bash
npm install
npm run dev      # dev server on 0.0.0.0:5173
npm run build    # production build to dist/
npm test         # unit tests for P&L / win rate / profit factor / expectancy / drawdown / R
```

## What's inside

- **Landing page** with live sample-data preview, features, pricing placeholder (Free tier active; paid tiers are clearly marked "planned") and FAQ.
- **Auth screens** (sign in / sign up / reset) — demo-only, stored in this browser; plus one-click **Demo Mode**. A production launch needs a real backend (hashed passwords, server sessions).
- **Onboarding checklist**: timezone & base currency, accounts, asset classes, first strategy, import/manual entry.
- **Dashboard**: greeting header with last-import time; net/gross P&L, win rate, profit factor, expectancy, avg win/loss, max drawdown, best/worst, avg R; currency/%/R/hidden metric modes; daily + cumulative charts; performance calendar; **Trading Consistency Score** with transparent inputs; recent trades/notes; prop progress; widget toggles; global filters (account, market, symbol, strategy, direction, date range) with saved views.
- **Keyboard shortcut**: press **N** anywhere (outside text fields and dialogs) to open the **Add Trade** form — the sidebar's violet *Add Trade* button and the topbar button show the hint.
- **Trade Log**: sorting, pagination, column controls, bulk tag/export/delete, export CSV. **Manual entry** form (multi-leg executions, stops/targets, emotion/confidence/mistake/session fields, live P&L preview). **CSV import** with column mapping, preview, validation, duplicate detection, error reporting, import history + undo. **Trade detail**: execution timeline, editable fields, tags, screenshot attach (validated), demo chart with entry/exit markers.
- **Calendar & daily journal**: month P&L heatmap, click a day for plan/review/lessons/tomorrow focus, weekly/monthly + custom-range recaps, templates.
- **Analytics**: cumulative & drawdown curves, day-of-week, time-of-day, holding-time, R-distribution, planned-vs-realised risk, worst days; breakdowns by symbol/asset/direction/session/month/tag/account; strategy comparison + rule adherence; cross-analysis (any two dimensions); metric definitions; CSV exports + print view.
- **Strategies**: CRUD, archive, templates, per-strategy stats and checklist.
- **Notebook**: rich-text notes with folders/tags/search/templates, linked to trades & strategies. **Paste screenshots straight into a note** (Ctrl/⌘+V or drag-and-drop) — images are compressed to JPEG data URLs and stored with the note; pasted HTML from other pages is sanitised to a small tag allowlist. Legacy plain-text notes still render unchanged.
- **Replay**: candle-stepping playback (play/pause/step/speed/slider) over a **clearly labelled synthetic demo series** — no real market history is fabricated; connect a licensed data provider for real sessions. Notes save into the day journal.
- **Manual backtesting**: demo chart, buy/sell with stop/target %, simulated trade log with the same stats, saved sessions + run comparison. No claim of historical data or automated execution.
- **Prop accounts**: personal vs evaluation/funded, user-configured target/daily-loss/drawdown/trailing/consistency/min-days/payout rules, live headroom + status warnings, consolidated overview. No affiliation or official rule interpretation.
- **AI Coach (demo mode)**: answers computed locally from your journal with cited source trades/metrics; suggested questions; rule-based auto-tagging, post-session review and pre-session plan agents; provider/feature-flag settings. When no provider is configured it says so plainly. Not investment advice.
- **Economic calendar (multi-source)**: fetches **real events** in the browser from Forex Factory's public weekly JSON feed (`nfs.faireconomy.media`, direct first, then public CORS relays since the feed sends no CORS headers) and TradingView's public economic-calendar endpoint — with per-source status chips, a 30-minute refresh cache (the FF feed rate-limits polling) and a "next event" countdown. Anything those endpoints can't cover is imported by **copy/paste** (select the calendar table on forexfactory.com, myfxbook.com or investing.com → paste → parse; header-mapped, Forex-Factory class-mapped and headerless rows are all recognised) or **CSV upload**, plus an optional **custom JSON feed URL** (your own proxy/API). Rows merge and de-duplicate across sources; when no source is loaded the calendar shows clearly labelled **sample** rows, and values only ever come from the source that provided them — nothing is invented.
- **Settings**: profile/timezone/currency, accounts & per-account base currency (no silent conversion), integrations status (API = setup required, CSV/manual = available), tags/custom fields, theme + metric modes + widgets, notifications preferences, JSON/CSV exports, demo reset and delete-all.

## Data & honesty rules

- Realistic seeded sample data (~180 trades, 3 accounts, 4 strategies) is labelled **SAMPLE/DEMO** everywhere; demo figures never imply real or guaranteed results.
- Demo persistence is explicit: everything lives in `localStorage` (`edgejournal.v1`, calendar cache `kj.econ.v1`) on this device. Export from Settings → Data.
- Unknown values stay blank/“—” (e.g. R-multiple without a stop loss); currencies are never silently mixed.
- Broker API secrets must never be stored in browser storage — integrations/AI are modelled as server-side, setup-required states until a real backend exists.

## Tech

React + TypeScript + Vite. Custom SVG charts (no chart library), custom CSS design system (light-first "reference" skin with dark rail and violet accents, optional dark theme). Calculations in `src/lib/calc.ts` with Vitest coverage (`src/lib/calc.test.ts`); economic-calendar parsers/normalisers in `src/lib/econ.ts` (`src/lib/econ.test.ts`); a jsdom smoke test (`src/app.smoke.test.tsx`) renders the real app shell and exercises the **N** shortcut, the note editor and the calendar fallbacks (`npm test` → 41 tests).
