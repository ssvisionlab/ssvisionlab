import React, { useState, useEffect, useRef } from 'react';
import { Eye, Activity, MousePointer, Hand, ZoomIn, ZoomOut, Trash2 } from 'lucide-react';
import { NetlistGraph } from '../core/NetlistGraph';
import { Scheduler } from '../core/Scheduler';
import { GridEngine } from '../core/GridEngine';
import LogicAnalyzer from './LogicAnalyzer';
import { ResistorSVG, CapacitorSVG } from './PassiveComponents';
import type { Component, Wire, ChannelTrace, TraceSample } from '../types';

const NETLIST = new NetlistGraph();
const SIMULATOR = new Scheduler(NETLIST);

// STUNNING VECTOR COMPONENT: LED
interface LEDVectorProps {
  color?: string;
  glowing?: boolean;
}

interface WireStartState {
  componentId: string;
  pinName: string;
  x: number;
  y: number;
}

const toRuntimeWire = (wire: Pick<Wire, 'id' | 'from' | 'fromPin' | 'to' | 'toPin' | 'color'> & Partial<Pick<Wire, 'startComponentId' | 'startPin' | 'endComponentId' | 'endPin' | 'segments' | 'style' | 'selected'>>): Wire => ({
  id: wire.id,
  from: wire.from,
  fromPin: wire.fromPin,
  to: wire.to,
  toPin: wire.toPin,
  color: wire.color,
  startComponentId: wire.startComponentId ?? wire.from,
  startPin: wire.startPin ?? wire.fromPin,
  endComponentId: wire.endComponentId ?? wire.to,
  endPin: wire.endPin ?? wire.toPin,
  segments: wire.segments,
  style: wire.style,
  selected: wire.selected,
});

