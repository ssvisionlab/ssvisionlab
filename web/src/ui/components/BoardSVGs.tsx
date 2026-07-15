

export const BOARD_PIN_MAPS: Record<string, { name: string; x: number; y: number }[]> = {
  uno: [
    { name: "D0", x: 85.0, y: 8.0 },
    { name: "D1", x: 82.0, y: 8.0 },
    { name: "D2", x: 79.0, y: 8.0 },
    { name: "D3", x: 76.0, y: 8.0 },
    { name: "D4", x: 73.0, y: 8.0 },
    { name: "D5", x: 70.0, y: 8.0 },
    { name: "D6", x: 67.0, y: 8.0 },
    { name: "D7", x: 64.0, y: 8.0 },
    { name: "D8", x: 59.0, y: 8.0 },
    { name: "D9", x: 56.0, y: 8.0 },
    { name: "D10", x: 53.0, y: 8.0 },
    { name: "D11", x: 50.0, y: 8.0 },
    { name: "D12", x: 47.0, y: 8.0 },
    { name: "D13", x: 44.0, y: 8.0 },
    { name: "GND", x: 41.0, y: 8.0 },
    { name: "AREF", x: 38.0, y: 8.0 },
    { name: "SDA", x: 35.0, y: 8.0 },
    { name: "SCL", x: 32.0, y: 8.0 },
    { name: "IOREF", x: 20.0, y: 92.0 },
    { name: "RST", x: 23.0, y: 92.0 },
    { name: "3V3", x: 26.0, y: 92.0 },
    { name: "5V", x: 29.0, y: 92.0 },
    { name: "GND2", x: 32.0, y: 92.0 },
    { name: "GND3", x: 35.0, y: 92.0 },
    { name: "VIN", x: 38.0, y: 92.0 },
    { name: "A0", x: 43.0, y: 92.0 },
    { name: "A1", x: 46.0, y: 92.0 },
    { name: "A2", x: 49.0, y: 92.0 },
    { name: "A3", x: 52.0, y: 92.0 },
    { name: "A4", x: 55.0, y: 92.0 },
    { name: "A5", x: 58.0, y: 92.0 }
  ],
  stm32: [
    { name: "VBAT", x: 12.0, y: 5.0 },
    { name: "PC13", x: 12.0, y: 9.7 },
    { name: "PC14", x: 12.0, y: 14.4 },
    { name: "PC15", x: 12.0, y: 19.1 },
    { name: "PA0", x: 12.0, y: 23.8 },
    { name: "PA1", x: 12.0, y: 28.5 },
    { name: "PA2", x: 12.0, y: 33.2 },
    { name: "PA3", x: 12.0, y: 37.9 },
    { name: "PA4", x: 12.0, y: 42.6 },
    { name: "PA5", x: 12.0, y: 47.3 },
    { name: "PA6", x: 12.0, y: 52.0 },
    { name: "PA7", x: 12.0, y: 56.7 },
    { name: "PB0", x: 12.0, y: 61.4 },
    { name: "PB1", x: 12.0, y: 66.1 },
    { name: "PB10", x: 12.0, y: 70.8 },
    { name: "PB11", x: 12.0, y: 75.5 },
    { name: "RST", x: 12.0, y: 80.2 },
    { name: "3V3", x: 12.0, y: 84.9 },
    { name: "GND", x: 12.0, y: 89.6 },
    { name: "GND2", x: 12.0, y: 94.3 },
    { name: "5V", x: 88.0, y: 5.0 },
    { name: "GND3", x: 88.0, y: 9.7 },
    { name: "3V3_2", x: 88.0, y: 14.4 },
    { name: "PB12", x: 88.0, y: 19.1 },
    { name: "PB13", x: 88.0, y: 23.8 },
    { name: "PB14", x: 88.0, y: 28.5 },
    { name: "PB15", x: 88.0, y: 33.2 },
    { name: "PA8", x: 88.0, y: 37.9 },
    { name: "PA9", x: 88.0, y: 42.6 },
    { name: "PA10", x: 88.0, y: 47.3 },
    { name: "PA11", x: 88.0, y: 52.0 },
    { name: "PA12", x: 88.0, y: 56.7 },
    { name: "PA15", x: 88.0, y: 61.4 },
    { name: "PB3", x: 88.0, y: 66.1 },
    { name: "PB4", x: 88.0, y: 70.8 },
    { name: "PB5", x: 88.0, y: 75.5 },
    { name: "PB6", x: 88.0, y: 80.2 },
    { name: "PB7", x: 88.0, y: 84.9 },
    { name: "PB8", x: 88.0, y: 89.6 },
    { name: "PB9", x: 88.0, y: 94.3 }
  ],
  nucleo: [
    { name: "5V", x: 90.6, y: 15.0 },
    { name: "GND", x: 90.6, y: 22.0 },
    { name: "PA5", x: 9.3, y: 45.0 },
    { name: "PA2", x: 9.3, y: 30.0 },
    { name: "PA3", x: 9.3, y: 35.0 },
    { name: "PA6", x: 9.3, y: 50.0 },
    { name: "PA7", x: 9.3, y: 55.0 },
    { name: "PB6", x: 90.6, y: 65.0 },
    { name: "GND2", x: 9.3, y: 85.0 }
  ],
  esp32: [
    { name: "3V3", x: 10.8, y: 4.76 },
    { name: "EN", x: 10.8, y: 9.52 },
    { name: "VP", x: 10.8, y: 14.28 },
    { name: "VN", x: 10.8, y: 19.04 },
    { name: "GPIO34", x: 10.8, y: 23.8 },
    { name: "GPIO35", x: 10.8, y: 28.56 },
    { name: "GPIO32", x: 10.8, y: 33.33 },
    { name: "GPIO33", x: 10.8, y: 38.1 },
    { name: "GPIO25", x: 10.8, y: 42.86 },
    { name: "GPIO26", x: 10.8, y: 47.62 },
    { name: "GPIO27", x: 10.8, y: 52.38 },
    { name: "GPIO14", x: 10.8, y: 57.14 },
    { name: "GPIO12", x: 10.8, y: 61.9 },
    { name: "GND", x: 10.8, y: 66.67 },
    { name: "GPIO13", x: 10.8, y: 71.43 },
    { name: "GPIO9", x: 10.8, y: 76.19 },
    { name: "GPIO10", x: 10.8, y: 80.95 },
    { name: "GPIO11", x: 10.8, y: 85.71 },
    { name: "5V", x: 10.8, y: 90.48 },
    { name: "GND2", x: 89.2, y: 4.76 },
    { name: "GPIO23", x: 89.2, y: 9.52 },
    { name: "GPIO22", x: 89.2, y: 14.28 },
    { name: "TXD0", x: 89.2, y: 19.04 },
    { name: "RXD0", x: 89.2, y: 23.8 },
    { name: "GPIO21", x: 89.2, y: 28.56 },
    { name: "GPIO19", x: 89.2, y: 33.33 },
    { name: "GPIO18", x: 89.2, y: 38.1 },
    { name: "GPIO5", x: 89.2, y: 42.86 },
    { name: "GPIO17", x: 89.2, y: 47.62 },
    { name: "GPIO16", x: 89.2, y: 52.38 },
    { name: "GPIO4", x: 89.2, y: 57.14 },
    { name: "GPIO0", x: 89.2, y: 61.9 },
    { name: "GPIO2", x: 89.2, y: 66.67 },
    { name: "GPIO15", x: 89.2, y: 71.43 },
    { name: "GPIO8", x: 89.2, y: 76.19 },
    { name: "GPIO7", x: 89.2, y: 80.95 },
    { name: "GPIO6", x: 89.2, y: 85.71 },
    { name: "GND3", x: 89.2, y: 90.48 }
  ],
  basys3: [
    { name: "SW15", x: 8.0, y: 92.0 },
    { name: "SW14", x: 14.0, y: 92.0 },
    { name: "SW13", x: 20.0, y: 92.0 },
    { name: "SW12", x: 26.0, y: 92.0 },
    { name: "SW11", x: 32.0, y: 92.0 },
    { name: "SW10", x: 38.0, y: 92.0 },
    { name: "SW9", x: 44.0, y: 92.0 },
    { name: "SW8", x: 50.0, y: 92.0 },
    { name: "SW7", x: 56.0, y: 92.0 },
    { name: "SW6", x: 62.0, y: 92.0 },
    { name: "SW5", x: 68.0, y: 92.0 },
    { name: "SW4", x: 74.0, y: 92.0 },
    { name: "SW3", x: 80.0, y: 92.0 },
    { name: "SW2", x: 86.0, y: 92.0 },
    { name: "SW1", x: 92.0, y: 92.0 },
    { name: "SW0", x: 98.0, y: 92.0 },
    { name: "LD15", x: 8.0, y: 78.0 },
    { name: "LD14", x: 14.0, y: 78.0 },
    { name: "LD13", x: 20.0, y: 78.0 },
    { name: "LD12", x: 26.0, y: 78.0 },
    { name: "LD11", x: 32.0, y: 78.0 },
    { name: "LD10", x: 38.0, y: 78.0 },
    { name: "LD9", x: 44.0, y: 78.0 },
    { name: "LD8", x: 50.0, y: 78.0 },
    { name: "LD7", x: 56.0, y: 78.0 },
    { name: "LD6", x: 62.0, y: 78.0 },
    { name: "LD5", x: 68.0, y: 78.0 },
    { name: "LD4", x: 74.0, y: 78.0 },
    { name: "LD3", x: 80.0, y: 78.0 },
    { name: "LD2", x: 86.0, y: 78.0 },
    { name: "LD1", x: 92.0, y: 78.0 },
    { name: "LD0", x: 98.0, y: 78.0 },
    { name: "GND", x: 50.0, y: 5.0 }
  ]
};

