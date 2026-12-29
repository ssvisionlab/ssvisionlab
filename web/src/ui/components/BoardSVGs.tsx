import React from 'react';
import { BASYS3_PMOD_HEADERS, type PmodHeaderDef } from './boardPinCatalog';

export interface BoardPinMapEntry {
  name: string;
  x: number;
  y: number;
}

export const BOARD_PIN_MAPS: Record<string, BoardPinMapEntry[]> = {
  uno: [
    { name: 'SCL', x: 30, y: 12 }, { name: 'SDA', x: 33.4, y: 12 }, { name: 'AREF', x: 36.8, y: 12 },
    { name: 'GND', x: 40.2, y: 12 }, { name: 'D13', x: 43.6, y: 12 }, { name: 'D12', x: 47, y: 12 },
    { name: 'D11', x: 50.4, y: 12 }, { name: 'D10', x: 53.8, y: 12 }, { name: 'D9', x: 57.2, y: 12 },
    { name: 'D8', x: 60.6, y: 12 }, { name: 'D7', x: 66.2, y: 12 }, { name: 'D6', x: 69.6, y: 12 },
    { name: 'D5', x: 73, y: 12 }, { name: 'D4', x: 76.4, y: 12 }, { name: 'D3', x: 79.8, y: 12 },
    { name: 'D2', x: 83.2, y: 12 }, { name: 'D1', x: 86.6, y: 12 }, { name: 'D0', x: 90, y: 12 },
    { name: 'IOREF', x: 34, y: 88 }, { name: 'RST', x: 37.8, y: 88 }, { name: '3V3', x: 41.6, y: 88 },
    { name: '5V', x: 45.4, y: 88 }, { name: 'GND2', x: 49.2, y: 88 }, { name: 'GND3', x: 53, y: 88 },
    { name: 'VIN', x: 56.8, y: 88 }, { name: 'A0', x: 64.2, y: 88 }, { name: 'A1', x: 68, y: 88 },
    { name: 'A2', x: 71.8, y: 88 }, { name: 'A3', x: 75.6, y: 88 }, { name: 'A4', x: 79.4, y: 88 },
    { name: 'A5', x: 83.2, y: 88 },
  ],
  stm32: [
    { name: 'VBAT', x: 10, y: 31 }, { name: 'PC13', x: 10, y: 35 }, { name: 'PC14', x: 10, y: 39 },
    { name: 'PC15', x: 10, y: 43 }, { name: 'PA0', x: 10, y: 47 }, { name: 'PA1', x: 10, y: 51 },
    { name: 'PA2', x: 10, y: 55 }, { name: 'PA3', x: 10, y: 59 }, { name: 'PA4', x: 10, y: 63 },
    { name: 'PA5', x: 10, y: 67 }, { name: 'PA6', x: 10, y: 71 }, { name: 'PA7', x: 10, y: 75 },
    { name: 'PB0', x: 10, y: 79 }, { name: 'PB1', x: 10, y: 83 }, { name: 'GND', x: 10, y: 87 },
    { name: '3V3', x: 10, y: 91 },
    { name: '5V', x: 90, y: 31 }, { name: 'GND2', x: 90, y: 35 }, { name: 'PB12', x: 90, y: 39 },
    { name: 'PB13', x: 90, y: 43 }, { name: 'PB14', x: 90, y: 47 }, { name: 'PB15', x: 90, y: 51 },
    { name: 'PD12', x: 90, y: 55 }, { name: 'PD13', x: 90, y: 59 }, { name: 'PD14', x: 90, y: 63 },
    { name: 'PD15', x: 90, y: 67 }, { name: 'PA8', x: 90, y: 71 }, { name: 'PA9', x: 90, y: 75 },
    { name: 'PA10', x: 90, y: 79 }, { name: 'PB6', x: 90, y: 83 }, { name: 'PB7', x: 90, y: 87 },
    { name: 'RST', x: 90, y: 91 },
  ],
  nucleo: [
    { name: '5V', x: 90.6, y: 15 }, { name: 'GND', x: 90.6, y: 22 }, { name: 'PA5', x: 9.3, y: 45 },
    { name: 'PA2', x: 9.3, y: 30 }, { name: 'PA3', x: 9.3, y: 35 }, { name: 'PA6', x: 9.3, y: 50 },
    { name: 'PA7', x: 9.3, y: 55 }, { name: 'PB6', x: 90.6, y: 65 }, { name: 'GND2', x: 9.3, y: 85 },
  ],
  esp32: [
    { name: '3V3', x: 10, y: 14 }, { name: 'EN', x: 10, y: 18.5 }, { name: 'VP', x: 10, y: 23 },
    { name: 'VN', x: 10, y: 27.5 }, { name: 'IO34', x: 10, y: 32 }, { name: 'IO35', x: 10, y: 36.5 },
    { name: 'IO32', x: 10, y: 41 }, { name: 'IO33', x: 10, y: 45.5 }, { name: 'IO25', x: 10, y: 50 },
    { name: 'IO26', x: 10, y: 54.5 }, { name: 'IO27', x: 10, y: 59 }, { name: 'IO14', x: 10, y: 63.5 },
    { name: 'IO12', x: 10, y: 68 }, { name: 'GND', x: 10, y: 72.5 }, { name: 'IO13', x: 10, y: 77 },
    { name: 'IO9', x: 10, y: 81.5 }, { name: 'IO10', x: 10, y: 86 }, { name: '5V', x: 10, y: 90.5 },
    { name: 'GND2', x: 90, y: 14 }, { name: 'IO23', x: 90, y: 18.5 }, { name: 'IO22', x: 90, y: 23 },
    { name: 'TX0', x: 90, y: 27.5 }, { name: 'RX0', x: 90, y: 32 }, { name: 'IO21', x: 90, y: 36.5 },
    { name: 'IO19', x: 90, y: 41 }, { name: 'IO18', x: 90, y: 45.5 }, { name: 'IO5', x: 90, y: 50 },
    { name: 'IO17', x: 90, y: 54.5 }, { name: 'IO16', x: 90, y: 59 }, { name: 'IO4', x: 90, y: 63.5 },
    { name: 'IO2', x: 90, y: 68 }, { name: 'IO15', x: 90, y: 72.5 }, { name: 'IO0', x: 90, y: 77 },
    { name: 'IO8', x: 90, y: 81.5 }, { name: 'IO7', x: 90, y: 86 }, { name: 'GND3', x: 90, y: 90.5 },
  ],
  rp2040: [
    { name: 'GP0', x: 8.5, y: 11 }, { name: 'GP1', x: 8.5, y: 15.2 }, { name: 'GND', x: 8.5, y: 19.4 },
    { name: 'GP2', x: 8.5, y: 23.6 }, { name: 'GP3', x: 8.5, y: 27.8 }, { name: 'GP4', x: 8.5, y: 32 },
    { name: 'GP5', x: 8.5, y: 36.2 }, { name: 'GND2', x: 8.5, y: 40.4 }, { name: 'GP6', x: 8.5, y: 44.6 },
    { name: 'GP7', x: 8.5, y: 48.8 }, { name: 'GP8', x: 8.5, y: 53 }, { name: 'GP9', x: 8.5, y: 57.2 },
    { name: 'GND3', x: 8.5, y: 61.4 }, { name: 'GP10', x: 8.5, y: 65.6 }, { name: 'GP11', x: 8.5, y: 69.8 },
    { name: 'GP12', x: 8.5, y: 74 }, { name: 'GP13', x: 8.5, y: 78.2 }, { name: 'GND4', x: 8.5, y: 82.4 },
    { name: 'GP14', x: 8.5, y: 86.6 }, { name: 'GP15', x: 8.5, y: 90.8 },
    { name: 'VBUS', x: 91.5, y: 11 }, { name: 'VSYS', x: 91.5, y: 15.2 }, { name: 'GND5', x: 91.5, y: 19.4 },
    { name: '3V3EN', x: 91.5, y: 23.6 }, { name: '3V3', x: 91.5, y: 27.8 }, { name: 'AREF', x: 91.5, y: 32 },
    { name: 'GP28', x: 91.5, y: 36.2 }, { name: 'AGND', x: 91.5, y: 40.4 }, { name: 'GP27', x: 91.5, y: 44.6 },
    { name: 'GP26', x: 91.5, y: 48.8 }, { name: 'RUN', x: 91.5, y: 53 }, { name: 'GP22', x: 91.5, y: 57.2 },
    { name: 'GND6', x: 91.5, y: 61.4 }, { name: 'GP21', x: 91.5, y: 65.6 }, { name: 'GP20', x: 91.5, y: 69.8 },
    { name: 'GP19', x: 91.5, y: 74 }, { name: 'GP18', x: 91.5, y: 78.2 }, { name: 'GND7', x: 91.5, y: 82.4 },
    { name: 'GP17', x: 91.5, y: 86.6 }, { name: 'GP16', x: 91.5, y: 90.8 },
  ],
  mcs8051: [
    { name: 'P1.0', x: 10, y: 14 }, { name: 'P1.1', x: 10, y: 19 }, { name: 'P1.2', x: 10, y: 24 },
    { name: 'P1.3', x: 10, y: 29 }, { name: 'P1.4', x: 10, y: 34 }, { name: 'P1.5', x: 10, y: 39 },
    { name: 'P1.6', x: 10, y: 44 }, { name: 'P1.7', x: 10, y: 49 }, { name: 'RST', x: 10, y: 54 },
    { name: 'P3.0', x: 10, y: 59 }, { name: 'P3.1', x: 10, y: 64 }, { name: 'P3.2', x: 10, y: 69 },
    { name: 'P3.3', x: 10, y: 74 }, { name: 'P3.4', x: 10, y: 79 }, { name: 'P3.5', x: 10, y: 84 },
    { name: 'GND', x: 10, y: 89 },
    { name: 'VCC', x: 90, y: 14 }, { name: 'P0.0', x: 90, y: 19 }, { name: 'P0.1', x: 90, y: 24 },
    { name: 'P0.2', x: 90, y: 29 }, { name: 'P0.3', x: 90, y: 34 }, { name: 'P0.4', x: 90, y: 39 },
    { name: 'P0.5', x: 90, y: 44 }, { name: 'P0.6', x: 90, y: 49 }, { name: 'P0.7', x: 90, y: 54 },
    { name: 'EA', x: 90, y: 59 }, { name: 'ALE', x: 90, y: 64 }, { name: 'PSEN', x: 90, y: 69 },
    { name: 'P2.7', x: 90, y: 74 }, { name: 'P2.6', x: 90, y: 79 }, { name: 'P2.5', x: 90, y: 84 },
    { name: 'P2.0', x: 90, y: 89 },
  ],
  pic16f877a: [
    { name: 'MCLR', x: 10, y: 14 }, { name: 'RA0', x: 10, y: 19 }, { name: 'RA1', x: 10, y: 24 },
    { name: 'RA2', x: 10, y: 29 }, { name: 'RA3', x: 10, y: 34 }, { name: 'RA4', x: 10, y: 39 },
    { name: 'RA5', x: 10, y: 44 }, { name: 'RE0', x: 10, y: 49 }, { name: 'RE1', x: 10, y: 54 },
    { name: 'RE2', x: 10, y: 59 }, { name: 'VDD', x: 10, y: 64 }, { name: 'VSS', x: 10, y: 69 },
    { name: 'RC0', x: 10, y: 74 }, { name: 'RC1', x: 10, y: 79 }, { name: 'RC2', x: 10, y: 84 },
    { name: 'RC3', x: 10, y: 89 },
    { name: 'RB7', x: 90, y: 14 }, { name: 'RB6', x: 90, y: 19 }, { name: 'RB5', x: 90, y: 24 },
    { name: 'RB4', x: 90, y: 29 }, { name: 'RB3', x: 90, y: 34 }, { name: 'RB2', x: 90, y: 39 },
    { name: 'RB1', x: 90, y: 44 }, { name: 'RB0', x: 90, y: 49 }, { name: 'VDD2', x: 90, y: 54 },
    { name: 'VSS2', x: 90, y: 59 }, { name: 'RD7', x: 90, y: 64 }, { name: 'RD6', x: 90, y: 69 },
    { name: 'RD5', x: 90, y: 74 }, { name: 'RD4', x: 90, y: 79 }, { name: 'RC7', x: 90, y: 84 },
    { name: 'RC6', x: 90, y: 89 },
  ],
  msp430: [
    { name: 'VCC', x: 11, y: 41 }, { name: 'P1.0', x: 11, y: 46 }, { name: 'P1.1', x: 11, y: 51 },
    { name: 'P1.2', x: 11, y: 56 }, { name: 'P1.3', x: 11, y: 61 }, { name: 'P1.4', x: 11, y: 66 },
    { name: 'P1.5', x: 11, y: 71 }, { name: 'P2.0', x: 11, y: 76 }, { name: 'P2.1', x: 11, y: 81 },
    { name: 'P2.2', x: 11, y: 86 },
    { name: 'GND', x: 89, y: 41 }, { name: 'XIN', x: 89, y: 46 }, { name: 'XOUT', x: 89, y: 51 },
    { name: 'TEST', x: 89, y: 56 }, { name: 'RST', x: 89, y: 61 }, { name: 'P1.7', x: 89, y: 66 },
    { name: 'P1.6', x: 89, y: 71 }, { name: 'P2.5', x: 89, y: 76 }, { name: 'P2.4', x: 89, y: 81 },
    { name: 'P2.3', x: 89, y: 86 },
  ],
  basys3: [
    ...Array.from({ length: 16 }, (_, idx) => {
      const bit = 15 - idx;
      const xPct = Number((((60 + 90 + idx * (680 / 15)) / 980) * 100).toFixed(2));
      return { name: `SW${bit}`, x: xPct, y: 83.22 };
    }),
    ...Array.from({ length: 16 }, (_, idx) => {
      const bit = 15 - idx;
      const xPct = Number((((60 + 90 + idx * (680 / 15)) / 980) * 100).toFixed(2));
      return { name: `LD${bit}`, x: xPct, y: 73.15 };
    }),
    { name: 'BTNU', x: 76.02, y: 35.57 },
    { name: 'BTNL', x: 70.31, y: 44.97 },
    { name: 'BTNC', x: 76.02, y: 44.97 },
    { name: 'BTNR', x: 81.73, y: 44.97 },
    { name: 'BTND', x: 76.02, y: 54.36 },
    { name: 'PROGB', x: 84.49, y: 10.74 },
    { name: 'PWR_SW', x: 14.59, y: 9.56 },
    { name: 'GND', x: 50, y: 5.5 },
  ],
};

