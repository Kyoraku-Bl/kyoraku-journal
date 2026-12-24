import React, { useMemo, useState } from 'react';
import type { Candle } from '../lib/calc';

/* ---------- generic line/area chart with hover ---------- */
export interface LinePoint { label: string; value: number }

export function AreaChart({ points, height = 210, format = (v: number) => String(Math.round(v)), color = '#6156d8' }:
  { points: LinePoint[]; height?: number; format?: (v: number) => string; color?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const { path, area, min, max } = useMemo(() => {
    if (!points.length) return { path: '', area: '', min: 0, max: 1 };
    const vals = points.map((p) => p.value);
    let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
    if (mx - mn < 1) { mx += 1; mn -= 1; }
    const x = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - mn) / (mx - mn)) * (height - pad.t - pad.b);
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    const zeroY = y(0);
    const areaPath = `${line} L${x(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${x(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
    return { path: line, area: areaPath, min: mn, max: mx };
  }, [points, height]);

  if (!points.length) return <div className="empty" style={{ padding: 24 }}><div className="big">No data in this range</div>Widen the date filter or import trades.</div>;

  const x = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const hp = hover !== null ? points[hover] : null;
  const showLabels = points.length <= 40;

  return (
    <div style={{ position: 'relative' }}>
      {hp && (
        <div style={{ position: 'absolute', top: -2, left: Math.min(Math.max((x(hover!) / W) * 100, 6), 78) + '%', background: 'var(--panel3)', border: '1px solid var(--border2)', borderRadius: 8, padding: '6px 10px', fontSize: 12, zIndex: 3, pointerEvents: 'none' }}>
          <b>{hp.label}</b><br /><span className="mono">{format(hp.value)}</span>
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
            <stop offset="0%" stopColor={color} stopOpacity=".35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => {
          const yy = pad.t + f * (height - pad.t - pad.b);
          return <line key={f} x1={pad.l} x2={W - pad.r} y1={yy} y2={yy} stroke="var(--border)" strokeDasharray="3 5" strokeWidth="1" opacity=".55" />;
        })}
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
          <div style={{ position: 'absolute', top: 0, left: `${(hover / data.length) * 100}%`, background: 'var(--panel3)', border: '1px solid var(--border2)', borderRadius: 8, padding: '5px 9px', fontSize: 12, zIndex: 3, pointerEvents: 'none' }}>
            <b>{data[hover].label}</b> · <span className="mono">{format(data[hover].value)}</span>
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
                  background: up ? 'linear-gradient(180deg,#12b76a,#059669)' : 'linear-gradient(180deg,#f04438,#e11d48)',
                  borderRadius: '4px 4px 0 0', opacity: hover === null || hover === i ? 1 : 0.45, transition: 'opacity .15s',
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
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--red)" strokeOpacity=".55" strokeWidth="13" />
      <circle cx="60" cy="60" r={r} fill="none" stroke="#34d399" strokeWidth="13" strokeLinecap="round"
        strokeDasharray={`${(win / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
      <text x="60" y="57" textAnchor="middle" fill="var(--text)" fontSize="19" fontWeight="800">{win.toFixed(0)}%</text>
      <text x="60" y="73" textAnchor="middle" fill="var(--muted)" fontSize="9.5">WIN RATE</text>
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
    'entry-long': '#12b76a', 'entry-short': '#f04438', exit: '#f79009', stop: '#f04438', target: '#6156d8',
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
        const col = up ? '#34d399' : '#fb7185';
        const isHl = highlightIndex === i;
        return (
          <g key={i} onClick={() => onClickCandle?.(i)} style={{ cursor: onClickCandle ? 'crosshair' : 'default' }}>
            {onClickCandle && <rect x={pad.l + i * step} y={pad.t} width={step} height={H - pad.t - pad.b} fill="transparent"><title>{`${new Date(c.time).toLocaleString()} · O ${c.open.toFixed(2)} H ${c.high.toFixed(2)} L ${c.low.toFixed(2)} C ${c.close.toFixed(2)}`}</title></rect>}
            <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth={Math.max(1, bw * 0.22)} />
            <rect x={x(i) - bw / 2} y={y(Math.max(c.open, c.close))} width={bw} height={Math.max(1.5, Math.abs(y(c.open) - y(c.close)))}
              fill={isHl ? '#a3e635' : col} rx="1" opacity={isHl ? 1 : 0.92} />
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
