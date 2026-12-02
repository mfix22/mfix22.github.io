import { INK } from './palette'

// Placeholder for the caricature (replaced by the real drawing).
// Drawn in a 300 × 700 local box with the feet on y = 690, centred on x = 150,
// then scaled so the full height equals `height` and the feet sit on (x, y).
export function Mike({ x, y, height, peace = false }) {
  const k = height / 700
  return (
    <g transform={`translate(${x - 150 * k},${y - 690 * k}) scale(${k})`} className="mike">
      <ellipse cx="150" cy="690" rx="90" ry="14" fill="rgba(35,29,59,0.25)" />
      <rect x="110" y="420" width="30" height="260" rx="12" fill="#5d7fd1" stroke={INK} strokeWidth="5" />
      <rect x="160" y="420" width="30" height="260" rx="12" fill="#5d7fd1" stroke={INK} strokeWidth="5" />
      <rect x="85" y="240" width="130" height="200" rx="40" fill="#635bff" stroke={INK} strokeWidth="5" />
      <circle cx="150" cy="160" r="85" fill="#ffd9c2" stroke={INK} strokeWidth="5" />
      <path d="M70,130 Q150,20 230,130 Z" fill="#fff" stroke={INK} strokeWidth="5" />
      <rect x="70" y="120" width="160" height="22" rx="10" fill="#e8343a" stroke={INK} strokeWidth="5" />
      {peace && <text x="240" y="230" fontSize="60">✌</text>}
    </g>
  )
}
