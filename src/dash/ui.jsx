// Shared dashboard widgets.
import { useEffect, useId, useRef } from 'react';

export function PageHead({ eyebrow, title, sub, actions }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <span className="label">{eyebrow}</span>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="row no-print">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, delta, icon, down }) {
  return (
    <div className="kpi">
      {icon && <span className="k-ico">{icon}</span>}
      <span className="k-label">{label}</span>
      <b>{value}</b>
      {delta && <span className={`delta ${down ? 'down' : ''}`}>{delta}</span>}
    </div>
  );
}

export function GradeBadge({ grade }) {
  const map = { EE: 'ee', ME: 'me', AE: 'ae', BE: 'be' };
  const kind = map[grade] ? map[grade] : 'plain';
  return <span className={`badge ${kind}`}>{grade}</span>;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, footer, wide }) {
  const titleId = useId();
  const panelRef = useRef(null);
  const restoreTo = useRef(null);
  // Pages pass a new onClose function on every render. Reading it through a ref
  // keeps the effect below from re-running (which stole focus and closed the
  // phone keyboard after every typed letter).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    restoreTo.current = document.activeElement;
    const panel = panelRef.current;
    const first = panel?.querySelector('[autofocus], input, select, textarea, button');
    if (first) first.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (restoreTo.current?.focus) restoreTo.current.focus();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        style={wide ? { width: 'min(860px, 100%)' } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={panelRef}
      >
        <div className="modal-head">
          <h3 id={titleId}>{title}</h3>
          <button className="close-x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ children = 'Nothing here yet.' }) {
  return <div className="empty">{children}</div>;
}

// A parent or learner account with no linked learner. Show a clear message
// instead of an empty page that stops working.
export function NoLearner() {
  return (
    <div className="page">
      <PageHead
        eyebrow="Nothing linked yet"
        title="No learner is linked to this account"
        sub="Ask the school admin to link your child to this account. Then this page will show their records."
      />
      <div className="panel">
        <Empty>No learner linked yet.</Empty>
      </div>
    </div>
  );
}

export function Avatar({ name, small }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="avatar" style={small ? { width: 30, height: 30, fontSize: '0.64rem' } : undefined}>
      {initials}
    </span>
  );
}

// --- charts (plain SVG, no library) ---

export function BarChart({ data, height = 190, color = '#047857' }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const w = 460;
  const h = height - 36;
  const bw = w / data.length;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="chart" role="img" aria-label="Bar chart">
      {[0.25, 0.5, 0.75, 1].map((t) => (
        <line key={t} x1="0" x2={w} y1={h - h * t + 6} y2={h - h * t + 6} stroke="rgba(15,42,36,0.12)" strokeDasharray="3 4" />
      ))}
      <line x1="0" x2={w} y1={h + 6} y2={h + 6} stroke="#0f2a24" strokeWidth="1.5" />
      {data.map((d, i) => {
        const bh = Math.max(2, (d.value / max) * (h - 16));
        const y = h + 6 - bh;
        const x = i * bw + bw * 0.22;
        return (
          <g key={d.label}>
            <rect x={x} y={y} width={bw * 0.56} height={bh} fill={d.color || color} stroke="#0f2a24" strokeWidth="1.2" />
            <text x={i * bw + bw / 2} y={height - 10} textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono, monospace" fill="#4e6b62">
              {d.label}
            </text>
            <text x={i * bw + bw / 2} y={Math.max(10, y - 5)} textAnchor="middle" fontSize="9" fontWeight="600" fill="#0f2a24">
              {d.display || d.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function TrendLine({ points, labels, max = 100, height = 170 }) {
  const w = 460;
  const padX = 26;
  const top = 22;
  const base = height - 24;
  const usable = base - top;
  const stepX = points.length > 1 ? (w - padX * 2) / (points.length - 1) : 0;
  const coords = points.map((v, i) => [padX + i * stepX, base - (v / max) * usable]);
  const line = coords.map((c) => [c[0].toFixed(1), c[1].toFixed(1)].join(',')).join(' ');
  const area = `${padX},${base} ${line} ${padX + stepX * (points.length - 1)},${base}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="chart" role="img" aria-label="Trend chart">
      <line x1="0" x2={w} y1={base} y2={base} stroke="#0f2a24" strokeWidth="1.5" />
      <polygon points={area} fill="rgba(16,185,129,0.14)" />
      <polyline points={line} fill="none" stroke="#10b981" strokeWidth="2.4" />
      {coords.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="4" fill="#f4fffa" stroke="#0f2a24" strokeWidth="1.6" />
          <text x={x} y={y - 9} textAnchor="middle" fontSize="9" fontWeight="600" fill="#0f2a24">
            {points[i]}
          </text>
          <text x={x} y={height - 7} textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono, monospace" fill="#4e6b62">
            {labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function Donut({ value, label, size = 150, color = '#10b981' }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 140 140">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#d8f3e6" strokeWidth="14" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <div>
          <b style={{ fontFamily: 'var(--serif)', fontSize: '1.7rem', lineHeight: 1 }}>{value}%</b>
          <div style={{ fontFamily: 'var(--mono)', fontSize: '0.55rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            {label}
          </div>
        </div>
      </div>
    </div>
  );
}