function sanitizeId(compId: string): string {
  return compId || 'board';
}

function SharedDefs({ gid }: { gid: string }) {
  return (
    <defs>
      <filter id={`${gid}-glow`} x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <linearGradient id={`${gid}-metal`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#f1f5f9" />
        <stop offset="45%" stopColor="#cbd5e1" />
        <stop offset="100%" stopColor="#64748b" />
      </linearGradient>
      <linearGradient id={`${gid}-metal-dark`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#94a3b8" />
        <stop offset="50%" stopColor="#64748b" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>
      <linearGradient id={`${gid}-ic`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#262b36" />
        <stop offset="100%" stopColor="#0f1218" />
      </linearGradient>
      <linearGradient id={`${gid}-gold`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
    </defs>
  );
}

function MountingHole({ cx, cy, r = 10, gid }: { cx: number; cy: number; r?: number; gid: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r + 3.5} fill={`url(#${gid}-gold)`} opacity="0.9" />
      <circle cx={cx} cy={cy} r={r} fill="#070b12" stroke="#475569" strokeWidth="1" />
    </g>
  );
}

function TactileButton({
  compId,
  name,
  cx,
  cy,
  capColor = '#334155',
  label,
  labelOffsetY = 21,
}: {
  compId: string;
  name: string;
  cx: number;
  cy: number;
  capColor?: string;
  label?: string;
  labelOffsetY?: number;
}) {
  return (
    <g id={`${compId}-btn-${name}`} className="twin-button cursor-pointer pointer-events-auto">
      <g transform={`translate(${cx}, ${cy})`}>
        {/* SMD/THT metallic frame & recessed plunger well */}
        <rect x="-12" y="-12" width="24" height="24" rx="3.5" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.2" />
        <circle cx="0" cy="0" r="9.2" fill="#090d16" stroke="#334155" strokeWidth="0.9" />
        <circle cx="0" cy="2.2" r="7.2" fill="#020617" opacity="0.7" pointerEvents="none" />
        {/* 3D Animated Plunger Cap centered at (0,0) for realistic press depression */}
        <g id={`${compId}-btn-cap-${name}`} className="twin-btn-cap transition-transform duration-75 ease-out">
          <circle
            cx="0"
            cy="0"
            r="7.4"
            fill={capColor}
            stroke="#0f172a"
            strokeWidth="1.1"
            id={`${compId}-btn-handle-${name}`}
            className="transition-colors duration-75"
          />
          <circle cx="-2" cy="-2" r="1.9" fill="#ffffff" opacity="0.28" pointerEvents="none" />
        </g>
        <rect id={`${compId}-pin-${name}`} className="twin-hitbox" x="-16" y="-16" width="32" height="32" fill="transparent" />
      </g>
      {label && (
        <text x={cx} y={cy + labelOffsetY} fontSize="10" fontFamily="monospace" fontWeight="800" fill="#f1f5f9" textAnchor="middle" className="twin-label" pointerEvents="none">
          {label}
        </text>
      )}
    </g>
  );
}

function SidePin({
  compId,
  gid,
  p,
  vw,
  vh,
  textColor = '#e2e8f0',
  castellated = false,
}: {
  compId: string;
  gid: string;
  p: BoardPinMapEntry;
  vw: number;
  vh: number;
  textColor?: string;
  castellated?: boolean;
}) {
  const isLeft = p.x < 50;
  const rx = (p.x / 100) * vw;
  const ry = (p.y / 100) * vh;
  return (
    <g className="twin-pin-group">
      {castellated ? (
        <rect
          x={isLeft ? 2 : vw - 22}
          y={ry - 6}
          width="20"
          height="12"
          rx="6"
          fill={`url(#${gid}-gold)`}
          opacity="0.85"
        />
      ) : (
        <rect x={rx - 10} y={ry - 7} width="20" height="14" rx="2" fill="#111827" stroke="#334155" strokeWidth="0.7" />
      )}
      <circle
        id={`${compId}-led-${p.name}`}
        className="twin-led transition-all duration-100"
        cx={rx}
        cy={ry}
        r="4.5"
        fill="#1e293b"
        stroke={`url(#${gid}-gold)`}
        strokeWidth="1.4"
      />
      <circle cx={rx} cy={ry} r="1.9" fill="#05080f" pointerEvents="none" />
      <rect
        id={`${compId}-pin-${p.name}`}
        className="twin-hitbox pointer-events-auto cursor-pointer"
        x={rx - 15}
        y={ry - 10}
        width="30"
        height="20"
        fill="transparent"
      />
      <text
        id={`${compId}-label-${p.name}`}
        className="twin-label"
        x={isLeft ? rx + 15 : rx - 15}
        y={ry}
        fontSize="10"
        fontFamily="monospace"
        fontWeight="800"
        fill={textColor}
        textAnchor={isLeft ? 'start' : 'end'}
        dominantBaseline="central"
        pointerEvents="none"
      >
        {p.name}
      </text>
    </g>
  );
}

/** Arduino Uno R3 (ATmega328P) — Landscape 640×460 */
export function UNO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 640;
  const vh = 460;
  const pins = BOARD_PIN_MAPS.uno;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Authentic Uno teal-blue PCB silhouette with notched right edge */}
      <path
        d="M 28 24 H 572 L 598 50 V 140 L 616 158 V 382 L 592 406 V 426 H 28 A 14 14 0 0 1 14 412 V 38 A 14 14 0 0 1 28 24 Z"
        fill="#0b6e8a"
        stroke="#084c61"
        strokeWidth="4"
      />
      <path
        d="M 36 32 H 566 L 590 56 V 146 L 608 164 V 376 L 584 400 V 418 H 36 V 32 Z"
        fill="none"
        stroke="#7dd3fc"
        strokeWidth="0.8"
        opacity="0.28"
      />

      {/* Mounting Holes */}
      <MountingHole cx={126} cy={46} r={10} gid={gid} />
      <MountingHole cx={568} cy={62} r={10} gid={gid} />
      <MountingHole cx={568} cy={386} r={10} gid={gid} />
      <MountingHole cx={114} cy={406} r={10} gid={gid} />

      {/* Subtle PCB copper traces */}
      <g stroke="#1491b4" strokeWidth="1.4" opacity="0.45" fill="none">
        <path d="M 190 74 V 165 H 280 V 250" />
        <path d="M 290 74 V 210 H 335 V 260" />
        <path d="M 410 74 V 195 H 440 V 265" />
        <path d="M 470 385 V 320 H 425" />
        <path d="M 340 385 V 330 H 370" />
      </g>

      {/* USB-B Metallic Port */}
      <g>
        <rect x="-12" y="68" width="114" height="84" rx="4" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="2" />
        <rect x="-8" y="76" width="102" height="68" rx="2" fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.45" />
        <rect x="-12" y="88" width="10" height="44" rx="1" fill="#334155" />
        <text x="50" y="114" fontSize="10" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">USB-B</text>
      </g>

      {/* DC Barrel Power Jack */}
      <g>
        <rect x="-10" y="302" width="108" height="72" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="2" />
        <rect x="6" y="314" width="60" height="48" rx="2" fill="#09090b" />
        <circle cx="94" cy="338" r="10" fill="#475569" />
        <text x="44" y="391" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#e2e8f0" textAnchor="middle">7–12V DC</text>
      </g>

      {/* AMS1117 Regulator */}
      <rect x="130" y="316" width="54" height="36" rx="2" fill="#111827" stroke="#475569" strokeWidth="1" />
      <rect x="120" y="324" width="10" height="20" fill={`url(#${gid}-metal)`} />
      <text x="157" y="337" fontSize="6.5" fontFamily="monospace" fill="#cbd5e1" textAnchor="middle">AMS1117</text>

      {/* ATmega16U2 USB Serial IC */}
      <g>
        <rect x="148" y="128" width="44" height="44" rx="2" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1" />
        <text x="170" y="153" fontSize="6" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">16U2</text>
      </g>

      {/* 16 MHz Metallic Crystal */}
      <g>
        <rect x="235" y="176" width="56" height="26" rx="13" fill={`url(#${gid}-metal)`} stroke="#64748b" strokeWidth="1.2" />
        <text x="263" y="192" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#1e293b" textAnchor="middle">16.000</text>
      </g>

      {/* Reset Tactile Button */}
      <TactileButton compId={compId} name="RST" cx={56} cy={46} capColor="#dc2626" label="RESET" labelOffsetY={21} />

      {/* Branding Silkscreen */}
      <text x="380" y="168" fontSize="22" fontFamily="sans-serif" fontWeight="900" fill="#f8fafc" textAnchor="middle" letterSpacing="2">
        ARDUINO
      </text>
      <text x="380" y="192" fontSize="14" fontFamily="sans-serif" fontWeight="700" fill="#e0f2fe" textAnchor="middle" letterSpacing="3">
        UNO R3
      </text>

      {/* Onboard Status LEDs (ON, L, TX, RX) */}
      <g>
        {[
          { id: 'PWR', label: 'ON', x: 500, y: 122, color: '#22c55e' },
          { id: 'USER', label: 'L', x: 300, y: 122, color: '#f59e0b' },
          { id: 'TX', label: 'TX', x: 300, y: 150, color: '#f59e0b' },
          { id: 'RX', label: 'RX', x: 300, y: 174, color: '#f59e0b' },
        ].map((led) => (
          <g key={led.id}>
            <rect x={led.x - 10} y={led.y - 6} width="20" height="12" rx="2" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.7" />
            <rect
              id={`${compId}-led-${led.id}`}
              className="twin-led twin-status-led transition-all duration-100"
              data-color={led.color}
              x={led.x - 6}
              y={led.y - 4}
              width="12"
              height="8"
              rx="1.5"
              fill={led.id === 'PWR' ? led.color : '#1e293b'}
              filter={led.id === 'PWR' ? `url(#${gid}-glow)` : undefined}
            />
            <text x={led.x + 16} y={led.y + 3} fontSize="8" fontFamily="monospace" fontWeight="700" fill="#f8fafc">
              {led.label}
            </text>
          </g>
        ))}
      </g>

      {/* ATmega328P DIP-28 Socket + IC */}
      <g>
        <rect x="260" y="254" width="272" height="78" rx="4" fill="#1f2937" stroke="#0f172a" strokeWidth="2" />
        {/* 14 top & 14 bottom metallic DIP legs */}
        {Array.from({ length: 14 }).map((_, i) => (
          <g key={i}>
            <rect x={274 + i * 18} y={248} width="6" height="9" rx="1" fill={`url(#${gid}-metal)`} />
            <rect x={274 + i * 18} y={329} width="6" height="9" rx="1" fill={`url(#${gid}-metal)`} />
          </g>
        ))}
        <rect x="268" y="264" width="256" height="58" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.2" />
        <path d="M 268 283 A 10 10 0 0 1 268 303" fill="#0b6e8a" stroke="#475569" strokeWidth="0.8" />
        <text x="396" y="290" fontSize="13" fontFamily="monospace" fontWeight="700" fill="#e2e8f0" textAnchor="middle" letterSpacing="1.5">
          ATMEGA328P-PU
        </text>
        <text x="396" y="307" fontSize="8.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">
          16 MHz · 32 KB Flash · 5V Logic
        </text>
      </g>

      {/* ICSP 2x3 Header */}
      <g transform="translate(556, 200)">
        <rect x="0" y="0" width="32" height="48" rx="2" fill="#111827" stroke="#475569" strokeWidth="1" />
        {[0, 1, 2].map((r) =>
          [0, 1].map((c) => (
            <circle key={`${r}-${c}`} cx={9 + c * 14} cy={10 + r * 14} r="3.2" fill={`url(#${gid}-gold)`} />
          ))
        )}
        <text x="16" y="60" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#e2e8f0" textAnchor="middle">ICSP</text>
      </g>

      {/* Top & Bottom Female Pin Header Rails */}
      <rect x="180" y="38" width="408" height="32" rx="3" fill="#0f172a" stroke="#334155" strokeWidth="1.2" />
      <rect x="206" y="390" width="338" height="32" rx="3" fill="#0f172a" stroke="#334155" strokeWidth="1.2" />

      {pins.map((p) => {
        const isTop = p.y < 50;
        const rx = (p.x / 100) * vw;
        const ry = (p.y / 100) * vh;
        const textY = isTop ? ry + 22 : ry - 22;
        return (
          <g key={p.name} className="twin-pin-group">
            <rect
              id={`${compId}-led-${p.name}`}
              className="twin-led transition-all duration-100"
              x={rx - 7}
              y={ry - 8}
              width="14"
              height="16"
              rx="2"
              fill="#1e293b"
              stroke={`url(#${gid}-gold)`}
              strokeWidth="1.2"
            />
            <rect x={rx - 3} y={ry - 3} width="6" height="6" fill="#05080f" pointerEvents="none" />
            <rect
              id={`${compId}-pin-${p.name}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={rx - 10}
              y={ry - 14}
              width="20"
              height="28"
              fill="transparent"
            />
            <text
              id={`${compId}-label-${p.name}`}
              className="twin-label"
              x={rx}
              y={textY}
              fontSize="9.8"
              fontFamily="monospace"
              fontWeight="800"
              fill="#f8fafc"
              textAnchor={isTop ? 'end' : 'start'}
              dominantBaseline="central"
              transform={`rotate(-90, ${rx}, ${textY})`}
              pointerEvents="none"
            >
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** STM32F407G-DISC1 Discovery — Portrait 380×620 */
export function STM32_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 380;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.stm32;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Signature ST Discovery Emerald-Teal PCB */}
      <rect x="10" y="16" width={vw - 20} height={vh - 32} rx="12" fill="#0f5c4d" stroke="#09382f" strokeWidth="4" />
      <rect x="18" y="24" width={vw - 36} height={vh - 48} rx="8" fill="none" stroke="#6ee7b7" strokeWidth="0.7" opacity="0.28" />

      {/* ST-LINK / Target perforated divider line */}
      <line x1="16" y1="164" x2={vw - 16} y2="164" stroke="#f8fafc" strokeWidth="1.4" strokeDasharray="6 5" opacity="0.75" />
      <text x={vw / 2} y="156" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#d1fae5" textAnchor="middle">
        ST-LINK/V2-A
      </text>

      {/* Mini-USB ST-LINK Port */}
      <rect x="148" y="0" width="84" height="44" rx="4" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.8" />
      <text x="190" y="26" fontSize="9" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">USB ST</text>

      {/* ST-LINK Chip */}
      <rect x="150" y="76" width="80" height="58" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1" />
      <text x="190" y="108" fontSize="7.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">STM32F103</text>

      {/* PWR & COM LEDs */}
      <g>
        <rect
          id={`${compId}-led-PWR`}
          className="twin-led twin-status-led"
          data-color="#ef4444"
          x="278" y="66" width="14" height="9" rx="2" fill="#ef4444" filter={`url(#${gid}-glow)`}
        />
        <text x="300" y="74" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#f8fafc">LD2 PWR</text>
        <rect
          id={`${compId}-led-TX`}
          className="twin-led twin-status-led"
          data-color="#22c55e"
          x="278" y="88" width="14" height="9" rx="2" fill="#1e293b"
        />
        <text x="300" y="96" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#f8fafc">LD1 COM</text>
      </g>

      {/* Branding */}
      <text x="190" y="206" fontSize="15" fontFamily="sans-serif" fontWeight="900" fill="#f8fafc" textAnchor="middle" letterSpacing="1.5">
        STM32F407G-DISC1
      </text>
      <text x="190" y="222" fontSize="8" fontFamily="monospace" fill="#a7f3d0" textAnchor="middle">
        ARM Cortex-M4F · 168 MHz · 1 MB Flash
      </text>

      {/* Main LQFP-100 STM32F407VGT6 IC */}
      <g transform="translate(120, 260)">
        {Array.from({ length: 12 }).map((_, i) => (
          <g key={i}>
            <rect x={12 + i * 10} y={-6} width="4" height="8" fill={`url(#${gid}-metal)`} />
            <rect x={12 + i * 10} y={138} width="4" height="8" fill={`url(#${gid}-metal)`} />
            <rect x={-6} y={12 + i * 10} width="8" height="4" fill={`url(#${gid}-metal)`} />
            <rect x={138} y={12 + i * 10} width="8" height="4" fill={`url(#${gid}-metal)`} />
          </g>
        ))}
        <rect x="0" y="0" width="140" height="140" rx="4" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.5" />
        <circle cx="14" cy="14" r="3" fill="#64748b" />
        <text x="70" y="64" fontSize="12" fontFamily="monospace" fontWeight="700" fill="#e2e8f0" textAnchor="middle">STM32F407</text>
        <text x="70" y="80" fontSize="9" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">VGT6 · LQFP100</text>
        <text x="70" y="96" fontSize="8" fontFamily="monospace" fill="#6ee7b7" textAnchor="middle">3.3V</text>
      </g>

      {/* Iconic 4-LED Compass Ring (LD3 Orange, LD4 Green, LD5 Red, LD6 Blue) */}
      <g transform="translate(190, 466)">
        <circle cx="0" cy="-24" r="7" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
        <circle id={`${compId}-led-LD3`} className="twin-led twin-status-led" data-color="#f97316" cx="0" cy="-24" r="5" fill="#431407" />
        <text x="0" y="-36" fontSize="6.5" fontFamily="monospace" fill="#f8fafc" textAnchor="middle">LD3</text>

        <circle cx="-24" cy="0" r="7" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
        <circle id={`${compId}-led-USER`} className="twin-led twin-status-led" data-color="#22c55e" cx="-24" cy="0" r="5" fill="#052e16" />
        <text x="-40" y="3" fontSize="6.5" fontFamily="monospace" fill="#f8fafc" textAnchor="middle">LD4</text>

        <circle cx="24" cy="0" r="7" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
        <circle id={`${compId}-led-LD5`} className="twin-led twin-status-led" data-color="#ef4444" cx="24" cy="0" r="5" fill="#450a0a" />
        <text x="40" y="3" fontSize="6.5" fontFamily="monospace" fill="#f8fafc" textAnchor="middle">LD5</text>

        <circle cx="0" cy="24" r="7" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
        <circle id={`${compId}-led-LD6`} className="twin-led twin-status-led" data-color="#38bdf8" cx="0" cy="24" r="5" fill="#082f49" />
        <text x="0" y="42" fontSize="6.5" fontFamily="monospace" fill="#f8fafc" textAnchor="middle">LD6</text>
      </g>

      {/* USER (Blue) and RESET (Black) Tactile Buttons */}
      <TactileButton compId={compId} name="USER" cx={116} cy={466} capColor="#2563eb" label="B1 USER" labelOffsetY={24} />
      <TactileButton compId={compId} name="RST" cx={264} cy={466} capColor="#1e293b" label="B2 RST" labelOffsetY={24} />

      {/* Micro-USB OTG Port at Bottom */}
      <rect x="158" y={vh - 38} width="64" height="36" rx="4" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.8" />
      <text x="190" y={vh - 16} fontSize="8" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">OTG</text>

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#f0fdfa" />
      ))}
    </svg>
  );
}

/** Espressif ESP32-WROOM-32E DevKit — Portrait 340×620 */
export function ESP32_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 340;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.esp32;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Matte charcoal-black DevKit PCB */}
      <rect x="10" y="14" width={vw - 20} height={vh - 28} rx="12" fill="#171b22" stroke="#2d3442" strokeWidth="3.5" />

      {/* Corner Mounting Holes */}
      <MountingHole cx={34} cy={38} r={7} gid={gid} />
      <MountingHole cx={vw - 34} cy={38} r={7} gid={gid} />
      <MountingHole cx={34} cy={vh - 38} r={7} gid={gid} />
      <MountingHole cx={vw - 34} cy={vh - 38} r={7} gid={gid} />

      {/* ESP32-WROOM-32E RF Module */}
      <g transform="translate(82, 34)">
        <rect x="0" y="0" width="176" height="238" rx="4" fill="#0b0d12" stroke="#334155" strokeWidth="1.2" />
        {/* Gold Meander Wi-Fi PCB Antenna */}
        <path
          d="M 22 44 V 14 H 42 V 38 H 62 V 14 H 82 V 38 H 102 V 14 H 122 V 38 H 142 V 14 H 154 V 44"
          fill="none"
          stroke={`url(#${gid}-gold)`}
          strokeWidth="4.2"
          strokeLinejoin="miter"
        />
        {/* Stainless Steel RF Shield Can */}
        <rect x="8" y="56" width="160" height="168" rx="5" fill={`url(#${gid}-metal)`} stroke="#64748b" strokeWidth="1.5" />
        <rect x="18" y="66" width="140" height="148" rx="3" fill="none" stroke="#94a3b8" strokeWidth="0.8" />
        <text x="88" y="124" fontSize="13" fontFamily="sans-serif" fontWeight="900" fill="#1e293b" textAnchor="middle" letterSpacing="0.8">
          ESP32
        </text>
        <text x="88" y="142" fontSize="10" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">
          WROOM-32E
        </text>
        <text x="88" y="160" fontSize="8" fontFamily="monospace" fill="#475569" textAnchor="middle">
          Wi-Fi · BLE 5.0
        </text>
        <text x="88" y="176" fontSize="7" fontFamily="monospace" fill="#64748b" textAnchor="middle">
          Dual-Core LX6 240MHz
        </text>
      </g>

      {/* AMS1117 3.3V Voltage Regulator */}
      <rect x="108" y="330" width="52" height="38" rx="2" fill="#0b0d12" stroke="#475569" strokeWidth="1" />
      <text x="134" y="352" fontSize="6.5" fontFamily="monospace" fill="#cbd5e1" textAnchor="middle">AMS1117</text>

      {/* CP2102 USB-UART Bridge */}
      <rect x="142" y="422" width="56" height="56" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.2" />
      <text x="170" y="454" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">CP2102</text>

      {/* Red PWR & Blue IO2 User LEDs */}
      <g>
        <rect
          id={`${compId}-led-PWR`}
          className="twin-led twin-status-led"
          data-color="#ef4444"
          x="196" y="340" width="14" height="9" rx="2" fill="#ef4444" filter={`url(#${gid}-glow)`}
        />
        <text x="217" y="348" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#e2e8f0">PWR</text>

        <rect
          id={`${compId}-led-USER`}
          className="twin-led twin-status-led"
          data-color="#3b82f6"
          x="196" y="362" width="14" height="9" rx="2" fill="#172554"
        />
        <text x="217" y="370" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#93c5fd">IO2</text>
      </g>

      {/* EN (Reset) & BOOT Tactile Buttons */}
      <TactileButton compId={compId} name="RST" cx={118} cy={532} capColor="#334155" label="EN" labelOffsetY={20} />
      <TactileButton compId={compId} name="BOOT" cx={222} cy={532} capColor="#334155" label="BOOT" labelOffsetY={20} />

      {/* Metallic USB Port */}
      <rect x="136" y={vh - 42} width="68" height="38" rx="4" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.8" />
      <text x="170" y={vh - 19} fontSize="8.5" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">USB</text>

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#e2e8f0" />
      ))}
    </svg>
  );
}

