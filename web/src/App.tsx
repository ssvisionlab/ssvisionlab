import { useState, useEffect } from 'react';
import CodeGenerator, { PLAYGROUND_PROJECTS } from './components/CodeGenerator';
import MemoryVisualizer, { 
  UNO_SVG, 
  STM32_SVG, 
  ESP32_SVG, 
  BASYS3_SVG 
} from './components/MemoryVisualizer';
import EntryScreen from './components/EntryScreen';
import { 
  Cpu, 
  Code, 
  Heart, 
  BookOpen, 
  ChevronDown, 
  ChevronRight, 
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Home, 
  HelpCircle, 
  ArrowLeft, 
  Layers, 
  Sparkles,
  Terminal,
  Activity,
  Search
} from 'lucide-react';

// Documentation content for tutorials
const SIDEBAR_GUIDES = [
  {
    id: 'guide_linker',
    name: 'Linker Script Guide',
    title: 'Writing the Linker Script (.ld) from Scratch',
    desc: 'Understanding physical FLASH and SRAM blocks, memory section mappings (.text, .data, .bss), and Stack/Heap allocations.',
    content: (
      <div className="flex flex-col gap-4 text-sm text-slate-400">
        <p>The Linker Script (.ld) is the blueprint of an embedded application. It instructs the GNU Linker (ld) on where to place variables, constants, and machine instructions inside the physical memory boundaries of the microcontroller.</p>
        
        <h4 className="text-slate-100 font-bold border-b border-slate-800 pb-1 mt-2 font-sans">1. Memory Regions (Flash vs RAM)</h4>
        <p>Microcontrollers have different physical memory segments. The <strong className="text-slate-200">MEMORY</strong> block defines these blocks: <strong className="text-slate-200">FLASH</strong> (non-volatile, read-only at runtime, starts at <code>0x08000000</code>) and <strong className="text-slate-200">SRAM</strong> (volatile, read-write, starts at <code>0x20000000</code>).</p>
        
        <h4 className="text-slate-100 font-bold border-b border-slate-800 pb-1 mt-2 font-sans">2. Key Memory Sections</h4>
        <ul className="list-disc pl-5 flex flex-col gap-2">
          <li><strong>.text</strong>: The compiled machine code. Placed in FLASH.</li>
          <li><strong>.rodata</strong>: Read-only constants (like string literals). Placed in FLASH.</li>
          <li><strong>.data</strong>: Initialized global variables (e.g. <code>int val = 5;</code>). Stored in FLASH but copied to RAM during startup.</li>
          <li><strong>.bss</strong>: Uninitialized global variables (e.g. <code>static int counter;</code>). Stored in RAM and zero-initialized during startup.</li>
        </ul>

        <h4 className="text-slate-100 font-bold border-b border-slate-800 pb-1 mt-2 font-sans">3. Boundary Symbols</h4>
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
      <div className="flex flex-col gap-4 text-sm text-slate-400">
        <p>When an ARM Cortex-M processor powers up, it lacks a C environment. There is no stack pointer initialized, and global variables do not contain their starting values. The Startup file initializes these registers before branching to <code>main()</code>.</p>
        
        <h4 className="text-slate-100 font-bold border-b border-slate-800 pb-1 mt-2 font-sans">1. The Interrupt Vector Table</h4>
        <p>The processor expects a table of pointers at address <code>0x08000000</code>. The first element is the initial address of the stack pointer (typically <code>_estack</code> pointing to the top of RAM). The second element is the pointer to the <code>Reset_Handler</code>, which is the physical execution entry point of the chip.</p>

        <h4 className="text-slate-100 font-bold border-b border-slate-800 pb-1 mt-2 font-sans">2. Copying the .data Sequence</h4>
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
      <div className="flex flex-col gap-4 text-sm text-slate-400">
        <p>ARM microcontrollers use Memory-Mapped I/O. Every hardware peripheral (timers, serial ports, input/output pins) is mapped to a specific address in the 4GB CPU address space.</p>
      </div>
    )
  }
];

