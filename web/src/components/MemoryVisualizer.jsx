import React, { useState, useEffect, useRef } from 'react';
import { Database, Eye, Terminal, Zap, Cpu, Play, Trash2, Plus, RefreshCw } from 'lucide-react';

// STUNNING VECTOR COMPONENT: LED
function LEDVector({ color, glowing }) {
  const activeColor = color || '#ef4444';
  return (
    <svg width="45" height="75" viewBox="0 0 50 80" style={{ overflow: 'visible' }}>
      {/* Glow shadow behind dome */}
      {glowing && (
        <circle cx="25" cy="25" r="24" fill={activeColor} opacity="0.55" style={{ filter: 'blur(6px)' }} />
      )}
      {/* Metal leads (legs) */}
      <line x1="20" y1="35" x2="20" y2="75" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M 30 35 L 30 50 L 27 55 L 27 75" fill="none" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
      
      {/* LED Dome Body */}
      <path d="M 12 35 A 13 13 0 0 1 38 35 Z" fill={glowing ? activeColor : '#334155'} stroke="#1e293b" strokeWidth="1.5" />
      <rect x="10" y="32" width="30" height="5" rx="1.5" fill={glowing ? activeColor : '#334155'} stroke="#1e293b" strokeWidth="1" />
      
      {/* Internal Wireframe Leads */}
      <path d="M 20 30 L 20 23 L 23 20" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
      <path d="M 30 30 L 30 25 L 27 23" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: SWITCH
function SwitchVector({ toggled }) {
  return (
    <svg width="55" height="40" viewBox="0 0 60 40" style={{ overflow: 'visible' }}>
      {/* Metal connection pins at bottom */}
      <line x1="18" y1="25" x2="18" y2="38" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="30" y1="25" x2="30" y2="38" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="42" y1="25" x2="42" y2="38" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      
      {/* Switch casing body */}
      <rect x="6" y="5" width="48" height="20" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
      <rect x="10" y="7" width="40" height="16" rx="1" fill="#475569" />
      
      {/* Slider handle slot */}
      <rect x="14" y="12" width="32" height="6" rx="1" fill="#0f172a" />
      
      {/* Slide knob red block */}
      <rect x={toggled ? 30 : 16} y="9" width="14" height="12" rx="1.5" fill="#ef4444" stroke="#b91c1c" strokeWidth="1" style={{ transition: 'all 0.15s' }} />
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: RESISTOR
function ResistorVector() {
  return (
    <svg width="85" height="25" viewBox="0 0 90 30" style={{ overflow: 'visible' }}>
      {/* Metal terminal wires */}
      <line x1="0" y1="15" x2="90" y2="15" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      {/* Resistor body background */}
      <rect x="25" y="8" width="40" height="14" rx="4" fill="#f5e0c3" stroke="#b45309" strokeWidth="1.5" />
      <circle cx="25" cy="15" r="7" fill="#f5e0c3" />
      <circle cx="65" cy="15" r="7" fill="#f5e0c3" />
      {/* Color bands for 220 Ohm (Red, Red, Brown, Gold) */}
      <rect x="33" y="8" width="3.5" height="14" fill="#ef4444" />
      <rect x="40" y="8" width="3.5" height="14" fill="#ef4444" />
      <rect x="47" y="8" width="3.5" height="14" fill="#78350f" />
      <rect x="56" y="8" width="3.5" height="14" fill="#fbbf24" />
    </svg>
  );
}

// STUNNING VECTOR COMPONENT: PUSHBUTTON
function ButtonVector({ pressed }) {
  return (
    <svg width="45" height="45" viewBox="0 0 50 50" style={{ overflow: 'visible' }}>
      {/* Corner terminal legs */}
      <line x1="8" y1="15" x2="1" y2="15" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="8" y1="35" x2="1" y2="35" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="42" y1="15" x2="49" y2="15" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="42" y1="35" x2="49" y2="35" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      {/* Plunger base body casing */}
      <rect x="8" y="8" width="34" height="34" rx="4" fill="#1f2937" stroke="#4b5563" strokeWidth="1.5" />
      <circle cx="25" cy="25" r="12" fill="#111827" stroke="#374151" strokeWidth="1" />
      {/* Blue plunger cap */}
      <circle cx="25" cy="25" r={pressed ? 8 : 9} fill="#3b82f6" stroke="#2563eb" strokeWidth="1.5" style={{ transition: 'all 0.08s' }} />
    </svg>
  );
}

// OSCILLOSCOPE (CRO) TRACE MONITOR GRAPH COMPONENT
function OscilloscopeMonitor({ ch0, ch1, ch2 }) {
  const [points, setPoints] = useState([]);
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

  const makePath = (key, offset, scale) => {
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
      {/* Screen grid lines */}
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)', backgroundSize: '10px 10px', pointerEvents: 'none' }}></div>
      
      <svg viewBox="0 0 150 80" width="100%" height="100%">
        {/* CH0: Green Trace */}
        <path d={makePath('ch0', 25, 12)} fill="none" stroke="#22c55e" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #22c55e)' }} />
        {/* CH1: Yellow Trace */}
        <path d={makePath('ch1', 50, 12)} fill="none" stroke="#eab308" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #eab308)' }} />
        {/* CH2: Blue Trace */}
        <path d={makePath('ch2', 72, 10)} fill="none" stroke="#3b82f6" strokeWidth="1.5" style={{ filter: 'drop-shadow(0 0 1px #3b82f6)' }} />
      </svg>
    </div>
  );
}

export default function MemoryVisualizer({ activeProjectId, editableCode }) {
  const [visualMode, setVisualMode] = useState('wiring'); 
  const [selectedSec, setSelectedSec] = useState('bss');
  const [hoveredVar, setHoveredVar] = useState(null);

  // Wokwi-style canvas lists
  const [components, setComponents] = useState([]);
  const [wires, setWires] = useState([]);
  const [wireStart, setWireStart] = useState(null);
  const [selectedWireId, setSelectedWireId] = useState(null);
  const [activeWireColor, setActiveWireColor] = useState('#22c55e');

  const [draggedCompId, setDraggedCompId] = useState(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const canvasRef = useRef(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  // Simulator loop states
  const [simRunning, setSimRunning] = useState(false);
  const [pinStates, setPinStates] = useState({});
  const [timerCount, setTimerCount] = useState(0);

  useEffect(() => {
    initializeProjectCanvas();
  }, [activeProjectId]);

  const initializeProjectCanvas = () => {
    let initialComps = [];
    let initialWires = [];

    if (activeProjectId === 'blinky_f103') {
      initialComps = [
        { id: 'mcu', type: 'stm32', name: 'Blue Pill (F103)', x: 30, y: 40 },
        { id: 'resistor1', type: 'resistor', name: 'Resistor 220Ω', x: 250, y: 60 },
        { id: 'led1', type: 'led', name: 'LED (Red)', x: 370, y: 70, color: '#ef4444' }
      ];
      initialWires = [
        { id: 'w1', from: 'mcu', fromPin: 'PC13', to: 'resistor1', toPin: 'Term1', color: '#ef4444' },
        { id: 'w2', from: 'resistor1', fromPin: 'Term2', to: 'led1', toPin: 'Anode', color: '#eab308' },
        { id: 'w3', from: 'led1', fromPin: 'Cathode', to: 'mcu', toPin: 'GND', color: '#111827' }
      ];
    } else if (activeProjectId.includes('basys3')) {
      initialComps = [
        { id: 'fpga', type: 'basys3', name: 'Basys 3 FPGA', x: 30, y: 30 },
        { id: 'switch1', type: 'switch', name: 'Toggle Switch 1', x: 260, y: 50 },
        { id: 'switch2', type: 'switch', name: 'Toggle Switch 2', x: 260, y: 150 },
        { id: 'led1', type: 'led', name: 'Logic LED', x: 380, y: 100, color: '#22c55e' }
      ];
      initialWires = [
        { id: 'w1', from: 'fpga', fromPin: 'SW0', to: 'switch1', toPin: 'COM', color: '#ef4444' },
        { id: 'w2', from: 'switch1', fromPin: 'NO', to: 'fpga', toPin: 'LD0', color: '#22c55e' },
        { id: 'w3', from: 'fpga', fromPin: 'SW1', to: 'switch2', toPin: 'COM', color: '#3b82f6' },
        { id: 'w4', from: 'switch2', fromPin: 'NO', to: 'led1', toPin: 'Anode', color: '#eab308' },
        { id: 'w5', from: 'led1', fromPin: 'Cathode', to: 'fpga', toPin: 'GND', color: '#111827' }
      ];
    } else {
      const isUno = activeProjectId === 'blinky_uno';
      const isEsp32 = activeProjectId.includes('esp32');
      initialComps = [
        { id: 'mcu', type: isUno ? 'uno' : isEsp32 ? 'esp32' : 'nucleo', name: isUno ? 'Arduino Uno' : isEsp32 ? 'ESP32 DevKit' : 'STM32 Nucleo', x: 40, y: 40 },
        { id: 'led1', type: 'led', name: 'LED (Green)', x: 350, y: 100, color: '#10b981' }
      ];
      initialWires = [
        { id: 'w1', from: 'mcu', fromPin: isUno ? 'D13' : isEsp32 ? 'D2' : 'PA5', to: 'led1', toPin: 'Anode', color: '#ef4444' },
        { id: 'w2', from: 'led1', fromPin: 'Cathode', to: 'mcu', toPin: 'GND', color: '#111827' }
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
      setTimerCount(prev => prev + 1);

      setPinStates(prev => {
        const next = { ...prev };
        const isUno = activeProjectId === 'blinky_uno' || activeProjectId.includes('uno');
        const isEsp32 = activeProjectId.includes('esp32');
        const isFPGA = activeProjectId.includes('basys3');

        // Oscillations
        const blinkState = timerCount % 2 === 0;
        if (isUno) {
          next['mcu_D13'] = blinkState;
        } else if (isEsp32) {
          next['mcu_D2'] = blinkState;
        } else if (activeProjectId === 'blinky_f103' || activeProjectId?.includes('stm32')) {
          next['mcu_PC13'] = blinkState;
        } else {
          next['mcu_PA5'] = blinkState;
        }

        next['mcu_5V'] = true;
        next['mcu_3V3'] = true;
        next['mcu_GND'] = false;
        next['fpga_GND'] = false;

        // Drive slide toggle switch outputs
        components.forEach(c => {
          if (c.type === 'switch') {
            next[`${c.id}_COM`] = true;
            next[`${c.id}_NO`] = c.toggled ? true : false;
          }
        });

        if (isFPGA) {
          const sw0 = next['fpga_SW0'] || false;
          const sw1 = next['fpga_SW1'] || false;
          next['fpga_LD0'] = sw0 && sw1;
          next['fpga_LD1'] = sw0 || sw1;
        }

        // Trace wire path lines
        wires.forEach(w => {
          const sourceState = next[`${w.from}_${w.fromPin}`];
          if (sourceState !== undefined) {
            next[`${w.to}_${w.toPin}`] = sourceState;
            next[`${w.from}_${w.fromPin}`] = next[`${w.to}_${w.toPin}`];
          }
        });

        // Trigger LED glows
        components.forEach(c => {
          if (c.type === 'led') {
            const anode = next[`${c.id}_Anode`] || false;
            const cathode = next[`${c.id}_Cathode`] || false;
            next[`${c.id}_glow`] = anode && !cathode;
          }
        });

        return next;
      });
    }, 400);

    return () => clearInterval(interval);
  }, [simRunning, timerCount, components, wires, activeProjectId]);

  const handleMouseDown = (compId, e) => {
    if (wireStart) return;
    e.preventDefault();
    setDraggedCompId(compId);
    const comp = components.find(c => c.id === compId);
    if (comp && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;
      dragOffset.current = { x: clientX - comp.x, y: clientY - comp.y };
    }
  };

  const handleMouseMove = (e) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;
    
    setMousePos({ x: clientX, y: clientY });

    if (draggedCompId) {
      setComponents(prev => prev.map(c => {
        if (c.id === draggedCompId) {
          return {
            ...c,
            x: Math.max(0, Math.min(clientX - dragOffset.current.x, 500)),
            y: Math.max(0, Math.min(clientY - dragOffset.current.y, 300))
          };
        }
        return c;
      }));
    }
  };

  const handleMouseUp = () => {
    setDraggedCompId(null);
  };

  const handlePinClick = (compId, pinName, pinX, pinY, e) => {
    e.stopPropagation();
    if (!wireStart) {
      setWireStart({ componentId: compId, pinName, x: pinX, y: pinY });
    } else {
      if (wireStart.componentId === compId) {
        setWireStart(null);
        return;
      }
      const newWire = {
        id: `wire_${Date.now()}`,
        from: wireStart.componentId,
        fromPin: wireStart.pinName,
        to: compId,
        toPin: pinName,
        color: activeWireColor
      };
      setWires(prev => [...prev, newWire]);
      setWireStart(null);
    }
  };

  const handleCanvasClick = () => {
    setWireStart(null);
    setSelectedWireId(null);
  };

  const addComponent = (type) => {
    const names = {
      led: 'LED (Glow)',
      switch: 'Slide Switch',
      resistor: 'Resistor 220Ω',
      button: 'Push Button',
      cro: 'Oscilloscope (CRO)'
    };
    const newComp = {
      id: `${type}_${Date.now()}`,
      type,
      name: names[type] || 'Component',
      x: 200,
      y: 120,
      toggled: false,
      color: type === 'led' ? '#22c55e' : undefined
    };
    setComponents(prev => [...prev, newComp]);
  };

  const deleteComponent = (id) => {
    setComponents(prev => prev.filter(c => c.id !== id));
    setWires(prev => prev.filter(w => w.from !== id && w.to !== id));
  };

  const toggleSwitchPhysically = (id) => {
    setComponents(prev => prev.map(c => {
      if (c.id === id) {
        return { ...c, toggled: !c.toggled };
      }
      return c;
    }));
  };

  // Get physical pin coordinates dynamically based on element position
  const getPinPosOnCanvas = (compId, pinName) => {
    const comp = components.find(c => c.id === compId);
    if (!comp) return { x: 0, y: 0 };
    
    // Relative pins mapping positions matching the SVG graphic layouts
    if (comp.type === 'led') {
      return {
        x: comp.x + (pinName === 'Anode' ? 38 : 45),
        y: comp.y + 105
      };
    }
    if (comp.type === 'switch') {
      const offset = pinName === 'COM' ? 38 : 50;
      return {
        x: comp.x + offset,
        y: comp.y + 70
      };
    }
    if (comp.type === 'resistor') {
      return {
        x: comp.x + (pinName === 'Term1' ? 10 : 100),
        y: comp.y + 45
      };
    }
    if (comp.type === 'button') {
      return {
        x: comp.x + (pinName === 'PinA' ? 22 : 62),
        y: comp.y + 55
      };
    }
    if (comp.type === 'cro') {
      const index = ['CH0', 'CH1', 'CH2', 'GND'].indexOf(pinName);
      return {
        x: comp.x + 30 + index * 36,
        y: comp.y + 130
      };
    }

    // MICROCONTROLLERS FULL PIN MAPPINGS
    if (comp.type === 'uno') {
      const pinsList = getPinsForType('uno');
      const idx = pinsList.indexOf(pinName);
      if (idx < 14) {
        // Digital Header pins D0-D13 on top row
        return { x: comp.x + 28 + idx * 8.2, y: comp.y + 42 };
      } else {
        // Analog/Power header pins A0-A5 & Power along bottom row
        return { x: comp.x + 36 + (idx - 14) * 8.2, y: comp.y + 136 };
      }
    }
    if (comp.type === 'stm32') {
      const pinsList = getPinsForType('stm32');
      const idx = pinsList.indexOf(pinName);
      if (idx < 20) {
        // Left Column pins
        return { x: comp.x + 12, y: comp.y + 40 + idx * 6 };
      } else {
        // Right Column pins
        return { x: comp.x + 98, y: comp.y + 40 + (idx - 20) * 6 };
      }
    }
    if (comp.type === 'nucleo') {
      const pinsList = getPinsForType('nucleo');
      const idx = pinsList.indexOf(pinName);
      if (idx < 16) {
        return { x: comp.x + 12, y: comp.y + 45 + idx * 7 };
      } else {
        return { x: comp.x + 128, y: comp.y + 45 + (idx - 16) * 7 };
      }
    }
    if (comp.type === 'esp32') {
      const pinsList = getPinsForType('esp32');
      const idx = pinsList.indexOf(pinName);
      if (idx < 19) {
        // Left Column
        return { x: comp.x + 12, y: comp.y + 35 + idx * 6 };
      } else {
        // Right Column
        return { x: comp.x + 118, y: comp.y + 35 + (idx - 19) * 6 };
      }
    }
    if (comp.type === 'basys3') {
      const pinsList = getPinsForType('basys3');
      const idx = pinsList.indexOf(pinName);
      if (idx < 16) {
        // Switches
        return { x: comp.x + 18 + idx * 7.5, y: comp.y + 155 };
      } else {
        // LEDs
        return { x: comp.x + 18 + (idx - 16) * 7.5, y: comp.y + 138 };
      }
    }

    return { x: comp.x + 50, y: comp.y + 50 };
  };

  const getPinsForType = (type) => {
    // Phase 1: Expanded full board physical headers
    if (type === 'uno') {
      return [
        'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
        'A0', 'A1', 'A2', 'A3', 'A4', 'A5', '5V', '3.3V', 'GND', 'Vin', 'Reset'
      ];
    }
    if (type === 'stm32') {
      return [
        'PB9', 'PB8', 'BOOT0', 'PB7', 'PB6', 'PB5', 'PB4', 'PB3', 'PA15', 'PA12', 'PA11', 'PA10', 'PA9', 'PA8', 'PB15', 'PB14', 'PB13', 'PB12', 'GND', '3V3',
        'PC13', 'PC14', 'PC15', 'PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1', 'PB10', 'PB11', 'RST', '5V'
      ];
    }
    if (type === 'nucleo') {
      return [
        'PA5', 'PA6', 'PA7', 'PB6', 'PC7', 'PA9', 'PA8', 'PB10', 'PB4', 'PB5', 'PB3', 'PA10', 'PA2', 'PA3', 'GND', '5V',
        'PC13', 'PC14', 'PC15', 'PH0', 'PH1', 'RST', '3V3', '5V', 'Vin', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'GND'
      ];
    }
    if (type === 'esp32') {
      return [
        '3V3', 'EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'D9', 'D10', 'D11', '5V',
        'GND', 'D23', 'D22', 'TXD', 'RXD', 'D21', 'D19', 'D18', 'D5', 'D17', 'D16', 'D4', 'D2', 'D15', 'D8', 'D7', 'D6', 'D0', 'CMD'
      ];
    }
    if (type === 'basys3') {
      return [
        'SW0', 'SW1', 'SW2', 'SW3', 'SW4', 'SW5', 'SW6', 'SW7', 'SW8', 'SW9', 'SW10', 'SW11', 'SW12', 'SW13', 'SW14', 'SW15',
        'LD0', 'LD1', 'LD2', 'LD3', 'LD4', 'LD5', 'LD6', 'LD7', 'LD8', 'LD9', 'LD10', 'LD11', 'LD12', 'LD13', 'LD14', 'LD15', 'GND'
      ];
    }
    if (type === 'led') return ['Anode', 'Cathode'];
    if (type === 'switch') return ['COM', 'NO'];
    if (type === 'button') return ['PinA', 'PinB'];
    if (type === 'resistor') return ['Term1', 'Term2'];
    if (type === 'cro') return ['CH0', 'CH1', 'CH2', 'GND'];
    return [];
  };

  const activeSectionKey = hoveredVar ? hoveredVar : selectedSec;
  const resolvedSectionKey = ['vector', 'text', 'rodata', 'data', 'bss', 'stack'].includes(activeSectionKey) 
    ? activeSectionKey 
    : 'bss';
  const activeSection = MEMORY_SECTIONS[resolvedSectionKey];

  return (
    <div className="glass-card" id="memory-tool" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '400px' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button 
            className={`tab-btn ${visualMode === 'wiring' ? 'active' : ''}`}
            onClick={() => setVisualMode('wiring')}
            style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
          >
            <Cpu size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Schematic Wiring Canvas
          </button>
          <button 
            className={`tab-btn ${visualMode === 'memory' ? 'active' : ''}`}
            onClick={() => setVisualMode('memory')}
            style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
          >
            <Database size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            MCU Memory Map
          </button>
        </div>

        <button 
          onClick={() => {
            const nextRunning = !simRunning;
            setSimRunning(nextRunning);
            setTimerCount(0);
            
            if (nextRunning) {
              const url = localStorage.getItem('ss_compiler_url');
              if (url) {
                console.log("Triggering compilation server POST: ", url);
                fetch(url, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ code: editableCode, target: activeProjectId })
                })
                .then(res => res.json())
                .then(data => {
                  alert(`Compilation Server Response:\nStatus: ${data.status || 'Success'}\nLogs: ${data.logs || 'None'}`);
                })
                .catch(err => {
                  alert(`Render Compiler Connection Failed:\n${err.message}`);
                });
              }
            }
          }}
          className="btn-primary"
          style={{ 
            padding: '0.3rem 0.75rem', 
            fontSize: '0.75rem', 
            background: simRunning ? '#ef4444' : 'var(--accent-green)',
            color: 'black',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
        >
          {simRunning ? 'Stop Simulator' : 'Run Simulator'}
        </button>
      </div>

      {visualMode === 'wiring' ? (
        /* WOKWI SCHEMATIC CANVASES */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
          
          {/* Component Drawer */}
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center', background: '#0a0f1d', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>Spawn Devices:</span>
            
            <button onClick={() => addComponent('led')} className="btn-secondary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem', display: 'flex', alignItems: 'center', gap: '2px' }}>
              <Plus size={10} /> + LED
            </button>
            <button onClick={() => addComponent('switch')} className="btn-secondary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem', display: 'flex', alignItems: 'center', gap: '2px' }}>
              <Plus size={10} /> + Switch
            </button>
            <button onClick={() => addComponent('resistor')} className="btn-secondary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem', display: 'flex', alignItems: 'center', gap: '2px' }}>
              <Plus size={10} /> + Resistor
            </button>
            <button onClick={() => addComponent('cro')} className="btn-secondary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem', display: 'flex', alignItems: 'center', gap: '2px', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }}>
              <Plus size={10} /> + Oscilloscope (CRO)
            </button>

            <span style={{ height: '12px', width: '1px', background: 'var(--border-color)', margin: '0 0.15rem' }}></span>

            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Wire Color:</span>
            <div style={{ display: 'flex', gap: '3px' }}>
              {['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#ec4899', '#020617'].map(col => (
                <button
                  key={col}
                  onClick={() => setActiveWireColor(col)}
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: col,
                    border: activeWireColor === col ? '1.5px solid white' : 'none',
                    cursor: 'pointer'
                  }}
                />
              ))}
            </div>

            <button onClick={initializeProjectCanvas} className="copy-btn" style={{ marginLeft: 'auto', fontSize: '0.65rem', padding: '0.25rem 0.5rem' }}>
              Reset Layout
            </button>
          </div>

          {/* Wiring Canvas Box */}
          <div 
            ref={canvasRef}
            onClick={handleCanvasClick}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            style={{
              height: '420px',
              background: '#040711',
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              position: 'relative',
              overflow: 'hidden',
              cursor: wireStart ? 'crosshair' : 'default'
            }}
          >
            {/* SVG wires connections */}
            <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
              {wires.map(w => {
                const p1 = getPinPosOnCanvas(w.from, w.fromPin);
                const p2 = getPinPosOnCanvas(w.to, w.toPin);
                const active = pinStates[`${w.from}_${w.fromPin}`] || pinStates[`${w.to}_${w.toPin}`];
                
                const dx = Math.abs(p2.x - p1.x) * 0.45;
                const pathStr = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y} ${p2.x - dx} ${p2.y} ${p2.x} ${p2.y}`;

                return (
                  <path
                    key={w.id}
                    d={pathStr}
                    fill="none"
                    stroke={active ? '#22c55e' : w.color}
                    strokeWidth="2.5"
                    strokeDasharray={active ? '5,3' : 'none'}
                    style={{
                      filter: active ? 'drop-shadow(0 0 4px #22c55e)' : 'none',
                      cursor: 'pointer',
                      pointerEvents: 'auto'
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedWireId(w.id);
                    }}
                  />
                );
              })}

              {wireStart && (
                <line 
                  x1={wireStart.x} 
                  y1={wireStart.y} 
                  x2={mousePos.x} 
                  y2={mousePos.y} 
                  stroke={activeWireColor} 
                  strokeWidth="2.5" 
                  strokeDasharray="4,4" 
                />
              )}
            </svg>

            {/* Draggable Component Cards */}
            {components.map(c => {
              const pins = getPinsForType(c.type);
              const isGlow = pinStates[`${c.id}_glow`];
              const isMcu = ['uno', 'stm32', 'nucleo', 'esp32', 'basys3'].includes(c.type);
              
              // Physical Board Sizes & images
              let boardImg = '';
              let w = '110px';
              let h = '120px';
              if (c.type === 'uno') { boardImg = '/uno_board.png'; w = '160px'; h = '160px'; }
              if (c.type === 'stm32') { boardImg = '/blue_pill.png'; w = '110px'; h = '180px'; }
              if (c.type === 'nucleo') { boardImg = '/nucleo_board.png'; w = '150px'; h = '180px'; }
              if (c.type === 'esp32') { boardImg = '/esp32_board.png'; w = '130px'; h = '170px'; }
              if (c.type === 'basys3') { boardImg = '/basys3_board.png'; w = '220px'; h = '190px'; }

              return (
                <div
                  key={c.id}
                  style={{
                    position: 'absolute',
                    left: `${c.x}px`,
                    top: `${c.y}px`,
                    width: isMcu ? w : c.type === 'cro' ? '180px' : '110px',
                    height: isMcu ? h : 'auto',
                    background: isMcu ? 'transparent' : '#0d1527',
                    border: isMcu ? 'none' : '1px solid #1e293b',
                    borderRadius: '6px',
                    boxShadow: isMcu ? 'none' : '0 4px 10px rgba(0,0,0,0.5)',
                    zIndex: draggedCompId === c.id ? 100 : 10,
                    userSelect: 'none'
                  }}
                >
                  {/* Draggable Header */}
                  <div 
                    onMouseDown={(e) => handleMouseDown(c.id, e)}
                    style={{
                      background: 'rgba(0,0,0,0.4)',
                      padding: '4px 6px',
                      fontSize: '0.6rem',
                      fontWeight: 'bold',
                      color: 'var(--text-secondary)',
                      cursor: 'grab',
                      borderBottom: isMcu ? 'none' : '1px solid rgba(255,255,255,0.05)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderRadius: '6px 6px 0 0'
                    }}
                  >
                    <span>{c.name}</span>
                    <button 
                      onClick={() => deleteComponent(c.id)}
                      style={{ background: 'transparent', border: 'none', color: '#f43f5e', cursor: 'pointer' }}
                    >
                      <Trash2 size={9} />
                    </button>
                  </div>

                  {/* Device Render */}
                  {isMcu ? (
                    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                      <img src={boardImg} alt={c.name} style={{ width: '100%', height: '100%', display: 'block', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.05)' }} />
                      
                      {/* Place Pin Nodes directly over photorealistic board images */}
                      {pins.map(p => {
                        const active = pinStates[`${c.id}_${p}`];
                        const pinPos = getPinPosOnCanvas(c.id, p);
                        const relX = pinPos.x - c.x;
                        const relY = pinPos.y - c.y;

                        return (
                          <div
                            key={p}
                            onClick={(e) => handlePinClick(c.id, p, pinPos.x, pinPos.y, e)}
                            style={{
                              position: 'absolute',
                              left: `${relX}px`,
                              top: `${relY}px`,
                              width: '7.5px',
                              height: '7.5px',
                              transform: 'translate(-50%, -50%)',
                              borderRadius: '50%',
                              background: active ? '#22c55e' : '#ef4444',
                              border: '1px solid white',
                              boxShadow: active ? '0 0 5px #22c55e' : 'none',
                              cursor: 'pointer',
                              zIndex: 20
                            }}
                            title={`Pin terminal ${p}`}
                          />
                        );
                      })}
                    </div>
                  ) : c.type === 'cro' ? (
                    /* High-graphics Oscilloscope (CRO) component with scrolling traces */
                    <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <OscilloscopeMonitor 
                        ch0={pinStates[`${c.id}_CH0`]} 
                        ch1={pinStates[`${c.id}_CH1`]} 
                        ch2={pinStates[`${c.id}_CH2`]} 
                      />
                      
                      {/* Input Channel Probe Pins */}
                      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-around', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '6px' }}>
                        {pins.map(p => {
                          const active = pinStates[`${c.id}_${p}`];
                          const pinPos = getPinPosOnCanvas(c.id, p);
                          return (
                            <div 
                              key={p}
                              onClick={(e) => handlePinClick(c.id, p, pinPos.x, pinPos.y, e)}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '1px',
                                cursor: 'pointer'
                              }}
                            >
                              <span style={{ fontSize: '0.55rem', color: '#64748b' }}>{p}</span>
                              <div style={{
                                width: '7.5px',
                                height: '7.5px',
                                borderRadius: '50%',
                                background: active ? '#22c55e' : '#ef4444',
                                border: '1px solid white',
                                boxShadow: active ? '0 0 4px #22c55e' : 'none'
                              }} />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    /* High-graphics Vector Breadboard Component Render */
                    <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      
                      <div style={{ marginBottom: '8px' }}>
                        {c.type === 'led' && <LEDVector color={c.color} glowing={isGlow} />}
                        {c.type === 'switch' && <SwitchVector toggled={c.toggled} onClick={() => toggleSwitchPhysically(c.id)} />}
                        {c.type === 'resistor' && <ResistorVector />}
                        {c.type === 'button' && <ButtonVector pressed={c.toggled} />}
                      </div>

                      {/* Pins Node list for drag components */}
                      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-around', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '4px' }}>
                        {pins.map(p => {
                          const active = pinStates[`${c.id}_${p}`];
                          const pinPos = getPinPosOnCanvas(c.id, p);
                          return (
                            <div 
                              key={p}
                              onClick={(e) => handlePinClick(c.id, p, pinPos.x, pinPos.y, e)}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '1px',
                                cursor: 'pointer'
                              }}
                            >
                              <span style={{ fontSize: '0.55rem', color: '#64748b' }}>{p}</span>
                              <div style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: active ? '#22c55e' : '#ef4444',
                                border: '1px solid white',
                                boxShadow: active ? '0 0 4px #22c55e' : 'none'
                              }} />
                            </div>
                          );
                        })}
                      </div>

                    </div>
                  )}

                </div>
              );
            })}
          </div>

          {selectedWireId && (
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', background: 'rgba(244,63,94,0.1)', padding: '0.4rem 1rem', borderRadius: '6px', border: '1px solid rgba(244,63,94,0.3)', fontSize: '0.75rem' }}>
              <span style={{ color: '#f43f5e' }}>Wire Selected ({selectedWireId})</span>
              <button 
                onClick={() => {
                  setWires(prev => prev.filter(w => w.id !== selectedWireId));
                  setSelectedWireId(null);
                }}
                className="btn-primary" 
                style={{ padding: '0.2rem 0.5rem', background: '#f43f5e', color: 'white', fontSize: '0.65rem' }}
              >
                Delete Wire
              </button>
            </div>
          )}

        </div>
      ) : (
        /* STANDARD REGISTERS MEMORY VIEW */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Code Variable Hover Board */}
          <div className="interactive-var-panel" style={{ marginBottom: '1rem', background: 'var(--bg-terminal)' }}>
            <h4 className="panel-title" style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
              <Eye size={12} />
              Variables in C Code
            </h4>
            <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {CODE_VARIABLES.map((v, i) => (
                <div 
                  key={i} 
                  className="var-item" 
                  style={{ 
                    cursor: 'pointer',
                    padding: '0.5rem',
                    borderRadius: 'var(--radius-sm)',
                    background: hoveredVar === v.section ? 'rgba(6, 182, 212, 0.08)' : 'transparent',
                    borderColor: hoveredVar === v.section ? 'rgba(6, 182, 212, 0.3)' : 'transparent',
                    borderWidth: '1px',
                    borderStyle: 'solid',
                    transition: 'var(--transition-smooth)'
                  }}
                  onMouseEnter={() => setHoveredVar(v.section)}
                  onMouseLeave={() => setHoveredVar(null)}
                  onClick={() => setSelectedSec(v.section)}
                >
                  <span style={{ color: '#a7f3d0' }}>{v.line}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>({v.label})</span>
                </div>
              ))}
            </div>
          </div>

          <div className="memory-map">
            <div className="memory-block flash">
              <div className="memory-block-title">
                <span>FLASH Memory (Read-Only)</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>0x08000000</span>
              </div>
              <div className="memory-sections">
                {Object.entries(MEMORY_SECTIONS)
                  .filter(([_, sec]) => sec.type === 'flash')
                  .map(([key, sec]) => (
                    <div 
                      key={key} 
                      className={`mem-section ${activeSectionKey === key ? 'active' : ''}`}
                      onClick={() => setSelectedSec(key)}
                    >
                      <span>{sec.name}</span>
                      <span className="section-addr">{sec.address}</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="memory-block ram">
              <div className="memory-block-title">
                <span>SRAM Memory (Read-Write)</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>0x20000000</span>
              </div>
              <div className="memory-sections">
                {Object.entries(MEMORY_SECTIONS)
                  .filter(([_, sec]) => sec.type === 'ram')
                  .map(([key, sec]) => (
                    <div 
                      key={key} 
                      className={`mem-section ${activeSectionKey === key ? 'active' : ''} ${key === 'bss' && activeSectionKey === 'bss' ? 'active-bss' : ''}`}
                      onClick={() => setSelectedSec(key)}
                    >
                      <span>{sec.name}</span>
                      <span className="section-addr">{sec.address}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {activeSection && (
            <div className="interactive-var-panel" style={{ marginTop: '0.5rem', borderLeft: `3px solid ${activeSection.type === 'flash' ? 'var(--accent-cyan)' : 'var(--accent-green)'}` }}>
              <h4 className="panel-title" style={{ color: activeSection.type === 'flash' ? 'var(--accent-cyan)' : 'var(--accent-green)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                Section {activeSection.name}
              </h4>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                {activeSection.desc}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const CODE_VARIABLES = [
  { line: 'uint32_t system_ticks = 0;', label: '.bss section (zeroed out)', section: 'bss' },
  { line: 'const char* welcome_msg = "Welcome to Lab";', label: '.rodata section (read-only)', section: 'rodata' },
  { line: 'int app_state = 1;', label: '.data section (initialized RAM)', section: 'data' }
];

const MEMORY_SECTIONS = {
  vector: { name: 'ISR Vector Table', type: 'flash', address: '0x08000000', desc: 'Contains Reset_Handler address and initial Stack Pointer address.' },
  text: { name: '.text (Compiled Code)', type: 'flash', address: '0x08000100', desc: 'Contains physical processor machine instructions.' },
  rodata: { name: '.rodata (Constants)', type: 'flash', address: '0x08008000', desc: 'Contains read-only data strings and const declarations.' },
  data: { name: '.data (Init Globals)', type: 'ram', address: '0x20000000', desc: 'Initial values copied from Flash to RAM during boot reset.' },
  bss: { name: '.bss (Uninit Globals)', type: 'ram', address: '0x20000400', desc: 'Variables initialized to zero automatically at startup.' },
  stack: { name: 'Stack Allocation', type: 'ram', address: '0x20004800', desc: 'Grows downward. Contains local scope call variables.' }
};

