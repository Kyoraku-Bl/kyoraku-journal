import React, { useEffect, useState } from 'react';
import { useStore, money, moneySigned } from '../lib/store';
import { netPnl } from '../lib/calc';
import type { Trade } from '../lib/types';

/* ---------- tiny inline SVG icon set (original) ---------- */
const P: Record<string, string> = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  cal: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  target: 'M12 12h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  play: 'M6 4l14 8-14 8z',
  flask: 'M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3M7.5 15h9',
  shield: 'M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10zM9 11.5l2 2 4-4',
  bot: 'M12 8V4M8 4h8M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8zM9 13h.01M15 13h.01M9 17h6',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09c0 .68.4 1.3 1 1.55.6.26 1.3.13 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06c-.47.57-.6 1.27-.34 1.87.26.6.87 1 1.55 1H21a2 2 0 1 1 0 4h-.09c-.68 0-1.29.4-1.51 1z',
  plus: 'M12 5v14M5 12h14',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  chevD: 'm6 9 6 6 6-6', chevL: 'm15 18-6-6 6-6', chevR: 'm9 18 6-6-6-6',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-1.97 2.67M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20M9.9 9.9a3 3 0 0 0 4.24 4.24',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  trend: 'm22 7-8.5 8.5-5-5L2 17M16 7h6v6',
  wallet: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4z',
  zap: 'M13 2 3 14h7l-1 8 10-12h-7l1-8z',
  sparkle: 'M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3zM19 15l.9 2.6L22 18l-2.1.4L19 21l-.9-2.6L16 18l2.1-.4L19 15z',
  note: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M9 13h6M9 17h4',
  menu: 'M4 6h16M4 12h16M4 18h16',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M19 20 9 12l10-8v16zM5 19V5',
  fwd: 'm5 4 10 8-10 8V4zM19 5v14',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
  edit: 'M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z',
  filter: 'M22 3H2l8 9.5V19l4 2v-8.5L22 3z',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  user: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  image: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zM8.5 11a1.8 1.8 0 1 0 .01 0M21 16l-5-5L4 23',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
};
export function Icon({ name, size = 18, sw = 1.9 }: { name: keyof typeof P | string; size?: number; sw?: number }) {
  const d = (P as Record<string, string>)[name] ?? P.info;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Kyoraku Journal logo">
      <defs>
        <linearGradient id="kyo-g" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#A3E635" />
          <stop offset="0.55" stopColor="#4ADE80" />
          <stop offset="1" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#kyo-g)" />
      <path d="M7.5 9.5c2.2-1.3 4.3-1.3 6.5 0v13.5c-2.2-1.3-4.3-1.3-6.5 0z" fill="#0B101E" opacity="0.92" />
      <path d="M24.5 9.5c-2.2-1.3-4.3-1.3-6.5 0v13.5c2.2-1.3 4.3-1.3 6.5 0z" fill="#0B101E" opacity="0.66" />
      <path d="M16 9.5v13.5" stroke="#0B101E" strokeWidth="1" opacity="0.35" />
      <g stroke="#0B101E" strokeWidth="1.15" strokeLinecap="round" opacity="0.85">
        <path d="M11.6 13.9v5.9" />
        <path d="M14.6 11.3v6.8" />
        <path d="M17.6 8.9v6.7" />
        <path d="M20.6 6.9v5.6" />
      </g>
      <rect x="10.5" y="15.3" width="2.3" height="3.4" rx="0.8" fill="#0B101E" opacity="0.9" />
      <rect x="13.5" y="12.9" width="2.3" height="3.9" rx="0.8" fill="#0B101E" opacity="0.75" />
      <rect x="16.5" y="10.5" width="2.3" height="3.8" rx="0.8" fill="#0B101E" opacity="0.9" />
      <rect x="19.5" y="8.3" width="2.3" height="3.4" rx="0.8" fill="#0B101E" opacity="0.75" />
    </svg>
  );
}

