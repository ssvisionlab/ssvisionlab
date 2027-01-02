import { Component as ReactComponent, type ErrorInfo, type ReactNode, useState, useEffect, useRef, useCallback } from 'react';
import { WorkspaceProvider } from '../core/services';
import {
  LAST_SESSION_STORAGE_KEY,
  buildPathForRoute,
  getTargetDisplayLabel,
  parseRouteFromPath,
  resolveAuthorizedRoute,
  type AppRouteState,
} from '../core/services/navigationFlow';
import {
  getDriveNeedsConsent,
  initGoogleAuth,
  shouldFallbackToPkce,
  signInAnonymouslySession,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  type GoogleAuthUser,
} from '../core/cloud/firebaseAuth';
import { useWorkbenchStore } from '../core/state/useWorkbenchStore';
import { useProjectStore } from '../core/state/useProjectStore';
import { EngineeringKernel } from '../core/kernel/EngineeringKernel';
import { PLAYGROUND_PROJECTS } from '../ui/components/CodeGenerator';
import { renderDigitalTwinBoard } from '../ui/components/BoardSVGs';
import { AccountSyncControls, type UnifiedAccountStatus } from '../ui/components/AccountSyncControls';
import { FloatingFeedbackWidget } from '../ui/components/FloatingFeedbackWidget';
import EntryScreen from '../ui/panels/EntryScreen';
import { Simulator } from '../ui/panels/Simulator';
import { ComponentLabWorkspace } from '../lab/ComponentLabWorkspace';
import { SignInDialog } from '../ui/dialogs/SignInDialog';
import { SignOutVaultDialog } from '../ui/dialogs/SignOutVaultDialog';
import { useDriveSync } from '../storage/useDriveSync';
import {
  handleDrivePkceCallbackIfPresent,
  initDriveAutoSyncLifecycle,
  setDriveSyncStatus,
  signOutAndHandleVault,
  startDrivePkceLogin,
  syncVaultWithDrive,
} from '../storage/driveSync';
import { notifyAuthChanged } from '../storage/deviceSync';
import { 
  Cpu, 
  Activity,
  Code, 
  Heart, 
  BookOpen, 
  ChevronDown, 
  ChevronRight, 
  Home, 
  HelpCircle, 
  ArrowLeft, 
  Sparkles,
  Terminal,
  Menu,
  X,
  Loader2,
} from 'lucide-react';

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class WorkspaceErrorBoundary extends ReactComponent<
  { children: ReactNode; onReset?: () => void },
  WorkspaceErrorBoundaryState
