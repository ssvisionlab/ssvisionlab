import React, { useState } from 'react';
import CodeGenerator, { PLAYGROUND_PROJECTS } from './components/CodeGenerator';
import MemoryVisualizer from './components/MemoryVisualizer';
import { Cpu, Code, Terminal, Download, ExternalLink, Heart, BookOpen, ChevronDown, ChevronRight, Menu, Home, HelpCircle, ArrowLeft, Layers, Plus, LogOut } from 'lucide-react';
import { Youtube } from './components/Icons';

// Documentation content for tutorials
const SIDEBAR_GUIDES = [
  {
    id: 'guide_linker',
    name: 'Linker Script Guide',
    title: 'Writing the Linker Script (.ld) from Scratch',
    desc: 'Understanding physical FLASH and SRAM blocks, memory section mappings (.text, .data, .bss), and Stack/Heap allocations.',
    content: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
        <p>The Linker Script (.ld) is the blueprint of an embedded application. It instructs the GNU Linker (ld) on where to place variables, constants, and machine instructions inside the physical memory boundaries of the microcontroller.</p>
        
        <h4 style={{ color: 'white', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.25rem' }}>1. Memory Regions (Flash vs RAM)</h4>
        <p>Microcontrollers have different physical memory segments. The <strong>MEMORY</strong> block defines these blocks: <strong>FLASH</strong> (non-volatile, read-only at runtime, starts at <code>0x08000000</code>) and <strong>SRAM</strong> (volatile, read-write, starts at <code>0x20000000</code>).</p>
        
        <h4 style={{ color: 'white', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.25rem' }}>2. Key Memory Sections</h4>
        <ul style={{ paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <li><strong>.text</strong>: The compiled machine code. Placed in FLASH.</li>
          <li><strong>.rodata</strong>: Read-only constants (like string literals). Placed in FLASH.</li>
          <li><strong>.data</strong>: Initialized global variables (e.g. <code>int val = 5;</code>). Stored in FLASH but copied to RAM during startup.</li>
          <li><strong>.bss</strong>: Uninitialized global variables (e.g. <code>static int counter;</code>). Stored in RAM and zero-initialized during startup.</li>
        </ul>

        <h4 style={{ color: 'white', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.25rem' }}>3. Boundary Symbols</h4>
        <p>Symbols like <code>_sdata</code>, <code>_edata</code>, <code>_sbss</code>, and <code>_ebss</code> are exported by the linker script. They do not hold values; instead, their memory addresses point to the starting and ending boundaries of RAM segments, which are read by the C Startup code at boot.</p>
      </div>
    )
  },
  {
    id: 'guide_startup',
    name: 'C Startup Sequence',
    title: 'Writing the C Startup Code & Reset Handler',
    desc: 'Setting up the main stack pointer, Vector table initialization, copying initialized variables, and zeroing out .bss.',
    content: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
        <p>When an ARM Cortex-M processor powers up, it lacks a C environment. There is no stack pointer initialized, and global variables do not contain their starting values. The Startup file initializes these registers before branching to <code>main()</code>.</p>
        
        <h4 style={{ color: 'white', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.25rem' }}>1. The Interrupt Vector Table</h4>
        <p>The processor expects a table of pointers at address <code>0x08000000</code>. The first element is the initial address of the stack pointer (typically <code>_estack</code> pointing to the top of RAM). The second element is the pointer to the <code>Reset_Handler</code>, which is the physical execution entry point of the chip.</p>

        <h4 style={{ color: 'white', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.25rem' }}>2. Copying the .data Section</h4>
        <p>Global variables initialized in C must reside in RAM so they can be modified. However, RAM loses values on power-off, so these initial values are stored in FLASH. The <code>Reset_Handler</code> copies these values from FLASH (load address <code>_sidata</code>) to RAM (start address <code>_sdata</code> to <code>_edata</code>).</p>
      </div>
    )
  },
  {
    id: 'guide_registers',
    name: 'Register Peripheral Mapping',
    title: 'Register Mapping & Memory Mapped I/O',
    desc: 'Accessing hardware peripherals (RCC, GPIO) using direct pointer casting and dereferencing datasheet memory maps.',
    content: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
        <p>ARM microcontrollers use Memory-Mapped I/O. Every hardware peripheral (timers, serial ports, input/output pins) is mapped to a specific address in the 4GB CPU address space.</p>
      </div>
    )
  }
];

// Rich descriptions/metadata database for each project overview
const PROJECT_OVERVIEWS = {
  blinky_f103: {
    title: 'STM32F103 GPIO Register Blinky',
    boardImg: '/blue_pill.png',
    summary: 'Write bare-metal C code to toggle Pin PC13 on the Blue Pill board without using manufacturer libraries.',
    difficulty: 'Easy',
    registers: [
      { name: 'RCC_APB2ENR', addr: '0x40021018', offset: '0x18', desc: 'Advanced Peripheral Bus 2 Enable. Set bit 4 (IOPCEN) to route clocks to GPIO Port C.' },
      { name: 'GPIOC_CRH', addr: '0x40011004', offset: '0x04', desc: 'Port C Configuration Register High. Bits 20-23 set pin 13 mode to Output (2MHz push-pull).' },
      { name: 'GPIOC_ODR', addr: '0x4001100C', offset: '0x0C', desc: 'Port C Output Data Register. Bit 13 holds logical state of Pin 13.' }
    ],
    schematic: 'Connect STM32 Blue Pill Pin PC13 $\rightarrow$ Resistor (220Ω) $\rightarrow$ LED (Anode) $\rightarrow$ LED (Cathode) $\rightarrow$ STM32 GND.'
  },
  usart_f401: {
    title: 'STM32F401 USART Serial Echo',
    boardImg: '/nucleo_board.png',
    summary: 'Configure clocks, alternate pin functions, and baud registers to echo back terminal key strokes.',
    difficulty: 'Medium',
    registers: [
      { name: 'RCC_AHB1ENR', addr: '0x40023830', offset: '0x30', desc: 'Enable AHB1 clock for GPIO Port A.' },
      { name: 'GPIOA_MODER', addr: '0x40020000', offset: '0x00', desc: 'Configure Pins PA2 and PA3 to Alternate Function Mode (0b10).' },
      { name: 'GPIOA_AFRL', addr: '0x40020020', offset: '0x20', desc: 'Alternate Function Register Low. Map PA2/PA3 to AF7 (USART2).' }
    ],
    schematic: 'USART TX (PA2) and RX (PA3) pins are internally routed to the ST-Link COM port.'
  },
  timer_f446: {
    title: 'STM32F446RE TIM2 Interrupt Blinky',
    boardImg: '/nucleo_board.png',
    summary: 'Setup TIM2 hardware interrupts at a precise 1Hz rate using prescaler registers.',
    difficulty: 'Hard',
    registers: [
      { name: 'TIM2_CR1', addr: '0x40000000', offset: '0x00', desc: 'Timer 2 Control Register 1. Enable the counter.' },
      { name: 'TIM2_PSC', addr: '0x40000028', offset: '0x28', desc: 'Prescaler. Divide 16MHz base clock to count rate.' }
    ],
    schematic: 'Connect PA5 (onboard LED) to ground internally. Visualizes interrupt ticks on CH2 of logic analyzer.'
  },
  blinky_esp32: {
    title: 'ESP32 Register GPIO Blinky',
    boardImg: '/esp32_board.png',
    summary: 'Write Xtensa register operations to toggle the onboard blue LED connected to GPIO Pin 2.',
    difficulty: 'Easy',
    registers: [
      { name: 'GPIO_ENABLE_REG', addr: '0x3FF44020', offset: '0x20', desc: 'GPIO output mode enable. Set bit 2 to enable output on Pin 2.' },
      { name: 'GPIO_OUT_REG', addr: '0x3FF44004', offset: '0x04', desc: 'GPIO Output Value register. Toggle bit 2 to flash blue LED.' }
    ],
    schematic: 'GPIO2 is internally connected to the onboard blue LED on the ESP32 DevKit.'
  },
  wifi_esp32: {
    title: 'ESP32 Wi-Fi Access Point Initializer',
    boardImg: '/esp32_board.png',
    summary: 'Initialize the Wi-Fi baseband module to start a secure Local Access Point network.',
    difficulty: 'Medium',
    registers: [
      { name: 'esp_wifi_init', addr: 'N/A', offset: 'API', desc: 'Initialize the WiFi driver allocate resources.' }
    ],
    schematic: 'Simulates connection monitoring via virtual console logs.'
  },
  blinky_uno: {
    title: 'AVR ATmega328P Register Blinky',
    boardImg: '/uno_board.png',
    summary: 'Directly manipulate 8-bit DDRB and PORTB registers to toggle Arduino Pin 13.',
    difficulty: 'Easy',
    registers: [
      { name: 'DDRB', addr: '0x24', offset: '0x04', desc: 'Data Direction Register B. Set bit 5 to configure Pin 13 as output.' }
    ],
    schematic: 'Built-in yellow LED (labeled L) is connected to PB5 (digital pin 13) on the board.'
  },
  gate_basys3: {
    title: 'FPGA Combinational Logic Gates',
    boardImg: '/basys3_board.png',
    summary: 'Route fundamental gates (AND, OR, XOR) between switches and LEDs on the Basys 3 board.',
    difficulty: 'Easy',
    registers: [
      { name: 'design.v', addr: 'N/A', offset: 'Verilog', desc: 'Implements wire assignments: assign led[0] = sw[0] & sw[1].' }
    ],
    schematic: 'Connect switches SW0 and SW1 to LED0 via an AND gate.'
  },
  counter_basys3: {
    title: 'FPGA 4-Bit Binary Up-Counter',
    boardImg: '/basys3_board.png',
    summary: 'Implement edge-triggered D-Flip-Flop registers to increment a binary count on pushbutton ticks.',
    difficulty: 'Medium',
    registers: [
      { name: 'always @(posedge)', addr: 'N/A', offset: 'Sequential', desc: 'Executes logic blocks on positive edge clock pulses.' }
    ],
    schematic: 'Center button (btnC) triggers counting ticks, while Up button (btnU) resets the registers.'
  },
  decoder_basys3: {
    title: 'FPGA 7-Segment Hex Decoder',
    boardImg: '/basys3_board.png',
    summary: 'Write a combinational case-statement mapping 4-bit switches to character cathode pins.',
    difficulty: 'Hard',
    registers: [
      { name: 'case (sw)', addr: 'N/A', offset: 'Decoder', desc: 'Decodes sw[3:0] binary into 7 segment active-low cathode bits.' }
    ],
    schematic: 'SW[3:0] select values 0 to 15, decoded and printed on the 7-segment display module.'
  }
};

const CUSTOM_PLAYGROUNDS = [
  { id: 'custom_uno', name: 'Arduino Uno', core: 'AVR 8-Bit', target: 'Arduino Uno' },
  { id: 'custom_stm32', name: 'STM32 Blue Pill', core: 'Cortex-M3', target: 'STM32F103 (Blue Pill)' },
  { id: 'custom_esp32', name: 'ESP32 DevKit', core: 'Xtensa Dual-Core LX6', target: 'ESP32 DevKit' },
  { id: 'custom_basys3', name: 'Basys 3 FPGA', core: 'Artix-7 XC7A35T', target: 'Basys 3 FPGA' }
];

function App() {
  const [activeView, setActiveView] = useState('home'); // 'home', 'project_overview', 'playground', 'guide', 'privacy', 'terms', 'about', 'contact'
  const [activeProjectId, setActiveProjectId] = useState('blinky_f103');
  const [activeGuideId, setActiveGuideId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Shared editable code
  const [editableCode, setEditableCode] = useState('');

  // Sidebar tree expanding states
  const [stm32Expanded, setStm32Expanded] = useState(true);
  const [esp32Expanded, setEsp32Expanded] = useState(true);
  const [avrExpanded, setAvrExpanded] = useState(true);
  const [fpgaExpanded, setFpgaExpanded] = useState(true);
  const [guideExpanded, setGuideExpanded] = useState(true);

  const activeProjectObj = PLAYGROUND_PROJECTS.find(p => p.id === activeProjectId) || 
                           CUSTOM_PLAYGROUNDS.find(c => c.id === activeProjectId) || 
                           PLAYGROUND_PROJECTS[0];
  const activeGuideObj = SIDEBAR_GUIDES.find(g => g.id === activeGuideId);
  const overviewObj = PROJECT_OVERVIEWS[activeProjectId] || PROJECT_OVERVIEWS['blinky_f103'];

  // Route clicking a project: ALWAYS load description/overview first!
  const selectProject = (id) => {
    setActiveGuideId(null);
    setActiveProjectId(id);
    setActiveView('project_overview');
  };

  const selectGuide = (guideId) => {
    setActiveGuideId(guideId);
    setActiveView('guide');
  };

  const enterConsolePlayground = () => {
    // When entering custom playground from navbar, default to 'custom_uno'
    if (!activeProjectId?.includes('custom')) {
      setActiveProjectId('custom_uno');
    }
    setActiveView('playground');
    setActiveGuideId(null);
  };

  // Condition to completely hide the sidebar to prevent visual clutter in playground view
  const showSidebar = sidebarOpen && activeView !== 'playground';

  return (
    <div className="app-container" style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-primary)' }}>
      {/* Header Bar */}
      <header className="header" style={{ height: '56px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', padding: '0 1.25rem', justifyContent: 'space-between', zIndex: 101 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {showSidebar && (
            <button 
              onClick={() => setSidebarOpen(prev => !prev)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            >
              <Menu size={20} />
            </button>
          )}
          <img src="/logo.png" style={{ height: '28px', width: '28px', borderRadius: '50%', border: '1px solid var(--border-color)', objectFit: 'cover' }} alt="SS Vision Lab Logo" />
          <span className="logo-text" style={{ fontSize: '1rem', fontWeight: 800 }}>SS Vision Lab Console</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button 
            onClick={() => setActiveView('home')} 
            className="nav-link" 
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.8rem', color: activeView === 'home' ? 'var(--accent-cyan)' : 'var(--text-secondary)' }}
          >
            Home Overview
          </button>
          <span style={{ height: '16px', width: '1px', background: 'var(--border-color)' }}></span>
          <button 
            onClick={enterConsolePlayground} 
            className="nav-link" 
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.8rem', color: activeView === 'playground' ? 'var(--accent-cyan)' : 'var(--text-secondary)' }}
          >
            Playground Console
          </button>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        
        {/* Left Google Cloud Style Sidebar - Hidden in Playground View */}
        {showSidebar && (
          <aside style={{ width: '260px', background: 'var(--bg-secondary)', borderRight: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', overflowY: 'auto', flexShrink: 0 }}>
            <div style={{ padding: '1rem 0' }}>
              
              {/* Overview / Home link */}
              <button
                onClick={() => setActiveView('home')}
                style={{
                  width: '100%',
                  padding: '0.65rem 1.25rem',
                  textAlign: 'left',
                  background: activeView === 'home' ? 'var(--bg-tertiary)' : 'transparent',
                  border: 'none',
                  color: activeView === 'home' ? 'var(--accent-cyan)' : 'white',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginBottom: '0.5rem'
                }}
              >
                <Home size={14} />
                <span>Console Overview</span>
              </button>

              <div style={{ height: '1px', background: 'var(--border-color)', margin: '0.5rem 0' }}></div>

              <div style={{ padding: '0 1.25rem 0.35rem', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Course Project Guides
              </div>

              {/* STM32 FAMILY NODE */}
              <div>
                <button 
                  onClick={() => setStm32Expanded(!stm32Expanded)}
                  style={{ width: '100%', padding: '0.4rem 1.25rem 0.4rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'transparent', border: 'none', color: 'white', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Cpu size={12} style={{ color: 'var(--accent-green)' }} />
                    STM32 Family
                  </span>
                  {stm32Expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {stm32Expanded && (
                  <div style={{ padding: '0.15rem 0' }}>
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'stm32').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        style={{
                          width: '100%',
                          padding: '0.5rem 1.25rem 0.5rem 2.25rem',
                          textAlign: 'left',
                          background: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--bg-tertiary)' : 'transparent',
                          border: 'none',
                          color: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.15rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: activeProjectId === p.id ? 600 : 400 }}>
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', paddingLeft: '0.85rem' }}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ESP32 FAMILY NODE */}
              <div style={{ marginTop: '0.35rem' }}>
                <button 
                  onClick={() => setEsp32Expanded(!esp32Expanded)}
                  style={{ width: '100%', padding: '0.4rem 1.25rem 0.4rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'transparent', border: 'none', color: 'white', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Cpu size={12} style={{ color: 'var(--accent-cyan)' }} />
                    ESP32 Family
                  </span>
                  {esp32Expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {esp32Expanded && (
                  <div style={{ padding: '0.15rem 0' }}>
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'esp32').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        style={{
                          width: '100%',
                          padding: '0.5rem 1.25rem 0.5rem 2.25rem',
                          textAlign: 'left',
                          background: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--bg-tertiary)' : 'transparent',
                          border: 'none',
                          color: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.15rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: activeProjectId === p.id ? 600 : 400 }}>
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', paddingLeft: '0.85rem' }}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* AVR / ARDUINO FAMILY NODE */}
              <div style={{ marginTop: '0.35rem' }}>
                <button 
                  onClick={() => setAvrExpanded(!avrExpanded)}
                  style={{ width: '100%', padding: '0.4rem 1.25rem 0.4rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'transparent', border: 'none', color: 'white', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Cpu size={12} style={{ color: 'var(--accent-orange)' }} />
                    AVR (Arduino)
                  </span>
                  {avrExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {avrExpanded && (
                  <div style={{ padding: '0.15rem 0' }}>
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'avr').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        style={{
                          width: '100%',
                          padding: '0.5rem 1.25rem 0.5rem 2.25rem',
                          textAlign: 'left',
                          background: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--bg-tertiary)' : 'transparent',
                          border: 'none',
                          color: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.15rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: activeProjectId === p.id ? 600 : 400 }}>
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', paddingLeft: '0.85rem' }}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* FPGA FAMILY NODE */}
              <div style={{ marginTop: '0.35rem' }}>
                <button 
                  onClick={() => setFpgaExpanded(!fpgaExpanded)}
                  style={{ width: '100%', padding: '0.4rem 1.25rem 0.4rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'transparent', border: 'none', color: 'white', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Cpu size={12} style={{ color: 'var(--accent-cyan)' }} />
                    FPGA (Verilog)
                  </span>
                  {fpgaExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {fpgaExpanded && (
                  <div style={{ padding: '0.15rem 0' }}>
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'fpga').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        style={{
                          width: '100%',
                          padding: '0.5rem 1.25rem 0.5rem 2.25rem',
                          textAlign: 'left',
                          background: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--bg-tertiary)' : 'transparent',
                          border: 'none',
                          color: activeProjectId === p.id && activeView === 'project_overview' ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.15rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: activeProjectId === p.id ? 600 : 400 }}>
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', paddingLeft: '0.85rem' }}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ height: '1px', background: 'var(--border-color)', margin: '0.75rem 0' }}></div>

              {/* TUTORIAL GUIDES TREE */}
              <div>
                <button 
                  onClick={() => setGuideExpanded(!guideExpanded)}
                  style={{ width: '100%', padding: '0.5rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'transparent', border: 'none', color: 'white', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                >
                  <span>Reference Documentation</span>
                  {guideExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {guideExpanded && (
                  <div style={{ padding: '0.25rem 0' }}>
                    {SIDEBAR_GUIDES.map(g => (
                      <button
                        key={g.id}
                        onClick={() => selectGuide(g.id)}
                        style={{
                          width: '100%',
                          padding: '0.5rem 1.25rem 0.5rem 2rem',
                          textAlign: 'left',
                          background: activeView === 'guide' && activeGuideId === g.id ? 'var(--bg-tertiary)' : 'transparent',
                          border: 'none',
                          color: activeView === 'guide' && activeGuideId === g.id ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          fontWeight: activeView === 'guide' && activeGuideId === g.id ? 600 : 400
                        }}
                      >
                        <BookOpen size={12} />
                        <span>{g.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

            </div>
          </aside>
        )}

        {/* Main Work Content Area */}
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: activeView === 'playground' ? '1rem 1.5rem' : '1.5rem 2rem' }}>
          
          {activeView === 'home' ? (
            /* Render Landing/Hero Overview Page */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
              <section className="hero" style={{ padding: '3rem 0 1rem', textAlign: 'center' }}>
                <div className="hero-tag">
                  <Terminal size={12} />
                  Learn Hardware Architecture From Address 0x00000000
                </div>
                <h1 className="hero-title">
                  Master Embedded & <span>FPGA</span> Firmware Development
                </h1>
                <p className="hero-desc" style={{ maxWidth: '650px', margin: '0 auto 2rem' }}>
                  Configure CPU registers, write custom GNU Linker files, initialize static memory loops, and synthesize gate-level Verilog code for STM32, ESP32, AVR, and Artix-7 FPGA boards.
                </p>
                <div className="hero-actions" style={{ display: 'flex', justifyContent: 'center', gap: '1rem' }}>
                  <button onClick={enterConsolePlayground} className="btn-primary">
                    <Code size={16} />
                    Launch Blank Wokwi Playground
                  </button>
                  <button onClick={() => selectProject('blinky_f103')} className="btn-secondary">
                    Browse Register Courses
                  </button>
                </div>
              </section>
            </div>
          ) : activeView === 'project_overview' ? (
            /* ------------------ PROJECT DETAILS PAGE (Decoupled Description) ------------------ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '900px' }}>
              <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>Projects Catalog</span>
                <ChevronRight size={10} />
                <span>{activeProjectObj.family.toUpperCase()}</span>
                <ChevronRight size={10} />
                <span style={{ color: 'var(--accent-cyan)' }}>Description Overview</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '2rem', marginTop: '0.5rem' }}>
                
                {/* Description Column */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div>
                    <span style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', fontSize: '0.7rem', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                      {overviewObj.difficulty} Project
                    </span>
                    <h1 style={{ fontSize: '2.25rem', color: 'white', marginTop: '0.5rem', background: 'linear-gradient(to right, #ffffff, #cbd5e1)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                      {overviewObj.title}
                    </h1>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginTop: '0.5rem', lineHeight: '1.5' }}>
                      {overviewObj.summary}
                    </p>
                  </div>

                  <div className="glass-card" style={{ borderLeft: '3px solid var(--accent-cyan)', padding: '1.25rem' }}>
                    <h3 style={{ fontSize: '0.95rem', color: 'white', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Layers size={16} style={{ color: 'var(--accent-cyan)' }} />
                      Register Configuration Steps
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {overviewObj.registers.map((r, idx) => (
                        <div key={idx} style={{ fontSize: '0.8rem', background: 'rgba(0,0,0,0.2)', padding: '0.5rem 0.75rem', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.03)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', marginBottom: '2px' }}>
                            <strong style={{ color: 'var(--accent-green)' }}>{r.name}</strong>
                            <span style={{ color: 'var(--text-muted)' }}>Addr: {r.addr} (Offset: {r.offset})</span>
                          </div>
                          <span style={{ color: 'var(--text-secondary)' }}>{r.desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="glass-card" style={{ borderLeft: '3px solid var(--accent-orange)', padding: '1.25rem' }}>
                    <h3 style={{ fontSize: '0.95rem', color: 'white', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <HelpCircle size={16} style={{ color: 'var(--accent-orange)' }} />
                      Breadboard Wiring Guide
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {overviewObj.schematic}
                    </p>
                  </div>
                </div>

                {/* Target Hardware Column */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div className="glass-card" style={{ padding: '1.25rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <h3 style={{ fontSize: '0.9rem', color: 'white', margin: 0 }}>Target Device Model</h3>
                    <img src={overviewObj.boardImg} alt="Board Render" style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', margin: '0 auto', display: 'block' }} />
                    <div style={{ textAlign: 'left', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
                      <div><span style={{ color: 'var(--text-muted)' }}>Target:</span> <span style={{ color: 'white', float: 'right' }}>{activeProjectObj.target?.split(' ')[0]}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Core:</span> <span style={{ color: 'white', float: 'right' }}>{activeProjectObj.core}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Flash:</span> <span style={{ color: 'white', float: 'right' }}>{activeProjectObj.flash}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>SRAM:</span> <span style={{ color: 'white', float: 'right' }}>{activeProjectObj.ram}</span></div>
                    </div>
                  </div>

                  <button 
                    onClick={enterConsolePlayground} 
                    className="btn-primary" 
                    style={{ width: '100%', padding: '0.75rem', fontSize: '0.9rem', fontWeight: 'bold', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                  >
                    <Terminal size={18} />
                    Open Simulator Playground
                  </button>
                </div>

              </div>
            </div>
          ) : activeView === 'guide' ? (
            /* Render Selected Guide Panel */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.5rem' }}>
                <span>SS Vision Lab Docs</span>
                <ChevronRight size={10} />
                <span>Guides</span>
                <ChevronRight size={10} />
                <span style={{ color: 'var(--accent-cyan)' }}>{activeGuideObj?.name}</span>
              </div>
              <div className="glass-card" style={{ maxWidth: '800px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', borderLeft: '3px solid var(--accent-cyan)' }}>
                <div>
                  <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem', background: 'linear-gradient(to right, #ffffff, #94a3b8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                    {activeGuideObj?.title}
                  </h1>
                  <p style={{ color: 'var(--accent-cyan)', fontSize: '0.9rem', fontStyle: 'italic' }}>
                    {activeGuideObj?.desc}
                  </p>
                </div>
                <div style={{ height: '1px', background: 'var(--border-color)' }}></div>
                {activeGuideObj?.content}
              </div>
            </div>
          ) : activeView === 'privacy' ? (
            /* Privacy Policy */
            <div className="glass-card" style={{ maxWidth: '800px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', borderLeft: '3px solid var(--accent-cyan)' }}>
              <h1 style={{ fontSize: '1.75rem', color: 'white' }}>Privacy Policy</h1>
              <div style={{ height: '1px', background: 'var(--border-color)' }}></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <p>At SS Vision Lab, accessible from ssvisionlab.site, one of our main priorities is the privacy of our visitors.</p>
              </div>
            </div>
          ) : activeView === 'terms' ? (
            /* Terms of Service */
            <div className="glass-card" style={{ maxWidth: '800px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', borderLeft: '3px solid var(--accent-cyan)' }}>
              <h1 style={{ fontSize: '1.75rem', color: 'white' }}>Terms of Service</h1>
              <div style={{ height: '1px', background: 'var(--border-color)' }}></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <p>Welcome to SS Vision Lab. By accessing the website at ssvisionlab.site, you agree to comply with and be bound by the following terms of service.</p>
              </div>
            </div>
          ) : activeView === 'about' ? (
            /* About Us */
            <div className="glass-card" style={{ maxWidth: '800px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', borderLeft: '3px solid var(--accent-cyan)' }}>
              <h1 style={{ fontSize: '1.75rem', color: 'white' }}>About SS Vision Lab</h1>
              <div style={{ height: '1px', background: 'var(--border-color)' }}></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <p>SS Vision Lab is an online educational developer console and interactive knowledge base dedicated to teaching low-level embedded software engineering.</p>
              </div>
            </div>
          ) : activeView === 'contact' ? (
            /* Contact Us */
            <div className="glass-card" style={{ maxWidth: '800px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', borderLeft: '3px solid var(--accent-cyan)' }}>
              <h1 style={{ fontSize: '1.75rem', color: 'white' }}>Contact Us</h1>
              <div style={{ height: '1px', background: 'var(--border-color)' }}></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <p>If you have any questions or suggestions, please reach out to us:</p>
                <ul style={{ paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <li><strong>Email Support:</strong> support@ssvisionlab.site</li>
                </ul>
              </div>
            </div>
          ) : (
            /* ------------------ PLAYGROUND WORKSPACE PANEL (Distraction-Free Full Screen) ------------------ */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%', height: '100%' }}>
              
              {/* Distraction free header with board switcher and exit actions */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                
                {/* Board Switcher Selector (Wokwi Style) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>Target Chip:</span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    {CUSTOM_PLAYGROUNDS.map(cb => {
                      const active = activeProjectId === cb.id;
                      return (
                        <button
                          key={cb.id}
                          onClick={() => {
                            setActiveProjectId(cb.id);
                          }}
                          style={{
                            background: active ? 'var(--accent-cyan)' : 'transparent',
                            border: `1px solid ${active ? 'var(--accent-cyan)' : 'var(--border-color)'}`,
                            borderRadius: '4px',
                            color: active ? 'black' : 'white',
                            fontSize: '0.7rem',
                            padding: '0.25rem 0.5rem',
                            cursor: 'pointer',
                            fontWeight: active ? 'bold' : 'normal',
                            transition: 'all 0.15s'
                          }}
                        >
                          {cb.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {!activeProjectId?.includes('custom') && (
                    <button 
                      onClick={() => setActiveView('project_overview')} 
                      className="btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <ArrowLeft size={12} />
                      Back to Overview
                    </button>
                  )}
                  <button 
                    onClick={() => setActiveView('home')} 
                    className="btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'flex', alignItems: 'center', gap: '4px', borderColor: '#f43f5e', color: '#f43f5e' }}
                  >
                    <LogOut size={12} />
                    Exit Playground
                  </button>
                </div>
              </div>
              
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h1 style={{ fontSize: '1.5rem', margin: 0, background: 'linear-gradient(to right, #ffffff, #cbd5e1)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                    {activeProjectObj.name} Workspace
                  </h1>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', margin: 0 }}>
                    Core Architecture: <strong style={{ color: 'var(--accent-green)' }}>{activeProjectObj.core}</strong> | Flash: {activeProjectObj.flash || 'N/A'} | RAM: {activeProjectObj.ram || 'N/A'}
                  </p>
                </div>
              </div>

              {/* Cohesive side-by-side layout grid */}
              <div className="tool-grid" style={{ gridTemplateColumns: 'minmax(350px, 45%) 1fr', flex: 1, gap: '1.25rem' }}>
                
                {/* Column 1: Editable Code Explorer */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: '100%' }}>
                  <h3 style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                    <Code size={14} style={{ color: 'var(--accent-cyan)' }} />
                    {activeProjectId?.includes('basys3') ? 'Verilog Code [Editable]' : 'Firmware Code Editor [Editable]'}
                  </h3>
                  <CodeGenerator 
                    activeProjectId={activeProjectId} 
                    onCodeChange={(code) => setEditableCode(code)}
                  />
                </div>

                {/* Column 2: Wokwi Wiring Schematic Canvas */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: '100%' }}>
                  <h3 style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                    <Terminal size={14} style={{ color: 'var(--accent-green)' }} />
                    Wokwi Schematic & Wires Simulator
                  </h3>
                  <MemoryVisualizer 
                    activeProjectId={activeProjectId} 
                    editableCode={editableCode}
                  />
                </div>

              </div>
            </div>
          )}

          {/* Minimal footer with compliance links */}
          {activeView !== 'playground' && (
            <footer style={{ marginTop: 'auto', paddingTop: '3rem', display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: '1px solid var(--border-color)', width: '100%', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
                <button onClick={() => setActiveView('about')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.7rem' }}>About Us</button>
                <button onClick={() => setActiveView('contact')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.7rem' }}>Contact Us</button>
                <button onClick={() => setActiveView('privacy')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.7rem' }}>Privacy Policy</button>
                <button onClick={() => setActiveView('terms')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.7rem' }}>Terms of Service</button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span>© {new Date().getFullYear()} SS Vision Lab. All documentation compliant with STMicroelectronics specifications.</span>
                <span>Created with <Heart size={8} style={{ color: 'red', display: 'inline' }} /> for bare-metal firmware enthusiasts.</span>
              </div>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
