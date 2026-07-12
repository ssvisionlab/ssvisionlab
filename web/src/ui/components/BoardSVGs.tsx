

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
    { name: "SW0", x: 8.0, y: 92.0 },
    { name: "SW1", x: 14.0, y: 92.0 },
    { name: "SW2", x: 20.0, y: 92.0 },
    { name: "SW3", x: 26.0, y: 92.0 },
    { name: "SW4", x: 32.0, y: 92.0 },
    { name: "SW5", x: 38.0, y: 92.0 },
    { name: "SW6", x: 44.0, y: 92.0 },
    { name: "SW7", x: 50.0, y: 92.0 },
    { name: "SW8", x: 56.0, y: 92.0 },
    { name: "SW9", x: 62.0, y: 92.0 },
    { name: "SW10", x: 68.0, y: 92.0 },
    { name: "SW11", x: 74.0, y: 92.0 },
    { name: "SW12", x: 80.0, y: 92.0 },
    { name: "SW13", x: 86.0, y: 92.0 },
    { name: "SW14", x: 92.0, y: 92.0 },
    { name: "SW15", x: 98.0, y: 92.0 },
    { name: "LD0", x: 8.0, y: 78.0 },
    { name: "LD1", x: 14.0, y: 78.0 },
    { name: "LD2", x: 20.0, y: 78.0 },
    { name: "LD3", x: 26.0, y: 78.0 },
    { name: "LD4", x: 32.0, y: 78.0 },
    { name: "LD5", x: 38.0, y: 78.0 },
    { name: "LD6", x: 44.0, y: 78.0 },
    { name: "LD7", x: 50.0, y: 78.0 },
    { name: "LD8", x: 56.0, y: 78.0 },
    { name: "LD9", x: 62.0, y: 78.0 },
    { name: "LD10", x: 68.0, y: 78.0 },
    { name: "LD11", x: 74.0, y: 78.0 },
    { name: "LD12", x: 80.0, y: 78.0 },
    { name: "LD13", x: 86.0, y: 78.0 },
    { name: "LD14", x: 92.0, y: 78.0 },
    { name: "LD15", x: 98.0, y: 78.0 },
    { name: "GND", x: 50.0, y: 5.0 }
  ]
};

export function UNO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['uno'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none digital-twin-board">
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
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none digital-twin-board">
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
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none digital-twin-board">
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
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none digital-twin-board">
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

export function BASYS3_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const pins = BOARD_PIN_MAPS['basys3'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none digital-twin-board">
      <defs>
        <filter id="glow">
          <feGaussianBlur stdDeviation="2.5" result="coloredBlur"/>
          <feMerge>
            <feMergeNode in="coloredBlur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#064e3b" stroke="#047857" strokeWidth="2.5" />
      <rect x="150" y="110" width="80" height="80" rx="3" fill="#18181b" stroke="#27272a" strokeWidth="1.5" />
      <text x="190" y="150" fontSize="9" fontFamily="sans-serif" fill="#f4f4f5" fontWeight="bold" textAnchor="middle">Artix-7</text>
      <text x="190" y="165" fontSize="6.5" fontFamily="monospace" fill="#71717a" textAnchor="middle">XC7A35T</text>
      <rect x="140" y="20" width="100" height="40" rx="2" fill="#09090b" stroke="#27272a" />
      <text x="190" y="45" fontSize="18" fontFamily="monospace" fill="#ef4444" fontWeight="bold" textAnchor="middle" letterSpacing="4">8.8.8.8.</text>
      {pins.map(p => {
        const isTop = p.y < 50;
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        const textY = isTop ? rawY + 14 : rawY - 14;
        const angle = isTop ? 90 : -90;
        const isSwitch = p.name.startsWith('SW');
        return (
          <g key={p.name} className="twin-pin-group">
            {isSwitch ? (
              // Interactive Hardware Switch
              <g id={`${compId}-switch-${p.name}`} className="twin-switch pointer-events-auto cursor-pointer">
                <rect x={rawX - 6} y={rawY - 8} width="12" height="16" fill="#1f2937" rx="1" />
                <rect 
                  id={`${compId}-switch-handle-${p.name}`} 
                  className="transition-transform duration-100 ease-out" 
                  x={rawX - 4} y={rawY - 6} width="8" height="6" fill="#9ca3af" rx="0.5" 
                />
              </g>
            ) : (
              // Interactive LED
              <rect 
                id={`${compId}-led-${p.name}`}
                className="twin-led transition-colors duration-75"
                x={rawX - 5} 
                y={rawY - 5} 
                width="10" 
                height="10" 
                rx="1.5" 
                fill="#1f2937" 
                stroke="#4b5563" 
                strokeWidth="1" 
              />
            )}
            {!isSwitch && <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />}
            <rect 
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rawX - 8} y={rawY - 8} width="16" height="16" fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label transition-colors duration-75"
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
