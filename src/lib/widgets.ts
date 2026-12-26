/**
 * Dashboard widget registry — single source of truth for the Overview
 * dashboard's widget keys, labels and grid spans (6-column dash grid).
 * Show/hide lives in settings.widgets; order in settings.widgetOrder.
 */

export interface DashboardWidget {
  key: string;
  label: string;
  /** Span in the 6-column dashboard grid (2 = third, 4 = two-thirds, 6 = full). */
  span: 2 | 4 | 6;
}

export const DASHBOARD_WIDGETS: DashboardWidget[] = [
  { key: 'kpi', label: 'KPI cards', span: 6 },
  { key: 'score', label: 'Performance score (radar)', span: 2 },
  { key: 'cumulative', label: 'Equity curve — cumulative P&L', span: 2 },
  { key: 'dailyChart', label: 'Net daily P&L bars', span: 2 },
  { key: 'recentTrades', label: 'Recent trades & open positions', span: 2 },
  { key: 'calendar', label: 'Monthly performance calendar', span: 4 },
  { key: 'byStrategy', label: 'Performance by strategy', span: 2 },
  { key: 'bySymbol', label: 'Performance by symbol', span: 2 },
  { key: 'winLoss', label: 'Win / loss distribution', span: 2 },
  { key: 'consistency', label: 'Trading consistency score', span: 2 },
  { key: 'recentNotes', label: 'Recent journal notes', span: 2 },
  { key: 'insights', label: 'Trading insights', span: 2 },
  { key: 'propProgress', label: 'Prop firm challenge progress', span: 6 },
];

export const WIDGET_LABELS: Record<string, string> =
  Object.fromEntries(DASHBOARD_WIDGETS.map((w) => [w.key, w.label]));

/** Saved order (valid, de-duplicated keys only) completed with any missing defaults. */
export function orderedWidgetKeys(saved: string[] | undefined): string[] {
  const keys = DASHBOARD_WIDGETS.map((w) => w.key);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const k of saved ?? []) {
    if (keys.includes(k) && !seen.has(k)) { seen.add(k); ordered.push(k); }
  }
  for (const k of keys) if (!seen.has(k)) ordered.push(k);
  return ordered;
}