// Rich descriptions/metadata database for each project overview
const PROJECT_OVERVIEWS: Record<string, { title: string; boardImg: string; summary: string; difficulty: string; registers: { name: string; addr: string; offset: string; desc: string }[]; schematic: string }> = {
  blinky_f103: {
    title: 'STM32F103 GPIO Register Blinky',
    boardImg: '/blue_pill.svg',
    summary: 'Write bare-metal C code to toggle Pin PC13 on the Blue Pill board without using manufacturer libraries.',
    difficulty: 'Easy',
    registers: [
      { name: 'RCC_APB2ENR', addr: '0x40021018', offset: '0x18', desc: 'Advanced Peripheral Bus 2 Enable. Set bit 4 (IOPCEN) to route clocks to GPIO Port C.' },
      { name: 'GPIOC_CRH', addr: '0x40011004', offset: '0x04', desc: 'Port C Configuration Register High. Bits 20-23 set pin 13 mode to Output (2MHz push-pull).' },
      { name: 'GPIOC_ODR', addr: '0x4001100C', offset: '0x0C', desc: 'Port C Output Data Register. Bit 13 holds logical state of Pin 13.' }
    ],
    schematic: 'Connect STM32 Blue Pill Pin PC13 -> Resistor (220Ω) -> LED (Anode) -> LED (Cathode) -> STM32 GND.'
  },
  usart_f401: {
    title: 'STM32F401 USART Serial Echo',
    boardImg: '/blue_pill.svg',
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
    boardImg: '/blue_pill.svg',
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
    boardImg: '/blue_pill.svg',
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
    boardImg: '/blue_pill.svg',
    summary: 'Initialize the Wi-Fi baseband module to start a secure Local Access Point network.',
    difficulty: 'Medium',
    registers: [
      { name: 'esp_wifi_init', addr: 'N/A', offset: 'API', desc: 'Initialize the WiFi driver allocate resources.' }
    ],
    schematic: 'Simulates connection monitoring via virtual console logs.'
  },
  blinky_uno: {
    title: 'AVR ATmega328P Register Blinky',
    boardImg: '/uno_board.svg',
    summary: 'Directly manipulate 8-bit DDRB and PORTB registers to toggle Arduino Pin 13.',
    difficulty: 'Easy',
    registers: [
      { name: 'DDRB', addr: '0x24', offset: '0x04', desc: 'Data Direction Register B. Set bit 5 to configure Pin 13 as output.' }
    ],
    schematic: 'Built-in yellow LED (labeled L) is connected to PB5 (digital pin 13) on the board.'
  },
  gate_basys3: {
    title: 'FPGA Combinational Logic Gates',
    boardImg: '/uno_board.svg',
    summary: 'Route fundamental gates (AND, OR, XOR) between switches and LEDs on the Basys 3 board.',
    difficulty: 'Easy',
    registers: [
      { name: 'design.v', addr: 'N/A', offset: 'Verilog', desc: 'Implements wire assignments: assign led[0] = sw[0] & sw[1].' }
    ],
    schematic: 'Connect switches SW0 and SW1 to LED0 via an AND gate.'
  },
  counter_basys3: {
    title: 'FPGA 4-Bit Binary Up-Counter',
    boardImg: '/uno_board.svg',
    summary: 'Implement edge-triggered D-Flip-Flop registers to increment a binary count on pushbutton ticks.',
    difficulty: 'Medium',
    registers: [
      { name: 'always @(posedge)', addr: 'N/A', offset: 'Sequential', desc: 'Executes logic blocks on positive edge clock pulses.' }
    ],
    schematic: 'Center button (btnC) triggers counting ticks, while Up button (btnU) resets the registers.'
  },
  decoder_basys3: {
    title: 'FPGA 7-Segment Hex Decoder',
    boardImg: '/uno_board.svg',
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

const FEATURED_PROJECTS = ['blinky_f103', 'blinky_uno', 'gate_basys3'];

const TRACK_SUMMARY = [
  { label: 'STM32', count: '3 labs', tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20' },
  { label: 'ESP32', count: '2 labs', tone: 'text-sky-300 bg-sky-500/10 border-sky-400/20' },
  { label: 'AVR', count: '1 lab', tone: 'text-amber-300 bg-amber-500/10 border-amber-400/20' },
  { label: 'FPGA', count: '3 labs', tone: 'text-rose-300 bg-rose-500/10 border-rose-400/20' }
];

function renderMiniSVGPreview(type: string) {
  const commonClass = "max-h-full max-w-full select-none pointer-events-none";
  switch (type) {
    case 'resistor':
      return (
        <svg viewBox="0 0 40 20" className={commonClass}>
          <line x1="0" y1="10" x2="40" y2="10" stroke="#94a3b8" strokeWidth="2" />
          <rect x="10" y="5" width="20" height="10" rx="2" fill="#f5e0c3" stroke="#b45309" strokeWidth="1" />
          <line x1="14" y1="5" x2="14" y2="15" stroke="#ef4444" strokeWidth="1" />
          <line x1="18" y1="5" x2="18" y2="15" stroke="#3b82f6" strokeWidth="1" />
          <line x1="22" y1="5" x2="22" y2="15" stroke="#eab308" strokeWidth="1" />
        </svg>
      );
    case 'capacitor':
      return (
        <svg viewBox="0 0 30 30" className={commonClass}>
          <line x1="10" y1="10" x2="10" y2="25" stroke="#cbd5e1" strokeWidth="1.5" />
          <line x1="20" y1="10" x2="20" y2="25" stroke="#94a3b8" strokeWidth="1.5" />
          <rect x="5" y="2" width="20" height="12" rx="1.5" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="1" />
          <rect x="17" y="2" width="5" height="12" fill="#cbd5e1" />
        </svg>
      );
    case 'led':
      return (
        <svg viewBox="0 0 20 40" className={commonClass}>
          <line x1="6" y1="18" x2="6" y2="35" stroke="#94a3b8" strokeWidth="1.5" />
          <line x1="14" y1="18" x2="14" y2="35" stroke="#cbd5e1" strokeWidth="1.5" />
          <path d="M 3 18 A 7 7 0 0 1 17 18 Z" fill="#ef4444" stroke="#b91c1c" strokeWidth="1" />
          <rect x="2" y="16" width="16" height="3" rx="1" fill="#ef4444" />
        </svg>
      );
    case 'switch':
      return (
        <svg viewBox="0 0 40 25" className={commonClass}>
          <rect x="2" y="4" width="36" height="14" rx="2" fill="#1e293b" stroke="#4b5563" strokeWidth="1" />
          <rect x="18" y="6" width="12" height="10" rx="1" fill="#ef4444" />
        </svg>
      );
    case 'button':
      return (
        <svg viewBox="0 0 30 30" className={commonClass}>
          <line x1="5" y1="20" x2="5" y2="28" stroke="#cbd5e1" strokeWidth="1.5" />
          <line x1="25" y1="20" x2="25" y2="28" stroke="#cbd5e1" strokeWidth="1.5" />
          <rect x="2" y="2" width="26" height="20" rx="3" fill="#1f2937" stroke="#4b5563" strokeWidth="1" />
          <circle cx="15" cy="12" r="6" fill="#ef4444" />
        </svg>
      );
    case 'and':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <path d="M 10 5 H 25 A 10 10 0 0 1 35 15 A 10 10 0 0 1 25 25 H 10 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
        </svg>
      );
    case 'or':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <path d="M 10 5 C 13 8, 13 22, 10 25 C 18 25, 28 20, 35 15 C 28 10, 18 5, 10 5 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
        </svg>
      );
    case 'xor':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <path d="M 5 5 C 8 8, 8 22, 5 25" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
          <path d="M 10 5 C 13 8, 13 22, 10 25 C 18 25, 28 20, 35 15 C 28 10, 18 5, 10 5 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
        </svg>
      );
    case 'not':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <polygon points="10,5 25,15 10,25" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
          <circle cx="29" cy="15" r="3" fill="#1e293b" stroke="#38bdf8" strokeWidth="1" />
        </svg>
      );
    case 'dff':
      return (
        <svg viewBox="0 0 40 30" className={commonClass}>
          <rect x="5" y="2" width="30" height="26" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2,2" />
          <text x="20" y="18" fontSize="8" fill="#38bdf8" textAnchor="middle" fontWeight="bold">DFF</text>
        </svg>
      );
    case 'breadboard':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <rect x="2" y="2" width="46" height="26" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <circle cx="10" cy="10" r="1.5" fill="#475569" />
          <circle cx="20" cy="10" r="1.5" fill="#475569" />
          <circle cx="30" cy="10" r="1.5" fill="#475569" />
          <circle cx="40" cy="10" r="1.5" fill="#475569" />
        </svg>
      );
    case 'lcd1602':
      return (
        <svg viewBox="0 0 50 30" className={commonClass}>
          <rect x="2" y="2" width="46" height="26" rx="2" fill="#14532d" stroke="#166534" strokeWidth="1" />
          <rect x="8" y="8" width="34" height="14" fill="#0284c7" />
        </svg>
      );
    case 'clock':
      return (
        <svg viewBox="0 0 40 30" className={commonClass}>
          <rect x="2" y="2" width="36" height="26" rx="3" fill="#020617" stroke="#1e293b" strokeWidth="1" />
          <path d="M 8 18 L 15 18 L 15 8 L 25 8 L 25 18 L 32 18" fill="none" stroke="#22c55e" strokeWidth="1.5" />
        </svg>
      );
    case 'cro':
      return (
        <svg viewBox="0 0 40 30" className={commonClass}>
          <rect x="2" y="2" width="36" height="26" rx="3" fill="#111827" stroke="#374151" strokeWidth="1" />
          <path d="M 6 15 Q 12 5, 18 15 T 30 15" fill="none" stroke="#eab308" strokeWidth="1.5" />
        </svg>
      );
    default:
      return null;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<string>('entry'); // 'entry', 'home', 'project_overview', 'playground', 'guide', 'privacy', 'terms', 'about', 'contact'
  const [activeProjectId, setActiveProjectId] = useState<string>('blinky_f103');
  const [activeGuideId, setActiveGuideId] = useState<string | null>(null);
  const sidebarOpen = true;

  // Playground Workspace Panels state
  const [showAnalyzer, setShowAnalyzer] = useState<boolean>(false);
  const [librarySearch, setLibrarySearch] = useState<string>('');
  const [spawnTrigger, setSpawnTrigger] = useState<{ type: string; timestamp: number } | null>(null);

  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(false);

  const [editableCode, setEditableCode] = useState<string>('');
  const [simRunning, setSimRunning] = useState<boolean>(false);
  const [codeWidth, setCodeWidth] = useState<number>(window.innerWidth * 0.3);

  const isPlaygroundActive = activeView === 'playground';

  // Auto-expand Logic Analyzer when simulation starts
  useEffect(() => {
    if (simRunning) {
      setShowAnalyzer(true);
    }
  }, [simRunning]);

  const startResizeCode = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = codeWidth;

    const doDrag = (moveEvent: MouseEvent) => {
      const newWidth = Math.max(200, Math.min(600, startWidth + (moveEvent.clientX - startX)));
      setCodeWidth(newWidth);
    };

    const stopDrag = () => {
      document.removeEventListener('mousemove', doDrag);
      document.removeEventListener('mouseup', stopDrag);
    };

    document.addEventListener('mousemove', doDrag);
    document.addEventListener('mouseup', stopDrag);
  };

  // Sidebar tree expanding states
  const [stm32Expanded, setStm32Expanded] = useState<boolean>(true);
  const [esp32Expanded, setEsp32Expanded] = useState<boolean>(true);
  const [avrExpanded, setAvrExpanded] = useState<boolean>(true);
  const [fpgaExpanded, setFpgaExpanded] = useState<boolean>(true);
  const [guideExpanded, setGuideExpanded] = useState<boolean>(true);

  const activeProjectObj = (PLAYGROUND_PROJECTS.find(p => p.id === activeProjectId) || 
                           CUSTOM_PLAYGROUNDS.find(c => c.id === activeProjectId) || 
                           PLAYGROUND_PROJECTS[0]) as any;
  const activeGuideObj = SIDEBAR_GUIDES.find(g => g.id === activeGuideId);
  const overviewObj = PROJECT_OVERVIEWS[activeProjectId] || PROJECT_OVERVIEWS['blinky_f103'];

  const selectProject = (id: string) => {
    setActiveGuideId(null);
    setActiveProjectId(id);
    setActiveView('project_overview');
  };

  const selectGuide = (guideId: string) => {
    setActiveGuideId(guideId);
    setActiveView('guide');
  };

  const enterConsolePlayground = () => {
    if (!activeProjectId?.includes('custom') && !activeProjectId?.includes('blinky') && !activeProjectId?.includes('gate')) {
      setActiveProjectId('custom_uno');
    }
    setActiveView('playground');
    setActiveGuideId(null);
  };

  const triggerSpawnItem = (type: string) => {
    setSpawnTrigger({ type, timestamp: Date.now() });
  };

  // Condition to completely hide the sidebar to prevent visual clutter in playground view
  const showSidebar = sidebarOpen && !isPlaygroundActive;

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-900 text-slate-300 overflow-hidden font-sans select-none">
            {/* Top Header Bar */}
      <header className="h-14 bg-slate-950 border-b border-slate-800 flex items-center justify-between px-6 shrink-0 z-30 shadow-md">
        
        {/* Left Side: Logo and Project Hub Back Button */}
        <div className="flex items-center gap-3">
          {activeView !== 'entry' && (
            <button
              onClick={() => setActiveView('entry')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-slate-900 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 text-slate-300 rounded-lg transition-all cursor-pointer mr-2 shadow-inner"
            >
              <ArrowLeft size={13} />
              <span>Project Hub</span>
            </button>
          )}
          
          <img src="/logo.png" alt="SS Vision Lab" className="h-6 w-auto object-contain" />
          <span className="font-bold text-xs tracking-wider text-slate-100 uppercase font-sans">SS VISION LAB CONSOLE</span>
        </div>

        {/* Center Side: Active Project Name display in IDE view */}
        <div className="hidden md:flex items-center">
          {isPlaygroundActive && (
            <span className="text-xs font-mono font-bold text-slate-300 bg-slate-900/60 border border-slate-800/80 px-4 py-1.5 rounded-full shadow-inner">
              Active Project: <span className="text-sky-400">{activeProjectObj?.name || 'Custom Sandbox'}</span>
            </span>
          )}
        </div>

        {/* Right Side: Prominent simulator start/stop button in Playground, else Home button */}
        <div className="flex items-center gap-2">
          {isPlaygroundActive ? (
            <button
              onClick={() => {
                const nextVal = !simRunning;
                setSimRunning(nextVal);
              }}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-150 cursor-pointer border-none shadow ${
                simRunning 
                  ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse shadow-rose-600/20' 
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow-emerald-500/20'
              }`}
            >
              <Activity size={14} className={simRunning ? 'animate-spin' : ''} />
              <span>{simRunning ? 'Stop Simulation' : 'Run Simulator'}</span>
            </button>
          ) : (
            activeView !== 'home' && (
              <button 
                onClick={() => setActiveView('home')}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 font-bold text-xs transition-all cursor-pointer shadow-md"
              >
                <Home size={14} />
                Academy Dashboard
              </button>
            )
          )}
        </div>
      </header>

      {/* Main Workspace Layout Wrapper */}
      <div className="flex flex-1 overflow-hidden relative">
        
        {/* Left Google Cloud Style Sidebar - Hidden in Playground View */}
        {showSidebar && (
          <aside className="w-64 bg-slate-950 border-r border-slate-800 flex flex-col overflow-y-auto shrink-0 z-20">
            <div className="flex flex-col gap-1.5 p-4">
              
              {/* Overview / Home link */}
              <button
                onClick={() => setActiveView('home')}
                className={`w-full py-2.5 px-3 text-left border-none font-bold text-xs flex items-center gap-2.5 rounded-md transition-all cursor-pointer ${activeView === 'home' ? 'bg-sky-600 text-white shadow-md' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-300 bg-transparent'}`}
              >
                <Home size={14} />
                <span>Console Overview</span>
              </button>

              <div className="h-[1px] bg-slate-800 my-2 mx-4"></div>

              <div className="px-3 pb-1 text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-6">
                Course Tracks
              </div>

              {/* STM32 FAMILY NODE */}
              <div className="px-1 mt-1">
                <button 
                  onClick={() => setStm32Expanded(!stm32Expanded)}
                  className="w-full py-2 px-3 flex items-center justify-between bg-transparent border-none text-slate-300 font-bold text-xs cursor-pointer rounded-md hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2">
                    <Cpu size={12} className="text-emerald-400" />
                    STM32 Family
                  </span>
                  {stm32Expanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}
                </button>
                {stm32Expanded && (
                  <div className="flex flex-col gap-1.5 mt-1 pl-4">
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'stm32').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ESP32 FAMILY NODE */}
              <div className="px-1 mt-1">
                <button 
                  onClick={() => setEsp32Expanded(!esp32Expanded)}
                  className="w-full py-2 px-3 flex items-center justify-between bg-transparent border-none text-slate-300 font-bold text-xs cursor-pointer rounded-md hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2">
                    <Cpu size={12} className="text-sky-400" />
                    ESP32 Family
                  </span>
                  {esp32Expanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}
                </button>
                {esp32Expanded && (
                  <div className="flex flex-col gap-1.5 mt-1 pl-4">
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'esp32').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* AVR / ARDUINO FAMILY NODE */}
              <div className="px-1 mt-1">
                <button 
                  onClick={() => setAvrExpanded(!avrExpanded)}
                  className="w-full py-2 px-3 flex items-center justify-between bg-transparent border-none text-slate-300 font-bold text-xs cursor-pointer rounded-md hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2">
                    <Cpu size={12} className="text-amber-400" />
                    AVR (Arduino)
                  </span>
                  {avrExpanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}
                </button>
                {avrExpanded && (
                  <div className="flex flex-col gap-1.5 mt-1 pl-4">
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'avr').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* FPGA FAMILY NODE */}
              <div className="px-1 mt-1">
                <button 
                  onClick={() => setFpgaExpanded(!fpgaExpanded)}
                  className="w-full py-2 px-3 flex items-center justify-between bg-transparent border-none text-slate-300 font-bold text-xs cursor-pointer rounded-md hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2">
                    <Cpu size={12} className="text-rose-400" />
                    FPGA (Verilog)
                  </span>
                  {fpgaExpanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}
                </button>
                {fpgaExpanded && (
                  <div className="flex flex-col gap-1.5 mt-1 pl-4">
                    {PLAYGROUND_PROJECTS.filter(p => p.family === 'fpga').map(p => (
                      <button
                        key={p.id}
                        onClick={() => selectProject(p.id)}
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && (activeView === 'project_overview' || activeView === 'playground') ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="h-[1px] bg-slate-800 my-2 mx-4"></div>

              {/* TUTORIAL GUIDES TREE */}
              <div className="px-1 mt-1">
                <button 
                  onClick={() => setGuideExpanded(!guideExpanded)}
                  className="w-full py-2 px-3 flex items-center justify-between bg-transparent border-none text-slate-300 font-bold text-[10px] uppercase tracking-widest cursor-pointer rounded-md hover:bg-slate-800/60 font-sans"
                >
                  <span>Reference Guides</span>
                  {guideExpanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}
                </button>
                {guideExpanded && (
                  <div className="flex flex-col gap-1.5 mt-1 pl-4">
                    {SIDEBAR_GUIDES.map(g => (
                      <button
                        key={g.id}
                        onClick={() => selectGuide(g.id)}
                        className={`w-full py-2.5 pl-3 pr-3 text-left border-none text-xs flex items-center gap-2 cursor-pointer rounded-md bg-transparent transition-all ${activeView === 'guide' && activeGuideId === g.id ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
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

        {/* Main Routing Content Area */}
        <main className={`flex-1 flex flex-col bg-slate-900 relative ${activeView === 'playground' ? 'overflow-hidden p-0' : 'overflow-y-auto p-8 md:p-12'}`}>
          
          {/* Landing page background glow */}
          {activeView === 'home' && (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.06),transparent_60%)] pointer-events-none" />
          )}

          {activeView === 'home' ? (
            /* Render Academy Dashboard Landing Page (Phase 1) */
            <div className="flex flex-col gap-12 max-w-6xl mx-auto py-12 px-6 md:px-12 relative z-10 select-none w-full">
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center w-full">
                <div className="lg:col-span-7 flex flex-col items-start text-left">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/80 border border-slate-800 text-[11px] font-bold text-sky-400 mb-6 tracking-wider uppercase shadow-inner">
                    <Sparkles size={12} className="animate-pulse" />
                    Low-Level Bare Metal Academy
                  </div>
                  <h1 className="text-3xl md:text-5xl lg:text-6xl font-black tracking-tight text-white mb-6 leading-tight font-sans">
                    <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
                      Build embedded firmware by changing registers, wiring circuits, and watching signals.
                    </span>
                  </h1>
                  <p className="text-slate-400 max-w-xl mb-8 text-sm md:text-base leading-relaxed font-sans">
                    Configure processor registers, write custom GNU Linker files, initialize static memory loops, and synthesize gate-level Verilog code for STM32, ESP32, AVR, and Artix-7 FPGA boards.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <button 
                      onClick={enterConsolePlayground} 
                      className="flex items-center gap-2 px-6 py-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs tracking-wider uppercase transition-all shadow-lg hover:shadow-blue-500/20 duration-150 cursor-pointer border-none"
                    >
                      <Code size={14} />
                      Launch blank workspace
                    </button>
                    <button 
                      onClick={() => selectProject('blinky_f103')} 
                      className="flex items-center gap-2 px-6 py-3.5 rounded-lg bg-slate-950 hover:bg-slate-850 text-slate-200 border border-slate-800 hover:border-slate-700 font-bold text-xs tracking-wider uppercase transition-all duration-150 cursor-pointer"
                    >
                      Browse Project Guides
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 gap-4 w-full">
                  {TRACK_SUMMARY.map(track => (
                    <div key={track.label} className={`rounded-lg border p-5 shadow-md ${track.tone}`}>
                      <div className="text-sm font-bold">{track.label}</div>
                      <div className="text-xs text-slate-400 mt-1">{track.count}</div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6 w-full">
                {FEATURED_PROJECTS.map(projectId => {
                  const project = PLAYGROUND_PROJECTS.find(p => p.id === projectId);
                  const overview = PROJECT_OVERVIEWS[projectId];
                  if (!project || !overview) return null;
                  return (
                    <button
                      key={projectId}
                      onClick={() => selectProject(projectId)}
                      className="text-left bg-slate-950/70 hover:bg-slate-950 border border-slate-800 hover:border-sky-400/40 rounded-lg p-6 transition-all cursor-pointer group min-h-[140px] shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{project.family}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-700">{overview.difficulty}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-100 group-hover:text-sky-200 transition-all">{project.name}</h3>
                      <p className="text-xs text-slate-400 leading-5 mt-2">{project.desc}</p>
                      <div className="mt-4 flex items-center gap-2 text-xs font-bold text-sky-300">
                        Open guide
                        <ChevronRight size={14} />
                      </div>
                    </button>
                  );
                })}
              </section>
            </div>
          ) : activeView === 'project_overview' ? (
            /* ------------------ PROJECT DETAILS PAGE ------------------ */
            <div className="max-w-6xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5">
                <span>Projects Catalog</span>
                <ChevronRight size={10} />
                <span>{activeProjectObj.family?.toUpperCase()}</span>
                <ChevronRight size={10} />
                <span className="text-sky-400">Description Overview</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full">
                
                {/* Description Column */}
                <div className="lg:col-span-8 flex flex-col gap-6">
                  <div>
                    <span className="bg-emerald-500/10 text-emerald-400 text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider border border-emerald-500/20">
                      {overviewObj.difficulty} Project
                    </span>
                    <h1 className="text-3xl font-black text-white mt-3 tracking-tight">
                      {overviewObj.title}
                    </h1>
                    <p className="text-slate-400 text-sm mt-2 leading-relaxed font-sans">
                      {overviewObj.summary}
                    </p>
                  </div>

                  <div className="bg-slate-950 border border-slate-800/80 border-l-4 border-l-sky-500 p-5 rounded-r-lg shadow-lg">
                    <h3 className="text-xs font-bold text-slate-100 mb-3 flex items-center gap-2 uppercase tracking-wider">
                      <Layers size={14} className="text-sky-400" />
                      Register Configuration Steps
                    </h3>
                    <div className="flex flex-col gap-3">
                      {overviewObj.registers.map((r, idx) => (
                        <div key={idx} className="text-xs bg-slate-900 border border-slate-800/50 p-3.5 rounded hover:border-slate-800 transition-all">
                          <div className="flex justify-between font-mono mb-1.5">
                            <strong className="text-emerald-400 font-bold">{r.name}</strong>
                            <span className="text-slate-500">Addr: {r.addr} (Offset: {r.offset})</span>
                          </div>
                          <span className="text-slate-400 leading-relaxed font-sans">{r.desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-950 border border-slate-800/80 border-l-4 border-l-amber-500 p-5 rounded-r-lg shadow-lg">
                    <h3 className="text-xs font-bold text-slate-100 mb-2.5 flex items-center gap-2 uppercase tracking-wider">
                      <HelpCircle size={14} className="text-amber-400" />
                      Breadboard Wiring Guide
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed font-mono">
                      {overviewObj.schematic}
                    </p>
                  </div>
                </div>

                {/* Target Hardware Column */}
                <div className="lg:col-span-4 flex flex-col gap-6">
                  <div className="bg-slate-950 border border-slate-800 p-5 rounded-xl text-center flex flex-col gap-4 shadow-lg">
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Target Device Model</h3>
                    <div className="h-44 flex items-center justify-center bg-slate-900/50 rounded-lg p-2 border border-slate-900/80 overflow-hidden relative">
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none scale-[0.35] origin-center shrink-0">
                        {activeProjectObj.family === 'stm32' && <STM32_SVG width={140} height={440} pinStates={{}} compId="" />}
                        {activeProjectObj.family === 'avr' && <UNO_SVG width={320} height={280} pinStates={{}} compId="" />}
                        {activeProjectObj.family === 'esp32' && <ESP32_SVG width={140} height={420} pinStates={{}} compId="" />}
                        {activeProjectObj.family === 'fpga' && <BASYS3_SVG width={380} height={300} pinStates={{}} compId="" />}
                      </div>
                    </div>
                    <div className="text-[11px] flex flex-col gap-2.5 border-t border-slate-900 pt-3.5 text-left font-sans">
                      <div className="flex justify-between"><span className="text-slate-500">Target:</span><span className="text-slate-200 font-bold">{activeProjectObj.target?.split(' ')[0]}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Core:</span><span className="text-slate-200 font-bold">{activeProjectObj.core}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">Flash:</span><span className="text-slate-200 font-bold">{activeProjectObj.flash || '64K'}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">SRAM:</span><span className="text-slate-200 font-bold">{activeProjectObj.ram || '20K'}</span></div>
                    </div>
                  </div>

                  <button 
                    onClick={enterConsolePlayground} 
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase tracking-wider shadow-md hover:shadow-blue-500/20 transition-all cursor-pointer border-none"
                  >
                    <Terminal size={16} />
                    Open Simulator Workspace
                  </button>
                </div>

              </div>
            </div>
          ) : activeView === 'guide' ? (
            /* Render Selected Guide Panel */
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5">
                <span>SS Vision Lab Docs</span>
                <ChevronRight size={10} />
                <span>Guides</span>
                <ChevronRight size={10} />
                <span className="text-sky-400">{activeGuideObj?.name}</span>
              </div>
              <div className="w-full bg-slate-950 border border-slate-800/80 p-6 md:p-8 rounded-lg shadow-lg border-l-4 border-l-sky-500 flex flex-col gap-6">
                <div>
                  <h1 className="text-2xl font-black text-white mb-2 tracking-tight">
                    {activeGuideObj?.title}
                  </h1>
                  <p className="text-sky-400 text-xs font-semibold italic">
                    {activeGuideObj?.desc}
                  </p>
                </div>
                <div className="h-[1px] bg-slate-800"></div>
                {activeGuideObj?.content}
              </div>
            </div>
          ) : activeView === 'privacy' ? (
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="w-full bg-slate-950 border border-slate-800/80 p-6 md:p-8 rounded-lg shadow-lg border-l-4 border-l-sky-500 flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">Privacy Policy</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  At SS Vision Lab, accessible from ssvisionlab.site, one of our main priorities is the privacy of our visitors.
                </p>
              </div>
            </div>
          ) : activeView === 'terms' ? (
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="w-full bg-slate-950 border border-slate-800/80 p-6 md:p-8 rounded-lg shadow-lg border-l-4 border-l-sky-500 flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">Terms of Service</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  Welcome to SS Vision Lab. By accessing the website at ssvisionlab.site, you agree to comply with and be bound by the following terms of service.
                </p>
              </div>
            </div>
          ) : activeView === 'about' ? (
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="w-full bg-slate-950 border border-slate-800/80 p-6 md:p-8 rounded-lg shadow-lg border-l-4 border-l-sky-500 flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">About SS Vision Lab</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  SS Vision Lab is an online educational developer console and interactive knowledge base dedicated to teaching low-level embedded software engineering.
                </p>
              </div>
            </div>
          ) : activeView === 'contact' ? (
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-8 py-6 px-6 md:px-12 relative z-10">
              <div className="w-full bg-slate-950 border border-slate-800/80 p-6 md:p-8 rounded-lg shadow-lg border-l-4 border-l-sky-500 flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">Contact Us</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  If you have any questions or suggestions, please reach out to us:
                </p>
                <ul className="text-xs text-slate-400 pl-5 list-disc space-y-1 font-sans">
                  <li><strong>Email Support:</strong> support@ssvisionlab.site</li>
                </ul>
              </div>
            </div>          ) : activeView === 'entry' ? (
            <EntryScreen onSelectProject={(projectId) => {
              setActiveProjectId(projectId);
              setActiveView('playground');
            }} />
          ) : (
            /* ------------------ PLAYGROUND WORKSPACE PANEL (Phase 2 & 3) ------------------ */
            <div className="flex-1 flex flex-col overflow-hidden h-full">
              
              {/* Side by side layout inside Playground */}
              <div className="flex-1 flex overflow-hidden relative h-full">
                
                {/* LEFT PANEL: Code Editor */}
                <div 
                  style={{ width: leftCollapsed ? '0px' : `${codeWidth}px`, display: leftCollapsed ? 'none' : 'flex' }} 
                  className="border-r border-slate-800 bg-slate-950 flex flex-col shrink-0 h-full overflow-hidden relative"
                >
                  <CodeGenerator 
                    activeProjectId={activeProjectId} 
                    onCodeChange={(code) => setEditableCode(code)} 
                  />
                </div>

                {/* Draggable Divider between Code and Canvas - hidden if left is collapsed */}
                {!leftCollapsed && (
                  <div 
                    onMouseDown={startResizeCode}
                    className="w-1 hover:w-1.5 cursor-col-resize bg-slate-850 hover:bg-sky-500 transition-all h-full shrink-0 z-20"
                  />
                )}

                {/* CENTER PANEL: Canvas & Analyzer */}
                <div className="flex-1 flex flex-col overflow-hidden bg-slate-900 relative h-full">
                  
                  {/* Floating Toggle for Code Editor */}
                  <button
                    onClick={() => setLeftCollapsed(!leftCollapsed)}
                    className="absolute left-0 top-1/2 -translate-y-1/2 z-30 p-2 rounded-r-lg bg-slate-950 hover:bg-slate-900 border border-l-0 border-slate-800 text-slate-400 hover:text-sky-400 transition-all cursor-pointer shadow-xl flex items-center justify-center"
                    style={{ height: '40px' }}
                    title={leftCollapsed ? "Expand Code Editor" : "Collapse Code Editor"}
                  >
                    {leftCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                  </button>

                  {/* Floating Toggle for Parts Library */}
                  <button
                    onClick={() => setRightCollapsed(!rightCollapsed)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 z-30 p-2 rounded-l-lg bg-slate-950 hover:bg-slate-900 border border-r-0 border-slate-800 text-slate-400 hover:text-sky-400 transition-all cursor-pointer shadow-xl flex items-center justify-center"
                    style={{ height: '40px' }}
                    title={rightCollapsed ? "Expand Parts Library" : "Collapse Parts Library"}
                  >
                    {rightCollapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}
                  </button>

                  <MemoryVisualizer 
                    activeProjectId={activeProjectId} 
                    editableCode={editableCode}
                    simRunning={simRunning}
                    spawnTrigger={spawnTrigger}
                    showAnalyzer={showAnalyzer}
                    setShowAnalyzer={setShowAnalyzer}
                  />
                </div>

                {/* RIGHT PANEL: Component Library */}
                <div 
                  style={{ width: rightCollapsed ? '0px' : '256px', display: rightCollapsed ? 'none' : 'flex' }}
                  className="border-l border-slate-800 bg-slate-950 flex flex-col select-none z-10 shrink-0 overflow-hidden"
                >
                  <div className="p-4 border-b border-slate-850 flex flex-col gap-3">
                    <h3 className="text-xs font-black text-slate-200 uppercase tracking-wider font-sans">Parts Library</h3>
                    <div className="relative">
                      <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input 
                        type="text"
                        placeholder="Search parts..."
                        value={librarySearch}
                        onChange={(e) => setLibrarySearch(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-805 text-xs text-white rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:border-sky-500/50 transition-all"
                      />
                    </div>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto p-4 space-y-5">
                    {[
                      { cat: 'Passives', label: 'Passives' },
                      { cat: 'Logic Gates', label: 'Logic Gates' },
                      { cat: 'Devices', label: 'Boards & Displays' },
                      { cat: 'Tools', label: 'Instruments' }
                    ].map(group => {
                      const filteredLibrary = [
                        { type: 'resistor', name: 'Resistor', category: 'Passives' },
                        { type: 'capacitor', name: 'Capacitor', category: 'Passives' },
                        { type: 'led', name: 'LED Indicator', category: 'Passives' },
                        { type: 'switch', name: 'Slide Switch', category: 'Passives' },
                        { type: 'button', name: 'Push Button', category: 'Passives' },
                        
                        { type: 'and', name: 'AND Gate', category: 'Logic Gates' },
                        { type: 'or', name: 'OR Gate', category: 'Logic Gates' },
                        { type: 'xor', name: 'XOR Gate', category: 'Logic Gates' },
                        { type: 'not', name: 'NOT Gate', category: 'Logic Gates' },
                        { type: 'dff', name: 'D-Flip-Flop', category: 'Logic Gates' },
                        
                        { type: 'breadboard', name: 'Breadboard', category: 'Devices' },
                        { type: 'lcd1602', name: 'LCD1602 Screen', category: 'Devices' },
                        
                        { type: 'clock', name: 'Clock Generator', category: 'Tools' },
                        { type: 'cro', name: 'Oscilloscope', category: 'Tools' }
                      ].filter(item => 
                        item.category === group.cat && (
                          item.name.toLowerCase().includes(librarySearch.toLowerCase()) ||
                          item.category.toLowerCase().includes(librarySearch.toLowerCase())
                        )
                      );

                      if (filteredLibrary.length === 0) return null;
                      
                      return (
                        <div key={group.cat} className="space-y-2">
                          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">
                            {group.label}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {filteredLibrary.map(item => {
                              return (
                                <div
                                  key={item.type}
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', item.type);
                                  }}
                                  onClick={() => triggerSpawnItem(item.type)}
                                  className="group flex flex-col gap-1.5 p-2 bg-slate-900/60 hover:bg-slate-900 border border-slate-850 hover:border-slate-700 hover:text-sky-400 rounded-lg cursor-grab active:cursor-grabbing text-slate-300 transition-all shadow-sm select-none"
                                  title="Drag onto canvas or click to add"
                                >
                                  <span className="text-[10px] font-bold text-slate-300 group-hover:text-sky-400 truncate w-full text-center">
                                    {item.name}
                                  </span>
                                  <div className="h-14 w-full p-1.5 flex items-center justify-center bg-slate-950/90 rounded border border-slate-800 shrink-0">
                                    {renderMiniSVGPreview(item.type)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* Minimal footer with compliance links */}
          {activeView !== 'playground' && (
            <footer className="mt-auto pt-8 pb-4 flex flex-col gap-4 border-t border-slate-800/60 w-full text-[10px] text-slate-500 relative z-10 select-none font-sans mt-12">
              <div className="flex justify-center gap-6 flex-wrap font-bold">
                <button onClick={() => setActiveView('about')} className="bg-transparent border-none text-slate-500 hover:text-slate-300 cursor-pointer transition-all">About Us</button>
                <button onClick={() => setActiveView('contact')} className="bg-transparent border-none text-slate-500 hover:text-slate-300 cursor-pointer transition-all">Contact Us</button>
                <button onClick={() => setActiveView('privacy')} className="bg-transparent border-none text-slate-500 hover:text-slate-300 cursor-pointer transition-all">Privacy Policy</button>
                <button onClick={() => setActiveView('terms')} className="bg-transparent border-none text-slate-500 hover:text-slate-300 cursor-pointer transition-all">Terms of Service</button>
              </div>
              <div className="flex justify-between items-center flex-wrap gap-2 text-slate-500">
                <span>© {new Date().getFullYear()} SS Vision Lab. All documentation compliant with STMicroelectronics specifications.</span>
                <span>Created with <Heart size={8} className="text-rose-500 inline fill-rose-500" /> for bare-metal firmware enthusiasts.</span>
              </div>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}
