import type { Hold, ReferenceId } from '@/lib/height-reference';

// Object sizes (width, height) in cm, long side upright.
const SIZE: Record<ReferenceId, [number, number]> = { a4: [21, 29.7], naira: [7.8, 15.1], atm: [5.4, 8.6], cd: [12, 12] };

/** A person holding the reference beside their shoulder. Red dots are the points to mark. */
export function HoldGuide({ reference, hold, overlay }: { reference: ReferenceId; hold: Hold; overlay?: boolean }) {
  const [w, h] = SIZE[reference]; // the figure is 1 unit per cm, roughly
  const round = reference === 'cd';
  const tilt = hold === 'diagonal' && !round ? 45 : 0;
  const ends = round ? [[0, -6], [0, 6]] : hold === 'upright' ? [[-w / 2, -h / 2], [-w / 2, h / 2]] : [[-w / 2, -h / 2], [w / 2, h / 2]];
  return (
    <svg
      viewBox="0 0 120 200"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`How to hold it: beside your shoulder, facing the camera${tilt ? ', turned diagonally' : round ? '' : ', long side up and down'}`}
      className={overlay ? 'absolute inset-0 h-full w-full pointer-events-none text-white/75' : 'mx-auto h-56 text-[hsl(var(--ink))]'}
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray={overlay ? '3 2' : undefined} strokeLinejoin="round">
        <circle cx="50" cy="20" r="11" />
        <path d="M38 36 Q50 32 62 36 L63 62 L61 104 H39 L37 62 Z" />
        <path d="M38 38 L28 72 L25 108 M39 104 L40 190 H49 L50 114 L51 190 H60 L61 104" />
        {/* raised forearm */}
        <path d="M62 38 L76 66 L86 46" />
      </g>
      <g transform={`translate(88 ${32}) rotate(${tilt})`}>
        {round ? (
          <circle r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : (
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="none" stroke="currentColor" strokeWidth="1.5" />
        )}
        {ends.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2" fill="#e11d48" />
        ))}
      </g>
    </svg>
  );
}