> {
  state: WorkspaceErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): WorkspaceErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred in the workspace.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[WorkspaceErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 bg-[#060a13] text-slate-200 text-center">
          <div className="max-w-md rounded-xl border border-rose-500/30 bg-[#0f172a] p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-rose-300 mb-1.5">Workspace encountered an error</h2>
            <p className="text-xs text-slate-400 mb-4 break-words">{this.state.message}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-medium hover:bg-sky-500/30 cursor-pointer"
              >
                Retry Workspace
              </button>
              {this.props.onReset && (
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false, message: '' });
                    this.props.onReset?.();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium hover:bg-slate-700 cursor-pointer"
                >
                  Back to Hub
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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
    boardImg: '/boards/blue_pill.svg',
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
    boardImg: '/boards/blue_pill.svg',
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
    boardImg: '/boards/blue_pill.svg',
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
    boardImg: '/boards/blue_pill.svg',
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
    boardImg: '/boards/blue_pill.svg',
    summary: 'Initialize the Wi-Fi baseband module to start a secure Local Access Point network.',
    difficulty: 'Medium',
    registers: [
      { name: 'esp_wifi_init', addr: 'N/A', offset: 'API', desc: 'Initialize the WiFi driver allocate resources.' }
    ],
    schematic: 'Simulates connection monitoring via virtual console logs.'
  },
  blinky_uno: {
    title: 'AVR ATmega328P Register Blinky',
    boardImg: '/boards/uno_board.svg',
    summary: 'Directly manipulate 8-bit DDRB and PORTB registers to toggle Arduino Pin 13.',
    difficulty: 'Easy',
    registers: [
      { name: 'DDRB', addr: '0x24', offset: '0x04', desc: 'Data Direction Register B. Set bit 5 to configure Pin 13 as output.' }
    ],
    schematic: 'Built-in yellow LED (labeled L) is connected to PB5 (digital pin 13) on the board.'
  },
  gate_basys3: {
    title: 'FPGA Combinational Logic Gates',
    boardImg: '/boards/uno_board.svg',
    summary: 'Route fundamental gates (AND, OR, XOR) between switches and LEDs on the Basys 3 board.',
    difficulty: 'Easy',
    registers: [
      { name: 'design.v', addr: 'N/A', offset: 'Verilog', desc: 'Implements wire assignments: assign led[0] = sw[0] & sw[1].' }
    ],
    schematic: 'Connect switches SW0 and SW1 to LED0 via an AND gate.'
  },
  counter_basys3: {
    title: 'FPGA 4-Bit Binary Up-Counter',
    boardImg: '/boards/uno_board.svg',
    summary: 'Implement edge-triggered D-Flip-Flop registers to increment a binary count on pushbutton ticks.',
    difficulty: 'Medium',
    registers: [
      { name: 'always @(posedge)', addr: 'N/A', offset: 'Sequential', desc: 'Executes logic blocks on positive edge clock pulses.' }
    ],
    schematic: 'Center button (btnC) triggers counting ticks, while Up button (btnU) resets the registers.'
  },
  decoder_basys3: {
    title: 'FPGA 7-Segment Hex Decoder',
    boardImg: '/boards/uno_board.svg',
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



export default function App() {
  const activeView = useWorkbenchStore((state) => state.activeView);
  const setActiveView = useWorkbenchStore((state) => state.setActiveView);
  const activeProjectId = useProjectStore((state) => state.activeProjectId);
  const setActiveProjectId = useProjectStore((state) => state.setActiveProjectId);
  const activeGuideId = useWorkbenchStore((state) => state.activeGuideId);
  const setActiveGuideId = useWorkbenchStore((state) => state.setActiveGuideId);

  const exitGuardRef = useRef<((onApproved?: () => void) => void) | null>(null);
  const currentViewRef = useRef(activeView);
  const currentProjectIdRef = useRef(activeProjectId);

  useEffect(() => {
    currentViewRef.current = activeView;
  }, [activeView]);

  useEffect(() => {
    currentProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'logged_out' | 'google' | 'anonymous'>('logged_out');
  const [authNeedsReauth, setAuthNeedsReauth] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<GoogleAuthUser | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showSignInDialog, setShowSignInDialog] = useState<boolean>(false);
  const [showSignOutVaultDialog, setShowSignOutVaultDialog] = useState<boolean>(false);
  const [signInPrompt, setSignInPrompt] = useState<string | null>(null);
  const pendingProjectIdRef = useRef<string | null>(null);
  const driveSync = useDriveSync();

  const isAuthenticated = authMode === 'google' || authMode === 'anonymous';
  const isAuthenticatedRef = useRef(isAuthenticated);
  const authReadyRef = useRef(authReady);

  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    authReadyRef.current = authReady;
  }, [authReady]);

  const [lastSessionProjectId, setLastSessionProjectId] = useState<string | null>(() => {
    try {
      const saved = window.localStorage.getItem(LAST_SESSION_STORAGE_KEY);
      return saved && saved.trim() ? saved.trim() : null;
    } catch {
      return null;
    }
  });

  const applyRouteState = useCallback(
    (route: AppRouteState, options?: { replace?: boolean; skipHistory?: boolean }) => {
      if (route.projectId !== undefined) {
        setActiveProjectId(route.projectId);
      }
      if (route.guideId !== undefined) {
        setActiveGuideId(route.guideId);
      } else if (route.view !== 'guide') {
        setActiveGuideId(null);
      }
      if (route.view === 'playground' && route.projectId) {
        setLastSessionProjectId(route.projectId);
        try {
          window.localStorage.setItem(LAST_SESSION_STORAGE_KEY, route.projectId);
        } catch {
          // Ignore storage quota errors
        }
      }
      setActiveView(route.view);

      if (!options?.skipHistory && typeof window !== 'undefined') {
        const nextPath = buildPathForRoute(route);
        if (window.location.pathname !== nextPath) {
          if (options?.replace) {
            window.history.replaceState({}, '', nextPath);
          } else {
            window.history.pushState({}, '', nextPath);
          }
        }
      }
    },
    [setActiveGuideId, setActiveProjectId, setActiveView]
  );

  const openSignInForTarget = useCallback((projectId?: string | null) => {
    setAuthError(null);
    if (projectId) {
      pendingProjectIdRef.current = projectId;
      const label = getTargetDisplayLabel(projectId);
      setSignInPrompt(`Choose Google for Drive access or continue anonymously for a local workspace to open ${label}.`);
    } else {
      pendingProjectIdRef.current = null;
      setSignInPrompt(null);
    }
    setShowSignInDialog(true);
  }, []);

  // Track Google/anonymous sessions & Drive appDataFolder vault lifecycle without blocking anonymous users.
  useEffect(() => {
    const stopLifecycle = initDriveAutoSyncLifecycle();
    void handleDrivePkceCallbackIfPresent().then((pkceToken) => {
      if (pkceToken) {
        void syncVaultWithDrive(pkceToken);
      }
    });

    const unsub = initGoogleAuth(
      (signedInUser, accessToken) => {
        setAuthUser(signedInUser);
        setAuthMode('google');
        setAuthNeedsReauth(false);
        setAuthReady(true);
        notifyAuthChanged('google', { skipImmediateSync: true });
        void syncVaultWithDrive(accessToken);
      },
      (persistedUser) => {
        if (persistedUser) {
          setAuthUser(persistedUser);
          setAuthMode('google');
          setAuthNeedsReauth(true);
          setDriveSyncStatus('reconnect');
        } else {
          setAuthUser(null);
          setAuthMode('logged_out');
          setAuthNeedsReauth(false);
          setDriveSyncStatus('anonymous_local');
        }
        setAuthReady(true);
      },
      (anonUser) => {
        setAuthUser(anonUser);
        setAuthMode('anonymous');
        setAuthNeedsReauth(false);
        setDriveSyncStatus('anonymous_local');
        setAuthReady(true);
      }
    );
    return () => {
      stopLifecycle();
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const gate = resolveAuthorizedRoute(
      { view: activeView, projectId: activeProjectId, guideId: activeGuideId },
      isAuthenticated
    );
    if (!gate.allowed) {
      applyRouteState(gate.resolvedRoute, { replace: true });
    }
  }, [authReady, isAuthenticated, activeView, activeProjectId, activeGuideId, applyRouteState]);

  useEffect(() => {
    const initialRoute = parseRouteFromPath(window.location.pathname);
    const canonical = buildPathForRoute(initialRoute);
    if (window.location.pathname !== canonical) {
      window.history.replaceState({}, '', canonical);
    }
    applyRouteState(initialRoute, { skipHistory: true });

    const onPopState = () => {
      const nextRoute = parseRouteFromPath(window.location.pathname);
      if (authReadyRef.current) {
        const gate = resolveAuthorizedRoute(nextRoute, isAuthenticatedRef.current);
        if (!gate.allowed) {
          applyRouteState(gate.resolvedRoute, { replace: true });
          openSignInForTarget(gate.pendingProjectId);
          return;
        }
      }
      // Strictly intercept browser Back/Forward when leaving an active workspace
      if (
        currentViewRef.current === 'playground' &&
        nextRoute.view !== 'playground' &&
        exitGuardRef.current
      ) {
        const lockedWorkspacePath = buildPathForRoute({
          view: 'playground',
          projectId: currentProjectIdRef.current,
        });
        window.history.pushState({}, '', lockedWorkspacePath);
        exitGuardRef.current(() => {
          applyRouteState(nextRoute, { replace: true });
        });
        return;
      }
      applyRouteState(nextRoute, { skipHistory: true });
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyRouteState, openSignInForTarget]);

  useEffect(() => {
    EngineeringKernel.getInstance().connect();
    return () => {
      EngineeringKernel.getInstance().disconnect();
    };
  }, []);

  const navigateInfoView = (view: 'about' | 'contact' | 'privacy' | 'terms', _path: string) => {
    applyRouteState({ view });
  };
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);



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
  const overviewObj = PROJECT_OVERVIEWS[activeProjectId || 'blinky_f103'] || PROJECT_OVERVIEWS['blinky_f103'];

  const selectProject = (id: string) => {
    applyRouteState({ view: 'project_overview', projectId: id, guideId: null });
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const selectGuide = (guideId: string) => {
    applyRouteState({ view: 'guide', guideId });
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const handleEntryGoogleSignIn = async () => {
    setIsAuthBusy(true);
    setAuthError(null);
    try {
      const result = await signInWithGoogleDrive({
        loginHint: authUser?.email,
        forceConsent: getDriveNeedsConsent(),
      });
      setAuthUser(result.user);
      setAuthMode('google');
      setAuthNeedsReauth(false);
      setShowSignInDialog(false);
      notifyAuthChanged('google', { skipImmediateSync: true });
      void syncVaultWithDrive(result.accessToken);
      const pending = pendingProjectIdRef.current;
      pendingProjectIdRef.current = null;
      setSignInPrompt(null);
      if (pending) {
        applyRouteState({ view: 'playground', projectId: pending, guideId: null });
      }
    } catch (err: any) {
      // Fallback to OAuth 2.0 PKCE only when pop-ups are blocked/unsupported (never on user cancel).
      if (shouldFallbackToPkce(err)) {
        const pkceRedirected = await startDrivePkceLogin().catch(() => false);
        if (pkceRedirected) return;
      }
      setAuthError(err?.message || 'Google Sign-In failed. Please try again.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleEntryAnonymousSignIn = async () => {
    setIsAuthBusy(true);
    setAuthError(null);
    try {
      const user = await signInAnonymouslySession();
      setAuthUser(user);
      setAuthMode('anonymous');
      setShowSignInDialog(false);
      const pending = pendingProjectIdRef.current;
      pendingProjectIdRef.current = null;
      setSignInPrompt(null);
      if (pending) {
        applyRouteState({ view: 'playground', projectId: pending, guideId: null });
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Anonymous sign-in failed. Please try again.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleConfirmVaultSignOut = async (clearLocalData: boolean) => {
    setIsAuthBusy(true);
    try {
      await signOutGoogleDrive();
      await signOutAndHandleVault(clearLocalData);
      setAuthUser(null);
      setAuthMode('logged_out');
      setAuthNeedsReauth(false);
      pendingProjectIdRef.current = null;
      setShowSignOutVaultDialog(false);
    } finally {
      setIsAuthBusy(false);
    }
  };

  const unifiedAccountStatus: UnifiedAccountStatus = isAuthBusy
    ? 'signing_in'
    : authMode === 'google' && authUser
      ? authNeedsReauth || driveSync.status === 'reconnect'
        ? 'needs_reauth'
        : 'signed_in'
      : authMode === 'anonymous'
        ? 'anonymous'
        : 'guest';

  const enterConsolePlayground = (explicitProjectId?: string) => {
    const nextProjectId =
      explicitProjectId ||
      (activeProjectId && (activeProjectId.includes('custom') || activeProjectId.includes('blinky') || activeProjectId.includes('gate') || activeProjectId.includes('basys3') || activeProjectId.includes('logic_sim'))
        ? activeProjectId
        : 'custom_uno');
    applyRouteState({ view: 'playground', projectId: nextProjectId, guideId: null });
  };

  const isPlaygroundActive = activeView === 'playground';

  // Keep the landing entry hub full-width and hide sidebar in playground view
  const showSidebar = sidebarOpen && !isPlaygroundActive && activeView !== 'entry' && activeView !== 'lab';

  return (
    <WorkspaceProvider>
      <div className="flex flex-col h-screen w-screen bg-[#060a13] text-slate-300 overflow-hidden font-sans select-none">
            {activeView !== 'playground' && (
        <header className={`${activeView === 'lab' ? 'h-[52px]' : 'h-14'} bg-[#070b14]/95 backdrop-blur-md border-b border-[#1b2438] flex items-center justify-between gap-2 px-3 sm:px-6 shrink-0 z-30`}>
          {/* Left Side: Sidebar Toggle, Project Hub Back Button & Logo */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {activeView !== 'entry' && (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarOpen((open) => !open)}
                  aria-label="Toggle navigation menu"
                  className="w-9 h-9 rounded-lg bg-[#0e1525] hover:bg-[#162038] border border-[#202d47] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => applyRouteState({ view: 'entry' })}
                  className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-semibold bg-[#0e1525] hover:bg-[#162038] border border-[#202d47] text-slate-200 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <ArrowLeft size={14} />
                  <span className="hidden sm:inline">Hub</span>
                </button>
              </>
            )}
            
            <button
              type="button"
              onClick={() => applyRouteState({ view: 'entry' })}
              className="flex items-center gap-2 bg-transparent border-none p-0 cursor-pointer shrink-0"
              aria-label="SS Vision Lab Home"
            >
              <img src="/logos/logo.png" alt="SSVisionLab Logo" className="h-6 w-auto object-contain shrink-0" />
              <span className="font-bold text-[11px] sm:text-xs tracking-wider text-slate-100 uppercase font-sans truncate">
                SS Vision Lab
              </span>
            </button>
          </div>

          {/* Right Side: Responsive Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeView !== 'home' && (
              <button
                type="button"
                onClick={() => applyRouteState({ view: 'home' })}
                title="Academy Dashboard"
                aria-label="Academy Dashboard"
                className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3.5 rounded-lg bg-[#0e1525] hover:bg-[#162038] border border-[#202d47] text-slate-300 hover:text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Home size={14} className="shrink-0" />
                <span className="hidden sm:inline">Academy</span>
              </button>
            )}
            {activeView !== 'lab' && (
              <button
                type="button"
                onClick={() => applyRouteState({ view: 'lab' })}
                title="Component Test Bench"
                aria-label="Component Lab"
                className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3.5 rounded-lg bg-[#0e1525] hover:bg-[#162038] border border-[#202d47] text-slate-300 hover:text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Activity size={14} className="shrink-0" />
                <span className="hidden sm:inline">Component Lab</span>
              </button>
            )}
            {(activeView !== 'entry' || isAuthenticated) && (
              <AccountSyncControls
                status={unifiedAccountStatus}
                user={authUser}
                driveSync={driveSync}
                onOpenSignIn={() => openSignInForTarget(null)}
                onReconnect={() => void handleEntryGoogleSignIn()}
                onSyncNow={() => void syncVaultWithDrive()}
                onRequestSignOut={() => setShowSignOutVaultDialog(true)}
              />
            )}
          </div>
        </header>
      )}

      {/* Main Workspace Layout Wrapper */}
      <div className="flex flex-1 overflow-hidden relative">
        
        {/* Left Navigation Sidebar — slide-over drawer below lg, static on lg+ */}
        {showSidebar && (
          <>
            <div
              className="lg:hidden fixed inset-0 bg-slate-950/65 z-30"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="fixed lg:static inset-y-0 left-0 w-64 max-w-[82vw] bg-[#080d18] border-r border-[#1b2438] flex flex-col overflow-y-auto shrink-0 z-40 lg:z-20 shadow-2xl lg:shadow-none">
            <div className="flex flex-col gap-1.5 p-4">
              
              {/* Overview / Home link */}
              <button
                onClick={() => {
                  applyRouteState({ view: 'home' });
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) setSidebarOpen(false);
                }}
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
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && activeView === 'project_overview' ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && activeView === 'project_overview' ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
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
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && activeView === 'project_overview' ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && activeView === 'project_overview' ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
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
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && activeView === 'project_overview' ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && activeView === 'project_overview' ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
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
                        className={`w-full py-2 pl-3 pr-3 text-left border-none text-[11px] flex flex-col items-start gap-0.5 cursor-pointer rounded-md bg-transparent transition-all ${activeProjectId === p.id && activeView === 'project_overview' ? 'bg-sky-600 text-white font-bold shadow-md' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800'}`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Code size={10} />
                          <span>{p.name}</span>
                        </div>
                        <span className={`text-[9px] pl-4 ${activeProjectId === p.id && activeView === 'project_overview' ? 'text-sky-200' : 'text-slate-500'}`}>({p.target.split(' ')[0]})</span>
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
          </>
        )}

        {/* Main Routing Content Area */}
        <main className={`flex-1 flex flex-col relative ${activeView === 'playground' || activeView === 'lab' ? 'overflow-hidden p-0 bg-[#060a13]' : 'overflow-y-auto p-4 sm:p-6 md:p-10 bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)]'}`}>
          
          {activeView === 'lab' ? (
            <ComponentLabWorkspace onExit={() => applyRouteState({ view: 'entry' })} />
          ) : activeView === 'home' ? (
            /* Render Academy Dashboard Landing Page */
            <div className="flex flex-col gap-8 sm:gap-12 max-w-6xl mx-auto py-4 sm:py-10 px-1 sm:px-4 md:px-8 relative z-10 select-none w-full">
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center w-full">
                <div className="lg:col-span-7 flex flex-col items-start text-left">
                  <div className="flex flex-wrap items-center gap-3 mb-5">
                    <img src="/logos/logo.png" alt="SSVisionLab Logo" className="h-9 sm:h-10 w-auto object-contain" />
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-400 tracking-wider uppercase">
                      <Sparkles size={12} />
                      Embedded &amp; FPGA Academy
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white mb-4 sm:mb-6 leading-tight font-sans">
                    <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
                      Build embedded firmware by changing registers, wiring circuits, and watching signals.
                    </span>
                  </h1>
                  <p className="text-slate-400 max-w-xl mb-8 text-sm md:text-base leading-relaxed font-sans">
                    Configure processor registers, write custom GNU Linker files, initialize static memory loops, and synthesize gate-level Verilog code for STM32, ESP32, AVR, and Artix-7 FPGA boards.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <button 
                      onClick={() => enterConsolePlayground('custom_blank')} 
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
          ) : activeView === 'project_overview' && (!authReady || !isAuthenticated) ? (
            !authReady ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-300 text-xs">
                <Loader2 size={20} className="animate-spin text-sky-400" />
                <span>Checking session...</span>
              </div>
            ) : (
              <EntryScreen
                isAuthenticated={false}
                onRequestSignIn={() => openSignInForTarget(activeProjectId)}
                onSelectProject={(projectId) => enterConsolePlayground(projectId)}
              />
            )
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



                  <div className="bg-[#0a101d]/90 border border-[#1d2942] p-5 rounded-xl">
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
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none scale-[0.26] origin-center shrink-0">
                        {renderDigitalTwinBoard(
                          activeProjectObj.family === 'fpga'
                            ? 'basys3'
                            : activeProjectObj.target || activeProjectObj.family,
                          'preview'
                        )}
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
                    onClick={() => enterConsolePlayground()} 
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
              <div className="w-full bg-[#0a101d]/90 border border-[#1d2942] p-5 sm:p-8 rounded-xl flex flex-col gap-6">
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
            <div className="max-w-3xl mx-auto w-full flex flex-col gap-6 py-6 px-6 md:px-12 relative z-10 select-text">
              <div className="w-full bg-[#0a101d]/90 border border-[#1d2942] p-5 sm:p-8 rounded-xl flex flex-col gap-4">
                <div>
                  <h1 className="text-xl font-bold text-white">Privacy Policy</h1>
                  <p className="text-[11px] text-slate-500 mt-1">Last updated: December 25, 2026</p>
                </div>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  We keep things simple at SS Vision Lab. Here is what we collect when you use our hardware and FPGA simulator, why we need it, and how you stay in control.
                </p>
                <div className="flex flex-col gap-3 text-xs text-slate-400 leading-relaxed font-sans">
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">1. What we collect</h2>
                    <p>When you sign in with Google, we receive your basic profile info (name, email, and avatar) to show who is signed in.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">2. Google Drive access</h2>
                    <p>We only request the minimal <code className="text-sky-300 bg-slate-900 px-1 rounded">drive.file</code> scope so the app can save and reopen your projects inside an <strong>Engineering Karnal</strong> folder in your own Drive. We never see your other Drive files.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">3. Storage &amp; security</h2>
                    <p>Your projects live in your own Google Drive, and your short-lived Drive session token is cached in your browser only until it expires (about 1 hour) or you sign out so you don’t have to log in on every reload. When you compile or simulate Verilog, files are sent temporarily to our build server to run the tools.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">4. What we never do</h2>
                    <p>
                      We don’t sell your data, run ads, or share Google data with third parties. Our use of Google API data follows the{' '}
                      <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Google API Services User Data Policy</a>, including Limited Use requirements.
                    </p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">5. Deleting your data</h2>
                    <p>
                      Disconnect anytime in your{' '}
                      <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Google Account permissions</a>{' '}
                      and remove the <strong>Engineering Karnal</strong> folder from your Drive.
                    </p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">6. Questions?</h2>
                    <p>
                      Email us anytime at <a href="mailto:ssvisionlab@gmail.com" className="text-sky-400 hover:underline">ssvisionlab@gmail.com</a>.
                    </p>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-800/80 flex items-center gap-4 text-[11px]">
                  <a href="/privacy.html" className="text-sky-400 hover:underline">Standalone Policy Page</a>
                  <button
                    onClick={() => navigateInfoView('terms', '/terms')}
                    className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer p-0"
                  >
                    Terms of Service
                  </button>
                </div>
              </div>
            </div>
          ) : activeView === 'terms' ? (
            <div className="max-w-3xl mx-auto w-full flex flex-col gap-6 py-6 px-6 md:px-12 relative z-10 select-text">
              <div className="w-full bg-[#0a101d]/90 border border-[#1d2942] p-5 sm:p-8 rounded-xl flex flex-col gap-4">
                <div>
                  <h1 className="text-xl font-bold text-white">Terms of Service</h1>
                  <p className="text-[11px] text-slate-500 mt-1">Last updated: December 25, 2026</p>
                </div>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  By using SS Vision Lab, you agree to these simple terms.
                </p>
                <div className="flex flex-col gap-3 text-xs text-slate-400 leading-relaxed font-sans">
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">1. Your projects</h2>
                    <p>Everything you create belongs to you. When signed in with Google, your files are saved directly in your own Google Drive.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">2. Fair use</h2>
                    <p>Use the simulator for learning, prototyping, and engineering work. Please don’t abuse the compile/simulation servers or upload harmful content.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">3. Availability</h2>
                    <p>The service is provided “as is” without warranties. Features may evolve or go offline briefly for maintenance.</p>
                  </div>
                  <div>
                    <h2 className="text-slate-200 font-semibold mb-1">4. Contact</h2>
                    <p>
                      Questions? Email <a href="mailto:ssvisionlab@gmail.com" className="text-sky-400 hover:underline">ssvisionlab@gmail.com</a>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : activeView === 'about' ? (
            <div className="max-w-3xl mx-auto w-full flex flex-col gap-6 py-6 px-6 md:px-12 relative z-10 select-text">
              <div className="w-full bg-[#0a101d]/90 border border-[#1d2942] p-5 sm:p-8 rounded-xl flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">About SS Vision Lab</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  SS Vision Lab is a browser-based hardware and virtual FPGA workbench for learning embedded systems, designing schematics, simulating digital logic, and saving your own projects safely to Google Drive.
                </p>
              </div>
            </div>
          ) : activeView === 'contact' ? (
            <div className="max-w-3xl mx-auto w-full flex flex-col gap-6 py-6 px-6 md:px-12 relative z-10 select-text">
              <div className="w-full bg-[#0a101d]/90 border border-[#1d2942] p-5 sm:p-8 rounded-xl flex flex-col gap-4">
                <h1 className="text-xl font-bold text-white">Contact Us</h1>
                <div className="h-[1px] bg-slate-800"></div>
                <p className="text-xs text-slate-400 leading-relaxed font-sans">
                  Have a question, bug report, or feedback? We’d love to hear from you:
                </p>
                <ul className="text-xs text-slate-400 pl-5 list-disc space-y-1 font-sans">
                  <li>
                    <strong>Email Support:</strong>{' '}
                    <a href="mailto:ssvisionlab@gmail.com" className="text-sky-400 hover:underline">ssvisionlab@gmail.com</a>
                  </li>
                </ul>
              </div>
            </div>
          ) : activeView === 'entry' ? (
            <EntryScreen
              isAuthenticated={isAuthenticated}
              onRequestSignIn={() => openSignInForTarget(null)}
              onSelectProject={(projectId) => {
                enterConsolePlayground(projectId);
              }}
              lastSession={
                lastSessionProjectId
                  ? {
                      projectId: lastSessionProjectId,
                      label: getTargetDisplayLabel(lastSessionProjectId),
                    }
                  : null
              }
              onResumeLastSession={
                lastSessionProjectId
                  ? () => enterConsolePlayground(lastSessionProjectId)
                  : undefined
              }
            />
          ) : (
            /* ------------------ IDE SHELL MOUNT POINT (Phase 3) ------------------ */
            <WorkspaceErrorBoundary onReset={() => applyRouteState({ view: 'entry', guideId: null })}>
              <Simulator
                exitGuardRef={exitGuardRef}
                onRequestExitToHub={() => applyRouteState({ view: 'entry', guideId: null })}
              />
            </WorkspaceErrorBoundary>
          )}

          {/* Minimal footer with compliance links */}
          {activeView !== 'playground' && activeView !== 'lab' && (
            <footer className="mt-auto pt-6 pb-16 sm:pb-2 lg:pr-36 flex flex-col gap-3 border-t border-[#1b2438] w-full text-[10px] text-slate-500 relative z-10 select-none font-sans">
              <div className="flex justify-center gap-6 flex-wrap font-bold">
                <a href="/about" onClick={(e) => { e.preventDefault(); navigateInfoView('about', '/about'); }} className="text-slate-500 hover:text-slate-300 no-underline transition-all">About Us</a>
                <a href="/contact" onClick={(e) => { e.preventDefault(); navigateInfoView('contact', '/contact'); }} className="text-slate-500 hover:text-slate-300 no-underline transition-all">Contact Us</a>
                <a href="/privacy.html" onClick={(e) => { e.preventDefault(); navigateInfoView('privacy', '/privacy'); }} className="text-slate-500 hover:text-slate-300 no-underline transition-all">Privacy Policy</a>
                <a href="/terms.html" onClick={(e) => { e.preventDefault(); navigateInfoView('terms', '/terms'); }} className="text-slate-500 hover:text-slate-300 no-underline transition-all">Terms of Service</a>
              </div>
              <div className="flex justify-between items-center flex-wrap gap-2 text-slate-500">
                <span>© {new Date().getFullYear()} SS Vision Lab. All documentation compliant with STMicroelectronics specifications.</span>
                <span>Created with <Heart size={8} className="text-rose-500 inline fill-rose-500" /> for bare-metal firmware enthusiasts.</span>
              </div>
            </footer>
          )}
        </main>
      </div>
      <SignInDialog
        isOpen={showSignInDialog}
        isBusy={isAuthBusy}
        errorMessage={authError}
        promptMessage={signInPrompt}
        onClose={() => {
          if (!isAuthBusy) {
            setShowSignInDialog(false);
            pendingProjectIdRef.current = null;
          }
        }}
        onContinueWithGoogle={() => void handleEntryGoogleSignIn()}
        onContinueAnonymously={() => void handleEntryAnonymousSignIn()}
      />
      <SignOutVaultDialog
        isOpen={showSignOutVaultDialog}
        isBusy={isAuthBusy}
        userLabel={authUser?.email || authUser?.displayName || null}
        onCancel={() => {
          if (!isAuthBusy) setShowSignOutVaultDialog(false);
        }}
        onSignOutKeepLocal={() => void handleConfirmVaultSignOut(false)}
        onSignOutClearLocal={() => void handleConfirmVaultSignOut(true)}
      />
      {activeView !== 'playground' && activeView !== 'lab' && (
        <FloatingFeedbackWidget
          userEmail={authUser?.email}
          activePage={activeView}
        />
      )}
    </div>
    </WorkspaceProvider>
  );
}