/** Raspberry Pi Pico RP2040 — Portrait 320×620 */
export function PICO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 320;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.rp2040;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Iconic Raspberry Pi Pico Emerald-Green PCB */}
      <rect x="12" y="12" width={vw - 24} height={vh - 24} rx="12" fill="#0d6e41" stroke="#08472a" strokeWidth="4" />
      <rect x="20" y="20" width={vw - 40} height={vh - 40} rx="8" fill="none" stroke="#6ee7b7" strokeWidth="0.7" opacity="0.25" />

      {/* Mounting Holes */}
      <MountingHole cx={46} cy={38} r={7} gid={gid} />
      <MountingHole cx={vw - 46} cy={38} r={7} gid={gid} />
      <MountingHole cx={46} cy={vh - 38} r={7} gid={gid} />
      <MountingHole cx={vw - 46} cy={vh - 38} r={7} gid={gid} />

      {/* Micro-USB Port at Top */}
      <rect x="122" y="-2" width="76" height="44" rx="5" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="2" />
      <text x="160" y="24" fontSize="8.5" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">USB</text>

      {/* GP25 Onboard User LED & PWR indicator */}
      <rect
        id={`${compId}-led-USER`}
        className="twin-led twin-status-led"
        data-color="#22c55e"
        x="102" y="64" width="14" height="10" rx="2" fill="#052e16" stroke="#cbd5e1" strokeWidth="0.8"
      />
      <text x="109" y="86" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#f0fdf4" textAnchor="middle">GP25</text>

      <rect
        id={`${compId}-led-PWR`}
        className="twin-led twin-status-led"
        data-color="#4ade80"
        x="204" y="64" width="14" height="10" rx="2" fill="#4ade80" filter={`url(#${gid}-glow)`}
      />
      <text x="211" y="86" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#f0fdf4" textAnchor="middle">PWR</text>

      {/* White Tactile BOOTSEL Button */}
      <TactileButton compId={compId} name="BOOT" cx={160} cy={150} capColor="#f8fafc" label="BOOTSEL" labelOffsetY={24} />

      {/* RP2040 QFN-56 Dual-Core Chip */}
      <g transform="translate(114, 240)">
        <rect x="0" y="0" width="92" height="92" rx="4" fill={`url(#${gid}-ic)`} stroke="#64748b" strokeWidth="1.5" />
        <circle cx="12" cy="12" r="2.8" fill="#64748b" />
        <text x="46" y="42" fontSize="13" fontFamily="monospace" fontWeight="900" fill="#f8fafc" textAnchor="middle">RP2040</text>
        <text x="46" y="58" fontSize="7.5" fontFamily="monospace" fill="#86efac" textAnchor="middle">Dual M0+ 133MHz</text>
        <text x="46" y="72" fontSize="7" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">264 KB SRAM</text>
      </g>

      {/* 12 MHz Crystal & 2MB Flash IC */}
      <rect x="136" y="366" width="48" height="24" rx="10" fill={`url(#${gid}-metal)`} stroke="#64748b" strokeWidth="1" />
      <text x="160" y="381" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#1e293b" textAnchor="middle">12MHz</text>

      <rect x="128" y="416" width="64" height="44" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1" />
      <text x="160" y="441" fontSize="7.5" fontFamily="monospace" fill="#cbd5e1" textAnchor="middle">W25Q16 · 2M</text>

      <text x="160" y="502" fontSize="11" fontFamily="sans-serif" fontWeight="900" fill="#f0fdf4" textAnchor="middle" letterSpacing="1.2">
        Raspberry Pi Pico
      </text>

      {/* 3-pin SWD Debug Header */}
      <g transform="translate(128, 548)">
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={12 + i * 20} cy={12} r="5.5" fill={`url(#${gid}-gold)`} stroke="#0f172a" strokeWidth="1" />
        ))}
        <text x="32" y="32" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#d1fae5" textAnchor="middle">SWCLK GND SWDIO</text>
      </g>

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#f0fdf4" castellated />
      ))}
    </svg>
  );
}

