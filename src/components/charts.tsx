import React, { useMemo, useState } from 'react';
import type { Candle } from '../lib/calc';

/* ---------- generic line/area chart with hover ---------- */
export interface LinePoint { label: string; value: number }

/** Catmull-Rom → cubic bezier: a smooth financial curve through every point. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  if (pts.length < 2) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export function AreaChart({ points, height = 210, format = (v: number) => String(Math.round(v)), color = 'var(--green)', yFormat, labels = true }:
  { points: LinePoint[]; height?: number; format?: (v: number) => string; color?: string; yFormat?: (v: number) => string; labels?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const pad = { l: yFormat ? 58 : 8, r: 8, t: 14, b: 22 };
  const { path, area, min, max } = useMemo(() => {
    if (!points.length) return { path: '', area: '', min: 0, max: 1 };
    const vals = points.map((p) => p.value);
    let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
    if (mx - mn < 1) { mx += 1; mn -= 1; }
    const x = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - mn) / (mx - mn)) * (height - pad.t - pad.b);
    const pts = points.map((p, i) => ({ x: x(i), y: y(p.value) }));
    const line = smoothPath(pts);
    const zeroY = y(0);
    const areaPath = `${line} L${x(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${x(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
    return { path: line, area: areaPath, min: mn, max: mx };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, height, yFormat]);

  if (!points.length) return <div className="empty" style={{ padding: 24 }}><div className="big">No data in this range</div>Widen the date filter or import trades.</div>;

  const x = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const hp = hover !== null ? points[hover] : null;
  const showLabels = labels && points.length <= 40;
  const yTicks: number[] = yFormat ? (min < 0 && max > 0 ? [max, 0, min] : [max, min]) : [];

  return (
    <div style={{ position: 'relative' }}>
      {yTicks.map((v) => (
        <span key={`y${v}`} className="chart-y mono" style={{ top: Math.max(0, y(v) - 7) }}>{yFormat!(v)}</span>
      ))}
      {hp && (
        <div className="chart-tip" style={{ position: 'absolute', top: -2, left: Math.min(Math.max((x(hover!) / W) * 100, 6), 78) + '%', zIndex: 3 }}>
          <div className="tt-title">{hp.label}</div>
          <div className="tt-val mono">{format(hp.value)}</div>
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label={`Chart of ${points.length} points`} preserveAspectRatio="none"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}>
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="chart-grid">
          {[0.25, 0.5, 0.75].map((f) => {
            const yy = pad.t + f * (height - pad.t - pad.b);
            return <line key={f} x1={pad.l} x2={W - pad.r} y1={yy} y2={yy} />;
          })}
          <line className="chart-zero" x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} />
        </g>
        <path d={area} fill="url(#areaGrad)" />
        <path d={path} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t - 4} y2={height - pad.b} stroke="var(--border2)" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(points[hover].value)} r="4.5" fill="var(--panel)" stroke={color} strokeWidth="2.4" />
          </g>
        )}
      </svg>
      {showLabels && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--muted2)', padding: '0 4px' }}>
          <span>{points[0].label}</span><span>{points[Math.floor(points.length / 2)].label}</span><span>{points[points.length - 1].label}</span>
        </div>
      )}
    </div>
  );
}

/* ---------- bar chart ---------- */
export function BarChart({ data, height = 190, format = (v: number) => String(Math.round(v)) }:
  { data: { label: string; value: number }[]; height?: number; format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div className="empty" style={{ padding: 20 }}>No data.</div>;
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const mid = height * 0.52;
  return (
    <div>
      <div style={{ position: 'relative', height }}>
        {hover !== null && (
          <div className="chart-tip" style={{ position: 'absolute', top: 0, left: `${(hover / data.length) * 100}%`, zIndex: 3 }}>
            <span className="tt-title" style={{ display: 'inline' }}>{data[hover].label}</span>{' '}
            <span className="tt-val mono">{format(data[hover].value)}</span>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-start', height: '100%', gap: 3, padding: '26px 2px 0' }}>
          {data.map((d, i) => {
            const h = Math.max(2, (Math.abs(d.value) / maxAbs) * (height * 0.44));
            const up = d.value >= 0;
            return (
              <div key={i} style={{ flex: 1, height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: up ? 'flex-start' : 'flex-end' }}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} role="img" aria-label={`${d.label}: ${format(d.value)}`}>
                <div style={{
                  height: h, marginTop: up ? mid - 26 : 0,
                  background: up ? 'linear-gradient(180deg,var(--green-bright),var(--green))' : 'linear-gradient(180deg,var(--red-bright),var(--red))',
                  borderRadius: 3, opacity: hover === null || hover === i ? 1 : 0.45, transition: 'opacity .15s',
                  transformOrigin: up ? 'bottom' : 'top',
                  animation: 'barIn .45s var(--ease) both', animationDelay: `${Math.min(i * 14, 400)}ms`,
                }} />
              </div>
            );
          })}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: mid, borderTop: '1px dashed var(--border2)' }} />
      </div>
      <div style={{ display: 'flex', gap: 3, marginTop: 6 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: hover === i ? 'var(--text)' : 'var(--muted2)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{d.label}</div>
        ))}
      </div>
    </div>
  );
}

