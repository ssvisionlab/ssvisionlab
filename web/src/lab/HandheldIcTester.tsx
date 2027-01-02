import { useMemo, useState } from 'react';
import { classifyIcTesterSlot, isLabDigitalDut, type LabDut, type LabFault } from './labTestBenchBuilder';
import { formatPartNumberBadge } from './labWorkbenchModel';
import type { LabTestVector, LabTruthTableRow } from './LabBottomDock';

export type IcTesterMode = 'TEST' | 'TRUTH' | 'PINS' | 'VERIFY' | 'INFO';

const TESTER_MODES: readonly IcTesterMode[] = ['TEST', 'TRUTH', 'PINS', 'VERIFY', 'INFO'];

interface HandheldIcTesterProps {
  dut: LabDut;
  fault: LabFault;
  busy: boolean;
  catalogIcCount?: number;
  matchingPinCountIcs?: number;
  inputPins: Array<{ name: string; direction?: string }>;
  outputPins: Array<{ name: string; direction?: string }>;
  digitalInputs: Record<string, 0 | 1>;
  latestOutputs: Record<string, 0 | 1 | 'Z'>;
  truthTable: LabTruthTableRow[];
  testVectors: LabTestVector[];
  suiteStamp: 'PASS' | 'FAIL' | null;
  supplyVoltage: number;
  onToggleDigitalInput: (pinName: string) => void;
  onRunTruthTable: () => void;
  onRunTestSuite: () => void;
  onRunSingle: () => void;
  className?: string;
}

function pad16(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 16);
  return clean.padEnd(16, ' ');
}

export function formatIcTesterStatusLine(partName: string, status: string): string {
  const cleanStatus = status.slice(0, 6);
  const nameLength = Math.max(1, 15 - cleanStatus.length);
  return pad16(`${partName.slice(0, nameLength)} ${cleanStatus}`);
}

/**
 * Reusable handheld Digital IC Tester faceplate modeled directly after the
 * classic cream-housing TEXTOOL ZIF IC Tester with 16×2 yellow-green backlit LCD
 * and 7-key blue membrane keypad.
 */