/** Intel MCS-51 (80C51 / AT89S52) Dev Board — Portrait 360×620 */
export function MCS8051_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 360;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.mcs8051;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Classic Deep Forest-Green PCB */}
      <rect x="10" y="14" width={vw - 20} height={vh - 28} rx="10" fill="#175133" stroke="#0d311f" strokeWidth="4" />
      <rect x="18" y="22" width={vw - 36} height={vh - 44} rx="7" fill="none" stroke="#86efac" strokeWidth="0.7" opacity="0.22" />

      <MountingHole cx={36} cy={38} r={7} gid={gid} />
      <MountingHole cx={vw - 36} cy={38} r={7} gid={gid} />
      <MountingHole cx={36} cy={vh - 38} r={7} gid={gid} />
      <MountingHole cx={vw - 36} cy={vh - 38} r={7} gid={gid} />

      <text x={vw / 2} y="46" fontSize="14" fontFamily="sans-serif" fontWeight="900" fill="#f0fdf4" textAnchor="middle" letterSpacing="1.5">
        MCS-51 / AT89S52
      </text>
      <text x={vw / 2} y="62" fontSize="8" fontFamily="monospace" fill="#bbf7d0" textAnchor="middle">
        8-bit CISC · 11.0592 MHz · 5V
      </text>

      {/* PWR & P1.0 User LEDs */}
      <rect id={`${compId}-led-PWR`} className="twin-led twin-status-led" data-color="#ef4444" x="116" y="544" width="14" height="9" rx="2" fill="#ef4444" filter={`url(#${gid}-glow)`} />
      <text x="138" y="552" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#f0fdf4">PWR</text>
      <rect id={`${compId}-led-USER`} className="twin-led twin-status-led" data-color="#22c55e" x="202" y="544" width="14" height="9" rx="2" fill="#052e16" />
      <text x="224" y="552" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#f0fdf4">P1.0</text>

      {/* Iconic DIP-40 Socket & Chip */}
      <g transform="translate(128, 92)">
        <rect x="-4" y="-6" width="112" height="396" rx="4" fill="#1f2937" stroke="#090d14" strokeWidth="2" />
        {Array.from({ length: 20 }).map((_, i) => (
          <g key={i}>
            <rect x={-10} y={8 + i * 19} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
            <rect x={105} y={8 + i * 19} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
          </g>
        ))}
        <rect x="6" y="4" width="92" height="376" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.2" />
        <path d="M 42 4 A 10 10 0 0 0 62 4" fill="#175133" stroke="#475569" strokeWidth="0.9" />
        <text
          x="52"
          y="196"
          fontSize="14"
          fontFamily="monospace"
          fontWeight="900"
          fill="#e2e8f0"
          textAnchor="middle"
          transform="rotate(-90, 52, 196)"
          letterSpacing="2"
        >
          AT89S52 · 8051
        </text>
      </g>

      {/* 11.0592 MHz HC-49S Metallic Crystal */}
      <rect x="134" y="502" width="92" height="28" rx="14" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.3" />
      <text x="180" y="520" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#1e293b" textAnchor="middle">11.0592 MHz</text>

      {/* Tactile RESET Button */}
      <TactileButton compId={compId} name="RST" cx={180} cy={576} capColor="#dc2626" label="RST" labelOffsetY={20} />

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#f0fdf4" />
      ))}
    </svg>
  );
}