export function UNO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['uno'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none digital-twin-board">
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="2.5" />
      <rect x="90" y="130" width="140" height="40" rx="2" fill="#0f172a" stroke="#1e293b" strokeWidth="1" />
      <text x="160" y="154" fontSize="8" fontFamily="monospace" fill="#64748b" fontWeight="bold" textAnchor="middle">ATMEGA328P</text>
      <rect x="35" y="120" width="12" height="30" rx="2" fill="#94a3b8" />
      <rect x="15" y="25" width="40" height="30" rx="2" fill="#f1f5f9" stroke="#cbd5e1" />
      <text x="35" y="43" fontSize="6" fontFamily="monospace" fill="#475569" textAnchor="middle">USB</text>
      {pins.map(p => {
        const isTop = p.y < 50;
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        const textY = isTop ? rawY + 14 : rawY - 14;
        const angle = isTop ? 90 : -90;
        return (
          <g key={p.name} className="twin-pin-group">
            <rect 
              id={`${compId}-led-${p.name}`}
              className="twin-led"
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill="#0f172a" 
              stroke="#334155" 
              strokeWidth="1" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#1e293b" />
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 6} y={rawY - 6} width="12" height="12" fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label"
              x={rawX}
              y={textY}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill="#e2e8f0"
              textAnchor="start"
              transform={`rotate(${angle}, ${rawX}, ${textY})`}
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function STM32_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['stm32'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none digital-twin-board">
      <rect x="0" y="0" width={width} height={height} rx="4" fill="#0284c7" stroke="#0369a1" strokeWidth="2" />
      <rect x="35" y="160" width="70" height="70" rx="3" fill="#1e293b" stroke="#334155" strokeWidth="1" />
      <text x="70" y="196" fontSize="8" fontFamily="sans-serif" fill="#93c5fd" fontWeight="bold" textAnchor="middle">STM32F103</text>
      <rect x="45" y="0" width="50" height="25" fill="#e2e8f0" stroke="#cbd5e1" />
      <text x="70" y="15" fontSize="7" fontFamily="sans-serif" fill="#475569" textAnchor="middle">USB</text>
      <rect x="30" y="45" width="16" height="22" fill="#eab308" />
      <rect x="52" y="45" width="16" height="22" fill="#eab308" />
      <text x="49" y="40" fontSize="5" fontFamily="monospace" fill="#e2e8f0" textAnchor="middle">BOOT</text>
      {pins.map(p => {
        const isLeft = p.x < 50;
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name} className="twin-pin-group">
            <rect 
              id={`${compId}-led-${p.name}`}
              className="twin-led"
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill="#1e293b" 
              stroke="#475569" 
              strokeWidth="0.8" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 6} y={rawY - 6} width="12" height="12" fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label"
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill="#f8fafc"
              textAnchor={isLeft ? 'start' : 'end'}
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function ESP32_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['esp32'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none digital-twin-board">
      <rect x="0" y="0" width={width} height={height} rx="4" fill="#18181b" stroke="#27272a" strokeWidth="2" />
      <rect x="25" y="30" width="90" height="100" rx="2" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1" />
      <rect x="25" y="30" width="90" height="20" fill="#09090b" />
      <text x="70" y="85" fontSize="8" fontFamily="sans-serif" fill="#1e293b" fontWeight="bold" textAnchor="middle">ESP-WROOM-32</text>
      <text x="70" y="98" fontSize="7" fontFamily="sans-serif" fill="#475569" textAnchor="middle">Wi-Fi + BT</text>
      <rect x="55" y="180" width="30" height="30" rx="1" fill="#27272a" />
      <text x="70" y="198" fontSize="6" fontFamily="sans-serif" fill="#a1a1aa" textAnchor="middle">CP2102</text>
      {pins.map(p => {
        const isLeft = p.x < 50;
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name} className="twin-pin-group">
            <rect 
              id={`${compId}-led-${p.name}`}
              className="twin-led"
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill="#27272a" 
              stroke="#4b5563" 
              strokeWidth="0.8" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 6} y={rawY - 6} width="12" height="12" fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label"
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill="#e4e4e7"
              textAnchor={isLeft ? 'start' : 'end'}
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function NUCLEO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['nucleo'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none digital-twin-board">
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2.5" />
      <rect x="100" y="140" width="80" height="80" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
      <text x="140" y="180" fontSize="9" fontFamily="sans-serif" fill="#38bdf8" fontWeight="bold" textAnchor="middle">STM32F401</text>
      <circle cx="40" cy="30" r="10" fill="#3b82f6" />
      <circle cx="240" cy="30" r="10" fill="#64748b" />
      <text x="40" y="33" fontSize="8" fill="#fff" fontWeight="bold" textAnchor="middle">B1</text>
      <text x="240" y="33" fontSize="8" fill="#fff" fontWeight="bold" textAnchor="middle">RST</text>
      {pins.map(p => {
        const isLeft = p.x < 50;
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name} className="twin-pin-group">
            <rect 
              id={`${compId}-led-${p.name}`}
              className="twin-led"
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill="#1e293b" 
              stroke="#475569" 
              strokeWidth="1" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 6} y={rawY - 6} width="12" height="12" fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label"
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill="#334155"
              textAnchor={isLeft ? 'start' : 'end'}
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const renderDigit = (compId: string, digitIdx: number, x: number, y: number) => {
  const segments = [
    { name: 'a', x: 2, y: 0, w: 10, h: 2 },
    { name: 'b', x: 12, y: 2, w: 2, h: 8 },
    { name: 'c', x: 12, y: 12, w: 2, h: 8 },
    { name: 'd', x: 2, y: 20, w: 10, h: 2 },
    { name: 'e', x: 0, y: 12, w: 2, h: 8 },
    { name: 'f', x: 0, y: 2, w: 2, h: 8 },
    { name: 'g', x: 2, y: 10, w: 10, h: 2 },
  ];
  return (
    <g key={digitIdx} id={`${compId}-7seg-digit-${digitIdx}`}>
      {segments.map(s => (
        <rect
          key={s.name}
          id={`${compId}-7seg-${digitIdx}-${s.name}`}
          className="twin-7seg-segment transition-colors duration-75"
          x={x + s.x}
          y={y + s.y}
          width={s.w}
          height={s.h}
          fill="#1c1917"
          rx="0.5"
        />
      ))}
      <circle
        id={`${compId}-7seg-${digitIdx}-dp`}
        className="twin-7seg-segment transition-colors duration-75"
        cx={x + 16}
        cy={y + 21}
        r="1.2"
        fill="#1c1917"
      />
    </g>
  );
};

export function BASYS3_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['basys3'] || [];
  const baseW = 800;
  const baseH = 600;
  
  return (
    <svg width={width} height={height} viewBox="0 0 800 600" className="overflow-visible select-none digital-twin-board shadow-2xl rounded-xl">
      <defs>
        {/* Glow effect for active segments, LEDs, and buttons */}
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
          <feMerge>
            <feMergeNode in="coloredBlur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        
        {/* Realistic drop shadow for board components */}
        <filter id="drop-shadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="1" dy="2" stdDeviation="1.5" floodColor="#000000" floodOpacity="0.6"/>
        </filter>

        <filter id="btn-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1" floodColor="#000" floodOpacity="0.5"/>
        </filter>

        {/* Multi-layered PCB Soldermask Gradient (Digilent Cobalt Blue) */}
        <linearGradient id="basys3-pcb-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0d3b66" />
          <stop offset="35%" stopColor="#0b2c4e" />
          <stop offset="70%" stopColor="#071b30" />
          <stop offset="100%" stopColor="#040d18" />
        </linearGradient>

        {/* Silver/Metallic linear gradient for chassis and solder tabs */}
        <linearGradient id="silver-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="30%" stopColor="#cbd5e1" />
          <stop offset="70%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>

        <linearGradient id="silver-horizontal" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="50%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>

        {/* Gold plating gradient for contact fingers and test points */}
        <linearGradient id="gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>

        {/* Dark metallic gradient for component housings */}
        <linearGradient id="metallic-dark" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#3f3f46" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>

        {/* Artix-7 chip packaging texture */}
        <linearGradient id="chip-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2c2d30" />
          <stop offset="50%" stopColor="#1c1d1f" />
          <stop offset="100%" stopColor="#090a0c" />
        </linearGradient>

        <linearGradient id="metal-spreader" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.8" />
          <stop offset="50%" stopColor="#94a3b8" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#475569" stopOpacity="0.8" />
        </linearGradient>

        {/* 7-Segment bezel finish */}
        <linearGradient id="display-bezel" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#27272a" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>

        {/* Sliding switch handle plastic/metal finish */}
        <linearGradient id="knob-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="35%" stopColor="#cbd5e1" />
          <stop offset="70%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>

        {/* Copper ground mesh texture */}
        <pattern id="copper-mesh" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M 8 0 L 0 8 M 0 0 L 8 8" stroke="#1d4ed8" strokeWidth="0.5" opacity="0.1" />
        </pattern>

        {/* Clip-path for rounding the board front image */}
        <clipPath id="board-clip-800">
          <rect x="0" y="0" width="800" height="600" rx="14" />
        </clipPath>
      </defs>
      
      {/* 1. PCB Board Base (Pure High-Fidelity Vector Substrate) */}
      <g clipPath="url(#board-clip-800)">
        {/* Deep, rich multi-layered blue substrate */}
        <rect x="0" y="0" width="800" height="600" fill="url(#basys3-pcb-grad)" />
        {/* Subtle copper mesh ground plane texture */}
        <rect x="0" y="0" width="800" height="600" fill="url(#copper-mesh)" />
        
        {/* Internal copper tracks & trace layout lines (representing realistic complex high-density routing) */}
        <g stroke="#2563eb" strokeWidth="1.2" fill="none" opacity="0.25">
          {/* Main bus routes from FPGA chip (390, 230) to top PMODs */}
          <path d="M 330 200 L 200 200 L 200 80 L 195 24" />
          <path d="M 330 210 L 220 210 L 220 80 L 265 24" strokeWidth="0.8" />
          <path d="M 330 220 L 240 220 L 240 80 L 335 24" strokeWidth="0.8" />
          <path d="M 450 200 L 480 200 L 480 80 L 405 24" />
          
          {/* Traces from center chip to display panel on the right */}
          <path d="M 450 220 L 470 220 L 490 190 L 530 190" />
          <path d="M 450 230 L 470 230 L 490 210 L 530 210" />
          <path d="M 450 240 L 470 240 L 510 240 L 530 225" />
          
          {/* Symmetrical trace layout lines for Slide Switches SW0-15 and LEDs LD0-15 */}
          <path d="M 100 290 L 100 450 L 64 450 L 64 540" />
          <path d="M 150 290 L 150 440 L 112 440 L 112 540" strokeWidth="0.8" />
          <path d="M 200 290 L 200 450 L 160 450 L 160 540" />
          <path d="M 250 290 L 250 440 L 208 440 L 208 540" strokeWidth="0.8" />
          <path d="M 300 290 L 300 450 L 256 450 L 256 540" />
          <path d="M 350 290 L 350 440 L 304 440 L 304 540" strokeWidth="0.8" />
          <path d="M 400 290 L 400 450 L 352 450 L 352 540" />
          <path d="M 450 290 L 450 440 L 400 440 L 400 540" strokeWidth="0.8" />
          <path d="M 500 290 L 500 450 L 448 450 L 448 540" />
          <path d="M 550 290 L 550 440 L 496 440 L 496 540" strokeWidth="0.8" />
          <path d="M 600 290 L 600 450 L 544 450 L 544 540" />
          <path d="M 650 290 L 650 440 L 592 440 L 592 540" strokeWidth="0.8" />
          <path d="M 700 290 L 700 450 L 640 450 L 640 540" />
          <path d="M 750 290 L 750 440 L 688 440 L 688 540" strokeWidth="0.8" />
          <path d="M 770 290 L 770 450 L 736 450 L 736 540" />
          <path d="M 780 290 L 780 440 L 784 440 L 784 540" strokeWidth="0.8" />

          {/* Solder plane copper pour boundaries (polygons for realistic zones) */}
          <polygon points="15,40 120,40 140,80 15,80" fill="none" stroke="#2563eb" strokeWidth="0.5" />
          <polygon points="680,100 780,100 780,180 680,180" fill="none" stroke="#2563eb" strokeWidth="0.5" />
        </g>
        
        {/* Concentric stitching vias scattered around ground plane */}
        <g fill="#10b981" stroke="#f1f5f9" strokeWidth="0.5" opacity="0.4">
          <circle cx="50" cy="50" r="1.5" />
          <circle cx="60" cy="50" r="1.5" />
          <circle cx="70" cy="50" r="1.5" />
          <circle cx="50" cy="65" r="1.5" />
          <circle cx="740" cy="80" r="1.5" />
          <circle cx="750" cy="80" r="1.5" />
          <circle cx="740" cy="95" r="1.5" />
          <circle cx="750" cy="95" r="1.5" />
          <circle cx="150" cy="350" r="1.5" />
          <circle cx="650" cy="350" r="1.5" />
        </g>

        {/* Elegant white and gold dual silkscreen border framing */}
        <rect x="8" y="8" width="784" height="584" rx="12" fill="none" stroke="url(#gold-grad)" strokeWidth="1.5" opacity="0.55" />
        <rect x="12" y="12" width="776" height="576" rx="10" fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.25" />
      </g>
      
      {/* 2. Corners and Mounting Holes */}
      {[
        { cx: 16, cy: 16 },
        { cx: 784, cy: 16 },
        { cx: 16, cy: 584 },
        { cx: 784, cy: 584 }
      ].map((hole, idx) => (
        <g key={idx} filter="url(#drop-shadow)">
          {/* Gold solder ring */}
          <circle cx={hole.cx} cy={hole.cy} r="11" fill="none" stroke="url(#gold-grad)" strokeWidth="2.5" />
          {/* Silver inner washer */}
          <circle cx={hole.cx} cy={hole.cy} r="8.5" fill="none" stroke="url(#silver-grad)" strokeWidth="1.5" />
          {/* Actual hole recess */}
          <circle cx={hole.cx} cy={hole.cy} r="5.5" fill="#09090b" stroke="#18181b" strokeWidth="1" />
        </g>
      ))}

      {/* 3. Hardware Connectors (PMOD Headers JA, JB, JC, JD & USB, Power switch) */}
      <g filter="url(#drop-shadow)">
        {/* JA PMOD - Top-Left edge */}
        <g transform="translate(140, 14)">
          <rect x="-2" y="-14" width="44" height="14" fill="url(#metallic-dark)" rx="1.5" />
          <rect x="0" y="-12" width="40" height="10" fill="#09090b" rx="1" />
          {/* Metal pins inside PMOD */}
          {Array.from({ length: 6 }).map((_, i) => (
            <g key={i}>
              <rect x={3 + i * 6.5} y="-10" width="1.8" height="1.8" fill="url(#gold-grad)" />
              <rect x={3 + i * 6.5} y="-6" width="1.8" height="1.8" fill="url(#gold-grad)" />
            </g>
          ))}
          {/* Silkscreen Labels */}
          <text x="20" y="16" fontSize="7.5" fontFamily="monospace" fill="#ffffff" fontWeight="bold" textAnchor="middle" opacity="0.8">JA</text>
          <rect x="-2" y="1" width="44" height="1" fill="#ffffff" opacity="0.3" />
        </g>
        
        {/* JB PMOD - Top-Center-Left edge */}
        <g transform="translate(320, 14)">
          <rect x="-2" y="-14" width="44" height="14" fill="url(#metallic-dark)" rx="1.5" />
          <rect x="0" y="-12" width="40" height="10" fill="#09090b" rx="1" />
          {Array.from({ length: 6 }).map((_, i) => (
            <g key={i}>
              <rect x={3 + i * 6.5} y="-10" width="1.8" height="1.8" fill="url(#gold-grad)" />
              <rect x={3 + i * 6.5} y="-6" width="1.8" height="1.8" fill="url(#gold-grad)" />
            </g>
          ))}
          <text x="20" y="16" fontSize="7.5" fontFamily="monospace" fill="#ffffff" fontWeight="bold" textAnchor="middle" opacity="0.8">JB</text>
          <rect x="-2" y="1" width="44" height="1" fill="#ffffff" opacity="0.3" />
        </g>

        {/* JC PMOD - Top-Center-Right edge */}
        <g transform="translate(500, 14)">
          <rect x="-2" y="-14" width="44" height="14" fill="url(#metallic-dark)" rx="1.5" />
          <rect x="0" y="-12" width="40" height="10" fill="#09090b" rx="1" />
          {Array.from({ length: 6 }).map((_, i) => (
            <g key={i}>
              <rect x={3 + i * 6.5} y="-10" width="1.8" height="1.8" fill="url(#gold-grad)" />
              <rect x={3 + i * 6.5} y="-6" width="1.8" height="1.8" fill="url(#gold-grad)" />
            </g>
          ))}
          <text x="20" y="16" fontSize="7.5" fontFamily="monospace" fill="#ffffff" fontWeight="bold" textAnchor="middle" opacity="0.8">JC</text>
          <rect x="-2" y="1" width="44" height="1" fill="#ffffff" opacity="0.3" />
        </g>

        {/* JD PMOD - Right Side Edge (pointing outward) */}
        <g transform="translate(786, 280) rotate(90)">
          <rect x="-2" y="-14" width="44" height="14" fill="url(#metallic-dark)" rx="1.5" />
          <rect x="0" y="-12" width="40" height="10" fill="#09090b" rx="1" />
          {Array.from({ length: 6 }).map((_, i) => (
            <g key={i}>
              <rect x={3 + i * 6.5} y="-10" width="1.8" height="1.8" fill="url(#gold-grad)" />
              <rect x={3 + i * 6.5} y="-6" width="1.8" height="1.8" fill="url(#gold-grad)" />
            </g>
          ))}
          <text x="20" y="16" fontSize="7.5" fontFamily="monospace" fill="#ffffff" fontWeight="bold" textAnchor="middle" opacity="0.8">JD</text>
          <rect x="-2" y="1" width="44" height="1" fill="#ffffff" opacity="0.3" />
        </g>

        {/* Realistic Micro USB Port connector - Top-Left edge */}
        <g transform="translate(25, 14)">
          <rect x="-6" y="-16" width="18" height="16" rx="2" fill="url(#silver-grad)" stroke="#1e293b" strokeWidth="1" />
          <rect x="-4" y="-14" width="14" height="6" fill="#0f172a" rx="1" />
          {/* Golden contact pads */}
          <line x1="-2" y1="-11" x2="6" y2="-11" stroke="url(#gold-grad)" strokeWidth="1.2" />
          <text x="6" y="14" fontSize="7" fontFamily="sans-serif" fill="#94a3b8" fontWeight="black" textAnchor="middle">USB</text>
        </g>

        {/* Power Switch on the Left edge */}
        <g transform="translate(14, 250)">
          <rect x="-6" y="-10" width="12" height="20" fill="url(#silver-grad)" stroke="#111" strokeWidth="0.5" rx="1.5" />
          <rect x="-3" y="-8.5" width="6" height="17" fill="#09090b" rx="0.5" />
          <rect x="-4.5" y="0" width="9" height="6" fill="url(#knob-grad)" rx="1" stroke="#1f2937" strokeWidth="0.5" />
          <text x="14" y="5" fontSize="7" fontFamily="sans-serif" fill="#ffffff" fontWeight="black" opacity="0.6">POWER</text>
        </g>
      </g>

      {/* 4. Digilent Branding Logo / Artwork in clean vector silkscreen */}
      <g transform="translate(340, 85)" filter="url(#drop-shadow)">
        <text x="100" y="18" fontSize="15" fontFamily="sans-serif" fill="#ffffff" fontWeight="900" letterSpacing="1" textAnchor="middle">▲ DIGILENT</text>
        <text x="100" y="28" fontSize="6" fontFamily="sans-serif" fill="#94a3b8" textAnchor="middle" opacity="0.6">www.digilentinc.com</text>
        <text x="100" y="60" fontSize="23" fontFamily="sans-serif" fill="#ffffff" fontWeight="900" letterSpacing="2.5" textAnchor="middle">BASYS 3</text>
        <rect x="10" y="38" width="180" height="1" fill="#ffffff" opacity="0.2" />
      </g>

      {/* 5. Central Artix-7 FPGA Silicon Chip */}
      <g transform="translate(380, 190)" filter="url(#drop-shadow)">
        {/* Main chip body package */}
        <rect x="0" y="0" width="120" height="120" rx="6" fill="url(#chip-grad)" stroke="#4b5563" strokeWidth="1.5" />
        {/* Inner thermal silicon die / heat spreader */}
        <rect x="25" y="25" width="70" height="70" rx="4" fill="url(#metal-spreader)" stroke="url(#silver-grad)" strokeWidth="1" opacity="0.9" />
        <rect x="27" y="27" width="66" height="66" rx="3" fill="none" stroke="url(#gold-grad)" strokeWidth="0.5" opacity="0.4" />
        
        {/* Silk screen text markings on Chip */}
        <text x="60" y="48" fontSize="12" fontFamily="sans-serif" fill="#e2e8f0" fontWeight="bold" textAnchor="middle" letterSpacing="0.5">XILINX®</text>
        <text x="60" y="62" fontSize="9" fontFamily="sans-serif" fill="#94a3b8" fontWeight="bold" textAnchor="middle">ARTIX®-7</text>
        <text x="60" y="74" fontSize="7" fontFamily="monospace" fill="#64748b" textAnchor="middle">XC7A35T™-FTG256</text>
        
        {/* Pin 1 identification dot */}
        <circle cx="10" cy="10" r="2.5" fill="url(#silver-grad)" stroke="#111" strokeWidth="0.5" />
      </g>

      {/* 6. 7-Segment Display Panel Module - Left-Center placement */}
      <g transform="translate(130, 200)" filter="url(#drop-shadow)">
        {/* Rounded red acrylic filter display bezel */}
        <rect x="0" y="0" width="100" height="40" rx="4" fill="url(#display-bezel)" stroke="#3f3f46" strokeWidth="1.2" />
        <rect x="2" y="2" width="96" height="36" rx="2" fill="#0d0202" stroke="#1c1917" strokeWidth="0.5" />
        <text x="50" y="-7" fontSize="7" fontFamily="sans-serif" fill="#cbd5e1" fontWeight="extrabold" textAnchor="middle" letterSpacing="0.5">7-SEGMENT DISPLAY</text>
        
        {/* Render 4 Digits skewed slightly (-6deg) like physical displays */}
        <g transform="skewX(-6)">
          {renderDigit(compId, 0, 8, 8)}
          {renderDigit(compId, 1, 30, 8)}
          {renderDigit(compId, 2, 52, 8)}
          {renderDigit(compId, 3, 74, 8)}
        </g>
      </g>

      {/* 7. Tactical Push Buttons (BTNC, BTNU, BTND, BTNL, BTNR) - Bottom-Right layout above switches SW0-3 */}
      <g transform="translate(580, 240)">
        <text x="50" y="-8" fontSize="7" fontFamily="sans-serif" fill="#cbd5e1" fontWeight="extrabold" textAnchor="middle" letterSpacing="0.5">TACTILE BUTTONS</text>
        
        {/* Up Button (BTNU) */}
        <g id={`${compId}-btn-BTNU`} className="twin-button cursor-pointer pointer-events-auto" filter="url(#btn-shadow)">
          {/* Metal casing */}
          <rect x="41" y="9" width="18" height="18" fill="url(#silver-grad)" stroke="#334155" strokeWidth="0.8" rx="1.5" />
          {/* Corner solder contacts */}
          <rect x="39" y="11" width="2" height="4" fill="url(#silver-grad)" />
          <rect x="59" y="11" width="2" height="4" fill="url(#silver-grad)" />
          {/* Inner ring */}
          <circle cx="50" cy="18" r="6.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
          {/* Plunger (Button handle) */}
          <circle id={`${compId}-btn-handle-BTNU`} cx="50" cy="18" r="4.5" fill="#71717a" className="transition-all duration-75" />
          {/* Interactive hitbox */}
          <rect id={`${compId}-pin-BTNU`} className="twin-hitbox" x="41" y="9" width="18" height="18" fill="transparent" />
        </g>
        <text x="50" y="6" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" fontWeight="bold" textAnchor="middle">BTNU</text>

        {/* Left Button (BTNL) */}
        <g id={`${compId}-btn-BTNL`} className="twin-button cursor-pointer pointer-events-auto" filter="url(#btn-shadow)">
          <rect x="17" y="29" width="18" height="18" fill="url(#silver-grad)" stroke="#334155" strokeWidth="0.8" rx="1.5" />
          <rect x="15" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <rect x="35" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <circle cx="26" cy="38" r="6.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
          <circle id={`${compId}-btn-handle-BTNL`} cx="26" cy="38" r="4.5" fill="#71717a" className="transition-all duration-75" />
          <rect id={`${compId}-pin-BTNL`} className="twin-hitbox" x="17" y="29" width="18" height="18" fill="transparent" />
        </g>
        <text x="26" y="26" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" fontWeight="bold" textAnchor="middle">BTNL</text>

        {/* Center Button (BTNC) */}
        <g id={`${compId}-btn-BTNC`} className="twin-button cursor-pointer pointer-events-auto" filter="url(#btn-shadow)">
          <rect x="41" y="29" width="18" height="18" fill="url(#silver-grad)" stroke="#334155" strokeWidth="0.8" rx="1.5" />
          <rect x="39" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <rect x="59" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <circle cx="50" cy="38" r="6.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
          <circle id={`${compId}-btn-handle-BTNC`} cx="50" cy="38" r="4.5" fill="#71717a" className="transition-all duration-75" />
          <rect id={`${compId}-pin-BTNC`} className="twin-hitbox" x="41" y="29" width="18" height="18" fill="transparent" />
        </g>
        <text x="50" y="49.5" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" fontWeight="bold" textAnchor="middle">BTNC</text>

        {/* Right Button (BTNR) */}
        <g id={`${compId}-btn-BTNR`} className="twin-button cursor-pointer pointer-events-auto" filter="url(#btn-shadow)">
          <rect x="65" y="29" width="18" height="18" fill="url(#silver-grad)" stroke="#334155" strokeWidth="0.8" rx="1.5" />
          <rect x="63" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <rect x="83" y="31" width="2" height="4" fill="url(#silver-grad)" />
          <circle cx="74" cy="38" r="6.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
          <circle id={`${compId}-btn-handle-BTNR`} cx="74" cy="38" r="4.5" fill="#71717a" className="transition-all duration-75" />
          <rect id={`${compId}-pin-BTNR`} className="twin-hitbox" x="65" y="29" width="18" height="18" fill="transparent" />
        </g>
        <text x="74" y="26" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" fontWeight="bold" textAnchor="middle">BTNR</text>

        {/* Down Button (BTND) */}
        <g id={`${compId}-btn-BTND`} className="twin-button cursor-pointer pointer-events-auto" filter="url(#btn-shadow)">
          <rect x="41" y="49" width="18" height="18" fill="url(#silver-grad)" stroke="#334155" strokeWidth="0.8" rx="1.5" />
          <rect x="39" y="51" width="2" height="4" fill="url(#silver-grad)" />
          <rect x="59" y="51" width="2" height="4" fill="url(#silver-grad)" />
          <circle cx="50" cy="58" r="6.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
          <circle id={`${compId}-btn-handle-BTND`} cx="50" cy="58" r="4.5" fill="#71717a" className="transition-all duration-75" />
          <rect id={`${compId}-pin-BTND`} className="twin-hitbox" x="41" y="49" width="18" height="18" fill="transparent" />
        </g>
        <text x="50" y="70" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" fontWeight="bold" textAnchor="middle">BTND</text>
      </g>

      {/* 8. Extra SMD ICs and details on board for realistic richness */}
      <g filter="url(#drop-shadow)">
        {/* FTDI Chip */}
        <g transform="translate(130, 95)">
          <rect x="0" y="0" width="35" height="35" rx="2" fill="#1e293b" stroke="#334155" />
          <text x="17.5" y="16" fontSize="5.5" fontFamily="sans-serif" fill="#94a3b8" textAnchor="middle">FTDI</text>
          <text x="17.5" y="25" fontSize="4.5" fontFamily="monospace" fill="#64748b" textAnchor="middle">FT2232HL</text>
          {/* Pins */}
          {Array.from({ length: 8 }).map((_, i) => (
            <g key={i}>
              <line x1="-3" y1={4 + i * 3.8} x2="0" y2={4 + i * 3.8} stroke="url(#silver-grad)" strokeWidth="1" />
              <line x1="35" y1={4 + i * 3.8} x2="38" y2={4 + i * 3.8} stroke="url(#silver-grad)" strokeWidth="1" />
              <line x1={4 + i * 3.8} y1="-3" x2={4 + i * 3.8} y2="0" stroke="url(#silver-grad)" strokeWidth="1" />
              <line x1={4 + i * 3.8} y1="35" x2={4 + i * 3.8} y2="38" stroke="url(#silver-grad)" strokeWidth="1" />
            </g>
          ))}
        </g>
        <text x="147.5" y="140" fontSize="6.5" fontFamily="monospace" fill="#ffffff" opacity="0.4" textAnchor="middle">USB JTAG/UART</text>

        {/* Power Regulator & Capacitor Bank */}
        <g transform="translate(40, 180)">
          <rect x="0" y="0" width="12" height="20" fill="#1e293b" rx="1" />
          <rect x="3" y="20" width="6" height="3" fill="url(#silver-grad)" />
          {/* Capacitors */}
          <circle cx="22" cy="6" r="5" fill="none" stroke="url(#silver-grad)" strokeWidth="2" />
          <circle cx="22" cy="6" r="3" fill="#020617" />
          <circle cx="22" cy="18" r="5" fill="none" stroke="url(#silver-grad)" strokeWidth="2" />
          <circle cx="22" cy="18" r="3" fill="#020617" />
          <text x="6" y="-6" fontSize="6" fontFamily="sans-serif" fill="#ffffff" opacity="0.5" textAnchor="middle">LDO 3.3V</text>
        </g>

        {/* Clock Generator */}
        <g transform="translate(320, 320)">
          <rect x="0" y="0" width="16" height="12" rx="1.5" fill="url(#silver-grad)" stroke="#475569" strokeWidth="0.5" />
          <text x="8" y="8" fontSize="5.5" fontFamily="sans-serif" fill="#0f172a" fontWeight="bold" textAnchor="middle">100 MHz</text>
        </g>

        {/* Xilinx University Program Silkscreen Artwork */}
        <g transform="translate(580, 100)" opacity="0.35">
          <text x="0" y="0" fontSize="13" fontFamily="sans-serif" fontWeight="900" fill="#ffffff">XILINX</text>
          <text x="0" y="10" fontSize="6.5" fontFamily="sans-serif" fill="#ffffff" letterSpacing="0.4">UNIVERSITY PROGRAM</text>
        </g>
      </g>

      {/* 9. IO Pin Mapping Loops (Slide Switches SW0-15 and SMD LEDs LD0-15) */}
      {pins.map(p => {
        const isTop = p.y < 50;
        const rawX = (p.x / 100) * baseW;
        const rawY = (p.y / 100) * baseH;
        const textY = isTop ? rawY + 14 : rawY - 14;
        const angle = isTop ? 90 : -90;
        const isSwitch = p.name.startsWith('SW');
        
        return (
          <g key={p.name} className="twin-pin-group">
            {isSwitch ? (
              // Enhanced 3D Slide Switch (Scale up roughly 2x)
              <g id={`${compId}-switch-${p.name}`} className="twin-switch pointer-events-auto cursor-pointer" filter="url(#drop-shadow)">
                {/* Metallic Switch frame outer body (Increased height and width) */}
                <rect x={rawX - 10} y={rawY - 16} width="20" height="32" rx="2.5" fill="url(#silver-grad)" stroke="#111" strokeWidth="0.5" />
                {/* Inner track slot recess */}
                <rect x={rawX - 4.5} y={rawY - 13} width="9" height="26" rx="1" fill="#09090b" />
                {/* Solder side tabs */}
                <rect x={rawX - 11.5} y={rawY - 5} width="1.5" height="3" fill="url(#silver-grad)" opacity="0.8" />
                <rect x={rawX + 10} y={rawY - 5} width="1.5" height="3" fill="url(#silver-grad)" opacity="0.8" />
                
                {/* Moving slider switch knob */}
                <rect 
                  id={`${compId}-switch-handle-${p.name}`} 
                  className="transition-transform duration-100 ease-out" 
                  x={rawX - 6.5} y={rawY + 1.5} width="13" height="10" rx="1.5" fill="url(#knob-grad)" stroke="#1f2937" strokeWidth="0.5"
                />
              </g>
            ) : (
              // Interactive SMD high-fidelity LED (Positioned directly above switch)
              <g filter="url(#drop-shadow)">
                {/* Left and right metal solder pads */}
                <rect x={rawX - 7} y={rawY - 3.5} width="3" height="7" fill="url(#silver-grad)" rx="0.3" />
                <rect x={rawX + 4} y={rawY - 3.5} width="3" height="7" fill="url(#silver-grad)" rx="0.3" />
                {/* Clear green/red SMD capsule housing */}
                <rect x={rawX - 4} y={rawY - 4.5} width="8" height="9" rx="1.5" fill="#18181b" stroke="#334155" strokeWidth="0.5" />
                {/* Inner fluorescent core (the target for simulation light-up) */}
                <rect 
                  id={`${compId}-led-${p.name}`}
                  className="twin-led transition-colors duration-75"
                  x={rawX - 2.5} 
                  y={rawY - 3} 
                  width="5" 
                  height="6" 
                  rx="1" 
                  fill="#1c1917" 
                  stroke="#27272a" 
                  strokeWidth="0.2" 
                />
              </g>
            )}
            
            {/* Dark background pin anchor (only for visual completeness) */}
            {!isSwitch && <circle cx={rawX} cy={rawY} r="1" fill="#000" opacity="0.2" />}
            
            {/* The absolute hitbox targeting interactions (aligned to scaled base size) */}
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 11} y={rawY - 18} width="22" height="36" fill="transparent"
            />
            
            {/* Beautiful Monospace and Ultra-High-Contrast Silkscreen label */}
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label transition-colors duration-75 font-mono text-[7px] font-black"
              x={rawX}
              y={textY}
              fill="#94a3b8"
              textAnchor="start"
              transform={`rotate(${angle}, ${rawX}, ${textY})`}
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
