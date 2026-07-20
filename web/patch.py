import json
import re

file_path = "/home/shashank-s/Documents/shashank/ssvisionlab/web/src/ui/panels/FPGAPlatform/DigitalTwinStudio.tsx"
with open(file_path, "r") as f:
    content = f.read()

# Chunk 1
target1 = """  const { selectedSignal, setSelectedSignal, project, setWaveformSignals, setVcdContent, handleProgram, activeJob } = useFPGAContext();
  const { inputs, setInputs, outputs, setOutputs, setTime, setWaveformData, runtimeSession, time } = useSimulationStore();"""
replacement1 = """  const { selectedSignal, setSelectedSignal, project, setWaveformSignals, setVcdContent, handleProgram, activeJob } = useFPGAContext();
  const { setInputs, setOutputs, setTime, setWaveformData, runtimeSession } = useSimulationStore();"""
content = content.replace(target1, replacement1)

# Chunk 2
target2 = """  // Handle Switch/Button Toggling (raise input event to RuntimeSession only)
  const handleToggleInput = useCallback((pinName: string) => {
    const signalKey = findSessionSignal(pinName, inputs);
    if (!signalKey) return;

    const currentVal = inputs[signalKey];
    const newVal = currentVal === 1 ? 0 : 1;
    const updatedInputs = { ...inputs, [signalKey]: newVal };

    setInputs(updatedInputs);
  }, [inputs, setInputs, findSessionSignal]);"""
replacement2 = """  // Handle Switch/Button Toggling (raise input event to RuntimeSession only)
  const handleToggleInput = useCallback((pinName: string) => {
    const inputs = useSimulationStore.getState().inputs;
    const signalKey = findSessionSignal(pinName, inputs);
    if (!signalKey) return;

    const currentVal = inputs[signalKey];
    const newVal = currentVal === 1 ? 0 : 1;
    const updatedInputs = { ...inputs, [signalKey]: newVal };

    useSimulationStore.getState().setInputs(updatedInputs);
  }, [findSessionSignal]);"""
content = content.replace(target2, replacement2)

