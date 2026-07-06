function getResistorBands(value: number): string[] {
  if (value <= 0) return ['#000000', '#000000', '#000000', '#b45309'];
  
  let exponent = Math.floor(Math.log10(value));
  
  let sigFigs = Math.round(value / Math.pow(10, Math.max(0, exponent - 1)));
  if (sigFigs < 10) {
    sigFigs *= 10;
    exponent -= 1;
  }
  const d1 = Math.floor(sigFigs / 10);
  const d2 = sigFigs % 10;
  const mult = Math.max(0, exponent - 1);
  
  const colorCodes = [
    '#000000', // 0: Black
    '#78350f', // 1: Brown
    '#ef4444', // 2: Red
    '#f97316', // 3: Orange
    '#eab308', // 4: Yellow
    '#22c55e', // 5: Green
    '#3b82f6', // 6: Blue
    '#a855f7', // 7: Violet
    '#64748b', // 8: Grey
    '#ffffff'  // 9: White
  ];
  
  const band1 = colorCodes[d1] || '#000000';
  const band2 = colorCodes[d2] || '#000000';
  const band3 = colorCodes[mult] || '#000000';
  const band4 = '#b45309'; // Gold (tolerance)
  
  return [band1, band2, band3, band4];
}

interface ResistorSVGProps {
  value: number;
}
export function ResistorSVG({ value }: ResistorSVGProps) {
  const [b1, b2, b3, b4] = getResistorBands(value);
  
  const displayVal = value >= 1000000
    ? `${(value / 1000000).toFixed(1).replace('.0', '')}M`
    : value >= 1000
      ? `${(value / 1000).toFixed(1).replace('.0', '')}k`
      : `${value}`;

  return (
    <svg width="80" height="20" viewBox="0 0 80 20" className="overflow-visible">
      {/* Lead wire */}
      <line x1="0" y1="10" x2="80" y2="10" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
      {/* Resistor body */}
      <rect x="20" y="3" width="40" height="14" rx="4" fill="#f5e0c3" stroke="#b45309" strokeWidth="1.5" />
      <circle cx="20" cy="10" r="7" fill="#f5e0c3" />
      <circle cx="60" cy="10" r="7" fill="#f5e0c3" />
      
      {/* Dynamic Stripe bands */}
      <rect x="28" y="3" width="3.5" height="14" fill={b1} />
      <rect x="35" y="3" width="3.5" height="14" fill={b2} />
      <rect x="42" y="3" width="3.5" height="14" fill={b3} />
      <rect x="50" y="3" width="3.5" height="14" fill={b4} />

      {/* Numerical tag */}
      <text x="40" y="-3" fontSize="8" fontFamily="monospace" fill="#94a3b8" textAnchor="middle" fontWeight="bold">
        {displayVal}Ω
      </text>
    </svg>
  );
}

interface CapacitorSVGProps {
  value: string;
}
export function CapacitorSVG({ value }: CapacitorSVGProps) {
  return (
    <svg width="40" height="60" viewBox="0 0 40 60" className="overflow-visible">
      {/* Lead wires */}
      <line x1="10" y1="25" x2="10" y2="50" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
      <line x1="30" y1="25" x2="30" y2="50" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      
      {/* Capacitor cylindrical body */}
      <rect x="8" y="3" width="24" height="25" rx="3" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="1.5" />
      
      {/* Negative indicator stripe */}
      <rect x="22" y="3" width="8" height="25" fill="#94a3b8" opacity="0.8" />
      
      {/* Minus signs inside stripe */}
      <line x1="24" y1="9" x2="28" y2="9" stroke="#1e293b" strokeWidth="1.5" />
      <line x1="24" y1="16" x2="28" y2="16" stroke="#1e293b" strokeWidth="1.5" />
      
      {/* Value label text */}
      <text x="20" y="38" fontSize="8" fontFamily="monospace" fill="#ffffff" fontWeight="bold" textAnchor="middle">
        {value}
      </text>
    </svg>
  );
}