/** Microchip PIC16F877A Dev Board — Portrait 360×620 */
export function PIC16F877A_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 360;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.pic16f877a;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Dark Navy-Blue Microchip Dev Board */}
      <rect x="10" y="14" width={vw - 20} height={vh - 28} rx="10" fill="#103d5e" stroke="#082338" strokeWidth="4" />
      <rect x="18" y="22" width={vw - 36} height={vh - 44} rx="7" fill="none" stroke="#7dd3fc" strokeWidth="0.7" opacity="0.24" />

      <MountingHole cx={36} cy={38} r={7} gid={gid} />
      <MountingHole cx={vw - 36} cy={38} r={7} gid={gid} />
      <MountingHole cx={36} cy={vh - 38} r={7} gid={gid} />
      <MountingHole cx={vw - 36} cy={vh - 38} r={7} gid={gid} />

      <text x={vw / 2} y="44" fontSize="13.5" fontFamily="sans-serif" fontWeight="900" fill="#f8fafc" textAnchor="middle" letterSpacing="1.3">
        PIC16F877A
      </text>
      <text x={vw / 2} y="60" fontSize="8" fontFamily="monospace" fill="#bae6fd" textAnchor="middle">
        8-bit PIC RISC · 20 MHz · ICSP
      </text>

      {/* DIP-40 Socket & PIC16F877A Chip */}
      <g transform="translate(128, 92)">
        <rect x="-4" y="-6" width="112" height="396" rx="4" fill="#1f2937" stroke="#090d14" strokeWidth="2" />
        {Array.from({ length: 20 }).map((_, i) => (
          <g key={i}>
            <rect x={-10} y={8 + i * 19} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
            <rect x={105} y={8 + i * 19} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
          </g>
        ))}
        <rect x="6" y="4" width="92" height="376" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.2" />
        <path d="M 42 4 A 10 10 0 0 0 62 4" fill="#103d5e" stroke="#475569" strokeWidth="0.9" />
        <text
          x="52"
          y="196"
          fontSize="14"
          fontFamily="monospace"
          fontWeight="900"
          fill="#e2e8f0"
          textAnchor="middle"
          transform="rotate(-90, 52, 196)"
          letterSpacing="2"
        >
          PIC16F877A
        </text>
      </g>

      {/* 20 MHz Crystal */}
      <rect x="134" y="500" width="92" height="28" rx="14" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.3" />
      <text x="180" y="518" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#1e293b" textAnchor="middle">20.000 MHz</text>

      {/* ICSP 6-pin gold programming header */}
      <g transform="translate(88, 550)">
        <rect x="0" y="0" width="84" height="20" rx="2" fill="#0f172a" stroke="#475569" strokeWidth="0.9" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <circle key={i} cx={10 + i * 12.8} cy={10} r="3.4" fill={`url(#${gid}-gold)`} />
        ))}
        <text x="42" y="32" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#bae6fd" textAnchor="middle">ICSP</text>
      </g>

      {/* MCLR Reset Button & LEDs */}
      <TactileButton compId={compId} name="RST" cx={246} cy={560} capColor="#ef4444" label="MCLR" labelOffsetY={21} />
      <rect id={`${compId}-led-PWR`} className="twin-led twin-status-led" data-color="#ef4444" x="88" y="534" width="13" height="8" rx="2" fill="#ef4444" filter={`url(#${gid}-glow)`} />
      <text x="108" y="541" fontSize="6.5" fontFamily="monospace" fill="#f8fafc">VDD</text>
      <rect id={`${compId}-led-USER`} className="twin-led twin-status-led" data-color="#38bdf8" x="148" y="534" width="13" height="8" rx="2" fill="#082f49" />
      <text x="168" y="541" fontSize="6.5" fontFamily="monospace" fill="#bae6fd">RB0</text>

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#f0f9ff" />
      ))}
    </svg>
  );
}

/** Texas Instruments MSP430G2553 LaunchPad — Portrait 340×620 */
export function MSP430_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 340;
  const vh = 620;
  const pins = BOARD_PIN_MAPS.msp430;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      {/* Signature TI Crimson-Red LaunchPad PCB */}
      <rect x="10" y="14" width={vw - 20} height={vh - 28} rx="12" fill="#9c1c23" stroke="#641116" strokeWidth="4" />
      <rect x="18" y="22" width={vw - 36} height={vh - 44} rx="8" fill="none" stroke="#fca5a5" strokeWidth="0.7" opacity="0.25" />

      {/* eZ430 Emulation Section Divider */}
      <line x1="16" y1="208" x2={vw - 16} y2="208" stroke="#fef2f2" strokeWidth="1.6" strokeDasharray="6 5" opacity="0.85" />
      <text x={vw / 2} y="198" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#fee2e2" textAnchor="middle">
        EMULATION · eZ430
      </text>

      {/* Mini-USB Port */}
      <rect x="128" y="-2" width="84" height="44" rx="4" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="2" />
      <text x="170" y="24" fontSize="8.5" fontFamily="monospace" fontWeight="700" fill="#334155" textAnchor="middle">USB</text>

      {/* Emulator IC */}
      <rect x="132" y="76" width="76" height="58" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1" />
      <text x="170" y="108" fontSize="7" fontFamily="monospace" fill="#cbd5e1" textAnchor="middle">MSP430F1612</text>

      {/* Jumper bridge row */}
      <g transform="translate(118, 156)">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <rect x={i * 22} y={0} width="12" height="22" rx="2" fill="#18181b" stroke="#64748b" strokeWidth="0.8" />
            <circle cx={i * 22 + 6} cy={6} r="2.2" fill={`url(#${gid}-gold)`} />
            <circle cx={i * 22 + 6} cy={16} r="2.2" fill={`url(#${gid}-gold)`} />
          </g>
        ))}
      </g>

      {/* Target MCU Branding */}
      <text x={vw / 2} y="242" fontSize="13.5" fontFamily="sans-serif" fontWeight="900" fill="#fef2f2" textAnchor="middle" letterSpacing="1.2">
        MSP430G2553
      </text>
      <text x={vw / 2} y="256" fontSize="7.5" fontFamily="monospace" fill="#fecaca" textAnchor="middle">
        LaunchPad · 16-bit Ultra-Low-Power
      </text>

      {/* DIP-20 Socket & MCU */}
      <g transform="translate(120, 276)">
        <rect x="-4" y="-4" width="108" height="222" rx="4" fill="#1f2937" stroke="#090d14" strokeWidth="2" />
        {Array.from({ length: 10 }).map((_, i) => (
          <g key={i}>
            <rect x={-10} y={10 + i * 20} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
            <rect x={101} y={10 + i * 20} width="9" height="7" rx="1" fill={`url(#${gid}-metal)`} />
          </g>
        ))}
        <rect x="6" y="4" width="88" height="206" rx="3" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.2" />
        <path d="M 40 4 A 10 10 0 0 0 60 4" fill="#9c1c23" stroke="#475569" strokeWidth="0.8" />
        <text
          x="50"
          y="108"
          fontSize="11.5"
          fontFamily="monospace"
          fontWeight="900"
          fill="#e2e8f0"
          textAnchor="middle"
          transform="rotate(-90, 50, 108)"
          letterSpacing="1.5"
        >
          MSP430G2553
        </text>
      </g>

      {/* Twin User Buttons (P1.3 & RST) */}
      <TactileButton compId={compId} name="USER" cx={106} cy={552} capColor="#1e293b" label="P1.3" labelOffsetY={21} />
      <TactileButton compId={compId} name="RST" cx={234} cy={552} capColor="#1e293b" label="RESET" labelOffsetY={21} />

      {/* Iconic P1.0 Red & P1.6 Green LaunchPad LEDs */}
      <rect id={`${compId}-led-USER`} className="twin-led twin-status-led" data-color="#ef4444" x="138" y="544" width="14" height="9" rx="2" fill="#450a0a" stroke="#f8fafc" strokeWidth="0.6" />
      <text x="145" y="566" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#fef2f2" textAnchor="middle">P1.0</text>
      <rect id={`${compId}-led-PWR`} className="twin-led twin-status-led" data-color="#22c55e" x="188" y="544" width="14" height="9" rx="2" fill="#22c55e" filter={`url(#${gid}-glow)`} />
      <text x="195" y="566" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#fef2f2" textAnchor="middle">P1.6</text>

      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#fef2f2" />
      ))}
    </svg>
  );
}

