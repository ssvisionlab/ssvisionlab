import { useState } from 'react';

export type WanptekTerminal = 'psu_pos' | 'psu_gnd' | 'psu_neg';

export interface WanptekPsuFaceplateProps {
  voltageSetV: number;
  onChangeVoltageSetV: (v: number) => void;
  currentLimitA: number;
  onChangeCurrentLimitA: (a: number) => void;
  measuredCurrentA: number | null;
  measuredVoltageV?: number | null;
  protectionTripped?: boolean;
  outputEnabled: boolean;
  onToggleOutput: () => void;
  ocpEnabled: boolean;
  onToggleOcp: () => void;
  posPin: string;
  negPin: string;
  gndPin?: string;
  activePickTerminal: WanptekTerminal | null;
  groundReferencePick?: boolean;
  onClickTerminal: (terminal: WanptekTerminal) => void;
  readOnlyTerminals?: boolean;
  className?: string;
}

function KnurledKnob({
  label,
  sublabel,
  angleDeg,
  valueText,
  onStep,
  onReset,
  accentRing,
}: {
  label: string;
  sublabel?: string;
  angleDeg: number;
  valueText: string;
  onStep: (dir: 1 | -1, coarse?: boolean) => void;
  onReset?: () => void;
  accentRing: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={(e) => onStep(-1, e.shiftKey)}
          className="w-4 h-5 rounded-[3px] border border-white/10 bg-[#17191d] hover:bg-[#252830] text-[10px] font-mono font-bold text-slate-300 cursor-pointer flex items-center justify-center p-0"
        >
          −
        </button>
        <button
          type="button"
          title={`${label}: ${valueText} (click ${label === 'Voltage' ? '+0.1 V' : '+0.05 A'}, Shift-click ${label === 'Voltage' ? '+1.0 V' : '+0.5 A'}, scroll wheel to adjust)`}
          aria-label={`${label} knob`}
          onClick={(e) => onStep(e.altKey ? -1 : 1, e.shiftKey)}
          onDoubleClick={onReset}
          onWheel={(e) => {
            e.preventDefault();
            onStep(e.deltaY < 0 ? 1 : -1, e.shiftKey);
          }}
          className="relative w-[38px] h-[38px] rounded-full border-2 cursor-pointer p-0 transition-transform duration-150 flex items-center justify-center"
          style={{
            borderColor: accentRing,
            background:
              'radial-gradient(circle at 32% 28%, #4b5059 0%, #24272d 52%, #111317 100%)',
            boxShadow:
              '0 4px 10px rgba(0,0,0,0.65), inset 0 1px 2px rgba(255,255,255,0.22), inset 0 -2px 4px rgba(0,0,0,0.8)',
          }}
        >
          <span
            className="w-[26px] h-[26px] rounded-full border border-white/15 relative transition-transform duration-150"
            style={{ transform: `rotate(${angleDeg}deg)` }}
          >
            <span className="absolute top-[2px] left-1/2 -translate-x-1/2 w-[3px] h-[7px] rounded-full bg-cyan-200/90" />
          </span>
        </button>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={(e) => onStep(1, e.shiftKey)}
          className="w-4 h-5 rounded-[3px] border border-white/10 bg-[#17191d] hover:bg-[#252830] text-[10px] font-mono font-bold text-slate-300 cursor-pointer flex items-center justify-center p-0"
        >
          +
        </button>
      </div>
      <div className="flex flex-col items-center leading-none">
        <span className="text-[8px] font-bold tracking-[0.1em] text-slate-200 uppercase">
          {label}
        </span>
        {sublabel && (
          <span className="text-[6.5px] font-mono text-slate-500 mt-0.5 text-center">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

function BindingPost({
  terminal,
  symbol,
  ringHex,
  pinLabel,
  active,
  groundReferencePick = false,
  readOnly = false,
  onClick,
}: {
  terminal: WanptekTerminal;
  symbol: string;
  ringHex: string;
  pinLabel: string;
  active: boolean;
  groundReferencePick?: boolean;
  readOnly?: boolean;
  onClick: (terminal: WanptekTerminal) => void;
}) {
  const wired = Boolean(pinLabel);
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        aria-label={`Wanptek PSU ${symbol} terminal (${pinLabel || 'unwired'})`}
        aria-pressed={active}
        disabled={readOnly}
        title={
          readOnly
            ? 'Wire the placed DC supply component pins on the canvas'
            : groundReferencePick
            ? 'Click to connect the armed instrument lead to PSU common ground'
            : active
              ? `Click any component pin to attach PSU ${symbol}`
              : `Click to pick up PSU ${symbol} lead (${wired ? `connected to ${pinLabel}` : 'open'})`
        }
        onClick={() => onClick(terminal)}
        className={`relative w-[36px] h-[36px] rounded-full p-0 border-[3px] ${
          readOnly ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
        } flex items-center justify-center transition-transform ${
          active ? 'scale-105 animate-pulse' : 'hover:scale-105'
        }`}
        style={{
          borderColor: active ? '#22d3ee' : ringHex,
          background:
            'radial-gradient(circle at 35% 30%, #3a3f47 0%, #17191d 70%, #090a0d 100%)',
          boxShadow: active
            ? `0 0 0 2px #22d3ee, 0 0 12px ${ringHex}88`
            : '0 4px 8px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.2)',
        }}
      >
        <span className="w-[18px] h-[18px] rounded-full bg-gradient-to-br from-[#e2e8f0] via-[#94a3b8] to-[#334155] border border-black/60 flex items-center justify-center">
          <span className="w-[7px] h-[7px] rounded-full bg-[#090a0d]" />
        </span>
      </button>
      <div className="flex flex-col items-center leading-none">
        <span
          className="text-[11px] font-black"
          style={{ color: ringHex === '#111827' ? '#cbd5e1' : ringHex }}
        >
          {symbol}
        </span>
        <span
          className={`mt-0.5 px-1 py-[1px] rounded-[2px] text-[7.5px] font-mono font-bold truncate max-w-[54px] ${
            wired
              ? 'bg-white/10 text-cyan-200 border border-cyan-500/30'
              : 'text-slate-500'
          }`}
        >
          {wired ? pinLabel : 'OPEN'}
        </span>
      </div>
    </div>
  );
}

/**
 * Realistic Wanptek Programmable DC Power Supply (30 V / 10 A / 300 W)
 * modeled directly after the user's attached reference photo.
 */
export function WanptekPsuFaceplate({
  voltageSetV,
  onChangeVoltageSetV,
  currentLimitA,
  onChangeCurrentLimitA,
  measuredCurrentA,
  measuredVoltageV = null,
  protectionTripped = false,
  outputEnabled,
  onToggleOutput,
  ocpEnabled,
  onToggleOcp,
  posPin,
  negPin,
  gndPin = '',
  activePickTerminal,
  groundReferencePick = false,
  onClickTerminal,
  readOnlyTerminals = false,
  className = '',
}: WanptekPsuFaceplateProps) {
  const [powerOn, setPowerOn] = useState(true);

  const isWired = Boolean(posPin && negPin);
  const actualCurrentA =
    powerOn && outputEnabled && isWired && measuredCurrentA !== null
      ? Math.max(0, Math.abs(measuredCurrentA))
      : 0;
  const ocpTripped = protectionTripped || Boolean(
    powerOn && outputEnabled && ocpEnabled && actualCurrentA > currentLimitA && currentLimitA > 0,
  );
  const isCcMode = Boolean(
    powerOn && outputEnabled && !ocpTripped && actualCurrentA >= currentLimitA * 0.97 && currentLimitA > 0,
  );
  const displayedV = !powerOn
    ? 0
    : ocpTripped
      ? 0
      : outputEnabled
        ? isCcMode
          ? Math.max(0, measuredVoltageV ?? voltageSetV)
          : voltageSetV
        : voltageSetV;
  const displayedA = !powerOn || !outputEnabled || ocpTripped
    ? 0
    : Math.min(actualCurrentA, currentLimitA);
  const displayedW = !powerOn || !outputEnabled || ocpTripped ? 0 : displayedV * displayedA;

  const stepVoltage = (dir: 1 | -1, coarse?: boolean) => {
    if (!powerOn) return;
    const step = coarse ? 1.0 : 0.1;
    const next = Math.min(30, Math.max(0, Math.round((voltageSetV + dir * step) * 100) / 100));
    onChangeVoltageSetV(next);
  };

  const stepCurrent = (dir: 1 | -1, coarse?: boolean) => {
    if (!powerOn) return;
    const step = coarse ? 0.5 : 0.05;
    const next = Math.min(10, Math.max(0.01, Math.round((currentLimitA + dir * step) * 100) / 100));
    onChangeCurrentLimitA(next);
  };

  return (
    <section
      data-testid="wanptek-psu-faceplate"
      aria-label="Wanptek Programmable DC Power Supply"
      className={`w-full max-w-[266px] mx-auto select-none ${className}`}
    >
      {/* Matte Dark-Charcoal Rounded Enclosure */}
      <div
        className="rounded-[24px] p-3 border-[2px] border-[#3d424b] shadow-[0_14px_30px_rgba(0,0,0,0.68),inset_0_1px_2px_rgba(255,255,255,0.16),inset_0_-3px_8px_rgba(0,0,0,0.75)] flex flex-col gap-3"
        style={{
          background:
            'radial-gradient(circle at 50% 0%, #3a3f47 0%, #262930 48%, #1a1c21 100%)',
        }}
      >
        {/* Top Glossy Black Glass Display Panel */}
        <div className="rounded-[16px] bg-[#040507] border border-[#2c313a] px-3 pt-2.5 pb-3 shadow-[inset_0_3px_10px_rgba(0,0,0,0.95)] flex flex-col gap-2">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2 leading-none">
            <span className="text-[10.5px] font-black tracking-[0.14em] text-[#38bdf8] font-mono">
              WANPTEK
            </span>
            <span className="text-[7px] font-semibold text-slate-300/90 tracking-tight truncate">
              Programmable DC Power Supply
            </span>
          </div>

          {/* 3-Row Crisp White 7-Segment Display + Left Status Column */}
          <div className="grid grid-cols-[26px_minmax(0,1fr)_18px] items-center gap-x-1.5 gap-y-1 pt-0.5">
            {/* Indicators + Digits + Units */}
            <span
              className={`text-[8px] font-mono font-black tracking-wide leading-none ${
                powerOn && outputEnabled && !isCcMode && !ocpTripped
                  ? 'text-[#4ade80] drop-shadow-[0_0_5px_#22c55e]'
                  : powerOn
                    ? 'text-[#1e3d28]'
                    : 'text-[#101414]'
              }`}
            >
              C.V
            </span>
            <div
              className={`text-right font-mono font-bold text-[24px] leading-none tracking-[0.06em] tabular-nums ${
                powerOn ? 'text-[#f8fafc] drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'text-[#181c22]'
              }`}
            >
              {displayedV.toFixed(2).padStart(5, '0')}
            </div>
            <span className={`text-[12px] font-mono font-black ${powerOn ? 'text-white' : 'text-[#181c22]'}`}>
              V
            </span>

            <span
              className={`text-[8px] font-mono font-black tracking-wide leading-none ${
                isCcMode
                  ? 'text-[#facc15] drop-shadow-[0_0_5px_#eab308]'
                  : powerOn
                    ? 'text-[#3d3414]'
                    : 'text-[#101414]'
              }`}
            >
              C.C
            </span>
            <div
              className={`text-right font-mono font-bold text-[24px] leading-none tracking-[0.06em] tabular-nums ${
                powerOn ? 'text-[#f8fafc] drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'text-[#181c22]'
              }`}
            >
              {displayedA.toFixed(3).padStart(6, '0')}
            </div>
            <span className={`text-[12px] font-mono font-black ${powerOn ? 'text-white' : 'text-[#181c22]'}`}>
              A
            </span>

            <div className="flex flex-col gap-0.5 leading-none">
              <span
                className={`text-[7.5px] font-mono font-black ${
                  ocpTripped || (powerOn && ocpEnabled)
                    ? ocpTripped
                      ? 'text-[#fb7185] drop-shadow-[0_0_5px_#f43f5e] animate-pulse'
                      : 'text-[#f43f5e]/75'
                    : 'text-[#32171b]'
                }`}
              >
                OCP
              </span>
              <span
                className={`text-[7.5px] font-mono font-black ${
                  powerOn && outputEnabled && !ocpTripped
                    ? 'text-[#4ade80] drop-shadow-[0_0_5px_#22c55e]'
                    : 'text-[#1a3322]'
                }`}
              >
                OUT
              </span>
            </div>
            <div
              className={`text-right font-mono font-bold text-[24px] leading-none tracking-[0.06em] tabular-nums ${
                powerOn ? 'text-[#f8fafc] drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'text-[#181c22]'
              }`}
            >
              {displayedW.toFixed(1).padStart(5, '0')}
            </div>
            <span className={`text-[12px] font-mono font-black ${powerOn ? 'text-white' : 'text-[#181c22]'}`}>
              W
            </span>
          </div>

          <div className="flex items-center justify-between text-[7px] font-mono text-slate-500 border-t border-white/5 pt-1">
            <span>
              {ocpTripped
                ? 'OCP TRIP'
                : outputEnabled && powerOn
                  ? isWired ? 'LOAD CONNECTED' : 'NO LOAD / OPEN'
                  : 'STANDBY'}
            </span>
            <span>{ocpEnabled ? 'OCP ON' : 'OCP OFF'}</span>
          </div>
        </div>

        {/* Control Deck: Output/Power Switches | Orange USB Quick Charge | VOLTAGE & CURRENT Knobs */}
        <div className="grid grid-cols-[54px_minmax(0,1fr)_96px] gap-1.5 items-center px-0.5">
          {/* Left Column: Output + Power */}
          <div className="flex flex-col items-center gap-3">
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                aria-label="Toggle Wanptek PSU output"
                aria-pressed={outputEnabled}
                onClick={() => powerOn && onToggleOutput()}
                className={`w-[22px] h-[22px] rounded-full border-2 cursor-pointer transition-all ${
                  powerOn && outputEnabled
                    ? 'bg-gradient-to-br from-[#4ade80] to-[#15803d] border-[#86efac] shadow-[0_0_10px_#22c55e88]'
                    : 'bg-gradient-to-br from-[#374151] to-[#111827] border-[#4b5563]'
                }`}
              />
              <span className="text-[7px] font-semibold text-slate-300 leading-none">Output</span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                aria-label="Toggle Wanptek PSU main power"
                aria-pressed={powerOn}
                onClick={() => setPowerOn((v) => !v)}
                className={`w-[30px] h-[30px] rounded-full border-2 cursor-pointer flex items-center justify-center shadow-md ${
                  powerOn
                    ? 'bg-gradient-to-br from-[#2e3239] to-[#0f1115] border-[#475569]'
                    : 'bg-gradient-to-br from-[#1f2228] to-[#0a0b0e] border-[#334155]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    powerOn ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' : 'bg-slate-600'
                  }`}
                />
              </button>
              <span className="text-[7px] font-bold tracking-wider text-slate-300 leading-none uppercase">
                Power
              </span>
            </div>
          </div>

          {/* Center: Orange USB Quick Charge Port + OCP Button */}
          <div className="flex flex-col items-center justify-between gap-4 py-1">
            <div className="flex flex-col items-center gap-1">
              <span className="text-[7.5px] font-mono font-bold text-slate-300 leading-none">USB</span>
              <div
                title="5V Quick Charge USB port"
                className="w-[46px] h-[15px] rounded-[3px] bg-[#0b0d10] border border-[#64748b]/60 p-[2px] flex items-center justify-center shadow-inner"
              >
                <div className="w-full h-[6px] rounded-[1px] bg-gradient-to-b from-[#fb923c] to-[#c2410c] flex items-center justify-evenly px-1">
                  <span className="w-[3px] h-[3px] bg-amber-100/80 rounded-[0.5px]" />
                  <span className="w-[3px] h-[3px] bg-amber-100/80 rounded-[0.5px]" />
                  <span className="w-[3px] h-[3px] bg-amber-100/80 rounded-[0.5px]" />
                  <span className="w-[3px] h-[3px] bg-amber-100/80 rounded-[0.5px]" />
                </div>
              </div>
              <span className="text-[6px] text-slate-400 leading-none">Quick Charge</span>
            </div>

            <button
              type="button"
              aria-pressed={ocpEnabled}
              onClick={onToggleOcp}
              title="Toggle Over-Current Protection (OCP)"
              className={`px-2 py-1 rounded-[4px] border text-[6.5px] font-mono font-bold leading-tight cursor-pointer transition-colors ${
                ocpEnabled
                  ? 'border-rose-400/60 bg-rose-950/70 text-rose-200'
                  : 'border-white/10 bg-[#14171b] text-slate-400 hover:text-slate-200'
              }`}
            >
              OCP {ocpEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Right Column: VOLTAGE & CURRENT Rotary Encoders */}
          <div className="flex flex-col items-center gap-2.5">
            <KnurledKnob
              label="Voltage"
              valueText={`${voltageSetV.toFixed(2)} V`}
              angleDeg={(voltageSetV / 30) * 270 - 135}
              accentRing="#38bdf888"
              onStep={stepVoltage}
              onReset={() => onChangeVoltageSetV(5)}
            />
            <KnurledKnob
              label="Current"
              sublabel="Shift: ±0.5A"
              valueText={`${currentLimitA.toFixed(2)} A`}
              angleDeg={(currentLimitA / 10) * 270 - 135}
              accentRing="#facc1588"
              onStep={stepCurrent}
              onReset={() => onChangeCurrentLimitA(1)}
            />
          </div>
        </div>

        {/* Bottom 3 Binding Posts: Red (+) | Green (GND) | Black (−) */}
        <div className="pt-2 border-t border-white/10 grid grid-cols-3 items-start justify-items-center gap-1">
          <BindingPost
            terminal="psu_pos"
            symbol="+"
            ringHex="#ef4444"
            pinLabel={posPin}
            active={activePickTerminal === 'psu_pos'}
            groundReferencePick={false}
            readOnly={readOnlyTerminals}
            onClick={onClickTerminal}
          />
          <BindingPost
            terminal="psu_gnd"
            symbol="⏚"
            ringHex="#22c55e"
            pinLabel={gndPin}
            active={activePickTerminal === 'psu_gnd'}
            groundReferencePick={groundReferencePick}
            readOnly={readOnlyTerminals}
            onClick={onClickTerminal}
          />
          <BindingPost
            terminal="psu_neg"
            symbol="−"
            ringHex="#111827"
            pinLabel={negPin}
            active={activePickTerminal === 'psu_neg'}
            groundReferencePick={false}
            readOnly={readOnlyTerminals}
            onClick={onClickTerminal}
          />
        </div>
      </div>

      {/* Tiny Rubber Feet */}
      <div className="flex justify-between px-10 h-[5px] pointer-events-none">
        <div className="w-8 h-full rounded-b-[4px] bg-[#0d0f13]" />
        <div className="w-8 h-full rounded-b-[4px] bg-[#0d0f13]" />
      </div>
    </section>
  );
}
