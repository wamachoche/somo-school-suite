import { useState } from 'react';

// A framed picture for the public site.
//
// The frame looks for a real photo at /photos/<name>.jpg. Until that file
// exists, it shows an original illustration instead, so the page never shows a
// broken image. Drop a photo with the right name into public/photos and it
// replaces the illustration with no code change. See docs/PHOTOS.md.

const INK = 'var(--ink)';
const PAPER = 'var(--paper-2)';
const WHITE = 'var(--white)';
const CORAL = 'var(--coral)';
const GOLD = 'var(--gold)';
const OLIVE = 'var(--olive)';
const SKY = 'var(--sky)';

const stroke = { stroke: INK, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' };

function Classroom() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="200" fill={PAPER} />
      <rect y="140" width="320" height="60" fill={GOLD} fillOpacity="0.35" />
      <rect x="36" y="22" width="170" height="86" rx="3" fill={OLIVE} {...stroke} />
      <path d="M54 48h84M54 66h120M54 84h62" fill="none" stroke={WHITE} strokeWidth="3" strokeLinecap="round" />
      <circle cx="262" cy="52" r="26" fill={GOLD} {...stroke} />
      <rect x="226" y="86" width="70" height="22" fill={WHITE} {...stroke} />
      {[52, 140, 228].map((x) => (
        <g key={x}>
          <circle cx={x + 20} cy="122" r="11" fill={CORAL} {...stroke} />
          <rect x={x} y="140" width="40" height="26" rx="2" fill={WHITE} {...stroke} />
          <path d={`M${x + 6} 166v20M${x + 34} 166v20`} fill="none" {...stroke} />
        </g>
      ))}
    </svg>
  );
}

function Office() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="200" fill={PAPER} />
      <rect y="150" width="320" height="50" fill={OLIVE} fillOpacity="0.25" />
      <rect x="40" y="28" width="132" height="150" rx="4" fill={WHITE} {...stroke} />
      <rect x="92" y="20" width="28" height="16" rx="3" fill={GOLD} {...stroke} />
      {[62, 94, 126].map((y) => (
        <g key={y}>
          <rect x="58" y={y} width="16" height="16" fill="none" {...stroke} />
          <path d={`M62 ${y + 8}l4 4l8 -9`} fill="none" stroke={CORAL} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d={`M88 ${y + 8}h66`} fill="none" {...stroke} />
        </g>
      ))}
      <rect x="196" y="82" width="92" height="62" rx="4" fill={SKY} fillOpacity="0.9" {...stroke} />
      <rect x="206" y="92" width="72" height="42" fill={WHITE} {...stroke} />
      <path d="M186 150h112" fill="none" {...stroke} />
      <circle cx="242" cy="113" r="9" fill={GOLD} {...stroke} />
    </svg>
  );
}

function Marks() {
  const cols = [0, 1, 2, 3];
  const rows = [0, 1, 2, 3];
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="200" fill={PAPER} />
      <rect x="40" y="26" width="200" height="140" rx="4" fill={WHITE} {...stroke} />
      <rect x="40" y="26" width="200" height="28" rx="4" fill={INK} />
      {rows.map((r) =>
        cols.map((c) => (
          <rect
            key={`${r}-${c}`}
            x={52 + c * 46}
            y={64 + r * 26}
            width="38"
            height="18"
            rx="2"
            fill={r === 1 && c === 2 ? GOLD : r === 2 && c === 1 ? CORAL : 'none'}
            fillOpacity={r === 1 && c === 2 ? 1 : 0.85}
            {...stroke}
          />
        ))
      )}
      <path d="M250 150l48 -88l14 8l-48 88l-20 8z" fill={GOLD} {...stroke} />
      <path d="M264 126l14 8" fill="none" {...stroke} />
    </svg>
  );
}

function Phone() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="200" fill={PAPER} />
      <circle cx="252" cy="52" r="30" fill={GOLD} {...stroke} />
      <rect x="116" y="16" width="88" height="170" rx="14" fill={INK} />
      <rect x="124" y="30" width="72" height="142" rx="6" fill={WHITE} />
      <rect x="132" y="40" width="40" height="8" rx="2" fill={CORAL} />
      {[62, 84, 106, 128].map((y, i) => (
        <g key={y}>
          <rect x="132" y={y} width="56" height="8" rx="2" fill="none" {...stroke} />
          <rect x="132" y={y} width={[44, 36, 50, 28][i]} height="8" rx="2" fill={i === 1 ? CORAL : OLIVE} {...stroke} />
        </g>
      ))}
      <rect x="132" y="148" width="56" height="14" rx="3" fill={SKY} {...stroke} />
    </svg>
  );
}

function Campus() {
  return (
    <svg viewBox="0 0 960 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="960" height="300" fill={PAPER} />
      <circle cx="800" cy="82" r="44" fill={GOLD} {...stroke} />
      <rect y="228" width="960" height="72" fill={OLIVE} fillOpacity="0.3" />
      <path d="M0 228H960" fill="none" {...stroke} />
      <rect x="330" y="112" width="300" height="116" fill={WHITE} {...stroke} />
      <path d="M312 112L480 54L648 112z" fill={CORAL} {...stroke} />
      <rect x="452" y="162" width="56" height="66" fill={SKY} {...stroke} />
      {[360, 400, 540, 580].map((x) => (
        <rect key={x} x={x} y="140" width="26" height="30" fill={PAPER} {...stroke} />
      ))}
      <path d="M480 54V16" fill="none" {...stroke} />
      <path d="M480 16h34v18h-34z" fill={GOLD} {...stroke} />
      {[150, 230, 730, 820].map((x) => (
        <g key={x}>
          <rect x={x - 5} y="186" width="10" height="42" fill={INK} />
          <circle cx={x} cy="168" r="32" fill={OLIVE} {...stroke} />
        </g>
      ))}
    </svg>
  );
}

const SCENES = { classroom: Classroom, office: Office, marks: Marks, phone: Phone, campus: Campus };

// Pass lightbox="group" to let a visitor open the photo full size (once it has loaded).
export default function PhotoFrame({ name, scene, alt, caption, className = '', lightbox }) {
  const [state, setState] = useState('loading');
  const Scene = SCENES[scene] || Classroom;

  return (
    <figure
      className={`photo ${className}`.trim()}
      {...(lightbox && state === 'ready'
        ? {
            'data-lightbox': lightbox,
            'data-cursor': 'view',
            'data-caption': caption || alt,
            tabIndex: 0,
            role: 'button',
            'aria-label': `Open photo: ${caption || alt}`,
          }
        : {})}
    >
      <Scene />
      {state !== 'missing' && (
        <img
          src={`/photos/${name}.jpg`}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={state === 'ready' ? 'on' : ''}
          onLoad={() => setState('ready')}
          onError={() => setState('missing')}
        />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