export function NUCLEO_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 340;
  const vh = 600;
  const pins = BOARD_PIN_MAPS.nucleo || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${vw} ${vh}`} className="overflow-visible select-none digital-twin-board">
      <SharedDefs gid={gid} />
      <rect x="10" y="10" width={vw - 20} height={vh - 20} rx="12" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="3" />
      <rect x="112" y="210" width="116" height="116" rx="4" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.5" />
      <text x="170" y="264" fontSize="11" fontFamily="monospace" fontWeight="700" fill="#38bdf8" textAnchor="middle">STM32F401</text>
      <text x="170" y="280" fontSize="8" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">NUCLEO-64</text>
      <TactileButton compId={compId} name="USER" cx={76} cy={88} capColor="#2563eb" label="B1" labelOffsetY={21} />
      <TactileButton compId={compId} name="RST" cx={264} cy={88} capColor="#334155" label="RST" labelOffsetY={21} />
      {pins.map((p) => (
        <SidePin key={p.name} compId={compId} gid={gid} p={p} vw={vw} vh={vh} textColor="#1e293b" />
      ))}
    </svg>
  );
}

const renderDigit = (compId: string, digitIdx: number, x: number, y: number) => {
  const segs: { name: string; points: string }[] = [
    // Classic beveled 7-segment display geometry (28w x 52h)
    { name: 'a', points: `${x + 6},${y} ${x + 25},${y} ${x + 27.5},${y + 2.5} ${x + 23.5},${y + 5.5} ${x + 7.5},${y + 5.5} ${x + 4},${y + 2.5}` },
    { name: 'b', points: `${x + 28},${y + 3.5} ${x + 30},${y + 6} ${x + 28.5},${y + 23.5} ${x + 25.5},${y + 25.5} ${x + 23},${y + 22.5} ${x + 24.5},${y + 7}` },
    { name: 'c', points: `${x + 25.5},${y + 27} ${x + 28},${y + 29} ${x + 26.5},${y + 46.5} ${x + 23.5},${y + 49} ${x + 21},${y + 45.5} ${x + 22.5},${y + 30}` },
    { name: 'd', points: `${x + 4},${y + 46.5} ${x + 20},${y + 46.5} ${x + 22.5},${y + 49.5} ${x + 19.5},${y + 52} ${x + 2.5},${y + 52} ${x + 0.5},${y + 49.5}` },
    { name: 'e', points: `${x + 2.5},${y + 27} ${x + 5.5},${y + 30} ${x + 4},${y + 45.5} ${x + 0},${y + 48.5} ${x - 2},${y + 46} ${x - 0.5},${y + 29}` },
    { name: 'f', points: `${x + 4.5},${y + 3.5} ${x + 7.5},${y + 7} ${x + 6},${y + 22.5} ${x + 2.5},${y + 25.5} ${x + 0.5},${y + 23} ${x + 2},${y + 6}` },
    { name: 'g', points: `${x + 6.5},${y + 23.2} ${x + 22.2},${y + 23.2} ${x + 24.8},${y + 26} ${x + 21.8},${y + 28.8} ${x + 6.2},${y + 28.8} ${x + 3.6},${y + 26}` },
  ];
  return (
    <g key={digitIdx} id={`${compId}-7seg-digit-${digitIdx}`} transform="skewX(-5)">
      {segs.map((s) => (
        <polygon
          key={s.name}
          id={`${compId}-7seg-${digitIdx}-${s.name}`}
          className="twin-7seg-segment transition-all duration-75"
          points={s.points}
          fill="#261316"
        />
      ))}
      <circle
        id={`${compId}-7seg-${digitIdx}-dp`}
        className="twin-7seg-segment transition-all duration-75"
        cx={x + 32}
        cy={y + 49}
        r="3"
        fill="#261316"
      />
    </g>
  );
};

function shortPmodPinLabel(pinId: string, kind: 'io' | 'power' | 'ground' | string): string {
  if (kind === 'power') return '3V3';
  if (kind === 'ground') return 'GND';
  return pinId.replace('JXADC', 'JX');
}

function PmodHeader({
  x,
  y,
  header,
  compId,
  gid,
  labelPos = 'bottom',
}: {
  x: number;
  y: number;
  header: PmodHeaderDef;
  compId: string;
  gid: string;
  labelPos?: 'bottom' | 'right' | 'left';
}) {
  const { vertical, label, pins } = header;
  const pitch = vertical ? 18 : 16.5;
  const padStart = 12;
  const w = vertical ? 42 : 107;
  const h = vertical ? 114 : 42;
  // Standard Digilent Pmod pin order: Row 0 = pins 1..4, GND(5), 3V3(6); Row 1 = pins 7..10, GND(11), 3V3(12)
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="0" y="0" width={w} height={h} rx="3" fill="#141821" stroke="#475569" strokeWidth="1.4" />
      <rect x="3" y="3" width={w - 6} height={h - 6} rx="1.5" fill="#090c12" />
      {/* Pin-1 chamfer triangle marker */}
      <polygon points="4,4 11,4 4,11" fill={`url(#${gid}-gold)`} opacity="0.95" />
      {pins.map((pin, idx) => {
        const row = idx < 6 ? 0 : 1;
        const col = idx % 6;
        const px = vertical ? 12 + row * 18 : padStart + col * pitch;
        const py = vertical ? padStart + col * pitch : 12 + row * 18;
        const defaultColor =
          pin.kind === 'power'
            ? '#ef4444'
            : pin.kind === 'ground'
              ? '#334155'
              : '#1e293b';
        const shortName = shortPmodPinLabel(pin.id, pin.kind);
        const labelColor =
          pin.kind === 'power' ? '#fca5a5' : pin.kind === 'ground' ? '#94a3b8' : '#e2e8f0';

        return (
          <g key={pin.id} className="twin-ext-pin-group">
            <rect
              id={`${compId}-extpin-${pin.id}`}
              className="twin-ext-pin transition-all duration-100"
              data-kind={pin.kind}
              x={px - 5.2}
              y={py - 5.2}
              width="10.4"
              height="10.4"
              rx="1.6"
              fill={defaultColor}
              stroke="#64748b"
              strokeWidth="0.8"
            />
            <rect
              x={px - 1.9}
              y={py - 1.9}
              width="3.8"
              height="3.8"
              fill={`url(#${gid}-gold)`}
              pointerEvents="none"
            />
            <rect
              id={`${compId}-pin-${pin.id}`}
              className="twin-hitbox pointer-events-auto cursor-pointer"
              x={px - 8}
              y={py - 8}
              width="16"
              height="16"
              fill="transparent"
            >
              <title>{pin.note}</title>
            </rect>
            {vertical ? (
              <text
                id={`${compId}-label-${pin.id}`}
                className="twin-label"
                x={row === 0 ? -6 : w + 6}
                y={py}
                fontSize="8.8"
                fontFamily="monospace"
                fontWeight="800"
                fill={labelColor}
                textAnchor={row === 0 ? 'end' : 'start'}
                dominantBaseline="central"
                pointerEvents="none"
              >
                {shortName}
              </text>
            ) : (
              <text
                id={`${compId}-label-${pin.id}`}
                className="twin-label"
                x={px}
                y={row === 0 ? -5 : h + 10}
                fontSize="8"
                fontFamily="monospace"
                fontWeight="800"
                fill={labelColor}
                textAnchor={row === 0 ? 'start' : 'end'}
                transform={`rotate(-36, ${px}, ${row === 0 ? -5 : h + 10})`}
                pointerEvents="none"
              >
                {shortName}
              </text>
            )}
          </g>
        );
      })}
      {labelPos === 'bottom' && (
        <text x={w / 2} y={h + 33} fontSize="11" fontFamily="monospace" fontWeight="800" fill="#7dd3fc" textAnchor="middle" pointerEvents="none">
          {label}
        </text>
      )}
      {labelPos === 'right' && (
        <text x={w / 2} y={-10} fontSize="11" fontFamily="monospace" fontWeight="800" fill="#7dd3fc" textAnchor="middle" pointerEvents="none">
          {label}
        </text>
      )}
      {labelPos === 'left' && (
        <text x={w / 2} y={-10} fontSize="11" fontFamily="monospace" fontWeight="800" fill="#7dd3fc" textAnchor="middle" pointerEvents="none">
          {label}
        </text>
      )}
    </g>
  );
}