function LEDVector({ color, glowing }: LEDVectorProps) {
  const activeColor = color || '#ef4444';
  return (
    <svg width="40" height="80" viewBox="0 0 40 80" style={{ overflow: 'visible' }}>
      {glowing && (
        <>
          {/* Intense Outer Glow Aura */}
          <circle cx="20" cy="20" r="32" fill={activeColor} opacity="0.45" style={{ filter: 'blur(10px)' }} />
          {/* Saturated Mid Glow */}
          <circle cx="20" cy="20" r="16" fill={activeColor} opacity="0.8" style={{ filter: 'blur(3px)' }} />
          {/* Brilliant Inner Hotspot */}
          <circle cx="20" cy="18" r="6" fill="#ffffff" opacity="0.95" style={{ filter: 'blur(1px)' }} />
        </>
      )}
      {/* Lead wire legs extending down straight to y=70 */}
      <line x1="10" y1="35" x2="10" y2="70" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="30" y1="35" x2="30" y2="70" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      
      {/* LED bulb dome (5mm standard shape) */}
      <path 
        d="M 7 32 V 18 A 13 13 0 0 1 33 18 V 32 Z" 
        fill={glowing ? activeColor : '#334155'} 
        stroke="#0f172a" 
        strokeWidth="1.5" 
      />
      {/* Bottom rim flat band */}
      <rect 
        x="5" 
        y="32" 
        width="30" 
        height="4" 
        rx="1" 
        fill={glowing ? activeColor : '#334155'} 
        stroke="#0f172a" 
        strokeWidth="1" 
      />
      {/* Tiny internal wire frame reflection */}
      <path 
        d="M 15 28 L 17 22 M 25 28 L 22 18" 
        stroke={glowing ? '#ffffff' : '#475569'} 
        strokeWidth="1" 
        opacity={glowing ? 0.8 : 0.4} 
      />
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: SWITCH
interface SwitchVectorProps {
  toggled?: boolean;
  onClick?: () => void;
}
function SwitchVector({ toggled, onClick }: SwitchVectorProps) {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible', cursor: 'pointer' }} onClick={onClick}>
      <line x1="10" y1="20" x2="10" y2="30" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="50" y1="20" x2="50" y2="30" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="4" y="2" width="52" height="18" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
      <rect x="8" y="4" width="44" height="14" rx="1" fill="#475569" />
      <rect x="12" y="8" width="36" height="6" rx="1" fill="#0f172a" />
      <rect x={toggled ? 32 : 12} y="5" width="16" height="12" rx="1.5" fill="#ef4444" stroke="#b91c1c" strokeWidth="1" style={{ transition: 'all 0.15s' }} />
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: PUSHBUTTON
interface ButtonVectorProps {
  pressed?: boolean;
}
function ButtonVector({ pressed }: ButtonVectorProps) {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" style={{ overflow: 'visible' }}>
      {/* 4 Metallic legs / leads */}
      <path d="M 2 8 L 8 8 M 2 32 L 8 32" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
      <path d="M 32 8 L 38 8 M 32 32 L 38 32" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
      
      {/* Plastic base housing */}
      <rect x="8" y="4" width="24" height="32" rx="3" fill="#18181b" stroke="#27272a" strokeWidth="1.5" />
      
      {/* Metal top plate */}
      <rect x="10" y="6" width="20" height="28" rx="2" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1" />
      {/* Metal rivets in 4 corners */}
      <circle cx="12" cy="8" r="1" fill="#475569" />
      <circle cx="28" cy="8" r="1" fill="#475569" />
      <circle cx="12" cy="32" r="1" fill="#475569" />
      <circle cx="28" cy="32" r="1" fill="#475569" />

      {/* Button plunger */}
      <circle cx="20" cy="20" r="8" fill="#e11d48" stroke="#be123c" strokeWidth="1" />
      <circle cx="20" cy="20" r={pressed ? 5 : 6} fill="#f43f5e" />
      {/* Plunger shadow glow when pressed */}
      {pressed && (
        <circle cx="20" cy="20" r="10" fill="#f43f5e" opacity="0.3" style={{ filter: 'blur(1.5px)' }} />
      )}
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: HALF-SIZE BREADBOARD
function BreadboardVector() {
  return (
    <svg width="240" height="160" viewBox="0 0 240 160" style={{ overflow: 'visible' }}>
      <rect x="2" y="2" width="236" height="156" rx="5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
      
      {/* Rails & Dividers */}
      <rect x="2" y="80" width="236" height="6" fill="#e2e8f0" />
      <line x1="12" y1="20" x2="228" y2="20" stroke="#ef4444" strokeWidth="1.5" />
      <line x1="12" y1="40" x2="228" y2="40" stroke="#3b82f6" strokeWidth="1.5" />
      
      {/* Draw pin holes centered at exact offsets */}
      {Array.from({ length: 18 }).map((_, col) => {
        const cx = 20 + col * 12;
        return (
          <g key={col}>
            {/* Rails */}
            <circle cx={cx} cy="20" r="1.5" fill="#475569" />
            <circle cx={cx} cy="40" r="1.5" fill="#475569" />
            {/* Row holes */}
            <circle cx={cx} cy="60" r="1.5" fill="#475569" />
            <circle cx={cx} cy="70" r="1.5" fill="#475569" />
            <circle cx={cx} cy="94" r="1.5" fill="#475569" />
            <circle cx={cx} cy="104" r="1.5" fill="#475569" />
            <circle cx={cx} cy="114" r="1.5" fill="#475569" />
            <circle cx={cx} cy="128" r="1.5" fill="#475569" />
            <circle cx={cx} cy="138" r="1.5" fill="#475569" />
          </g>
        );
      })}
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: LCD1602 SCREEN
interface LCD1602VectorProps {
  active?: boolean;
}
function LCD1602Vector({ active }: LCD1602VectorProps) {
  return (
    <svg width="200" height="90" viewBox="0 0 200 90" style={{ overflow: 'visible' }}>
      <rect x="2" y="2" width="196" height="86" rx="4" fill="#14532d" stroke="#166534" strokeWidth="2" />
      {Array.from({ length: 4 }).map((_, i) => (
        <circle key={i} cx={20 + i * 20} cy="10" r="2.5" fill="#fbbf24" stroke="#b45309" strokeWidth="0.5" />
      ))}
      <rect x="20" y="20" width="160" height="55" rx="2" fill="#1e293b" />
      <rect x="25" y="25" width="150" height="45" fill={active ? '#0284c7' : '#1e3a8a'} />
      <text x="31" y="42" fontFamily="monospace" fontSize="10" fill="#e0f2fe" fontWeight="bold">
        {active ? 'SS Vision Lab' : 'LCD1602 I2C'}
      </text>
      <text x="31" y="58" fontFamily="monospace" fontSize="9" fill="#93c5fd">
        {active ? 'Simulator Active' : 'Offline'}
      </text>
    </svg>
  );
}

// HIGH-FIDELITY VECTOR BOARDS WITH BUILT-IN EXPLICIT PIN LABELS
export function UNO_SVG({ width, height, pinStates, compId }: { width: number; height: number; pinStates: Record<string, boolean>; compId: string }) {
  const pins = BOARD_PIN_MAPS['uno'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none">
      {/* Blue circuit board base */}
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="2.5" />
      
      {/* ATMega328 Chip */}
      <rect x="90" y="130" width="140" height="40" rx="2" fill="#0f172a" stroke="#1e293b" strokeWidth="1" />
      <text x="160" y="154" fontSize="8" fontFamily="monospace" fill="#64748b" fontWeight="bold" textAnchor="middle">ATMEGA328P</text>
      
      {/* Crystal and components */}
      <rect x="35" y="120" width="12" height="30" rx="2" fill="#94a3b8" />
      <rect x="15" y="25" width="40" height="30" rx="2" fill="#f1f5f9" stroke="#cbd5e1" />
      <text x="35" y="43" fontSize="6" fontFamily="monospace" fill="#475569" textAnchor="middle">USB</text>

      {/* Render Pin Headers and Labels */}
      {pins.map(p => {
        const isTop = p.y < 50;
        const active = pinStates[`${compId}_${p.name}`];
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        const textY = isTop ? rawY + 14 : rawY - 14;
        const angle = isTop ? 90 : -90;
        return (
          <g key={p.name}>
            <rect 
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill={active ? '#22c55e' : '#0f172a'} 
              stroke="#334155" 
              strokeWidth="1" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#1e293b" />
            <text
              x={rawX}
              y={textY}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill={active ? '#4ade80' : '#e2e8f0'}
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

export function STM32_SVG({ width, height, pinStates, compId }: { width: number; height: number; pinStates: Record<string, boolean>; compId: string }) {
  const pins = BOARD_PIN_MAPS['stm32'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none">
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
        const active = pinStates[`${compId}_${p.name}`];
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name}>
            <rect 
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill={active ? '#22c55e' : '#1e293b'} 
              stroke="#475569" 
              strokeWidth="0.8" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <text
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill={active ? '#22c55e' : '#f8fafc'}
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

export function ESP32_SVG({ width, height, pinStates, compId }: { width: number; height: number; pinStates: Record<string, boolean>; compId: string }) {
  const pins = BOARD_PIN_MAPS['esp32'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none">
      <rect x="0" y="0" width={width} height={height} rx="4" fill="#18181b" stroke="#27272a" strokeWidth="2" />
      <rect x="25" y="30" width="90" height="100" rx="2" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1" />
      <rect x="25" y="30" width="90" height="20" fill="#09090b" />
      <text x="70" y="85" fontSize="8" fontFamily="sans-serif" fill="#1e293b" fontWeight="bold" textAnchor="middle">ESP-WROOM-32</text>
      <text x="70" y="98" fontSize="7" fontFamily="sans-serif" fill="#475569" textAnchor="middle">Wi-Fi + BT</text>
      <rect x="55" y="180" width="30" height="30" rx="1" fill="#27272a" />
      <text x="70" y="198" fontSize="6" fontFamily="sans-serif" fill="#a1a1aa" textAnchor="middle">CP2102</text>
      {pins.map(p => {
        const isLeft = p.x < 50;
        const active = pinStates[`${compId}_${p.name}`];
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name}>
            <rect 
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill={active ? '#22c55e' : '#27272a'} 
              stroke="#4b5563" 
              strokeWidth="0.8" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <text
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill={active ? '#22c55e' : '#e4e4e7'}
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

export function NUCLEO_SVG({ width, height, pinStates, compId }: { width: number; height: number; pinStates: Record<string, boolean>; compId: string }) {
  const pins = BOARD_PIN_MAPS['nucleo'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none">
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2.5" />
      <rect x="100" y="140" width="80" height="80" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
      <text x="140" y="180" fontSize="9" fontFamily="sans-serif" fill="#38bdf8" fontWeight="bold" textAnchor="middle">STM32F401</text>
      <circle cx="40" cy="30" r="10" fill="#3b82f6" />
      <circle cx="240" cy="30" r="10" fill="#64748b" />
      <text x="40" y="33" fontSize="8" fill="#fff" fontWeight="bold" textAnchor="middle">B1</text>
      <text x="240" y="33" fontSize="8" fill="#fff" fontWeight="bold" textAnchor="middle">RST</text>
      {pins.map(p => {
        const isLeft = p.x < 50;
        const active = pinStates[`${compId}_${p.name}`];
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        return (
          <g key={p.name}>
            <rect 
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1" 
              fill={active ? '#22c55e' : '#1e293b'} 
              stroke="#475569" 
              strokeWidth="1" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <text
              x={isLeft ? rawX + 10 : rawX - 10}
              y={rawY + 3}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill={active ? '#22c55e' : '#334155'}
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

export function BASYS3_SVG({ width, height, pinStates, compId }: { width: number; height: number; pinStates: Record<string, boolean>; compId: string }) {
  const pins = BOARD_PIN_MAPS['basys3'] || [];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none pointer-events-none">
      <rect x="0" y="0" width={width} height={height} rx="8" fill="#064e3b" stroke="#047857" strokeWidth="2.5" />
      <rect x="150" y="110" width="80" height="80" rx="3" fill="#18181b" stroke="#27272a" strokeWidth="1.5" />
      <text x="190" y="150" fontSize="9" fontFamily="sans-serif" fill="#f4f4f5" fontWeight="bold" textAnchor="middle">Artix-7</text>
      <text x="190" y="165" fontSize="6.5" fontFamily="monospace" fill="#71717a" textAnchor="middle">XC7A35T</text>
      <rect x="140" y="20" width="100" height="40" rx="2" fill="#09090b" stroke="#27272a" />
      <text x="190" y="45" fontSize="18" fontFamily="monospace" fill="#ef4444" fontWeight="bold" textAnchor="middle" letterSpacing="4">8.8.8.8.</text>
      {pins.map(p => {
        const isTop = p.y < 50;
        const active = pinStates[`${compId}_${p.name}`];
        const rawX = (p.x / 100) * width;
        const rawY = (p.y / 100) * height;
        
        // For Basys 3:
        // Top pins (like GND) should go downwards into the board (+14px, 90 deg)
        // Switch/LED pins at y=78 or y=92 should go upwards into the board (-14px, -90 deg)
        const textY = isTop ? rawY + 14 : rawY - 14;
        const angle = isTop ? 90 : -90;
        
        return (
          <g key={p.name}>
            <rect 
              x={rawX - 5} 
              y={rawY - 5} 
              width="10" 
              height="10" 
              rx="1.5" 
              fill={active ? '#22c55e' : '#1f2937'} 
              stroke="#4b5563" 
              strokeWidth="1" 
            />
            <circle cx={rawX} cy={rawY} r="1.5" fill="#000" />
            <text
              x={rawX}
              y={textY}
              fontSize="7.5"
              fontFamily="monospace"
              fontWeight="extrabold"
              fill={active ? '#4ade80' : '#e2e8f0'}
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

function ANDGateVector() {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      <path d="M 10 5 H 30 A 15 15 0 0 1 45 20 A 15 15 0 0 1 30 35 H 10 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
      <line x1="0" y1="10" x2="10" y2="10" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="0" y1="30" x2="10" y2="30" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="45" y1="20" x2="60" y2="20" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

function ORGateVector() {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      <path d="M 10 5 C 15 10, 15 30, 10 35 C 22 35, 38 28, 45 20 C 38 12, 22 5, 10 5 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
      <line x1="0" y1="10" x2="13" y2="10" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="0" y1="30" x2="13" y2="30" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="45" y1="20" x2="60" y2="20" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

function XORGateVector() {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      <path d="M 4 5 C 9 10, 9 30, 4 35" fill="none" stroke="#38bdf8" strokeWidth="2" />
      <path d="M 10 5 C 15 10, 15 30, 10 35 C 22 35, 38 28, 45 20 C 38 12, 22 5, 10 5 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
      <line x1="0" y1="10" x2="13" y2="10" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="0" y1="30" x2="13" y2="30" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="45" y1="20" x2="60" y2="20" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

function NOTGateVector() {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      <polygon points="10,5 35,20 10,35" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
      <circle cx="40" cy="20" r="4" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="0" y1="20" x2="10" y2="20" stroke="#38bdf8" strokeWidth="1.5" />
      <line x1="44" y1="20" x2="60" y2="20" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

function DFFGateVector() {
  return (
    <svg width="60" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      <rect x="10" y="2" width="40" height="36" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
      <text x="14" y="14" fontSize="8" fontFamily="monospace" fill="#38bdf8" fontWeight="bold">D</text>
      <text x="14" y="30" fontSize="7" fontFamily="monospace" fill="#38bdf8" fontWeight="bold">CLK</text>
      <text x="36" y="22" fontSize="8" fontFamily="monospace" fill="#38bdf8" fontWeight="bold">Q</text>
      <polygon points="10,25 15,28 10,31" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

// OSCILLOSCOPE (CRO) TRACE MONITOR GRAPH COMPONENT (Fully Reactive)
interface OscilloscopeMonitorProps {
  ch0: boolean;
  ch1: boolean;
  ch2: boolean;
}
interface Point {
  ch0: number;
  ch1: number;
  ch2: number;
}
function OscilloscopeMonitor({ ch0, ch1, ch2 }: OscilloscopeMonitorProps) {
  const [points, setPoints] = useState<Point[]>([]);
  const maxHistory = 40;

  useEffect(() => {
    const interval = setInterval(() => {
      setPoints(prev => {
        const next = [...prev];
        if (next.length >= maxHistory) {
          next.shift();
        }
        next.push({
          ch0: ch0 ? 1 : 0,
          ch1: ch1 ? 1 : 0,
          ch2: ch2 ? 1 : 0
        });
        return next;
      });
    }, 120);

    return () => clearInterval(interval);
  }, [ch0, ch1, ch2]);

  const makePath = (key: keyof Point, offset: number, scale: number) => {
    if (points.length === 0) return 'M 0 0';
    let path = `M 5 ${offset - points[0][key] * scale}`;
    const xStep = 3.6;
    for (let i = 1; i < points.length; i++) {
      const curX = 5 + i * xStep;
      const prevY = offset - points[i - 1][key] * scale;
      const curY = offset - points[i][key] * scale;
      path += ` L ${curX} ${prevY} L ${curX} ${curY}`;
    }
    return path;
  };

  return (
    <div style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: '4px', padding: '4px', width: '150px', height: '80px', margin: '0 auto', position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)', backgroundSize: '10px 10px', pointerEvents: 'none' }}></div>
      <svg viewBox="0 0 150 80" width="100%" height="100%">
        <path d={makePath('ch0', 25, 12)} fill="none" stroke="#22c55e" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #22c55e)' }} />
        <path d={makePath('ch1', 50, 12)} fill="none" stroke="#eab308" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #eab308)' }} />
        <path d={makePath('ch2', 72, 10)} fill="none" stroke="#3b82f6" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #3b82f6)' }} />
      </svg>
    </div>
  );
}
interface MemoryVisualizerProps {
  activeProjectId: string;
  editableCode: string;
  codeFiles?: Record<string, string>;
  simRunning: boolean;
  spawnTrigger?: { type: string; timestamp: number } | null;
  showAnalyzer: boolean;
  setShowAnalyzer: (val: boolean) => void;
}

export default function MemoryVisualizer({ 
  activeProjectId, 
  editableCode, 
  codeFiles, 
  simRunning, 
  spawnTrigger, 
  showAnalyzer,
  setShowAnalyzer 
}: MemoryVisualizerProps) {
  const [visualMode, setVisualMode] = useState<string>('wiring'); 
  const [zoom, setZoom] = useState<number>(1.0);
  const [panX, setPanX] = useState<number>(50);
  const [panY, setPanY] = useState<number>(50);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [toolMode, setToolMode] = useState<'pointer' | 'pan'>('pointer');
  const [spacePressed, setSpacePressed] = useState<boolean>(false);
  const panStart = useRef({ x: 0, y: 0 });
  const hasDragged = useRef(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
          return;
        }
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const [hoveredVar, setHoveredVar] = useState<string | null>(null);
  const [selectedSec, setSelectedSec] = useState<string>('bss');
  const [analyzerHeight, setAnalyzerHeight] = useState<number>(240);

  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [configuringComponentId, setConfiguringComponentId] = useState<string | null>(null);
  const [hoveredPin, setHoveredPin] = useState<{ compId: string; pinName: string } | null>(null);



  const triggerCompilation = () => {
    let url = localStorage.getItem('ss_compiler_url') || 'https://ssvisionlab.onrender.com';
    if (url.endsWith('/')) {
      url = url.slice(0, -1);
    }
    if (!url.includes('/compile/')) {
      if (activeProjectId.includes('basys3') || activeProjectId.includes('logic')) {
        url += '/compile/fpga';
      } else if (activeProjectId.includes('uno') || activeProjectId.includes('avr')) {
        url += '/compile/uno';
      } else {
        url += '/compile/stm32';
      }
    }
    const payload = activeProjectId.includes('basys3') || activeProjectId.includes('logic')
      ? {
          design: codeFiles?.main || editableCode,
          testbench: codeFiles?.linker || ''
        }
      : activeProjectId.includes('uno') || activeProjectId.includes('avr')
        ? { code: codeFiles?.main || editableCode }
        : {
            code: codeFiles?.main || editableCode,
            linker: codeFiles?.linker || '',
            startup: codeFiles?.startup || ''
          };

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(res => res.json())
      .then(data => {
        alert(`Compilation Server Response:\nStatus: ${data.status || 'Success'}\nLogs: ${data.logs || 'None'}`);
      })
      .catch(err => {
        alert(`Render Compiler Connection Failed:\n${err.message}`);
      });
  };

  useEffect(() => {
    if (simRunning) {
      triggerCompilation();
    }
  }, [simRunning]);

  const startResizeAnalyzer = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = analyzerHeight;

    const doDrag = (moveEvent: MouseEvent) => {
      const newHeight = Math.max(120, Math.min(600, startHeight - (moveEvent.clientY - startY)));
      setAnalyzerHeight(newHeight);
    };

    const stopDrag = () => {
      document.removeEventListener('mousemove', doDrag);
      document.removeEventListener('mouseup', stopDrag);
    };

    document.addEventListener('mousemove', doDrag);
    document.addEventListener('mouseup', stopDrag);
  };

  const [components, setComponents] = useState<Component[]>([]);
  const [wires, setWires] = useState<Wire[]>([]);
  const [wireStart, setWireStart] = useState<WireStartState | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [activeWireColor, setActiveWireColor] = useState<string>('#22c55e');

  const [draggedCompId, setDraggedCompId] = useState<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const compHasMoved = useRef(false);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  const [pinStates, setPinStates] = useState<Record<string, boolean>>({});
  const [simTime, setSimTime] = useState<number>(0);
  const [traces, setTraces] = useState<ChannelTrace[]>([
    { name: 'CLK', isBus: false, samples: [] },
    { name: 'D_SWITCH', isBus: false, samples: [] },
    { name: 'Q_OUT', isBus: false, samples: [] },
    { name: 'DATA_BUS', isBus: true, samples: [] }
  ]);

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/plain');
    if (!type || !canvasRef.current) return;
    
    const coords = getCanvasCoords(e.clientX, e.clientY);
    const gridX = Math.round(coords.x / 20);
    const gridY = Math.round(coords.y / 20);
    
    const names: Record<string, string> = {
      led: 'LED (Glow)',
      switch: 'Slide Switch',
      resistor: 'Resistor 220Ω',
      capacitor: 'Capacitor 10uF',
      button: 'Push Button',
      cro: 'Oscilloscope (CRO)',
      breadboard: 'Breadboard',
      lcd1602: 'LCD1602 Display',
      and: 'AND Gate',
      or: 'OR Gate',
      xor: 'XOR Gate',
      not: 'NOT Gate',
      dff: 'D-Flip-Flop',
      clock: 'Clock Gen'
    };
    
    const base = GridEngine.createComponent(type as any, `${type}_${Date.now()}`, names[type] || 'Component', gridX, gridY);
    const newComp = {
      ...base,
      x: base.gridX * 20,
      y: base.gridY * 20,
      toggled: false,
      color: type === 'led' ? '#22c55e' : undefined,
      state: type === 'resistor' ? { value: 220 } : type === 'capacitor' ? { value: '10uF' } : undefined
    };
    setComponents(prev => [...prev, newComp]);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedComponentId) {
          deleteComponent(selectedComponentId);
          setSelectedComponentId(null);
        }
        if (selectedWireId) {
          setWires(prev => prev.filter(w => w.id !== selectedWireId));
          setSelectedWireId(null);
        }
      }

      if (e.key === 'r' || e.key === 'R') {
        if (selectedComponentId) {
          setComponents(prev => prev.map(c => c.id === selectedComponentId ? { ...c, rotation: ((c.rotation || 0) + 90) % 360 } : c));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedComponentId, selectedWireId]);

  useEffect(() => {
    initializeProjectCanvas();
  }, [activeProjectId]);

  // Hook for outer spawn actions (Phase 2 & 3 Integration)
  useEffect(() => {
    if (spawnTrigger && spawnTrigger.type) {
      addComponent(spawnTrigger.type);
    }
  }, [spawnTrigger]);

  const initializeProjectCanvas = () => {
    let initialComps: Component[] = [];
    let initialWires: Wire[] = [];

    if (activeProjectId === 'blinky_f103') {
      initialComps = [
        { id: 'mcu', type: 'stm32', name: 'Blue Pill (F103)', gridX: 2, gridY: 2, x: 40, y: 40, width: 7, height: 22, pins: GridEngine.getDefaultPinsForType('board') },
        { id: 'resistor1', type: 'resistor', name: 'Resistor 220Ω', gridX: 13, gridY: 3, x: 260, y: 60, pins: [{ name: 'Term1', x: 10, y: 50, type: 'input' }, { name: 'Term2', x: 90, y: 50, type: 'output' }], state: { value: 220 } },
        { id: 'led1', type: 'led', name: 'LED (Red)', gridX: 19, gridY: 4, x: 380, y: 80, color: '#ef4444', pins: [{ name: 'Anode', x: 30, y: 100, type: 'input' }, { name: 'Cathode', x: 70, y: 100, type: 'input' }] }
      ];
      initialWires = [
        toRuntimeWire({ id: 'w1', from: 'mcu', fromPin: 'PC13', to: 'resistor1', toPin: 'Term1', color: '#ef4444' }),
        toRuntimeWire({ id: 'w2', from: 'resistor1', fromPin: 'Term2', to: 'led1', toPin: 'Anode', color: '#eab308' }),
        toRuntimeWire({ id: 'w3', from: 'led1', fromPin: 'Cathode', to: 'mcu', toPin: 'GND', color: '#111827' })
      ];
    } else if (activeProjectId.includes('basys3') || activeProjectId.includes('logic')) {
      initialComps = [
        { id: 'fpga', type: 'basys3', name: 'Basys 3 FPGA', gridX: 2, gridY: 2, x: 40, y: 40, width: 19, height: 15, pins: GridEngine.getDefaultPinsForType('board') },
        { id: 'switch1', type: 'switch', name: 'Toggle Switch 1', gridX: 24, gridY: 3, x: 480, y: 60, pins: [{ name: 'COM', x: 0, y: 50, type: 'input' }, { name: 'NO', x: 100, y: 50, type: 'output' }] },
        { id: 'switch2', type: 'switch', name: 'Toggle Switch 2', gridX: 24, gridY: 8, x: 480, y: 160, pins: [{ name: 'COM', x: 0, y: 50, type: 'input' }, { name: 'NO', x: 100, y: 50, type: 'output' }] },
        { id: 'led1', type: 'led', name: 'Logic LED', gridX: 30, gridY: 5, x: 600, y: 100, color: '#22c55e', pins: [{ name: 'Anode', x: 30, y: 100, type: 'input' }, { name: 'Cathode', x: 70, y: 100, type: 'input' }] }
      ];
      initialWires = [
        toRuntimeWire({ id: 'w1', from: 'fpga', fromPin: 'SW0', to: 'switch1', toPin: 'COM', color: '#ef4444' }),
        toRuntimeWire({ id: 'w2', from: 'switch1', fromPin: 'NO', to: 'fpga', toPin: 'LD0', color: '#22c55e' }),
        toRuntimeWire({ id: 'w3', from: 'fpga', fromPin: 'SW1', to: 'switch2', toPin: 'COM', color: '#3b82f6' }),
        toRuntimeWire({ id: 'w4', from: 'switch2', fromPin: 'NO', to: 'led1', toPin: 'Anode', color: '#eab308' }),
        toRuntimeWire({ id: 'w5', from: 'led1', fromPin: 'Cathode', to: 'fpga', toPin: 'GND', color: '#111827' })
      ];
    } else if (activeProjectId.includes('blank')) {
      initialComps = [];
      initialWires = [];
    } else {
      const isUno = activeProjectId === 'blinky_uno' || activeProjectId.includes('uno');
      const isEsp32 = activeProjectId.includes('esp32');
      initialComps = [
        { id: 'mcu', type: isUno ? 'uno' : isEsp32 ? 'esp32' : 'nucleo', name: isUno ? 'Arduino Uno' : isEsp32 ? 'ESP32 DevKit' : 'STM32 Nucleo', gridX: 2, gridY: 2, x: 40, y: 40, width: isUno ? 16 : isEsp32 ? 7 : 14, height: isUno ? 14 : isEsp32 ? 21 : 18, pins: GridEngine.getDefaultPinsForType('board') },
        { id: 'led1', type: 'led', name: 'LED (Green)', gridX: 20, gridY: 5, x: 400, y: 100, color: '#10b981', pins: [{ name: 'Anode', x: 30, y: 100, type: 'input' }, { name: 'Cathode', x: 70, y: 100, type: 'input' }] }
      ];
      initialWires = [
        toRuntimeWire({ id: 'w1', from: 'mcu', fromPin: isUno ? 'D13' : isEsp32 ? 'GPIO2' : 'PA5', to: 'led1', toPin: 'Anode', color: '#ef4444' }),
        toRuntimeWire({ id: 'w2', from: 'led1', fromPin: 'Cathode', to: 'mcu', toPin: 'GND', color: '#111827' })
      ];
    }

    setComponents(initialComps);
    setWires(initialWires);
    setPinStates({});
    setWireStart(null);
  };

  useEffect(() => {
    if (!simRunning) return;

    const interval = setInterval(() => {
      NETLIST.rebuild(wires, components);
      SIMULATOR.setComponents(components);

      const simTimeBeforeStep = SIMULATOR.getCurrentTime();

      components.forEach(c => {
        // Automatically drive Ground and VCC/Power pins across components
        const pinsForComp = getPinsForType(c.type);
        pinsForComp.forEach(p => {
          if (p.toUpperCase().includes('GND')) {
            NETLIST.setPinValue(c.id, p, 0);
          } else if (p.toUpperCase() === 'VCC' || p.toUpperCase() === '5V' || p.toUpperCase() === '3V3') {
            NETLIST.setPinValue(c.id, p, 1);
          }
        });

        if (c.type === 'switch') {
          NETLIST.setPinValue(c.id, 'NO', c.toggled ? 1 : 0);
        }

        // Simulate micro-controller firmware execution (toggling blink pin)
        if (c.id === 'mcu') {
          const blinkState = (Math.floor(simTimeBeforeStep / 1000) % 2) === 0 ? 1 : 0;
          if (c.type === 'uno') {
            NETLIST.setPinValue(c.id, 'D13', blinkState);
          } else if (c.type === 'stm32') {
            NETLIST.setPinValue(c.id, 'PC13', blinkState);
          } else if (c.type === 'esp32') {
            NETLIST.setPinValue(c.id, 'GPIO2', blinkState);
          } else if (c.type === 'nucleo') {
            NETLIST.setPinValue(c.id, 'PA5', blinkState);
          }
        }
      });

      SIMULATOR.step(200);
      const currentTime = SIMULATOR.getCurrentTime();
      setSimTime(currentTime);

      setPinStates(() => {
        const next: Record<string, boolean> = {};
        components.forEach(c => {
          const pins = getPinsForType(c.type);
          pins.forEach(p => {
            const val = NETLIST.getPinValue(c.id, p);
            next[`${c.id}_${p}`] = val === 1;
          });
          if (c.type === 'led') {
            const anode = NETLIST.getPinValue(c.id, 'Anode');
            const cathode = NETLIST.getPinValue(c.id, 'Cathode');
            next[`${c.id}_glow`] = anode === 1 && cathode !== 1;
          }
        });
        return next;
      });

      setTraces(prev => {
        const clkComp = components.find(c => c.type === 'clock');
        const clkVal = clkComp ? NETLIST.getPinValue(clkComp.id, 'CLK') : 0;

        const swComp = components.find(c => c.type === 'switch');
        const swVal = swComp ? NETLIST.getPinValue(swComp.id, 'NO') : 0;

        const ledComp = components.find(c => c.type === 'led');
        const ledVal = ledComp ? NETLIST.getPinValue(ledComp.id, 'Anode') : 0;

        const busVal = `8'h${Math.floor(currentTime / 500) % 256}`;

        const appendSample = (samples: TraceSample[], val: number | string) => {
          const next = [...samples];
          if (next.length > 80) next.shift();
          next.push({ time: currentTime, value: val });
          return next;
        };

        return [
          { name: 'CLK', isBus: false, samples: appendSample(prev[0]?.samples || [], clkVal === 'High-Z' ? 0 : clkVal) },
          { name: 'D_SWITCH', isBus: false, samples: appendSample(prev[1]?.samples || [], swVal === 'High-Z' ? 0 : swVal) },
          { name: 'Q_OUT', isBus: false, samples: appendSample(prev[2]?.samples || [], ledVal === 'High-Z' ? 0 : ledVal) },
          { name: 'DATA_BUS', isBus: true, samples: appendSample(prev[3]?.samples || [], busVal) }
        ];
      });

    }, 100);

    return () => clearInterval(interval);
  }, [simRunning, components, wires]);

  // Instant re-evaluation hook when wires, components, or simRunning state changes
  useEffect(() => {
    NETLIST.rebuild(wires, components);
    SIMULATOR.setComponents(components);

    components.forEach(c => {
      // Automatically drive Ground and VCC/Power pins across components
      const pinsForComp = getPinsForType(c.type);
      pinsForComp.forEach(p => {
        if (p.toUpperCase().includes('GND')) {
          NETLIST.setPinValue(c.id, p, 0);
        } else if (p.toUpperCase() === 'VCC' || p.toUpperCase() === '5V' || p.toUpperCase() === '3V3') {
          NETLIST.setPinValue(c.id, p, 1);
        }
      });

      if (c.type === 'switch') {
        NETLIST.setPinValue(c.id, 'NO', c.toggled ? 1 : 0);
      }
    });

    setPinStates(() => {
      const next: Record<string, boolean> = {};
      components.forEach(c => {
        const pins = getPinsForType(c.type);
        pins.forEach(p => {
          const val = NETLIST.getPinValue(c.id, p);
          next[`${c.id}_${p}`] = val === 1;
        });
        if (c.type === 'led') {
          const anode = NETLIST.getPinValue(c.id, 'Anode');
          const cathode = NETLIST.getPinValue(c.id, 'Cathode');
          next[`${c.id}_glow`] = anode === 1 && cathode !== 1;
        }
      });
      return next;
    });
  }, [wires, components, simRunning]);

  const getCanvasCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { x: clientX, y: clientY };
    const rect = canvasRef.current.getBoundingClientRect();
    const relativeX = clientX - rect.left;
    const relativeY = clientY - rect.top;
    return {
      x: (relativeX - panX) / zoom,
      y: (relativeY - panY) / zoom
    };
  };

  const handleButtonPress = (id: string, isPressed: boolean) => {
    setComponents(prev => prev.map(c => {
      if (c.id === id && c.type === 'button') {
        return { ...c, toggled: isPressed };
      }
      return c;
    }));
  };

  const handleMouseDown = (compId: string, e: React.MouseEvent) => {
    if (wireStart || isPanning || spacePressed || toolMode === 'pan') return;
    e.preventDefault();
    e.stopPropagation();
    setDraggedCompId(compId);
    compHasMoved.current = false;
    const comp = components.find(c => c.id === compId);
    if (comp && canvasRef.current) {
      const coords = getCanvasCoords(e.clientX, e.clientY);
      dragOffset.current = { x: coords.x - comp.x, y: coords.y - comp.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      const dx = Math.abs((e.clientX - panStart.current.x) - panX);
      const dy = Math.abs((e.clientY - panStart.current.y) - panY);
      if (dx > 3 || dy > 3) {
        hasDragged.current = true;
      }
      setPanX(e.clientX - panStart.current.x);
      setPanY(e.clientY - panStart.current.y);
      return;
    }

    if (!canvasRef.current) return;
    const coords = getCanvasCoords(e.clientX, e.clientY);
    
    setMousePos({ x: coords.x, y: coords.y });

    if (draggedCompId) {
      compHasMoved.current = true;
      setComponents(prev => prev.map(c => {
        if (c.id === draggedCompId) {
          const snappedX = GridEngine.snapPixel(coords.x - dragOffset.current.x);
          const snappedY = GridEngine.snapPixel(coords.y - dragOffset.current.y);
          return {
            ...c,
            x: Math.max(0, Math.min(snappedX, 2900)),
            y: Math.max(0, Math.min(snappedY, 1900))
          };
        }
        return c;
      }));
    }
  };

  const handleMouseUp = () => {
    setDraggedCompId(null);
    setIsPanning(false);
  };

  const handlePinClick = (compId: string, pinName: string, pinX: number, pinY: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!wireStart) {
      setWireStart({ componentId: compId, pinName, x: pinX, y: pinY });
    } else {
      if (wireStart.componentId === compId && wireStart.pinName === pinName) {
        setWireStart(null);
        return;
      }
      const newWire = toRuntimeWire({
        id: `wire_${Date.now()}`,
        from: wireStart.componentId,
        fromPin: wireStart.pinName,
        to: compId,
        toPin: pinName,
        color: activeWireColor
      });
      setWires(prev => [...prev, newWire]);
      setWireStart(null);
    }
  };

  const handleCanvasClick = () => {
    if (hasDragged.current) return;
    setWireStart(null);
    setSelectedWireId(null);
  };

  const addComponent = (type: any) => {
    const names: Record<string, string> = {
      led: 'LED (Glow)',
      switch: 'Slide Switch',
      resistor: 'Resistor 220Ω',
      capacitor: 'Capacitor 10uF',
      button: 'Push Button',
      cro: 'Oscilloscope (CRO)',
      breadboard: 'Breadboard',
      lcd1602: 'LCD1602 Display',
      and: 'AND Gate',
      or: 'OR Gate',
      xor: 'XOR Gate',
      not: 'NOT Gate',
      dff: 'D-Flip-Flop',
      clock: 'Clock Gen'
    };
    const base = GridEngine.createComponent(type, `${type}_${Date.now()}`, names[type] || 'Component', 10, 8);
    const newComp = {
      ...base,
      x: base.gridX * 20,
      y: base.gridY * 20,
      toggled: false,
      color: type === 'led' ? '#22c55e' : undefined,
      state: type === 'resistor' ? { value: 220 } : type === 'capacitor' ? { value: '10uF' } : undefined
    };
    setComponents(prev => [...prev, newComp]);
  };

  const deleteComponent = (id: string) => {
    setComponents(prev => prev.filter(c => c.id !== id));
    setWires(prev => prev.filter(w => w.from !== id && w.to !== id));
  };

  const toggleSwitchPhysically = (id: string) => {
    setComponents(prev => prev.map(c => {
      if (c.id === id) {
        return { ...c, toggled: !c.toggled };
      }
      return c;
    }));
  };

  const getPinPosOnCanvas = (compId: string, pinName: string) => {
    const comp = components.find(c => c.id === compId);
    if (!comp) return { x: 0, y: 0 };
    
    let rx = 50;
    let ry = 50;
    let boardW = (comp.width || 3) * 20;
    let boardH = (comp.height || 3) * 20;

    if (comp.type === 'led') {
      boardW = 40; boardH = 80;
      rx = pinName === 'Anode' ? 10 : 30;
      ry = 70;
    }
    else if (comp.type === 'switch') {
      boardW = 60; boardH = 40;
      rx = pinName === 'COM' ? 10 : 50;
      ry = 30;
    }
    else if (comp.type === 'resistor') {
      boardW = 80; boardH = 20;
      rx = pinName === 'Term1' ? 0 : 80;
      ry = 10;
    }
    else if (comp.type === 'capacitor') {
      boardW = 40; boardH = 60;
      rx = pinName === 'Term1' ? 10 : 30;
      ry = 50;
    }
    else if (comp.type === 'button') {
      boardW = 40; boardH = 40;
      rx = pinName === 'PinA' ? 5 : 35;
      ry = 20;
    }
    else if (comp.type === 'cro') {
      boardW = 180; boardH = 110;
      const index = ['CH0', 'CH1', 'CH2', 'GND'].indexOf(pinName);
      rx = 20 + index * 40;
      ry = 90;
    }
    else if (comp.type === 'breadboard') {
      boardW = 240; boardH = 160;
      const index = ['VCC', 'GND', 'ROW1', 'ROW2', 'ROW3'].indexOf(pinName);
      if (pinName === 'VCC') { rx = 20; ry = 20; }
      else if (pinName === 'GND') { rx = 20; ry = 40; }
      else {
        rx = 60 + (index - 2) * 20;
        ry = 60;
      }
    }
    else if (comp.type === 'lcd1602') {
      boardW = 200; boardH = 90;
      const index = ['GND', 'VCC', 'SDA', 'SCL'].indexOf(pinName);
      rx = 20 + index * 20;
      ry = 10;
    }
    else if (['and', 'or', 'xor'].includes(comp.type)) {
      boardW = 60; boardH = 40;
      if (pinName === 'In1') { rx = 0; ry = 10; }
      else if (pinName === 'In2') { rx = 0; ry = 30; }
      else { rx = 60; ry = 20; }
    }
    else if (comp.type === 'not') {
      boardW = 60; boardH = 40;
      rx = pinName === 'In' ? 0 : 60;
      ry = 20;
    }
    else if (comp.type === 'dff') {
      boardW = 60; boardH = 40;
      if (pinName === 'D') { rx = 0; ry = 10; }
      else if (pinName === 'CLK') { rx = 0; ry = 30; }
      else { rx = 60; ry = 20; }
    }
    else if (comp.type === 'clock') {
      boardW = 60; boardH = 40;
      rx = 60; ry = 20;
    }
    else {
      if (comp.type === 'uno') { boardW = 320; boardH = 280; }
      else if (comp.type === 'stm32') { boardW = 140; boardH = 440; }
      else if (comp.type === 'esp32') { boardW = 140; boardH = 420; }
      else if (comp.type === 'basys3') { boardW = 380; boardH = 300; }
      else if (comp.type === 'nucleo') { boardW = 280; boardH = 360; }

      const pinMap = BOARD_PIN_MAPS[comp.type];
      if (pinMap) {
        const pinDef = pinMap.find(p => p.name === pinName);
        if (pinDef) {
          rx = (pinDef.x / 100) * boardW;
          ry = (pinDef.y / 100) * boardH;
        }
      }
    }

    // Mathematical rotation of relative (rx, ry) around center (cx, cy)
    const cx = boardW / 2;
    const cy = boardH / 2;
    const rot = comp.rotation || 0;
    
    let rotatedX = rx;
    let rotatedY = ry;
    
    if (rot === 90) {
      rotatedX = cx - (ry - cy);
      rotatedY = cy + (rx - cx);
    } else if (rot === 180) {
      rotatedX = cx - (rx - cx);
      rotatedY = cy - (ry - cy);
    } else if (rot === 270) {
      rotatedX = cx + (ry - cy);
      rotatedY = cy - (rx - cx);
    }

    return {
      x: comp.x + rotatedX,
      y: comp.y + rotatedY
    };
  };

  const getPinEscapeDirection = (compId: string, pinName: string) => {
    const comp = components.find(c => c.id === compId);
    if (!comp) return { x: 0, y: 1 };
    
    let dx = 0;
    let dy = 1;

    if (['uno', 'stm32', 'esp32', 'nucleo', 'basys3'].includes(comp.type)) {
      const pinMap = BOARD_PIN_MAPS[comp.type];
      if (pinMap) {
        const pinDef = pinMap.find(p => p.name === pinName);
        if (pinDef) {
          if (comp.type === 'uno' || comp.type === 'basys3') {
            const isTop = pinDef.y < 50;
            dy = isTop ? -1 : 1;
            dx = 0;
          } else {
            // stm32, esp32, nucleo have pins on left and right sides
            const isLeft = pinDef.x < 50;
            dx = isLeft ? -1 : 1;
            dy = 0;
          }
        }
      }
    } else if (comp.type === 'led') {
      dx = pinName === 'Anode' ? -0.5 : 0.5;
      dy = 1; // leave downwards
    } else if (comp.type === 'switch') {
      dx = 0;
      dy = -1; // leave upwards
    } else if (comp.type === 'resistor' || comp.type === 'capacitor') {
      dx = pinName === 'Term1' ? -1 : 1;
      dy = 0;
    } else if (comp.type === 'button') {
      dx = pinName === 'PinA' ? -1 : 1;
      dy = -0.5;
    } else if (comp.type === 'cro') {
      dx = 0;
      dy = 1;
    } else if (comp.type === 'breadboard') {
      dx = 0;
      dy = pinName === 'VCC' || pinName === 'GND' ? -1 : 1;
    } else if (comp.type === 'lcd1602') {
      dx = 0;
      dy = -1;
    } else if (['and', 'or', 'xor', 'not', 'dff', 'clock'].includes(comp.type)) {
      const isInput = pinName.startsWith('In') || pinName === 'D' || pinName === 'CLK';
      dx = isInput ? -1 : 1;
      dy = 0;
    }

    // Apply component rotation to escape vector
    const rot = comp.rotation || 0;
    if (rot === 90) {
      return { x: -dy, y: dx };
    } else if (rot === 180) {
      return { x: -dx, y: -dy };
    } else if (rot === 270) {
      return { x: dy, y: -dx };
    }
    return { x: dx, y: dy };
  };

  const getPinsForType = (type: string) => {
    const pinMap = BOARD_PIN_MAPS[type];
    if (pinMap) {
      return pinMap.map(p => p.name);
    }
    if (type === 'led') return ['Anode', 'Cathode'];
    if (type === 'switch') return ['COM', 'NO'];
    if (type === 'button') return ['PinA', 'PinB'];
    if (type === 'resistor') return ['Term1', 'Term2'];
    if (type === 'capacitor') return ['Term1', 'Term2'];
    if (type === 'cro') return ['CH0', 'CH1', 'CH2', 'GND'];
    if (type === 'breadboard') return ['VCC', 'GND', 'ROW1', 'ROW2', 'ROW3'];
    if (type === 'lcd1602') return ['GND', 'VCC', 'SDA', 'SCL'];
    if (['and', 'or', 'xor'].includes(type)) return ['In1', 'In2', 'Out'];
    if (type === 'not') return ['In', 'Out'];
    if (type === 'dff') return ['D', 'CLK', 'Q'];
    if (type === 'clock') return ['CLK'];
    return [];
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    let nextZoom = zoom;
    if (e.deltaY < 0) {
      nextZoom = Math.min(3.0, zoom * zoomFactor);
    } else {
      nextZoom = Math.max(0.4, zoom / zoomFactor);
    }
    
    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      
      const virtualX = (mouseX - panX) / zoom;
      const virtualY = (mouseY - panY) / zoom;
      
      setZoom(nextZoom);
      setPanX(mouseX - virtualX * nextZoom);
      setPanY(mouseY - virtualY * nextZoom);
    }
  };

  const activeSectionKey = hoveredVar ? hoveredVar : selectedSec;
  const resolvedSectionKey = ['vector', 'text', 'rodata', 'data', 'bss', 'stack'].includes(activeSectionKey) 
    ? activeSectionKey 
    : 'bss';
  const activeSection = MEMORY_SECTIONS[resolvedSectionKey];

  return (
    <div className="flex flex-col h-full bg-[#080d1a] overflow-hidden relative">
      
      {/* Floating Canvas Tools Overlay */}
      <div className="absolute top-4 right-4 z-30 bg-slate-950/90 backdrop-blur-md border border-slate-800/80 rounded-full px-4 py-2 flex items-center gap-4 shadow-2xl">
        {/* Wiring vs Memory Map Mode Selector */}
        <div className="flex bg-slate-900/80 p-0.5 rounded-full border border-slate-800 text-[10px] font-bold">
          <button 
            className={`px-3 py-1 rounded-full transition-all border-none bg-transparent cursor-pointer font-bold ${visualMode === 'wiring' ? 'bg-sky-600 text-white font-extrabold shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            onClick={() => setVisualMode('wiring')}
          >
            Wiring
          </button>
          <button 
            className={`px-3 py-1 rounded-full transition-all border-none bg-transparent cursor-pointer font-bold ${visualMode === 'memory' ? 'bg-sky-600 text-white font-extrabold shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            onClick={() => setVisualMode('memory')}
          >
            Memory Map
          </button>
        </div>

        {/* Wire Colors & Reset Layout - Only in Wiring mode */}
        {visualMode === 'wiring' && (
          <>
            <span className="w-[1px] h-4 bg-slate-800"></span>
            <div className="flex gap-1.5">
              {['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#ec4899', '#ffffff'].map(col => (
                <button
                  key={col}
                  onClick={() => setActiveWireColor(col)}
                  style={{ background: col }}
                  className={`w-4 h-4 rounded-full border border-slate-900 transition-all cursor-pointer ${activeWireColor === col ? 'border-sky-300 scale-110 shadow-sm shadow-sky-500/20' : 'border-slate-800 hover:border-slate-700'}`}
                />
              ))}
            </div>
            <span className="w-[1px] h-4 bg-slate-800"></span>
            <button 
              onClick={() => {
                initializeProjectCanvas();
                setZoom(1.0);
                setPanX(50);
                setPanY(50);
              }} 
              className="text-[10px] px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300 hover:text-slate-100 transition-all cursor-pointer font-bold"
            >
              Reset Layout
            </button>
          </>
        )}
      </div>

      {visualMode === 'wiring' ? (
        <div className="flex-1 flex flex-col overflow-hidden min-h-0 bg-[#0b1120] relative">
          
          {/* Professional Grid Controls HUD Toolbar */}
          <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5 bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-lg p-1.5 shadow-xl select-none">
            {/* Pointer mode button */}
            <button
              onClick={() => setToolMode('pointer')}
              className={`p-1.5 rounded-md transition-all cursor-pointer ${
                toolMode === 'pointer' && !spacePressed
                  ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30 shadow-md shadow-sky-500/10'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-900'
              }`}
              title="Select & Drag Tool (V)"
            >
              <MousePointer size={15} />
            </button>
            {/* Pan mode button */}
            <button
              onClick={() => setToolMode('pan')}
              className={`p-1.5 rounded-md transition-all cursor-pointer ${
                toolMode === 'pan' || spacePressed
                  ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30 shadow-md shadow-sky-500/10'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-900'
              }`}
              title="Pan Canvas Tool (H) - Hold Spacebar to Pan anytime"
            >
              <Hand size={15} />
            </button>
            
            <span className="w-[1px] h-4 bg-slate-800"></span>
            
            {/* Zoom Out */}
            <button
              onClick={() => {
                setZoom(z => Math.max(0.4, z - 0.1));
              }}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-900 transition-all cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut size={15} />
            </button>
            {/* Zoom percentage readout */}
            <span className="text-[10px] font-mono font-bold text-slate-400 px-1 min-w-[36px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            {/* Zoom In */}
            <button
              onClick={() => {
                setZoom(z => Math.min(3.0, z + 0.1));
              }}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-900 transition-all cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn size={15} />
            </button>
            
            <span className="w-[1px] h-4 bg-slate-800"></span>

            {/* Fit Content / Reset View */}
            <button
              onClick={() => {
                setZoom(1.0);
                setPanX(50);
                setPanY(50);
              }}
              className="p-1 px-2 rounded-md text-[9px] font-bold text-slate-400 hover:text-slate-200 border border-slate-800 bg-slate-900 hover:bg-slate-850 transition-all cursor-pointer"
              title="Reset Zoom & Pan"
            >
              Reset View
            </button>
          </div>

          {/* Quick HUD guide bubble in corner */}
          <div className="absolute bottom-3 left-3 z-30 pointer-events-none text-[9.5px] font-mono text-slate-500 bg-slate-950/40 backdrop-blur-sm border border-slate-900/60 rounded px-2 py-1 select-none">
            Left-click + drag to pan | Scroll wheel to zoom
          </div>

          {/* Viewport Box (Captures wheel and pan clicks) */}
          <div 
            ref={canvasRef}
            onClick={handleCanvasClick}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onWheel={handleWheel}
            onMouseDown={(e) => {
              if (e.button === 0) {
                hasDragged.current = false;
                e.preventDefault();
                setIsPanning(true);
                panStart.current = { x: e.clientX - panX, y: e.clientY - panY };
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleCanvasDrop}
            className="flex-1 min-h-0 relative overflow-hidden select-none grid-background"
            style={{ 
              cursor: wireStart 
                ? 'crosshair' 
                : (isPanning ? 'grabbing' : 'grab'),
              backgroundPosition: `${panX}px ${panY}px`,
              backgroundSize: `${20 * zoom}px ${20 * zoom}px`
            }}
          >
            {/* The Inner Zoom & Pan scaled space */}
            <div
              style={{
                transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
                transformOrigin: '0 0',
                width: '3000px',
                height: '2000px',
                position: 'absolute',
                top: 0,
                left: 0
              }}
              className="relative"
            >
              {/* Wire SVGs Overlay */}
              <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 80 }}>
                {wires.map(w => {
                  const p1 = getPinPosOnCanvas(w.from, w.fromPin);
                  const p2 = getPinPosOnCanvas(w.to, w.toPin);
                  const active = pinStates[`${w.from}_${w.fromPin}`] || pinStates[`${w.to}_${w.toPin}`];
                  
                  const dx = p2.x - p1.x;
                  const dy = p2.y - p1.y;
                  const dist = Math.sqrt(dx * dx + dy * dy);
                  
                  // Compute natural escape directions for both endpoints
                  const d1 = getPinEscapeDirection(w.from, w.fromPin);
                  const d2 = getPinEscapeDirection(w.to, w.toPin);
                  
                  const escapeLength = Math.min(dist * 0.45, 120);
                  
                  const cx1 = p1.x + d1.x * escapeLength;
                  const cy1 = p1.y + d1.y * escapeLength;
                  const cx2 = p2.x + d2.x * escapeLength;
                  const cy2 = p2.y + d2.y * escapeLength;
                  
                  const pathStr = `M ${p1.x} ${p1.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p2.x} ${p2.y}`;
                  const isHovered = hoveredWireId === w.id;
                  const isSelected = selectedWireId === w.id;

                  return (
                    <g key={w.id}>
                      {/* Thicker invisible click-target path for easy selection */}
                      <path
                        d={pathStr}
                        fill="none"
                        stroke="transparent"
                        strokeWidth="14"
                        style={{ cursor: 'pointer', pointerEvents: 'auto' }}
                        onMouseEnter={() => setHoveredWireId(w.id)}
                        onMouseLeave={() => setHoveredWireId(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedWireId(w.id);
                        }}
                      />
                      {/* Realistic 3D Jumper Wire Drop Shadow */}
                      <path
                        d={pathStr}
                        fill="none"
                        stroke="#020617"
                        strokeWidth={isSelected ? '3.5' : '2.5'}
                        opacity="0.35"
                        style={{ 
                          pointerEvents: 'none', 
                          transform: 'translate(3px, 6px)',
                          filter: 'blur(1.5px)' 
                        }}
                      />
                      {/* Luminous Glow Halo */}
                      {(isHovered || isSelected) && (
                        <path
                          d={pathStr}
                          fill="none"
                          stroke={isSelected ? '#38bdf8' : '#60a5fa'}
                          strokeWidth="6"
                          opacity="0.35"
                          style={{ pointerEvents: 'none', transition: 'all 0.15s ease' }}
                        />
                      )}
                      {/* Visible thin line */}
                      <path
                        d={pathStr}
                        fill="none"
                        stroke={isSelected ? '#38bdf8' : (active ? '#22c55e' : (isHovered ? '#60a5fa' : w.color))}
                        strokeWidth={isSelected ? '3.5' : (isHovered ? '3.0' : '2.5')}
                        strokeDasharray={active ? '5,3' : 'none'}
                        style={{
                          pointerEvents: 'none',
                          transition: 'stroke 0.15s ease, stroke-width 0.15s ease',
                          filter: isSelected 
                            ? 'drop-shadow(0 0 5px #38bdf8)' 
                            : (isHovered ? 'drop-shadow(0 0 4px #60a5fa)' : (active ? 'drop-shadow(0 0 4px #22c55e)' : 'none'))
                        }}
                      />
                    </g>
                  );
                })}

                {wireStart && (() => {
                  const dx = mousePos.x - wireStart.x;
                  const dy = mousePos.y - wireStart.y;
                  const dist = Math.sqrt(dx * dx + dy * dy);
                  
                  const d1 = getPinEscapeDirection(wireStart.componentId, wireStart.pinName);
                  const escapeLength = Math.min(dist * 0.45, 120);
                  
                  const cx1 = wireStart.x + d1.x * escapeLength;
                  const cy1 = wireStart.y + d1.y * escapeLength;
                  
                  // For the mouse cursor endpoint, let it leave naturally towards the cursor
                  const cx2 = mousePos.x - dx * 0.25;
                  const cy2 = mousePos.y - dy * 0.25;
                  
                  return (
                    <path 
                      d={`M ${wireStart.x} ${wireStart.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${mousePos.x} ${mousePos.y}`}
                      fill="none"
                      stroke={activeWireColor} 
                      strokeWidth="2.5" 
                      strokeDasharray="4,4" 
                    />
                  );
                })()}
              </svg>

              {/* Physical Components */}
              {components.map(c => {
                const pins = getPinsForType(c.type);
                const isGlow = pinStates[`${c.id}_glow`];
                const isSelected = selectedComponentId === c.id;
                
                let compW = 110;
                let compH = 120;
                if (c.type === 'uno') { compW = 320; compH = 280; }
                else if (c.type === 'stm32') { compW = 140; compH = 440; }
                else if (c.type === 'esp32') { compW = 140; compH = 420; }
                else if (c.type === 'basys3') { compW = 380; compH = 300; }
                else if (c.type === 'nucleo') { compW = 280; compH = 360; }
                else if (c.type === 'cro') { compW = 180; compH = 110; }
                else if (c.type === 'breadboard') { compW = 240; compH = 160; }
                else if (c.type === 'lcd1602') { compW = 200; compH = 90; }
                else if (c.type === 'resistor') { compW = 80; compH = 20; }
                else if (c.type === 'capacitor') { compW = 40; compH = 60; }
                else if (c.type === 'led') { compW = 40; compH = 80; }
                else if (c.type === 'switch') { compW = 60; compH = 40; }
                else if (c.type === 'button') { compW = 40; compH = 40; }
                else if (['and', 'or', 'xor', 'not'].includes(c.type)) { compW = 60; compH = 40; }
                else if (c.type === 'dff') { compW = 60; compH = 40; }
                else if (c.type === 'clock') { compW = 60; compH = 40; }

                return (
                  <div
                    key={c.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (compHasMoved.current) {
                        compHasMoved.current = false;
                        return;
                      }
                      setSelectedComponentId(c.id);
                      if (c.type === 'switch') {
                        toggleSwitchPhysically(c.id);
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (['resistor', 'capacitor', 'led'].includes(c.type)) {
                        setConfiguringComponentId(c.id);
                      }
                    }}
                    onMouseEnter={() => {}}
                    onMouseLeave={() => {
                      if (c.type === 'button') {
                        handleButtonPress(c.id, false);
                      }
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (c.type === 'button') {
                        handleButtonPress(c.id, true);
                      }
                      handleMouseDown(c.id, e);
                    }}
                    onMouseUp={() => {
                      if (c.type === 'button') {
                        handleButtonPress(c.id, false);
                      }
                    }}
                    style={{
                      position: 'absolute',
                      left: `${c.x}px`,
                      top: `${c.y}px`,
                      width: `${compW}px`,
                      height: `${compH}px`,
                      background: 'transparent',
                      border: 'none',
                      filter: isSelected
                        ? 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.8)) drop-shadow(0 0 3px rgba(56, 189, 248, 0.4))'
                        : 'none',
                      zIndex: draggedCompId === c.id ? 100 : 20,
                      userSelect: 'none',
                      cursor: spacePressed || toolMode === 'pan'
                        ? 'inherit'
                        : (c.type === 'button' ? 'pointer' : 'grab')
                    }}
                    className={spacePressed || toolMode === 'pan' ? '' : 'active:cursor-grabbing'}
                  >
                    {/* Render the Raw SVG inside */}
                    <div 
                      className="w-full h-full relative overflow-visible pointer-events-none select-none"
                      style={{
                        transform: `rotate(${c.rotation || 0}deg)`,
                        transformOrigin: 'center center',
                        transition: 'transform 0.15s ease'
                      }}
                    >
                      {c.type === 'uno' && <UNO_SVG width={compW} height={compH} pinStates={pinStates} compId={c.id} />}
                      {c.type === 'stm32' && <STM32_SVG width={compW} height={compH} pinStates={pinStates} compId={c.id} />}
                      {c.type === 'esp32' && <ESP32_SVG width={compW} height={compH} pinStates={pinStates} compId={c.id} />}
                      {c.type === 'nucleo' && <NUCLEO_SVG width={compW} height={compH} pinStates={pinStates} compId={c.id} />}
                      {c.type === 'basys3' && <BASYS3_SVG width={compW} height={compH} pinStates={pinStates} compId={c.id} />}
                      {c.type === 'led' && <LEDVector color={c.color} glowing={isGlow} />}
                      {c.type === 'switch' && <SwitchVector toggled={c.toggled} />}
                      {c.type === 'resistor' && <ResistorSVG value={c.state?.value || 220} />}
                      {c.type === 'capacitor' && <CapacitorSVG value={c.state?.value || '10uF'} />}
                      {c.type === 'button' && <ButtonVector pressed={c.toggled} />}
                      {c.type === 'breadboard' && <BreadboardVector />}
                      {c.type === 'lcd1602' && <LCD1602Vector active={simRunning} />}
                      {c.type === 'cro' && (
                        <div className="flex flex-col items-center gap-1 bg-[#111827] border border-slate-800 rounded p-1.5 w-full h-full shadow-lg">
                          <OscilloscopeMonitor 
                            ch0={pinStates[`${c.id}_CH0`]} 
                            ch1={pinStates[`${c.id}_CH1`]} 
                            ch2={pinStates[`${c.id}_CH2`]} 
                          />
                          <div className="flex justify-around w-full border-t border-slate-800/60 pt-1 text-[8px] text-slate-500 font-bold">
                            <span>CH0</span><span>CH1</span><span>CH2</span><span>GND</span>
                          </div>
                        </div>
                      )}
                      {c.type === 'and' && <ANDGateVector />}
                      {c.type === 'or' && <ORGateVector />}
                      {c.type === 'xor' && <XORGateVector />}
                      {c.type === 'not' && <NOTGateVector />}
                      {c.type === 'dff' && <DFFGateVector />}
                      {c.type === 'clock' && (
                        <div className="flex flex-col items-center justify-center bg-slate-950 border border-slate-800 rounded-lg p-1.5 w-full h-full shadow-lg">
                          <Activity size={18} className="text-yellow-400 animate-pulse" />
                          <span className="text-[7.5px] font-mono text-slate-500">1MHz CLK</span>
                        </div>
                      )}
                    </div>

                    {/* Absolute Clickable overlay port pins */}
                    {pins.map(p => {
                      const active = pinStates[`${c.id}_${p}`];
                      const pinPos = getPinPosOnCanvas(c.id, p);
                      const relX = pinPos.x - c.x;
                      const relY = pinPos.y - c.y;
                      
                      const isPinHovered = hoveredPin?.compId === c.id && hoveredPin?.pinName === p;
                      const isWireSource = wireStart && wireStart.componentId === c.id && wireStart.pinName === p;
                      const isGlowing = isPinHovered || isWireSource;

                      return (
                        <div
                          key={p}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePinClick(c.id, p, pinPos.x, pinPos.y, e);
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                          }}
                          onMouseEnter={() => setHoveredPin({ compId: c.id, pinName: p })}
                          onMouseLeave={() => setHoveredPin(null)}
                          style={{
                            position: 'absolute',
                            left: `${relX}px`,
                            top: `${relY}px`,
                            width: isGlowing ? '11px' : '7.5px',
                            height: isGlowing ? '11px' : '7.5px',
                            transform: 'translate(-50%, -50%)',
                            borderRadius: '50%',
                            background: active ? '#22c55e' : '#ef4444',
                            border: isGlowing 
                              ? '1.5px solid #ffffff' 
                              : '1px solid rgba(255,255,255,0.85)',
                            boxShadow: isGlowing 
                              ? (active ? '0 0 10px #22c55e, inset 0 0 2px rgba(255,255,255,0.8)' : '0 0 10px #ef4444, inset 0 0 2px rgba(255,255,255,0.8)')
                              : (active ? '0 0 4px #22c55e' : 'none'),
                            cursor: 'pointer',
                            zIndex: 60,
                            transition: 'all 0.15s ease-out'
                          }}
                          title={`Pin: ${p}`}
                        />
                      );
                    })}

                    {/* Floating Delete Button for Selected Component */}
                    {isSelected && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteComponent(c.id);
                          setSelectedComponentId(null);
                        }}
                        style={{
                          position: 'absolute',
                          right: '-10px',
                          top: '-10px',
                          zIndex: 110,
                        }}
                        className="w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center border border-rose-500 shadow-lg cursor-pointer transition-all active:scale-90 pointer-events-auto"
                        title="Delete component"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Floating Delete Button for Selected Wire */}
              {selectedWireId && (() => {
                const w = wires.find(x => x.id === selectedWireId);
                if (!w) return null;
                const p1 = getPinPosOnCanvas(w.from, w.fromPin);
                const p2 = getPinPosOnCanvas(w.to, w.toPin);
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const d1 = getPinEscapeDirection(w.from, w.fromPin);
                const d2 = getPinEscapeDirection(w.to, w.toPin);
                const escapeLength = Math.min(dist * 0.45, 120);
                const cx1 = p1.x + d1.x * escapeLength;
                const cy1 = p1.y + d1.y * escapeLength;
                const cx2 = p2.x + d2.x * escapeLength;
                const cy2 = p2.y + d2.y * escapeLength;
                
                // Calculate Bezier midpoint at t = 0.5
                const midX = 0.125 * p1.x + 0.375 * cx1 + 0.375 * cx2 + 0.125 * p2.x;
                const midY = 0.125 * p1.y + 0.375 * cy1 + 0.375 * cy2 + 0.125 * p2.y;
                
                return (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setWires(prev => prev.filter(x => x.id !== selectedWireId));
                      setSelectedWireId(null);
                    }}
                    style={{
                      position: 'absolute',
                      left: `${midX}px`,
                      top: `${midY}px`,
                      transform: 'translate(-50%, -50%)',
                      zIndex: 120,
                    }}
                    className="w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center border border-rose-500 shadow-lg cursor-pointer transition-all active:scale-95 pointer-events-auto"
                    title="Delete Wire"
                  >
                    <Trash2 size={12} />
                  </button>
                );
              })()}

              {/* Floating Component Configuration Popover */}
              {configuringComponentId && (() => {
                const comp = components.find(c => c.id === configuringComponentId);
                if (!comp) return null;
                return (
                  <div 
                    style={{
                      position: 'absolute',
                      left: `${comp.x + (comp.type === 'uno' ? 170 : 120)}px`,
                      top: `${comp.y}px`,
                      zIndex: 150
                    }}
                    className="w-48 bg-slate-950/95 border border-slate-800 rounded-lg p-3 shadow-2xl font-sans"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex justify-between items-center mb-2 pb-1.5 border-b border-slate-850">
                      <span className="text-[10px] font-bold text-slate-300">Configure Component</span>
                      <button 
                        onClick={() => setConfiguringComponentId(null)}
                        className="text-slate-500 hover:text-slate-300 bg-transparent border-none cursor-pointer text-xs"
                      >
                        ✕
                      </button>
                    </div>

                    {comp.type === 'resistor' && (
                      <div className="space-y-1.5">
                        <label className="text-[9px] font-bold text-slate-500 block">Resistance (Ω)</label>
                      <input 
                        type="number"
                        value={comp.state?.value || 220}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 0;
                          setComponents(prev => prev.map(c => c.id === comp.id ? { ...c, state: { ...c.state, value: val } } : c));
                        }}
                        className="w-full bg-slate-900 border border-slate-850 text-xs text-white rounded px-2 py-1 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  {comp.type === 'capacitor' && (
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-bold text-slate-500 block">Capacitance</label>
                      <input 
                        type="text"
                        value={comp.state?.value || '10uF'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setComponents(prev => prev.map(c => c.id === comp.id ? { ...c, state: { ...c.state, value: val } } : c));
                        }}
                        className="w-full bg-slate-900 border border-slate-850 text-xs text-white rounded px-2 py-1 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  {comp.type === 'led' && (
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-bold text-slate-500 block">LED Color</label>
                      <div className="flex gap-1.5 flex-wrap">
                        {[
                          { hex: '#ef4444', name: 'Red' },
                          { hex: '#10b981', name: 'Green' },
                          { hex: '#3b82f6', name: 'Blue' },
                          { hex: '#eab308', name: 'Yellow' }
                        ].map(colorOpt => (
                          <button
                            key={colorOpt.hex}
                            onClick={() => {
                              setComponents(prev => prev.map(c => c.id === comp.id ? { ...c, color: colorOpt.hex } : c));
                            }}
                            style={{ background: colorOpt.hex }}
                            className={`w-5 h-5 rounded-full border transition-all cursor-pointer ${comp.color === colorOpt.hex ? 'border-white scale-110' : 'border-transparent'}`}
                            title={colorOpt.name}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex justify-end">
                    <button 
                      onClick={() => setConfiguringComponentId(null)}
                      className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white font-bold text-[10px] rounded cursor-pointer transition-all border-none shadow-sm"
                    >
                      Done
                    </button>
                  </div>
                </div>
              );
            })()}
            </div>
            {/* Logic Analyzer Toggle Tab Floating on Canvas */}
            <button 
              onClick={() => setShowAnalyzer(!showAnalyzer)}
              className="absolute bottom-4 right-4 z-30 bg-slate-950/90 backdrop-blur-md border border-slate-800 rounded-full px-3 py-1.5 flex items-center gap-1.5 text-[10px] text-slate-300 font-bold hover:text-white shadow-xl cursor-pointer transition-all hover:border-slate-700"
            >
              <Activity size={12} className="text-emerald-400" />
              <span>{showAnalyzer ? 'Hide Analyzer' : 'Show Analyzer'}</span>
            </button>
          </div>


        </div>
      ) : (
        <div className="flex-1 p-6 space-y-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-lg">
            <h4 className="text-xs font-bold text-sky-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Eye size={14} />
              C Firmware Variables
            </h4>
            <div className="space-y-2">
              {CODE_VARIABLES.map((v, i) => (
                <div 
                  key={i} 
                  className={`p-2.5 rounded border transition-all cursor-pointer ${hoveredVar === v.section ? 'border-sky-500/30 bg-sky-500/5' : 'border-slate-800 bg-slate-950'}`}
                  onMouseEnter={() => setHoveredVar(v.section)}
                  onMouseLeave={() => setHoveredVar(null)}
                  onClick={() => setSelectedSec(v.section)}
                >
                  <code className="text-emerald-400 font-mono block">{v.line}</code>
                  <span className="text-[10px] text-slate-500">{v.label}</span>
                </div>
              ))}
            </div>
          </div>

          {activeSection && (
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-lg">
              <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-1 font-mono">
                Section: {activeSection.name} ({activeSection.address})
              </h4>
              <p className="text-xs text-slate-400">{activeSection.desc}</p>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Bottom Logic Analyzer Drawer */}
      <div 
        className="shrink-0 flex flex-col transition-all duration-300 ease-in-out bg-slate-950 border-t border-slate-800/80 overflow-hidden" 
        style={{ height: showAnalyzer ? `${analyzerHeight}px` : '0px' }}
      >
        {/* Draggable Divider */}
        <div 
          onMouseDown={startResizeAnalyzer}
          className="h-1 hover:h-1.5 cursor-row-resize bg-slate-850 hover:bg-sky-500 transition-all w-full shrink-0 z-20"
        />
        <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5 py-2 px-4 select-none shrink-0 font-sans">
          <Activity size={14} className="text-sky-300 animate-pulse" />
          Logic Analyzer
        </span>
        <div className="flex-1 min-h-0">
          <LogicAnalyzer 
            traces={traces}
            timebaseNs={5000}
            currentTime={simTime}
          />
        </div>
      </div>
    </div>
  );
}

const CODE_VARIABLES = [
  { line: 'uint32_t system_ticks = 0;', label: '.bss section (zeroed out)', section: 'bss' },
  { line: 'const char* welcome_msg = "Welcome to Lab";', label: '.rodata section (read-only)', section: 'rodata' },
  { line: 'int app_state = 1;', label: '.data section (initialized RAM)', section: 'data' }
];

const MEMORY_SECTIONS: Record<string, { name: string; type: string; address: string; desc: string }> = {
  vector: { name: 'ISR Vector Table', type: 'flash', address: '0x08000000', desc: 'Contains Reset_Handler address and initial Stack Pointer address.' },
  text: { name: '.text (Compiled Code)', type: 'flash', address: '0x08000100', desc: 'Contains physical processor machine instructions.' },
  rodata: { name: '.rodata (Constants)', type: 'flash', address: '0x08008000', desc: 'Contains read-only data strings and const declarations.' },
  data: { name: '.data (Init Globals)', type: 'ram', address: '0x20000000', desc: 'Initial values copied from Flash to RAM during boot reset.' },
  bss: { name: '.bss (Uninit Globals)', type: 'ram', address: '0x20000400', desc: 'Variables initialized to zero automatically at startup.' },
  stack: { name: 'Stack Allocation', type: 'ram', address: '0x20004800', desc: 'Grows downward. Contains local scope call variables.' }
};

const BOARD_PIN_MAPS: Record<string, { name: string; x: number; y: number }[]> = {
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
    { name: "PA5", x: 9.3, y: 45.0 }, // On-board LED PA5
    { name: "PA2", x: 9.3, y: 30.0 }, // USART TX
    { name: "PA3", x: 9.3, y: 35.0 }, // USART RX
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
