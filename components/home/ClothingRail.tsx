/**
 * A tailor's rail: six hanging garments drawn as gold-and-ink line art.
 * Pure SVG, so it needs no image files and stays sharp at any size.
 */
const INK = '#0F1B33';
const GOLD = '#B8893A';

function Hanger() {
  return (
    <g fill="none" stroke={INK} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 -2 V4" />
      <path d="M0 4 L-15 13 H15 Z" />
    </g>
  );
}

/** Each garment is drawn around x=0, hanging from y=13. */
const GARMENTS: { x: number; label: string; body: React.ReactNode }[] = [
  {
    x: 38,
    label: 'Agbada',
    body: (
      <>
        <path d="M-15 13 L-31 26 L-28 66 L-19 60 L-19 90 H19 L19 60 L28 66 L31 26 L15 13 Q0 24 -15 13 Z" />
        <path d="M0 22 V90" strokeOpacity="0.5" />
        <path d="M-9 40 L0 48 L9 40 L0 32 Z" stroke={GOLD} />
      </>
    ),
  },
  {
    x: 104,
    label: 'Gown',
    body: (
      <>
        <path d="M-9 13 L-12 18 L-8 42 L-21 92 Q0 98 21 92 L8 42 L12 18 L9 13 Q0 21 -9 13 Z" />
        <path d="M-8 42 H8" stroke={GOLD} />
        <path d="M-12 18 H12" strokeOpacity="0.45" />
      </>
    ),
  },
  {
    x: 170,
    label: 'Suit',
    body: (
      <>
        <path d="M-15 13 L-20 30 L-18 84 H18 L20 30 L15 13 L6 13 L0 32 L-6 13 Z" />
        <path d="M-6 13 L0 32 L6 13" strokeOpacity="0.55" />
        <circle cx="0" cy="48" r="1.2" fill={GOLD} stroke={GOLD} />
        <circle cx="0" cy="58" r="1.2" fill={GOLD} stroke={GOLD} />
        <path d="M-14 38 h6" stroke={GOLD} />
      </>
    ),
  },
  {
    x: 236,
    label: 'Kaftan',
    body: (
      <>
        <path d="M-14 13 L-26 24 L-21 38 L-14 33 L-14 80 H14 L14 33 L21 38 L26 24 L14 13 Q0 22 -14 13 Z" />
        <path d="M0 21 V80" strokeOpacity="0.5" />
        <path d="M-14 72 H14" stroke={GOLD} />
        <path d="M-4 30 H4 M-4 36 H4" stroke={GOLD} />
      </>
    ),
  },
  {
    x: 302,
    label: 'Jersey',
    body: (
      <>
        <path d="M-14 13 L-27 22 L-22 35 L-14 31 L-14 70 H14 L14 31 L22 35 L27 22 L14 13 Q0 24 -14 13 Z" />
        <path d="M-14 13 Q0 24 14 13" stroke={GOLD} />
        <text x="0" y="56" textAnchor="middle" fontSize="17" fontWeight="700" fill={GOLD} fillOpacity="1" stroke="none" fontFamily="Georgia, serif">
          10
        </text>
      </>
    ),
  },
  {
    x: 362,
    label: 'Kids dress',
    body: (
      <>
        <path d="M-7 13 L-9 18 L-6 34 L-15 70 Q0 75 15 70 L6 34 L9 18 L7 13 Q0 19 -7 13 Z" />
        <path d="M-6 34 H6" stroke={GOLD} />
        <path d="M-3 24 h6" stroke={GOLD} strokeOpacity="0.8" />
      </>
    ),
  },
];

export function ClothingRail() {
  return (
    <svg viewBox="0 0 400 104" role="img" aria-label="Agbada, gown, suit, kaftan, jersey and kids dress hanging on a rail" className="w-full max-w-md mx-auto h-auto">
      {/* The rail */}
      <g stroke={GOLD} strokeWidth="2" strokeLinecap="round">
        <path d="M8 3 H392" />
      </g>
      <circle cx="8" cy="3" r="3" fill={GOLD} />
      <circle cx="392" cy="3" r="3" fill={GOLD} />

      {GARMENTS.map((g) => (
        <g key={g.label} transform={`translate(${g.x} 3)`}>
          <Hanger />
          <g fill={GOLD} fillOpacity="0.12" stroke={INK} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
            {g.body}
          </g>
        </g>
      ))}
    </svg>
  );
}