/** Digilent Basys 3 (Xilinx Artix-7 XC7A35T-1CPG236C) — Landscape 980×596 (with framed Pmod pin labels) */
export function BASYS3_SVG({ width, height, compId }: { width: number; height: number; compId: string }) {
  const gid = sanitizeId(compId);
  const vw = 860;
  const vh = 560;
  const outerW = 980;
  const outerH = 596;
  const switchPositions = Array.from({ length: 16 }, (_, idx) => ({
    bit: 15 - idx,
    cx: 90 + idx * (680 / 15),
  }));

  const dpad = [
    { name: 'BTNU', cx: 685, cy: 184, label: 'BTNU', lx: 685, ly: 155, anchor: 'middle' as const },
    { name: 'BTNL', cx: 629, cy: 240, label: 'BTNL', lx: 601, ly: 244, anchor: 'end' as const },
    { name: 'BTNC', cx: 685, cy: 240, label: 'C', lx: 685, ly: 244, anchor: 'middle' as const },
    { name: 'BTNR', cx: 741, cy: 240, label: 'BTNR', lx: 769, ly: 244, anchor: 'start' as const },
    { name: 'BTND', cx: 685, cy: 296, label: 'BTND', lx: 685, ly: 332, anchor: 'middle' as const },
  ];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${outerW} ${outerH}`}
      preserveAspectRatio="xMidYMid meet"
      className="overflow-visible select-none digital-twin-board"
    >
      <defs>
        <filter id="glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3.4" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={`${gid}-glow`} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3.4" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={`${gid}-led-bloom`} x="-140%" y="-140%" width="380%" height="380%">
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id={`${gid}-pcb`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#143a52" />
          <stop offset="45%" stopColor="#0e2c40" />
          <stop offset="100%" stopColor="#081d2c" />
        </linearGradient>
        <linearGradient id={`${gid}-metal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="45%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id={`${gid}-metal-v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id={`${gid}-ic`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#262c36" />
          <stop offset="100%" stopColor="#0e1117" />
        </linearGradient>
        <linearGradient id={`${gid}-bga-sub`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2a5943" />
          <stop offset="100%" stopColor="#163628" />
        </linearGradient>
        <linearGradient id={`${gid}-gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#ca8a04" />
        </linearGradient>
        <linearGradient id={`${gid}-vga`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
        <pattern id={`${gid}-grid-dots`} width="28" height="28" patternUnits="userSpaceOnUse">
          <circle cx="14" cy="14" r="0.65" fill="#38bdf8" opacity="0.1" />
        </pattern>
      </defs>

      {/* Main Board Silhouette & Satin Solder Mask (offset inside outer margins for external pin labels) */}
      <g transform="translate(60, 28)">
      <rect x="6" y="6" width={vw - 12} height={vh - 12} rx="14" fill="#040c14" opacity="0.7" transform="translate(0, 6)" />
      <rect x="6" y="6" width={vw - 12} height={vh - 12} rx="14" fill={`url(#${gid}-pcb)`} stroke="#1d4d6b" strokeWidth="2.5" />
      <rect x="12" y="12" width={vw - 24} height={vh - 24} rx="10" fill={`url(#${gid}-grid-dots)`} />
      <rect x="14" y="14" width={vw - 28} height={vh - 28} rx="9" fill="none" stroke="#93c5fd" strokeWidth="0.8" opacity="0.22" />

      {/* Subtle Copper Routing Traces */}
      <g stroke="#216a8d" strokeWidth="1.2" opacity="0.52" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* Bus from FPGA to bottom LEDs/Switches */}
        {Array.from({ length: 8 }).map((_, i) => (
          <path
            key={`b-${i}`}
            d={`M ${376 + i * 16} 340 V ${362 + (i % 3) * 4} H ${130 + i * 86} V 402`}
          />
        ))}
        {/* Traces to 7-segment display */}
        <path d="M 340 210 H 284" />
        <path d="M 340 222 H 284" />
        <path d="M 340 234 H 284" />
        <path d="M 340 246 H 284" />
        <path d="M 340 258 H 284" />
        {/* Traces to D-pad buttons */}
        <path d="M 520 212 H 600 V 184 H 665" />
        <path d="M 520 228 H 608" />
        <path d="M 520 248 H 584 V 296 H 665" />
        {/* Traces to VGA & USB */}
        <path d="M 412 160 V 96 H 650 V 58" />
        <path d="M 426 160 V 104 H 416 V 60" />
        <path d="M 398 160 V 96 H 310 V 32" />
        <path d="M 442 160 V 96 H 532 V 32" />
        {/* Side Pmods */}
        <path d="M 340 194 H 54 V 210 H 32" />
        <path d="M 520 194 H 806 V 210 H 828" />
      </g>

      {/* Four Brass/Gold M3 Mounting Holes */}
      <MountingHole cx={30} cy={30} r={9} gid={gid} />
      <MountingHole cx={vw - 30} cy={30} r={9} gid={gid} />
      <MountingHole cx={30} cy={vh - 30} r={9} gid={gid} />
      <MountingHole cx={vw - 30} cy={vh - 30} r={9} gid={gid} />

      {/* ─── TOP EDGE HARDWARE ─── */}

      {/* Interactive Power Slide Switch (Top-Left) */}
      <g id={`${compId}-pwr-switch-group`} className="cursor-pointer pointer-events-auto">
        <rect x="60" y="18" width="46" height="22" rx="3" fill="#18181b" stroke="#64748b" strokeWidth="1.2" />
        <rect x="64" y="22" width="38" height="14" rx="1.5" fill="#09090b" />
        <rect
          id={`${compId}-pwr-switch-knob`}
          x="84"
          y="21"
          width="17"
          height="16"
          rx="1.5"
          fill={`url(#${gid}-metal)`}
          stroke="#475569"
          strokeWidth="0.9"
          className="transition-transform duration-150"
        />
        <rect
          id={`${compId}-pin-PWR_SW`}
          className="twin-hitbox"
          x="56"
          y="14"
          width="54"
          height="30"
          fill="transparent"
        />
        <text x="83" y="52" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#cbd5e1" textAnchor="middle">
          POWER
        </text>
      </g>

      {/* PGOOD Red Power LED */}
      <g>
        <rect x="115" y="23" width="14" height="10" rx="1.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
        <rect
          id={`${compId}-led-PWR`}
          className="twin-status-led transition-all duration-100"
          data-color="#ef4444"
          x="117.5"
          y="25"
          width="9"
          height="6"
          rx="1"
          fill="#ef4444"
          filter={`url(#${gid}-glow)`}
        />
        <text x="122" y="45" fontSize="6" fontFamily="monospace" fontWeight="700" fill="#fca5a5" textAnchor="middle">
          PWR
        </text>
      </g>

      {/* Micro-USB PROG / UART Port */}
      <g>
        <rect x="148" y="-4" width="58" height="44" rx="3" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.5" />
        <rect x="155" y="4" width="44" height="28" rx="1.5" fill="none" stroke="#ffffff" strokeWidth="0.9" opacity="0.5" />
        <text x="177" y="23" fontSize="7.5" fontFamily="monospace" fontWeight="800" fill="#1e293b" textAnchor="middle">
          PROG
        </text>
        <text x="177" y="51" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#cbd5e1" textAnchor="middle">
          USB-UART
        </text>
      </g>

      {/* JP1 Mode Select Jumper */}
      <g transform="translate(222, 14)">
        <rect x="0" y="0" width="26" height="38" rx="2" fill="#18181b" stroke="#475569" strokeWidth="0.8" />
        {[0, 1, 2].map((r) => (
          <g key={r}>
            <circle cx="8" cy={8 + r * 11} r="2.2" fill={`url(#${gid}-gold)`} />
            <circle cx="18" cy={8 + r * 11} r="2.2" fill={`url(#${gid}-gold)`} />
          </g>
        ))}
        <rect x="4" y="14" width="18" height="9" rx="1" fill="#2563eb" opacity="0.85" />
        <text x="13" y="48" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#cbd5e1" textAnchor="middle">JP1</text>
      </g>

      {/* Interactive External Pmod Headers: JA (Top-Left), JB (Top-Right) */}
      <PmodHeader x={256} y={-4} header={BASYS3_PMOD_HEADERS[0]} compId={compId} gid={gid} labelPos="bottom" />
      <PmodHeader x={480} y={-4} header={BASYS3_PMOD_HEADERS[1]} compId={compId} gid={gid} labelPos="bottom" />

      {/* USB-A HID Host Port */}
      <g>
        <rect x="376" y="-8" width="90" height="68" rx="3" fill={`url(#${gid}-metal)`} stroke="#475569" strokeWidth="1.8" />
        <rect x="383" y="0" width="76" height="52" rx="1.5" fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.45" />
        <rect x="394" y="54" width="54" height="6" fill="#334155" />
        <text x="421" y="28" fontSize="8.5" fontFamily="monospace" fontWeight="800" fill="#1e293b" textAnchor="middle">
          USB HOST
        </text>
        <text x="421" y="40" fontSize="6.5" fontFamily="monospace" fill="#475569" textAnchor="middle">
          HID
        </text>
      </g>

      {/* Authentic Blue VGA DB-15 Connector */}
      <g>
        <rect x="598" y="-8" width="136" height="56" rx="4" fill={`url(#${gid}-vga)`} stroke="#0f172a" strokeWidth="1.6" />
        <rect x="614" y="4" width="104" height="32" rx="4" fill="#172554" stroke="#60a5fa" strokeWidth="0.9" />
        {/* DB-15 3 rows of 5 pin holes */}
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3, 4].map((c) => (
            <circle
              key={`vga-${r}-${c}`}
              cx={630 + c * 17 + (r === 1 ? 4 : 0)}
              cy={12 + r * 8}
              r="2.1"
              fill="#020617"
              stroke="#93c5fd"
              strokeWidth="0.5"
            />
          ))
        )}
        {/* Silver hex screw standoffs */}
        <circle cx="607" cy="20" r="5" fill={`url(#${gid}-metal)`} stroke="#334155" strokeWidth="0.9" />
        <circle cx="725" cy="20" r="5" fill={`url(#${gid}-metal)`} stroke="#334155" strokeWidth="0.9" />
        <text x="666" y="61" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#e2e8f0" textAnchor="middle">
          VGA · 12-BIT
        </text>
      </g>

      {/* PROGB Button & DONE Green LED (Top-Right) */}
      <TactileButton compId={compId} name="PROGB" cx={768} cy={36} capColor="#334155" label="PROG" labelOffsetY={21} />
      <g>
        <rect x="761" y="72" width="14" height="10" rx="1.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
        <rect
          id={`${compId}-led-DONE`}
          className="twin-status-led transition-all duration-100"
          data-color="#22c55e"
          x="763.5"
          y="74"
          width="9"
          height="6"
          rx="1"
          fill="#052e16"
        />
        <text x="768" y="94" fontSize="6" fontFamily="monospace" fontWeight="700" fill="#86efac" textAnchor="middle">
          DONE
        </text>
      </g>

      {/* Interactive External Side Pmod Headers: JXADC (Left) & JC (Right) */}
      <PmodHeader x={-4} y={180} header={BASYS3_PMOD_HEADERS[3]} compId={compId} gid={gid} labelPos="right" />
      <PmodHeader x={vw - 38} y={180} header={BASYS3_PMOD_HEADERS[2]} compId={compId} gid={gid} labelPos="left" />

      {/* ─── BRANDING SILKSCREEN ─── */}
      <g transform="translate(430, 108)">
        <text x="0" y="0" fontSize="11" fontFamily="sans-serif" fill="#cbd5e1" fontWeight="700" letterSpacing="3.5" textAnchor="middle">
          DIGILENT
        </text>
        <text x="0" y="27" fontSize="26" fontFamily="sans-serif" fill="#f8fafc" fontWeight="900" letterSpacing="3" textAnchor="middle">
          BASYS 3
        </text>
        <text x="0" y="42" fontSize="8" fontFamily="monospace" fill="#7dd3fc" letterSpacing="1.2" textAnchor="middle">
          ARTIX-7 FPGA TRAINER BOARD
        </text>
      </g>

      {/* ─── LEFT CENTER: 4-DIGIT 7-SEGMENT DISPLAY ─── */}
      <g transform="translate(80, 192)">
        <text x="104" y="-9" fontSize="7.5" fontFamily="monospace" fontWeight="700" fill="#cbd5e1" textAnchor="middle" letterSpacing="0.8">
          4-DIGIT 7-SEGMENT DISPLAY
        </text>
        {/* Matte Dark Smoked Acrylic Module */}
        <rect x="0" y="0" width="208" height="84" rx="5" fill="#0d1016" stroke="#334155" strokeWidth="1.8" />
        <rect x="5" y="5" width="198" height="74" rx="3" fill="#06070a" stroke="#1e293b" strokeWidth="0.9" />
        {/* Beveled Digits */}
        {renderDigit(compId, 0, 22, 16)}
        {renderDigit(compId, 1, 68, 16)}
        {renderDigit(compId, 2, 114, 16)}
        {renderDigit(compId, 3, 160, 16)}
        {/* Anode Silkscreen Labels */}
        {['AN3', 'AN2', 'AN1', 'AN0'].map((an, i) => (
          <text key={an} x={34 + i * 46} y="97" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">
            {an}
          </text>
        ))}
      </g>

      {/* ─── CENTER: XILINX ARTIX-7 XC7A35T-1CPG236C BGA PACKAGE ─── */}
      <g transform="translate(340, 162)">
        {/* Surrounding SMD decoupling capacitors */}
        {Array.from({ length: 10 }).map((_, i) => (
          <g key={`cap-${i}`}>
            <rect x={16 + i * 15} y={-9} width="7" height="4" rx="0.6" fill="#b45309" stroke={`url(#${gid}-metal)`} strokeWidth="0.6" />
            <rect x={16 + i * 15} y={185} width="7" height="4" rx="0.6" fill="#b45309" stroke={`url(#${gid}-metal)`} strokeWidth="0.6" />
            <rect x={-9} y={16 + i * 15} width="4" height="7" rx="0.6" fill="#b45309" stroke={`url(#${gid}-metal)`} strokeWidth="0.6" />
            <rect x={185} y={16 + i * 15} width="4" height="7" rx="0.6" fill="#b45309" stroke={`url(#${gid}-metal)`} strokeWidth="0.6" />
          </g>
        ))}

        {/* BGA Substrate Carrier */}
        <rect x="0" y="0" width="180" height="180" rx="5" fill={`url(#${gid}-bga-sub)`} stroke="#4ade80" strokeWidth="0.7" strokeOpacity="0.25" />
        {/* Pin-1 Gold Corner Triangle */}
        <polygon points="8,8 22,8 8,22" fill={`url(#${gid}-gold)`} />

        {/* Inner Matte Epoxy Die Package */}
        <rect x="20" y="20" width="140" height="140" rx="4" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="1.6" />
        <rect x="26" y="26" width="128" height="128" rx="2" fill="none" stroke="#64748b" strokeWidth="0.7" opacity="0.45" />

        {/* Laser-Etched Silicon Markings */}
        <text x="90" y="66" fontSize="11" fontFamily="sans-serif" fontWeight="900" fill="#cbd5e1" letterSpacing="2.2" textAnchor="middle">
          XILINX
        </text>
        <text x="90" y="88" fontSize="16" fontFamily="sans-serif" fontWeight="900" fill="#f8fafc" letterSpacing="1.5" textAnchor="middle">
          ARTIX-7
        </text>
        <text x="90" y="108" fontSize="10.5" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">
          XC7A35T
        </text>
        <text x="90" y="123" fontSize="8" fontFamily="monospace" fill="#64748b" textAnchor="middle">
          -1CPG236C
        </text>
        <text x="90" y="139" fontSize="6.5" fontFamily="monospace" fill="#475569" textAnchor="middle">
          33,280 LC · 100 MHz
        </text>
      </g>

      {/* Support Passives: 100 MHz Crystal, SPI Flash, Power Inductors */}
      <g>
        <rect x="538" y="166" width="38" height="24" rx="2" fill={`url(#${gid}-metal-v)`} stroke="#475569" strokeWidth="1" />
        <text x="557" y="180" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#0f172a" textAnchor="middle">100M</text>
        <text x="557" y="199" fontSize="5.5" fontFamily="monospace" fill="#cbd5e1" textAnchor="middle">Y1</text>

        <rect x="296" y="294" width="30" height="26" rx="2" fill={`url(#${gid}-ic)`} stroke="#475569" strokeWidth="0.9" />
        <text x="311" y="310" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">FLASH</text>

        {[106, 152, 198].map((lx, i) => (
          <g key={lx}>
            <rect x={lx} y="308" width="34" height="28" rx="3" fill="#27272a" stroke="#52525b" strokeWidth="1.2" />
            <text x={lx + 17} y="325" fontSize="6" fontFamily="monospace" fontWeight="700" fill="#a1a1aa" textAnchor="middle">
              {i === 0 ? '2R2' : i === 1 ? '4R7' : '1R5'}
            </text>
          </g>
        ))}
        <text x="169" y="348" fontSize="6" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">
          REGULATORS · 3.3V / 1.8V / 1.0V
        </text>
      </g>

      {/* ─── RIGHT CENTER: 5-WAY CROSS D-PAD PUSHBUTTONS ─── */}
      <g>
        <text x="685" y="138" fontSize="9" fontFamily="monospace" fontWeight="800" fill="#cbd5e1" textAnchor="middle" letterSpacing="0.8">
          PUSHBUTTONS
        </text>
        {dpad.map((b) => (
          <g key={b.name}>
            <g id={`${compId}-btn-${b.name}`} className="twin-button cursor-pointer pointer-events-auto">
              <g transform={`translate(${b.cx}, ${b.cy})`}>
                {/* Metallic tactile switch frame & recessed well */}
                <rect x="-18" y="-18" width="36" height="36" rx="5" fill="#e2e8f0" stroke="#475569" strokeWidth="1.4" />
                <rect x="-15" y="-15" width="30" height="30" rx="3" fill="#1e293b" />
                <circle cx="0" cy="0" r="12" fill="#090d16" stroke="#334155" strokeWidth="0.9" />
                <circle cx="0" cy="2.6" r="10.4" fill="#020617" opacity="0.72" pointerEvents="none" />
                {/* 3D Animated Plunger Cap */}
                <g id={`${compId}-btn-cap-${b.name}`} className="twin-btn-cap transition-transform duration-75 ease-out">
                  <circle
                    cx="0"
                    cy="0"
                    r="10.8"
                    fill="#52525b"
                    stroke="#0f172a"
                    strokeWidth="1.2"
                    id={`${compId}-btn-handle-${b.name}`}
                    className="transition-colors duration-75"
                  />
                  <circle cx="-2.6" cy="-2.6" r="2.4" fill="#ffffff" opacity="0.26" pointerEvents="none" />
                </g>
                <rect
                  id={`${compId}-pin-${b.name}`}
                  className="twin-hitbox"
                  x="-22"
                  y="-22"
                  width="44"
                  height="44"
                  fill="transparent"
                />
              </g>
            </g>
            {b.name !== 'BTNC' ? (
              <text
                id={`${compId}-label-${b.name}`}
                className="twin-label"
                x={b.lx}
                y={b.ly}
                fontSize="10.5"
                fontFamily="monospace"
                fontWeight="800"
                fill="#f1f5f9"
                textAnchor={b.anchor}
                pointerEvents="none"
              >
                {b.label}
              </text>
            ) : (
              <text
                id={`${compId}-label-${b.name}`}
                className="twin-label"
                x={b.cx}
                y={b.cy + 3.5}
                fontSize="10"
                fontFamily="monospace"
                fontWeight="900"
                fill="#ffffff"
                textAnchor="middle"
                pointerEvents="none"
              >
                C
              </text>
            )}
          </g>
        ))}
      </g>

      {/* Subtle Divider Line Above I/O Bank */}
      <line x1="60" y1="366" x2={vw - 60} y2="366" stroke="#38bdf8" strokeWidth="0.7" opacity="0.2" />

      {/* ─── BOTTOM ZONE: 16 LEDs (LD15..LD0) & 16 SLIDE SWITCHES (SW15..SW0) ─── */}
      <text x="50" y="458" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#86efac" textAnchor="middle">
        ON ▲
      </text>
      <text x="50" y="484" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">
        OFF ▼
      </text>
      <text x={vw - 50} y="458" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#86efac" textAnchor="middle">
        ▲ ON
      </text>
      <text x={vw - 50} y="484" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#94a3b8" textAnchor="middle">
        ▼ OFF
      </text>

      {switchPositions.map(({ bit, cx }) => {
        const ldName = `LD${bit}`;
        const swName = `SW${bit}`;
        return (
          <g key={bit} className="twin-pin-group">
            {/* LED Silkscreen Label */}
            <text
              id={`${compId}-label-${ldName}`}
              className="twin-label"
              x={cx}
              y={392}
              fontSize="9.2"
              fontFamily="monospace"
              fontWeight="800"
              fill="#cbd5e1"
              textAnchor="middle"
              pointerEvents="none"
            >
              {ldName}
            </text>

            {/* SMD 0603 Green LED Package */}
            <g>
              <rect x={cx - 10} y={401} width="20" height="14" rx="2" fill="#0f172a" stroke="#64748b" strokeWidth="0.9" />
              <rect x={cx - 10} y={403} width="3" height="10" fill={`url(#${gid}-gold)`} />
              <rect x={cx + 7} y={403} width="3" height="10" fill={`url(#${gid}-gold)`} />
              <rect
                id={`${compId}-led-${ldName}`}
                className="twin-led transition-all duration-75"
                x={cx - 6.5}
                y={403.5}
                width="13"
                height="9"
                rx="1.5"
                fill="#13251a"
                stroke="#1e293b"
                strokeWidth="0.6"
              />
              <rect
                id={`${compId}-pin-${ldName}`}
                className="twin-hitbox pointer-events-auto cursor-pointer"
                x={cx - 16}
                y={395}
                width="32"
                height="26"
                fill="transparent"
              />
            </g>

            {/* Physical Slide Switch */}
            <g id={`${compId}-switch-${swName}`} className="twin-switch pointer-events-auto cursor-pointer">
              {/* Molded Black Switch Housing */}
              <rect x={cx - 12} y={442} width="24" height="50" rx="2.5" fill="#18181b" stroke="#52525b" strokeWidth="1.2" />
              {/* Recessed Travel Channel */}
              <rect x={cx - 7} y={447} width="14" height="40" rx="1.5" fill="#05070a" />
              {/* ON-slot illuminated strip (visible under handle when flipped UP) */}
              <rect
                id={`${compId}-switch-ind-${swName}`}
                x={cx - 5}
                y={469}
                width="10"
                height="15"
                rx="1"
                fill="#0b1f14"
                className="transition-colors duration-100"
              />
              {/* Metallic Brushed Slider Knob */}
              <rect
                id={`${compId}-switch-handle-${swName}`}
                className="transition-transform duration-100 ease-out"
                x={cx - 9}
                y={470}
                width="18"
                height="17"
                rx="1.8"
                fill={`url(#${gid}-metal-v)`}
                stroke="#1e293b"
                strokeWidth="1"
              />
              {/* Generous Touch-Friendly Hitbox */}
              <rect
                id={`${compId}-pin-${swName}`}
                className="twin-hitbox pointer-events-auto cursor-pointer"
                x={cx - 19}
                y={434}
                width="38"
                height="66"
                fill="transparent"
              />
            </g>

            {/* Switch Silkscreen Label */}
            <text
              id={`${compId}-label-${swName}`}
              className="twin-label"
              x={cx}
              y={512}
              fontSize="9.2"
              fontFamily="monospace"
              fontWeight="800"
              fill="#f1f5f9"
              textAnchor="middle"
              pointerEvents="none"
            >
              {swName}
            </text>
          </g>
        );
      })}
      </g>
    </svg>
  );
}