/* ---------- modern dropdown (custom select) ---------- */
export interface MsOption { value: string; label: string }
export function ModernSelect({ id, value, onChange, options, disabled, ariaLabel, placeholder }: {
  id?: string; value: string; onChange: (v: string) => void; options: MsOption[]; disabled?: boolean; ariaLabel?: string; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const selected = options.find((o) => o.value === value);
  return (
    <div className="ms" ref={ref}>
      <button type="button" id={id} className="ms-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open}
        aria-label={ariaLabel} onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}>
        <span className={selected ? '' : 'muted'}>{selected ? selected.label : (placeholder ?? 'Select…')}</span>
        <span className={`ms-chev${open ? ' open' : ''}`}><Icon name="chevD" size={15} /></span>
      </button>
      {open && (
        <div className="ms-pop" role="listbox" aria-label={ariaLabel}>
          {options.map((o) => (
            <button type="button" key={o.value} role="option" aria-selected={o.value === value}
              className={`ms-opt${o.value === value ? ' active' : ''}`}
              onClick={() => { onChange(o.value); setOpen(false); }}>
              <span>{o.label}</span>{o.value === value && <Icon name="check" size={14} sw={2.4} />}
            </button>
          ))}
          {options.length === 0 && <div className="ms-opt muted">No options</div>}
        </div>
      )}
    </div>
  );
}

export function useToast(): [(msg: string) => void, React.ReactNode] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3400);
    return () => clearTimeout(t);
  }, [msg]);
  const el = msg ? <div className="toast" role="status">{msg}</div> : null;
  return [setMsg, el];
}

export function Modal({ open, onClose, title, sub, children, wide }: { open: boolean; onClose: () => void; title: string; sub?: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal anim-in${wide ? ' wide' : ''}`}>
        <div className="hrow between" style={{ marginBottom: 4 }}>
          <div><h2>{title}</h2>{sub && <div className="sub muted small">{sub}</div>}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog"><Icon name="x" size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ icon = 'info', title, text, action }: { icon?: string; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-ico"><Icon name={icon} size={24} sw={1.7} /></div>
      <div className="big">{title}</div>
      <p style={{ maxWidth: 420, margin: '0 auto 14px' }}>{text}</p>
      {action}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

export function PnL({ value, currency, hidden }: { value: number; currency?: string; hidden?: boolean }) {
  const cls = value > 0 ? 'pos' : value < 0 ? 'neg' : 'muted';
  return <span className={`mono ${cls}`} style={{ fontWeight: 700 as never }}>{moneySigned(value, currency, hidden)}</span>;
}

export function TradePnlCell({ trade }: { trade: Trade }) {
  const { state } = useStore();
  const hidden = state.settings.metricMode === 'hidden';
  const v = netPnl(trade);
  return (
    <span>
      <PnL value={v} currency={trade.currency} hidden={hidden} />
      {trade.estimated && <span className="pill amber" style={{ marginLeft: 6 }} title="Estimated from available data">est.</span>}
    </span>
  );
}

export function DirectionPill({ dir }: { dir: string }) {
  return <span className={`pill ${dir === 'Long' ? 'green' : 'red'}`}>{dir === 'Long' ? '▲ Long' : '▼ Short'}</span>;
}

export function Meter({ value, tone = '', label }: { value: number; tone?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className={`meter ${tone}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'progress'}>
        <i style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

export function StatCard({ label, value, delta, deltaTone, icon, hint, children }: { label: string; value: React.ReactNode; delta?: React.ReactNode; deltaTone?: string; icon?: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="card stat-card">
      <div className="stat-top">
        {icon && <span className="stat-ico" aria-hidden="true"><Icon name={icon} size={15} sw={2.2} /></span>}
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-body">
        <div className="stat-value">{value}</div>
        {children && <div className="stat-visual">{children}</div>}
      </div>
      {delta !== undefined && <div className={`stat-delta ${deltaTone ?? 'muted'}`}>{delta}</div>}
      {hint && <div className="stat-hint tiny muted">{hint}</div>}
    </div>
  );
}

export function displayMoney(v: number, currency?: string) {
  const { state } = useStore();
  return money(v, currency ?? state.settings.baseCurrency, state.settings.metricMode === 'hidden');
}
