import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeCircuitSimulationSignature } from '../../electronics/electrical/circuitVerification';
import {
  refreshLabSimulationLocal,
  setDmmOpen,
  updateDmmState,
  useLabInstruments,
} from './labInstrumentsStore';
import { clampDmmPosition } from './dmmPosition';
import {
  DEFAULT_STOP_FOR_MODE,
  MAS830L_STOPS,
  Mas830lFaceplate,
  formatMas830lDisplay,
  type Mas830lDialStop,
  type Mas830lDisplayValue,
} from './Mas830lFaceplate';

export const FloatingDmmWidget: React.FC<{ workspace?: any }> = ({ workspace }) => {
  const lab = useLabInstruments(workspace);
  const dmm = lab.dmm;
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const [heldSnapshot, setHeldSnapshot] = useState<Mas830lDisplayValue | null>(null);

  const activeStop = useMemo(() => {
    const byId = MAS830L_STOPS.find((s) => s.id === dmm.dialPosition);
    if (byId) return byId;
    const fallbackId = DEFAULT_STOP_FOR_MODE[dmm.mode] || 'dcv_20';
    return MAS830L_STOPS.find((s) => s.id === fallbackId) || MAS830L_STOPS[17];
  }, [dmm.dialPosition, dmm.mode]);

  const isOff = activeStop.group === 'off';
  const hasBothProbes = Boolean(dmm.redNode && dmm.blackNode);
  const hasCurrentWire = Boolean(dmm.currentWireId);
  const isHoldOn = Boolean(dmm.hold) && !isOff;
  const isBacklightOn = Boolean(dmm.backlight) && !isOff;

  useEffect(() => {
    if (!dmm.open || !workspace || isOff) return;
    refreshLabSimulationLocal(workspace);
  }, [dmm.open, dmm.mode, dmm.redNode, dmm.blackNode, dmm.currentWireId, isOff, workspace]);

  useEffect(() => {
    if (!dmm.open || dmm.position.x >= 0 || dmm.position.y >= 0) return;
    const widget = widgetRef.current;
    if (!widget) return;
    const rect = widget.getBoundingClientRect();
    const toolbarBottom =
      document.querySelector<HTMLElement>('[data-testid="sim-wire-toolbar"]')?.getBoundingClientRect().bottom ?? 96;
    const position = clampDmmPosition(
      window.innerWidth - rect.width - 12,
      window.innerHeight - rect.height - 12,
      rect.width,
      rect.height,
      window.innerWidth,
      window.innerHeight,
      toolbarBottom,
    );
    updateDmmState({ position });
  }, [dmm.open, dmm.position.x, dmm.position.y]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const rect = widgetRef.current?.getBoundingClientRect();
      const width = rect?.width ?? 258;
      const height = rect?.height ?? 452;
      const toolbarBottom =
        document.querySelector<HTMLElement>('[data-testid="sim-wire-toolbar"]')?.getBoundingClientRect().bottom ?? 96;
      const position = clampDmmPosition(
        dragRef.current.origX + (e.clientX - dragRef.current.startX),
        dragRef.current.origY + (e.clientY - dragRef.current.startY),
        width,
        height,
        window.innerWidth,
        window.innerHeight,
        toolbarBottom,
      );
      updateDmmState({ position });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!dmm.pickTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        updateDmmState({ pickTarget: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dmm.pickTarget]);

  const selectStop = (stop: Mas830lDialStop) => {
    if (stop.id === activeStop.id) return;
    setHeldSnapshot(null);
    updateDmmState({
      dialPosition: stop.id,
      mode: stop.mode,
      hold: stop.group === 'off' ? false : dmm.hold,
    });
  };

  const formatNodeLabel = (nodeKey: string | null): string => {
    if (!nodeKey) return 'Not set';
    const dotIdx = nodeKey.indexOf('.');
    if (dotIdx <= 0) return nodeKey;
    const compId = nodeKey.slice(0, dotIdx);
    const pinName = nodeKey.slice(dotIdx + 1);
    const comp = workspace?.componentManager?.getComponent?.(compId);
    return comp?.name ? `${comp.name}.${pinName}` : nodeKey;
  };

  const probedHfe = useMemo(() => {
    if (activeStop.group !== 'hfe' || !workspace) return null;
    const probeKey = dmm.redNode || dmm.blackNode;
    if (!probeKey) return null;
    const compId = probeKey.slice(0, probeKey.indexOf('.'));
    const comp = workspace?.componentManager?.getComponent?.(compId);
    if (!comp) return null;
    const defId = String(comp.definitionId || '').toLowerCase();
    if (!defId.includes('bjt') && !defId.includes('npn') && !defId.includes('pnp') && !defId.includes('transistor')) {
      return null;
    }
    const beta = Number(comp.properties?.beta ?? comp.properties?.hfe ?? 180);
    return Number.isFinite(beta) ? beta : 180;
  }, [activeStop.group, dmm.redNode, dmm.blackNode, workspace]);

  if (!dmm.open) return null;

  const components = workspace?.componentManager?.getAllComponents?.() || [];
  const wires = workspace?.wireManager?.getWires?.() || [];
  const responseIsCurrent =
    lab.responseDesignSignature === computeCircuitSimulationSignature(components, wires);
  const isReadingStale = lab.dmmReadingStale || !responseIsCurrent;
  const readout = responseIsCurrent ? lab.lastResponse?.dmm : undefined;
  const rawVal = readout && typeof readout.value === 'number' ? readout.value : null;
  const liveDisplay = formatMas830lDisplay(
    activeStop,
    rawVal,
    hasBothProbes,
    probedHfe,
    hasCurrentWire,
  );
  const stoppedDisplay: Mas830lDisplayValue = {
    text: isOff ? '' : '----',
    negative: false,
    unit: activeStop.unitLabel,
    hv: false,
    overRange: false,
  };
  const shown = isHoldOn && heldSnapshot
    ? heldSnapshot
    : isReadingStale
      ? stoppedDisplay
      : liveDisplay;
  const isBeeping = !isReadingStale && !isOff && activeStop.group === 'cont' && Boolean(readout?.continuityBeep);

  const toggleHold = () => {
    if (isOff) return;
    if (!isHoldOn) {
      setHeldSnapshot(isReadingStale ? stoppedDisplay : liveDisplay);
      updateDmmState({ hold: true });
    } else {
      setHeldSnapshot(null);
      updateDmmState({ hold: false });
    }
  };

  return (
    <div
      ref={widgetRef}
      data-testid="floating-dmm-widget"
      style={{
        left:
          dmm.position.x >= 0
            ? dmm.position.x
            : typeof window === 'undefined'
              ? 12
              : Math.max(12, window.innerWidth - 270),
        top:
          dmm.position.y >= 0
            ? dmm.position.y
            : typeof window === 'undefined'
              ? 68
              : Math.max(68, window.innerHeight - 480),
      }}
      className="fixed z-30 w-[258px] max-w-[calc(100vw-24px)]"
    >
      <Mas830lFaceplate
        activeStop={activeStop}
        onSelectStop={selectStop}
        shown={shown}
        isHoldOn={isHoldOn}
        onToggleHold={toggleHold}
        isBacklightOn={isBacklightOn}
        onToggleBacklight={() => {
          if (!isOff) updateDmmState({ backlight: !dmm.backlight });
        }}
        isBeeping={isBeeping}
        beepEnabled={Boolean(dmm.beepEnabled)}
        onToggleBeep={() => updateDmmState({ beepEnabled: !dmm.beepEnabled })}
        pickTarget={dmm.pickTarget}
        onPickTargetChange={(target) => updateDmmState({ pickTarget: target })}
        redLabel={formatNodeLabel(dmm.redNode)}
        blackLabel={formatNodeLabel(dmm.blackNode)}
        hasRedNode={Boolean(dmm.redNode)}
        hasBlackNode={Boolean(dmm.blackNode)}
        onClearRed={() =>
          updateDmmState({
            redNode: null,
            pickTarget: dmm.pickTarget === 'red' ? null : dmm.pickTarget,
          })
        }
        onClearBlack={() =>
          updateDmmState({
            blackNode: null,
            pickTarget: dmm.pickTarget === 'black' ? null : dmm.pickTarget,
          })
        }
        showSeriesWirePicker
        hasCurrentWire={hasCurrentWire}
        currentWireLabel={dmm.currentWireId}
        onClearCurrentWire={() => updateDmmState({ currentWireId: null })}
        onClose={() => setDmmOpen(false)}
        onHeaderPointerDown={(e) => {
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: dmm.position.x,
            origY: dmm.position.y,
          };
        }}
      />
    </div>
  );
};