export type SupportedBoardFamily =
  | 'esp32'
  | 'stm32'
  | 'nucleo'
  | 'avr'
  | 'rp2040'
  | '8051'
  | 'pic'
  | 'msp430'
  | 'fpga';

export function resolveBoardFamily(id: string | null | undefined): SupportedBoardFamily {
  const lower = (id || '').toLowerCase();
  if (lower.includes('esp32')) return 'esp32';
  if (lower.includes('nucleo')) return 'nucleo';
  if (lower.includes('stm32') || lower.includes('f103') || lower.includes('f401') || lower.includes('f407') || lower.includes('f446')) return 'stm32';
  if (lower.includes('rp2040') || lower.includes('pico')) return 'rp2040';
  if (lower.includes('8051') || lower.includes('80c51') || lower.includes('at89') || lower.includes('mcs')) return '8051';
  if (lower.includes('pic16') || lower.includes('pic')) return 'pic';
  if (lower.includes('msp430')) return 'msp430';
  if (lower.includes('uno') || lower.includes('avr') || lower.includes('atmega') || lower.includes('arduino')) return 'avr';
  return 'fpga';
}

export function getBoardDimensions(boardKey: string | null | undefined): { width: number; height: number } {
  const family = resolveBoardFamily(boardKey);
  switch (family) {
    case 'esp32': return { width: 340, height: 620 };
    case 'stm32': return { width: 380, height: 620 };
    case 'nucleo': return { width: 340, height: 600 };
    case 'avr': return { width: 640, height: 460 };
    case 'rp2040': return { width: 320, height: 620 };
    case '8051': return { width: 360, height: 620 };
    case 'pic': return { width: 360, height: 620 };
    case 'msp430': return { width: 340, height: 620 };
    default: return { width: 980, height: 596 };
  }
}

export function renderDigitalTwinBoard(
  boardKey: string | null | undefined,
  compId = 'dt'
): React.ReactElement {
  const family = resolveBoardFamily(boardKey);
  const { width, height } = getBoardDimensions(boardKey);
  switch (family) {
    case 'esp32':
      return <ESP32_SVG width={width} height={height} compId={compId} />;
    case 'stm32':
      return <STM32_SVG width={width} height={height} compId={compId} />;
    case 'nucleo':
      return <NUCLEO_SVG width={width} height={height} compId={compId} />;
    case 'avr':
      return <UNO_SVG width={width} height={height} compId={compId} />;
    case 'rp2040':
      return <PICO_SVG width={width} height={height} compId={compId} />;
    case '8051':
      return <MCS8051_SVG width={width} height={height} compId={compId} />;
    case 'pic':
      return <PIC16F877A_SVG width={width} height={height} compId={compId} />;
    case 'msp430':
      return <MSP430_SVG width={width} height={height} compId={compId} />;
    default:
      return <BASYS3_SVG width={width} height={height} compId={compId} />;
  }
}