/* ---------- donut ---------- */
export function Donut({ winPct, size = 132 }: { winPct: number; size?: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const win = Math.max(0, Math.min(100, winPct));
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`Win rate ${win.toFixed(1)} percent`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--red)" strokeOpacity=".45" strokeWidth="13" />
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--green)" strokeWidth="13" strokeLinecap="round"
        strokeDasharray={`${(win / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
      <text x="60" y="57" textAnchor="middle" fill="var(--text)" fontSize="19" fontWeight="700">{win.toFixed(0)}%</text>
      <text x="60" y="73" textAnchor="middle" fill="var(--muted)" fontSize="10">Win rate</text>
    </svg>
  );
}

/* ---------- circular progress (win rates) ---------- */
export function RingProgress({ value, size = 64, stroke = 7, showCenter = true, color = 'var(--green)', ariaLabel }:
  { value: number; size?: number; stroke?: number; showCenter?: boolean; color?: string; ariaLabel?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
      aria-label={ariaLabel ?? `${v.toFixed(1)} percent`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel4)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray .6s var(--ease)' }} />
      {showCenter && (
        <text x="50%" y="50%" dy="0.34em" textAnchor="middle" fill="var(--text)"
          fontSize={size >= 60 ? 13.5 : 11} fontWeight="700" style={{ fontFamily: 'var(--mono)' }}>
          {v.toFixed(0)}%
        </text>
      )}
    </svg>
  );
}

/* ---------- profit-factor gauge (donut on a 0–3 scale) ---------- */
export function PFGauge({ pf, size = 96 }: { pf: number | null; size?: number }) {
  const norm = pf === null ? 1 : Math.max(0, Math.min(1, pf / 3));
  const good = pf !== null && pf >= 1;
  const color = good ? 'var(--green)' : 'var(--red)';
  const r = (size - 11) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
      aria-label={pf === null ? 'Profit factor undefined' : `Profit factor ${pf.toFixed(2)}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel4)" strokeWidth={11} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={11} strokeLinecap="round"
        strokeDasharray={`${norm * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray .6s var(--ease)' }} />
      <text x="50%" y="47%" dy="0.3em" textAnchor="middle" fill="var(--text)" fontSize={size >= 90 ? 17 : 14}
        fontWeight="700" style={{ fontFamily: 'var(--mono)' }}>{pf === null ? '∞' : pf.toFixed(2)}</text>
      <text x="50%" y="66%" dy="0.3em" textAnchor="middle" fill="var(--muted)" fontSize={9.5}>PF · /3.0</text>
    </svg>
  );
}

/* ---------- average win vs average loss comparison bar ---------- */
export function WinLossBar({ avgWin, avgLoss, format }: { avgWin: number; avgLoss: number; format: (v: number) => string }) {
  const maxAbs = Math.max(Math.abs(avgWin), Math.abs(avgLoss), 1);
  const ratio = avgLoss !== 0 ? avgWin / Math.abs(avgLoss) : null;
  return (
    <div className="wl-bar">
      <div className="wl-row">
        <span className="tiny muted wl-lab">Avg win</span>
        <span className="wl-track"><i className="wl-win" style={{ width: `${(Math.abs(avgWin) / maxAbs) * 100}%` }} /></span>
        <span className="mono tiny pos wl-val">{format(avgWin)}</span>
      </div>
      <div className="wl-row">
        <span className="tiny muted wl-lab">Avg loss</span>
        <span className="wl-track"><i className="wl-loss" style={{ width: `${(Math.abs(avgLoss) / maxAbs) * 100}%` }} /></span>
        <span className="mono tiny neg wl-val">{format(avgLoss)}</span>
      </div>
      <div className="tiny muted wl-ratio">
        Payoff ratio <b className="mono" style={{ color: 'var(--text)' }}>{ratio !== null && Number.isFinite(ratio) ? `${ratio.toFixed(2)}×` : '—'}</b>
        <span> · wins are {ratio !== null && Number.isFinite(ratio) ? (ratio >= 1 ? 'at least as large as' : 'smaller than') : 'n/a'} losses on average</span>
      </div>
    </div>
  );
}

/* ---------- radar chart (performance score) ---------- */
export interface RadarAxis { label: string; norm: number; display: string }
export function RadarChart({ axes, size = 230 }: { axes: RadarAxis[]; size?: number }) {
  const W = 300, H = 250;
  const cx = W / 2, cy = H / 2 + 4, R = 84;
  const pt = (i: number, radius: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius];
  };
  const ring = (f: number) => axes.map((_, i) => pt(i, R * f).map((n) => n.toFixed(1)).join(',')).join(' ');
  const dataPts = axes.map((ax, i) => pt(i, R * Math.max(0.04, Math.min(1, ax.norm))));
  const dataPoly = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, display: 'block', margin: '0 auto' }}
      role="img" aria-label={`Performance radar: ${axes.map((a) => `${a.label} ${a.display}`).join(', ')}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="var(--border)" strokeWidth="1" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, R);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border2)" strokeWidth="1" />;
      })}
      <polygon points={dataPoly} fill="var(--teal)" fillOpacity="0.18" stroke="var(--teal)"
        strokeWidth="2" strokeLinejoin="round" style={{ transition: 'all .5s var(--ease)' }} />
      {dataPts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill="var(--teal)" />)}
      {axes.map((ax, i) => {
        const [lx, ly] = pt(i, R + 26);
        const anchor = Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
        return (
          <g key={ax.label}>
            <text x={lx} y={ly} textAnchor={anchor} fill="var(--muted)" fontSize="10.5" fontWeight="600">{ax.label}</text>
            <text x={lx} y={ly + 14} textAnchor={anchor} fill="var(--text)" fontSize="11.5" fontWeight="700"
              style={{ fontFamily: 'var(--mono)' }}>{ax.display}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- candlestick chart (replay / backtest) ---------- */
export interface Marker { index: number; type: 'entry-long' | 'entry-short' | 'exit' | 'stop' | 'target'; label?: string }

export function CandleChart({ candles, visibleTo, markers = [], onClickCandle, highlightIndex }:
  { candles: Candle[]; visibleTo: number; markers?: Marker[]; onClickCandle?: (i: number) => void; highlightIndex?: number }) {
  const data = candles.slice(0, Math.max(2, visibleTo));
  const W = 860, H = 340, pad = { l: 54, r: 10, t: 16, b: 30 };
  const hi = Math.max(...data.map((c) => c.high)), lo = Math.min(...data.map((c) => c.low));
  const range = (hi - lo) || 1;
  const y = (v: number) => pad.t + (1 - (v - lo) / range) * (H - pad.t - pad.b);
  const step = (W - pad.l - pad.r) / data.length;
  const bw = Math.max(2, step * 0.62);
  const x = (i: number) => pad.l + i * step + step / 2;
  const tickVals = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + range * f);
  const markerColor: Record<Marker['type'], string> = {
    'entry-long': 'var(--green-bright)', 'entry-short': 'var(--red-bright)', exit: 'var(--amber-solid)', stop: 'var(--red-bright)', target: 'var(--teal)',
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Candlestick chart"
      style={{ cursor: onClickCandle ? 'crosshair' : 'default' }}>
      {tickVals.map((v, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray="3 5" opacity=".5" />
          <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted2)" style={{ fontFamily: 'var(--mono)' }}>{v.toFixed(2)}</text>
        </g>
      ))}
      {data.map((c, i) => {
        const up = c.close >= c.open;
        const col = up ? 'var(--green)' : 'var(--red)';
        const isHl = highlightIndex === i;
        return (
          <g key={i} onClick={() => onClickCandle?.(i)} style={{ cursor: onClickCandle ? 'crosshair' : 'default' }}>
            {onClickCandle && <rect x={pad.l + i * step} y={pad.t} width={step} height={H - pad.t - pad.b} fill="transparent"><title>{`${new Date(c.time).toLocaleString()} · O ${c.open.toFixed(2)} H ${c.high.toFixed(2)} L ${c.low.toFixed(2)} C ${c.close.toFixed(2)}`}</title></rect>}
            <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth={Math.max(1, bw * 0.22)} />
            <rect x={x(i) - bw / 2} y={y(Math.max(c.open, c.close))} width={bw} height={Math.max(1.5, Math.abs(y(c.open) - y(c.close)))}
              fill={isHl ? 'var(--teal)' : col} rx="1" opacity={isHl ? 1 : 0.92} />
          </g>
        );
      })}
      {markers.filter((m) => m.index < data.length).map((m, i) => {
        const c = data[m.index];
        const isExit = m.type === 'exit';
        const priceY = y(isExit ? c.close : c.open);
        const col = markerColor[m.type];
        const dy = m.type.startsWith('entry') ? 16 : -18;
        return (
          <g key={i}>
            <circle cx={x(m.index)} cy={priceY} r="4.5" fill="var(--panel)" stroke={col} strokeWidth="2.2" />
            <text x={x(m.index) + 8} y={priceY + dy + 4} fontSize="10.5" fontWeight="700" fill={col}>{m.label ?? m.type}</text>
          </g>
        );
      })}
      <text x={pad.l} y={H - 8} fontSize="11" fill="var(--muted2)">{new Date(data[0].time).toLocaleDateString()}</text>
      <text x={W - pad.r} y={H - 8} textAnchor="end" fontSize="11" fill="var(--muted2)">{new Date(data[data.length - 1].time).toLocaleString()}</text>
    </svg>
  );
}