# Chunk 3 - Using Regex to replace the entire useEffect block
target3_pattern = re.compile(r"  // Real-time DOM Style Updates.*?  \}, \[inputs, outputs, selectedSignal, findSessionSignal, showLEDs, showSwitches, showButtons, showSevenSeg, showLabels\]\);", re.DOTALL)
replacement3 = """  // Real-time DOM Style Updates (LED states, Switches, 7-Segments, Buttons)
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    // Cache elements to avoid heavy querySelectorAll inside the animation loop
    const labelElements = container.querySelectorAll('.twin-label');
    const ledElements = container.querySelectorAll('.twin-led');
    const switchElements = container.querySelectorAll('.twin-switch');
    const btnNames = ['BTNU', 'BTND', 'BTNL', 'BTNR', 'BTNC'];

    let animationFrameId: number;

    const renderLoop = () => {
      const state = useSimulationStore.getState();
      const inputs = state.inputs;
      const outputs = state.outputs;

      // 1. Process Labels visibility
      labelElements.forEach(el => {
        (el as SVGElement).style.display = showLabels ? 'block' : 'none';
        (el as SVGElement).style.fill = '';
        (el as SVGElement).style.filter = '';
      });

      // Cross-probing selected signal highlight
      if (selectedSignal && showLabels) {
        const label = getElementByIdInContainer(container, `dt-label-${selectedSignal}`);
        if (label) {
          label.style.fill = '#38bdf8';
          label.style.filter = 'drop-shadow(0 0 2.5px #0ea5e9)';
        }
      }

      // 2. Process LEDs visibility & Active states
      ledElements.forEach(el => {
        const pinName = el.id.replace('dt-led-', '');
        const signalKey = findSessionSignal(pinName, outputs);
        const isActive = signalKey ? outputs[signalKey] === 1 : false;

        // Dynamically update label to show mapped port name
        const label = getElementByIdInContainer(container, `dt-label-${pinName}`);
        if (label) {
          if (signalKey) {
            label.textContent = signalKey;
            label.style.fill = '#ef4444'; // Glowing red for mapped LED outputs
          } else {
            label.textContent = pinName;
            label.style.fill = '#64748b';
          }
        }

        const led = el as SVGElement;
        led.style.display = showLEDs ? 'block' : 'none';
        if (isActive && showLEDs) {
          led.style.fill = '#ef4444'; // Glowing Red LED
          led.style.filter = 'url(#glow)';
        } else {
          led.style.fill = '#1c1917'; // LED OFF
          led.style.filter = '';
        }
      });

      // 3. Process Switch Handles
      switchElements.forEach(el => {
        const pinName = el.id.replace('dt-switch-', '');
        const signalKey = findSessionSignal(pinName, inputs);
        const isActive = signalKey ? inputs[signalKey] === 1 : false;

        // Dynamically update label to show mapped port name
        const label = getElementByIdInContainer(container, `dt-label-${pinName}`);
        if (label) {
          if (signalKey) {
            label.textContent = signalKey;
            label.style.fill = '#818cf8'; // Glowing indigo for mapped switch inputs
          } else {
            label.textContent = pinName;
            label.style.fill = '#64748b';
          }
        }

        const switchGroup = el as SVGElement;
        switchGroup.style.display = showSwitches ? 'block' : 'none';

        const switchHandle = getElementByIdInContainer(container, `dt-switch-handle-${pinName}`);
        if (switchHandle) {
          if (isActive) {
            switchHandle.style.transform = 'translateY(-10px)';
            switchHandle.style.fill = '#e4e4e7';
          } else {
            switchHandle.style.transform = 'translateY(0)';
            switchHandle.style.fill = '#52525b';
          }
        }
      });

      // 4. Process Push Buttons Press Handle states
      btnNames.forEach(btnName => {
        const signalKey = findSessionSignal(btnName, inputs);
        const isActive = signalKey ? inputs[signalKey] === 1 : false;
        const btnHandle = getElementByIdInContainer(container, `dt-btn-handle-${btnName}`);
        if (btnHandle) {
          if (isActive) {
            btnHandle.style.fill = '#818cf8'; // Glowing Indigo Pressed button
            btnHandle.style.filter = 'url(#glow)';
          } else {
            btnHandle.style.fill = '#71717a';
            btnHandle.style.filter = '';
          }
        }
      });

      // 5. Process 7-Segment Display values
      const segmentGroup = (container.querySelector('#dt-7seg-digit-0')?.parentElement as any) as SVGElement;
      if (segmentGroup) {
        segmentGroup.style.display = showSevenSeg ? 'block' : 'none';
      }

      if (showSevenSeg) {
        const anKey = Object.keys(outputs).find(k => k.toLowerCase().startsWith('an'));
        const segKey = Object.keys(outputs).find(k => k.toLowerCase().startsWith('seg'));

        if (anKey && segKey) {
          let anVal = 0;
          for (let i = 0; i < 4; i++) {
            const key = Object.keys(outputs).find(k => k.toLowerCase() === `an[${i}]` || k.toLowerCase() === `an${i}`);
            if (key && outputs[key] === 1) anVal |= (1 << i);
          }

          let segVal = 0;
          for (let i = 0; i < 7; i++) {
            const key = Object.keys(outputs).find(k => k.toLowerCase() === `seg[${i}]` || k.toLowerCase() === `seg${i}`);
            if (key && outputs[key] === 1) segVal |= (1 << i);
          }

          const dpKey = Object.keys(outputs).find(k => k.toLowerCase() === 'dp');
          const dpVal = dpKey ? outputs[dpKey] : 1; // Default to 1 (OFF) if not driven (active-low)

          for (let d = 0; d < 4; d++) {
            const isDigitActive = ((anVal >> d) & 1) === 0;
            ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName, idx) => {
              const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
              if (segElement) {
                const isSegOn = isDigitActive && (((segVal >> idx) & 1) === 0);
                segElement.style.fill = isSegOn ? '#ef4444' : '#1c1917';
                segElement.style.filter = isSegOn ? 'url(#glow)' : '';
              }
            });
            const dpElement = container.querySelector(`#dt-7seg-${d}-dp`) as SVGElement;
            if (dpElement) {
              const isDpOn = isDigitActive && (dpVal === 0);
              dpElement.style.fill = isDpOn ? '#ef4444' : '#1c1917';
              dpElement.style.filter = isDpOn ? 'url(#glow)' : '';
            }
          }
        } else {
          // HDL does not drive seg, an, dp -> display remains completely blank!
          for (let d = 0; d < 4; d++) {
            ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName) => {
              const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
              if (segElement) {
                segElement.style.fill = '#1c1917';
                segElement.style.filter = '';
              }
            });
            const dpElement = container.querySelector(`#dt-7seg-${d}-dp`) as SVGElement;
            if (dpElement) {
              dpElement.style.fill = '#1c1917';
              dpElement.style.filter = '';
            }
          }
        }
      }

      animationFrameId = requestAnimationFrame(renderLoop);
    };

    animationFrameId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [selectedSignal, findSessionSignal, showLEDs, showSwitches, showButtons, showSevenSeg, showLabels]);"""
content = target3_pattern.sub(replacement3, content)

with open(file_path, "w") as f:
    f.write(content)