export function HandheldIcTester({
  dut,
  fault,
  busy,
  catalogIcCount = 0,
  matchingPinCountIcs = 0,
  inputPins,
  outputPins,
  digitalInputs,
  latestOutputs,
  truthTable,
  testVectors,
  suiteStamp,
  supplyVoltage,
  onToggleDigitalInput,
  onRunTruthTable,
  onRunTestSuite,
  onRunSingle,
  className = '',
}: HandheldIcTesterProps) {
  const [modeIndex, setModeIndex] = useState(0);
  const [zifLocked, setZifLocked] = useState(true);
  const [cursorIdx, setCursorIdx] = useState(0);
  const [lcdNotice, setLcdNotice] = useState<string | null>(null);
  const [powerOn, setPowerOn] = useState(true);

  const slotStatus = useMemo(() => classifyIcTesterSlot(dut), [dut]);
  const socketEmpty = slotStatus === 'not_ic';
  const isCustomUnsupported = slotStatus === 'custom_unsupported';
  const canSimulateCustomLogic = isCustomUnsupported && isLabDigitalDut(dut);
  const testerBlocked = isCustomUnsupported && !canSimulateCustomLogic;
  const mode = TESTER_MODES[modeIndex];
  const partLabel = (formatPartNumberBadge(dut) || dut.displayName).toUpperCase();
  const shortPart = partLabel.slice(0, 10);
  const allPins = useMemo(() => {
    const raw = dut.ports || [];
    return raw.slice(0, 20);
  }, [dut.ports]);

  const halfCount = Math.max(4, Math.ceil(Math.min(20, Math.max(6, allPins.length)) / 2));
  const leftPins = socketEmpty ? [] : allPins.slice(0, halfCount);
  const rightPins = socketEmpty ? [] : allPins.slice(halfCount, halfCount * 2).reverse();

  const flashNotice = (msg: string) => {
    setLcdNotice(msg);
    window.setTimeout(() => {
      setLcdNotice((cur) => (cur === msg ? null : cur));
    }, 1600);
  };

  // Derive authentic 2×16 LCD text lines from real solver state & mode
  const [line1, line2] = useMemo<[string, string]>(() => {
    if (!powerOn) return ['                ', '                '];
    if (lcdNotice) {
      return [pad16(socketEmpty ? 'ZIF SOCKET' : shortPart), pad16(lcdNotice)];
    }
    if (socketEmpty) {
      return [pad16('NO IC IN SOCKET'), pad16('INSERT DIP IC')];
    }
    if (testerBlocked) {
      return [pad16('UNKNOWN / CUSTOM'), pad16('NOT IN IC DB')];
    }
    if (!zifLocked) {
      return [pad16('ZIF UNLOCKED'), pad16('CLOSE GREEN LEVR')];
    }
    if (busy) {
      return [pad16(`TEST ${shortPart}`), pad16('SOLVING VECTORS')];
    }

    const dbSummary =
      catalogIcCount > 0
        ? `DB:${matchingPinCountIcs}/${catalogIcCount} ICs`
        : `${Math.max(4, allPins.length)}P STD IC`;

    if (mode === 'TRUTH') {
      if (truthTable.length === 0) {
        return [pad16('TRUTH TABLE'), pad16('PRESS ENTER: RUN')];
      }
      const idx = cursorIdx % truthTable.length;
      const row = truthTable[idx];
      const inStr = Object.entries(row.inputMap)
        .map(([k, v]) => `${k}${v}`)
        .join('')
        .slice(0, 7);
      const outStr = Object.entries(row.outputMap)
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
        .slice(0, 8);
      return [pad16(`VEC ${idx + 1}/${truthTable.length}`), pad16(`${inStr}->${outStr}`)];
    }

    if (mode === 'PINS') {
      const pins = [...inputPins, ...outputPins];
      if (pins.length === 0) {
        return [pad16('PIN INSPECTOR'), pad16(`${dut.ports.length}P ANALOG/PWR`)];
      }
      const idx = cursorIdx % pins.length;
      const p = pins[idx];
      const isIn = inputPins.some((i) => i.name === p.name);
      const val = isIn ? (digitalInputs[p.name] ? '1' : '0') : String(latestOutputs[p.name] ?? 'Z');
      return [
        pad16(`PIN ${p.name} (${isIn ? 'IN' : 'OUT'})`),
        pad16(`STATE:${val === '1' ? 'HI' : val === '0' ? 'LO' : 'Z'} ${supplyVoltage.toFixed(1)}V`),
      ];
    }

    if (mode === 'VERIFY') {
      if (testVectors.length === 0) {
        return [pad16('VECTOR VERIFY'), pad16('NO VECTORS SET')];
      }
      const passed = testVectors.filter((v) =>
        v.actual && outputPins.every((p) => v.expected[p.name] === v.actual?.[p.name]),
      ).length;
      const hasActual = testVectors.some((v) => Boolean(v.actual));
      return [
        pad16(hasActual ? `VERIFY: ${suiteStamp || 'DONE'}` : 'VECTOR VERIFY'),
        pad16(hasActual ? `${passed}/${testVectors.length} PASS` : `ENTER: ${testVectors.length} VEC`),
      ];
    }

    if (mode === 'INFO') {
      return [
        pad16(`${shortPart} ${allPins.length}P`),
        pad16(dbSummary),
      ];
    }

    // Default: TEST (Auto-Detect / Status + DB count)
    const statusWord =
      fault !== 'none'
        ? fault.toUpperCase().replace(/_/g, ' ').slice(0, 6)
        : suiteStamp || (canSimulateCustomLogic ? 'CUSTOM' : truthTable.length > 0 ? 'PASS' : `${allPins.length}P`);
    const outSummary = outputPins
      .map((p) => `${p.name}:${latestOutputs[p.name] ?? '-'}`)
      .join(' ');
    const line2Text =
      truthTable.length > 0
        ? `${truthTable.length} VEC ${suiteStamp || 'DONE'}`
        : catalogIcCount > 0
          ? dbSummary
          : outSummary || `VCC ${supplyVoltage.toFixed(1)}V ${dut.ports.length}P`;
    return [formatIcTesterStatusLine(shortPart, statusWord), pad16(line2Text)];
  }, [
    powerOn,
    lcdNotice,
    socketEmpty,
    testerBlocked,
    zifLocked,
    busy,
    mode,
    shortPart,
    catalogIcCount,
    matchingPinCountIcs,
    truthTable,
    cursorIdx,
    inputPins,
    outputPins,
    dut.ports.length,
    digitalInputs,
    latestOutputs,
    supplyVoltage,
    testVectors,
    suiteStamp,
    fault,
    canSimulateCustomLogic,
    allPins.length,
  ]);

  const handleEnter = () => {
    if (!powerOn) {
      setPowerOn(true);
      flashNotice('POWER ON');
      return;
    }
    if (socketEmpty) {
      flashNotice('NOT AN IC!');
      return;
    }
    if (testerBlocked) {
      flashNotice('CUSTOM UNSUPPRTD');
      return;
    }
    if (!zifLocked) {
      flashNotice('LOCK ZIF FIRST!');
      return;
    }
    if (mode === 'TEST' || mode === 'TRUTH') {
      if (inputPins.length > 0 && outputPins.length > 0) {
        onRunTruthTable();
      } else {
        onRunSingle();
      }
    } else if (mode === 'VERIFY') {
      onRunTestSuite();
    } else if (mode === 'PINS') {
      const pins = [...inputPins, ...outputPins];
      const activePin = pins[cursorIdx % Math.max(1, pins.length)];
      if (activePin && inputPins.some((i) => i.name === activePin.name)) {
        onToggleDigitalInput(activePin.name);
      } else {
        onRunSingle();
      }
    } else {
      onRunSingle();
    }
  };

  const cycleMode = (dir: 1 | -1) => {
    if (!powerOn) return;
    setModeIndex((i) => (i + dir + TESTER_MODES.length) % TESTER_MODES.length);
    setCursorIdx(0);
  };

  const stepCursor = (dir: 1 | -1) => {
    if (!powerOn) return;
    if (mode === 'TRUTH' && truthTable.length > 0) {
      setCursorIdx((i) => (i + dir + truthTable.length) % truthTable.length);
    } else if (mode === 'PINS' && inputPins.length + outputPins.length > 0) {
      const count = inputPins.length + outputPins.length;
      setCursorIdx((i) => (i + dir + count) % count);
    } else {
      cycleMode(dir);
    }
  };

  return (
    <section
      aria-label="Handheld Digital IC Tester"
      className={`w-full max-w-[266px] mx-auto select-none ${className}`}
    >
      {/* Cream Molded Handheld Enclosure */}
      <div
        className="rounded-[22px] p-3 border-[2px] border-[#d3d2c7] shadow-[0_12px_28px_rgba(0,0,0,0.6),inset_0_2px_3px_rgba(255,255,255,0.9),inset_0_-3px_6px_rgba(120,120,105,0.35)]"
        style={{
          background: 'linear-gradient(155deg, #f7f7f0 0%, #eae9e0 58%, #d9d8cc 100%)',
        }}
      >
        {/* Inner Membrane Decal Panel */}
        <div
          className="rounded-[10px] overflow-hidden border border-[#9fa1aa] flex flex-col"
          style={{
            background: 'linear-gradient(180deg, #cfccd3 0%, #bfbcc4 100%)',
          }}
        >
          {/* Top Slate-Blue Header Band + 16×2 Yellow-Green Backlit LCD */}
          <div
            className="px-2.5 pt-3 pb-2.5 border-b border-[#3a4a6e]"
            style={{
              background: 'linear-gradient(180deg, #526491 0%, #3d4e78 100%)',
            }}
          >
            <div className="rounded-[4px] border-[3px] border-[#1f2429] bg-[#14181b] p-[3px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]">
              <div
                className="rounded-[2px] px-2 py-1.5 font-mono leading-[1.22] tracking-[0.06em] whitespace-pre overflow-hidden transition-colors"
                style={{
                  background: powerOn
                    ? 'linear-gradient(180deg, #c1d494 0%, #a5bd74 100%)'
                    : 'linear-gradient(180deg, #748063 0%, #616c52 100%)',
                  color: '#162312',
                  textShadow: powerOn ? '0 0 1px rgba(22,35,18,0.28)' : 'none',
                  boxShadow: powerOn
                    ? 'inset 0 1px 4px rgba(25,38,16,0.35)'
                    : 'inset 0 2px 6px rgba(0,0,0,0.4)',
                }}
              >
                <div className="text-[11px] font-bold h-[14px] flex items-center">{line1}</div>
                <div className="text-[11px] font-bold h-[14px] flex items-center">{line2}</div>
              </div>
            </div>
            <div className="mt-1 flex items-center justify-between text-[7px] font-mono font-bold tracking-[0.12em] text-blue-100/80 uppercase">
              <span>{socketEmpty ? 'EMPTY' : isCustomUnsupported ? 'UNKNOWN' : mode}</span>
              <span className={powerOn ? (socketEmpty ? 'text-slate-300' : isCustomUnsupported ? 'text-amber-200' : 'text-lime-200') : 'text-slate-400'}>
                {!powerOn
                  ? 'OFF'
                  : socketEmpty
                    ? 'NO IC'
                    : isCustomUnsupported
                      ? 'CUSTOM'
                      : zifLocked
                        ? `${catalogIcCount > 0 ? `${catalogIcCount} DB · ` : ''}LOCKED`
                        : 'OPEN'}
              </span>
            </div>
          </div>

          {/* Center Zone: Faint Red DIP Guide + Black TEXTOOL ZIF Socket + Vertical "IC TESTER" */}
          <div className="relative px-3 py-3 flex items-center justify-center min-h-[168px]">
            {/* Faint Red DIP Orientation Guide on Left (from photo) */}
            <div
              aria-hidden="true"
              className="hidden sm:flex flex-col items-center justify-between absolute left-3 top-4 bottom-4 w-[28px] border border-rose-400/55 rounded-[2px] py-1 pointer-events-none"
            >
              <div className="w-[10px] h-[5px] border border-rose-400/55 rounded-b-full -mt-1" />
              <div className="w-[16px] h-[44px] border border-rose-400/45 rounded-[1px]" />
            </div>

            {/* Black TEXTOOL 20-Pin ZIF Socket + Interactive Teal Locking Lever */}
            <div className="relative flex flex-col items-center">
              {/* Interactive Teal-Green Locking Lever */}
              <button
                type="button"
                aria-pressed={zifLocked}
                onClick={() => {
                  setZifLocked((v) => !v);
                  flashNotice(!zifLocked ? 'ZIF LOCKED' : 'ZIF OPEN');
                }}
                title={zifLocked ? 'Click lever to unlock ZIF socket' : 'Click lever to lock ZIF socket'}
                className="absolute -top-5 -left-1 z-20 flex flex-col items-center bg-transparent border-none p-0 cursor-pointer group"
              >
                <span
                  className={`w-[15px] h-[15px] rounded-full border border-teal-900/60 shadow-md transition-transform ${
                    zifLocked
                      ? 'translate-y-0 bg-gradient-to-br from-[#35c3b1] to-[#117e70]'
                      : '-translate-y-1.5 -translate-x-1 bg-gradient-to-br from-[#5eead4] to-[#0f766e]'
                  }`}
                />
                <span
                  className={`w-[3px] h-[16px] bg-slate-800 rounded-full origin-bottom transition-transform -mt-0.5 ${
                    zifLocked ? 'rotate-[-10deg]' : 'rotate-[-32deg]'
                  }`}
                />
              </button>

              {/* TEXTOOL Black Socket Body */}
              <div
                className="relative w-[82px] rounded-[4px] border-2 border-[#16191d] px-1.5 pt-3 pb-2 shadow-[0_6px_14px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.16)]"
                style={{
                  background: 'linear-gradient(90deg, #272b30 0%, #171a1e 50%, #24282d 100%)',
                }}
              >
                <div className="text-[6.5px] font-mono font-black tracking-[0.08em] text-slate-400/80 text-center mb-1 leading-none">
                  TEXTOOL
                </div>

                {/* Gold Pin Contact Rows + Seated DIP IC (or empty socket for non-ICs) */}
                <div className="relative grid grid-cols-[12px_1fr_12px] gap-0.5 items-stretch bg-[#0d0f12] rounded-[2px] p-1 border border-slate-700/50 min-h-[112px]">
                  {/* Left Pin Contacts */}
                  <div className="flex flex-col justify-between gap-[3px]">
                    {socketEmpty
                      ? Array.from({ length: 10 }, (_, idx) => (
                          <span
                            key={`el-${idx}`}
                            className="h-[7px] w-full rounded-[1px] bg-[#2a2720] border border-[#141414]"
                          />
                        ))
                      : leftPins.map((pin) => {
                          const isIn = inputPins.some((p) => p.name === pin.name);
                          const isHi = isIn ? digitalInputs[pin.name] === 1 : latestOutputs[pin.name] === 1;
                          const isZ = !isIn && outputPins.some((p) => p.name === pin.name) && latestOutputs[pin.name] === undefined;
                          return (
                            <button
                              key={`l-${pin.name}`}
                              type="button"
                              onClick={() => isIn && !testerBlocked && onToggleDigitalInput(pin.name)}
                              disabled={!isIn || testerBlocked}
                              title={`${pin.name} (${isIn ? 'click to toggle input' : pin.direction || 'pin'})`}
                              className={`h-[7px] w-full rounded-[1px] border-none p-0 flex items-center justify-center ${
                                isIn && !testerBlocked ? 'cursor-pointer' : 'cursor-default'
                              }`}
                              style={{
                                background: zifLocked && !testerBlocked
                                  ? isHi
                                    ? '#4ade80'
                                    : isZ
                                      ? '#fbbf24'
                                      : '#caa14a'
                                  : '#8a6f33',
                                boxShadow: isHi && zifLocked && !testerBlocked ? '0 0 4px #4ade80' : 'none',
                              }}
                            />
                          );
                        })}
                  </div>

                  {/* Seated DIP IC Body (empty cavity when non-IC selected) */}
                  {socketEmpty ? (
                    <div className="rounded-[2px] border border-dashed border-slate-700/70 bg-[#090b0e] flex flex-col items-center justify-center px-0.5 py-2">
                      <span
                        className="text-[6.5px] font-mono font-bold text-slate-600 tracking-wider leading-none whitespace-nowrap"
                        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
                      >
                        EMPTY
                      </span>
                    </div>
                  ) : (
                    <div
                      className={`rounded-[2px] border flex flex-col items-center justify-center px-0.5 py-2 transition-opacity ${
                        isCustomUnsupported
                          ? 'opacity-65 bg-[#1c1610] border-amber-500/60 border-dashed'
                          : zifLocked
                            ? 'opacity-100 bg-[#181b20] border-slate-700'
                            : 'opacity-65 bg-[#121418] border-slate-700 translate-y-0.5'
                      }`}
                    >
                      <div className="w-2.5 h-1.5 rounded-b-full border border-slate-600/70 bg-black/50 mb-1" />
                      <span
                        className={`text-[7px] font-mono font-bold tracking-wider leading-none whitespace-nowrap ${
                          isCustomUnsupported ? 'text-amber-300' : 'text-slate-200'
                        }`}
                        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
                      >
                        {isCustomUnsupported ? 'UNKNOWN' : shortPart}
                      </span>
                    </div>
                  )}

                  {/* Right Pin Contacts */}
                  <div className="flex flex-col justify-between gap-[3px]">
                    {socketEmpty
                      ? Array.from({ length: 10 }, (_, idx) => (
                          <span
                            key={`er-${idx}`}
                            className="h-[7px] w-full rounded-[1px] bg-[#2a2720] border border-[#141414]"
                          />
                        ))
                      : rightPins.map((pin) => {
                          const isIn = inputPins.some((p) => p.name === pin.name);
                          const isHi = isIn ? digitalInputs[pin.name] === 1 : latestOutputs[pin.name] === 1;
                          const isZ = !isIn && outputPins.some((p) => p.name === pin.name) && latestOutputs[pin.name] === undefined;
                          return (
                            <button
                              key={`r-${pin.name}`}
                              type="button"
                              onClick={() => isIn && !testerBlocked && onToggleDigitalInput(pin.name)}
                              disabled={!isIn || testerBlocked}
                              title={`${pin.name} (${isIn ? 'click to toggle input' : pin.direction || 'pin'})`}
                              className={`h-[7px] w-full rounded-[1px] border-none p-0 flex items-center justify-center ${
                                isIn && !testerBlocked ? 'cursor-pointer' : 'cursor-default'
                              }`}
                              style={{
                                background: zifLocked && !testerBlocked
                                  ? isHi
                                    ? '#4ade80'
                                    : isZ
                                      ? '#fbbf24'
                                      : '#caa14a'
                                  : '#8a6f33',
                                boxShadow: isHi && zifLocked && !testerBlocked ? '0 0 4px #4ade80' : 'none',
                              }}
                            />
                          );
                        })}
                  </div>
                </div>
              </div>
            </div>

            {/* Vertical Red-Coral "IC TESTER" Silkscreen Branding (from photo) */}
            <div
              aria-hidden="true"
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[14px] font-serif font-black tracking-[0.14em] text-[#e07a6c]/80 pointer-events-none select-none"
              style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
            >
              IC TESTER
            </div>
          </div>

          {/* Bottom Blue 7-Key Membrane Keypad (Exact Layout: O ▲ P / ◄ ▼ ► + vertical Enter) */}
          <div className="px-3 pb-3 pt-1 flex flex-col gap-1.5">
            <div className="grid grid-cols-4 gap-1.5">
              {/* Row 1: O, ▲, P */}
              <button
                type="button"
                title="Power / Cancel / Back"
                onClick={() => {
                  if (mode !== 'TEST') {
                    setModeIndex(0);
                  } else {
                    setPowerOn((v) => !v);
                  }
                }}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white font-serif font-black text-[12px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                O
              </button>
              <button
                type="button"
                title="Previous vector / pin / mode"
                onClick={() => stepCursor(-1)}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white text-[11px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                ▲
              </button>
              <button
                type="button"
                title="Auto Truth Table / Pin Mode"
                onClick={() => {
                  if (socketEmpty) {
                    flashNotice('NOT AN IC!');
                    return;
                  }
                  if (testerBlocked) {
                    flashNotice('CUSTOM UNSUPPRTD');
                    return;
                  }
                  setModeIndex(1);
                  if (zifLocked && inputPins.length > 0 && outputPins.length > 0) {
                    onRunTruthTable();
                  } else {
                    flashNotice('PIN MODE');
                    setModeIndex(2);
                  }
                }}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white font-serif font-black text-[12px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                P
              </button>

              {/* Vertical ENTER Key spanning both rows */}
              <button
                type="button"
                disabled={busy}
                title="Run real test / verify against Engineering Kernel"
                onClick={handleEnter}
                className="row-span-2 rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white font-serif font-bold text-[11px] tracking-wider shadow-[0_2px_0_#132b5e] cursor-pointer disabled:opacity-60 flex items-center justify-center"
                style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
              >
                Enter
              </button>

              {/* Row 2: ◄, ▼, ► */}
              <button
                type="button"
                title="Previous mode"
                onClick={() => cycleMode(-1)}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white text-[11px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                ◄
              </button>
              <button
                type="button"
                title="Next vector / pin / mode"
                onClick={() => stepCursor(1)}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white text-[11px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                ▼
              </button>
              <button
                type="button"
                title="Next mode"
                onClick={() => cycleMode(1)}
                className="h-[28px] rounded-[3px] border border-[#1d3f88] bg-[#214ca6] hover:bg-[#2a5cc4] active:translate-y-px text-white text-[11px] shadow-[0_2px_0_#132b5e] cursor-pointer"
              >
                ►
              </button>
            </div>
            {/* Bottom Coral Accent Stripe (matching photo) */}
            <div className="h-[3px] rounded-full bg-[#e07a6c]/80 mt-0.5" />
          </div>
        </div>
      </div>
    </section>
  );
}
