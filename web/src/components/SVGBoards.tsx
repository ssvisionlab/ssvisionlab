interface BoardProps {
  name: string;
}

export function Esp32BoardSVG({ name }: BoardProps) {
  return (
    <svg width="130" height="170" viewBox="0 0 130 170" className="w-full h-full block">
      {/* PCB Board */}
      <rect x="5" y="5" width="120" height="160" rx="6" fill="#0f172a" stroke="#334155" strokeWidth="2" />
      
      {/* Outer Gold Pin Headers */}
      {/* Left Pin Header Strip */}
      <rect x="10" y="15" width="8" height="140" fill="#1e293b" rx="1" />
      {/* Right Pin Header Strip */}
      <rect x="112" y="15" width="8" height="140" fill="#1e293b" rx="1" />
      
      {/* Individual Pin Holes (Gold) */}
      {/* Left Side (19 pins) */}
      {Array.from({ length: 19 }).map((_, i) => (
        <rect key={`l-${i}`} x="12" y={18 + i * 7.2} width="4" height="4" rx="0.5" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      ))}
      {/* Right Side (19 pins) */}
      {Array.from({ length: 19 }).map((_, i) => (
        <rect key={`r-${i}`} x="114" y={18 + i * 7.2} width="4" height="4" rx="0.5" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      ))}
      
      {/* Micro USB Port */}
      <rect x="50" y="2" width="30" height="12" rx="2" fill="#475569" stroke="#334155" />
      <rect x="54" y="2" width="22" height="6" fill="#1e293b" />
      
      {/* Buttons: EN and BOOT */}
      <rect x="22" y="15" width="12" height="12" rx="1" fill="#334155" stroke="#475569" />
      <circle cx="28" cy="21" r="3" fill="#ef4444" />
      <text x="28" y="32" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle" fontWeight="bold">EN</text>

      <rect x="96" y="15" width="12" height="12" rx="1" fill="#334155" stroke="#475569" />
      <circle cx="102" cy="21" r="3" fill="#475569" />
      <text x="102" y="32" fontSize="5.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle" fontWeight="bold">BOOT</text>

      {/* ESP32-WROOM-32 Module Shield */}
      <rect x="35" y="45" width="60" height="70" rx="3" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="1" />
      {/* On-board Antenna (black block at the top of module) */}
      <rect x="35" y="45" width="60" height="15" fill="#1e293b" rx="1" />
      
      {/* Shield Markings */}
      <text x="65" y="75" fontSize="6.5" fontFamily="sans-serif" fill="#1e293b" fontWeight="bold" textAnchor="middle">ESP32-WROOM-32</text>
      <text x="65" y="85" fontSize="4.5" fontFamily="sans-serif" fill="#475569" textAnchor="middle">FCC ID: 2AC7Z-ESP32</text>
      <text x="65" y="93" fontSize="4.5" fontFamily="sans-serif" fill="#475569" textAnchor="middle">KCC-CRM-espressif</text>
      
      {/* Voltage Regulator & Passive elements on board */}
      <rect x="58" y="125" width="14" height="14" rx="1" fill="#334155" />
      <rect x="61" y="139" width="2" height="5" fill="#cbd5e1" />
      <rect x="67" y="139" width="2" height="5" fill="#cbd5e1" />
      
      {/* On-board Blue LED */}
      <rect x="42" y="128" width="6" height="4" fill="#3b82f6" stroke="#2563eb" strokeWidth="0.5" />

      {/* Board Logo text */}
      <text x="65" y="155" fontSize="6.5" fontFamily="sans-serif" fill="#64748b" fontWeight="bold" textAnchor="middle">{name || "ESP32 DEVKIT V1"}</text>
    </svg>
  );
}

export function Basys3BoardSVG({ name }: BoardProps) {
  return (
    <svg width="220" height="180" viewBox="0 0 220 180" className="w-full h-full block">
      {/* PCB Board (Teal / Dark Green FPGA color) */}
      <rect x="5" y="5" width="210" height="170" rx="8" fill="#0d2e27" stroke="#115e59" strokeWidth="2" />
      
      {/* PMOD Sockets (Black connectors at board edges) */}
      {/* Top Left PMOD */}
      <rect x="15" y="2" width="40" height="10" rx="1" fill="#1e293b" stroke="#0f172a" />
      {/* Top Right PMOD */}
      <rect x="165" y="2" width="40" height="10" rx="1" fill="#1e293b" stroke="#0f172a" />
      
      {/* USB PROG Port */}
      <rect x="2" y="50" width="10" height="16" rx="1.5" fill="#475569" stroke="#334155" />
      <rect x="2" y="54" width="6" height="8" fill="#0f172a" />
      
      {/* Artix-7 FPGA Main BGA Chip (Center) */}
      <rect x="85" y="55" width="50" height="50" rx="2" fill="#1e293b" stroke="#334155" strokeWidth="1" />
      <rect x="90" y="60" width="40" height="40" fill="#0f172a" />
      <text x="110" y="80" fontSize="6" fontFamily="sans-serif" fill="#f8fafc" fontWeight="bold" textAnchor="middle">XILINX</text>
      <text x="110" y="88" fontSize="4.5" fontFamily="sans-serif" fill="#94a3b8" textAnchor="middle">Artix-7</text>
      
      {/* 4-Digit 7-Segment Display (Upper Center) */}
      <rect x="75" y="15" width="70" height="28" rx="2" fill="#090d16" stroke="#1e293b" strokeWidth="1.5" />
      {/* Segment digits (active-low red LED outlines) */}
      {Array.from({ length: 4 }).map((_, i) => (
        <g key={`digit-${i}`} transform={`translate(${80 + i * 16}, 20)`} opacity="0.4">
          <rect x="2" y="2" width="8" height="1.8" fill="#ef4444" rx="0.5" />
          <rect x="1" y="3.5" width="1.8" height="5" fill="#ef4444" rx="0.5" />
          <rect x="9" y="3.5" width="1.8" height="5" fill="#ef4444" rx="0.5" />
          <rect x="2" y="8" width="8" height="1.8" fill="#ef4444" rx="0.5" />
          <rect x="1" y="9.5" width="1.8" height="5" fill="#ef4444" rx="0.5" />
          <rect x="9" y="9.5" width="1.8" height="5" fill="#ef4444" rx="0.5" />
          <rect x="2" y="14" width="8" height="1.8" fill="#ef4444" rx="0.5" />
        </g>
      ))}
      
      {/* 5-Button Cross (Right Side) */}
      <g transform="translate(165, 60)">
        {/* BTNC (Center) */}
        <rect x="15" y="15" width="10" height="10" rx="1.5" fill="#334155" stroke="#475569" />
        <circle cx="20" cy="20" r="3" fill="#cbd5e1" />
        {/* BTNU (Up) */}
        <rect x="15" y="0" width="10" height="10" rx="1.5" fill="#334155" stroke="#475569" />
        <circle cx="20" cy="5" r="3" fill="#cbd5e1" />
        {/* BTNL (Left) */}
        <rect x="0" y="15" width="10" height="10" rx="1.5" fill="#334155" stroke="#475569" />
        <circle cx="5" cy="20" r="3" fill="#cbd5e1" />
        {/* BTNR (Right) */}
        <rect x="30" y="15" width="10" height="10" rx="1.5" fill="#334155" stroke="#475569" />
        <circle cx="35" cy="20" r="3" fill="#cbd5e1" />
        {/* BTND (Down) */}
        <rect x="15" y="30" width="10" height="10" rx="1.5" fill="#334155" stroke="#475569" />
        <circle cx="20" cy="35" r="3" fill="#cbd5e1" />
      </g>
      
      {/* 16 On-board green LEDs */}
      {Array.from({ length: 16 }).map((_, i) => (
        <circle key={`led-${i}`} cx={16 + i * 12.2} cy="132" r="2.5" fill="#15803d" stroke="#166534" strokeWidth="0.5" />
      ))}
      
      {/* 16 Slide Switches at the bottom */}
      {Array.from({ length: 16 }).map((_, i) => (
        <g key={`sw-${i}`} transform={`translate(${12 + i * 12.2}, 142)`}>
          <rect x="0" y="0" width="8" height="16" rx="1" fill="#1e293b" stroke="#334155" strokeWidth="0.5" />
          <rect x="1.5" y="2" width="5" height="5" rx="0.5" fill="#475569" />
        </g>
      ))}

      {/* Board Name */}
      <text x="110" y="120" fontSize="7" fontFamily="sans-serif" fill="#115e59" fontWeight="bold" textAnchor="middle">{name || "BASYS 3 FPGA"}</text>
    </svg>
  );
}

export function NucleoBoardSVG({ name }: BoardProps) {
  return (
    <svg width="150" height="180" viewBox="0 0 150 180" className="w-full h-full block">
      {/* PCB Board (Nucleo boards are typically white/light grey) */}
      <rect x="5" y="5" width="140" height="170" rx="8" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
      
      {/* Morpho Headers (outer rows of male pins, black background) */}
      <rect x="10" y="20" width="8" height="135" rx="1" fill="#1e293b" />
      <rect x="132" y="20" width="8" height="135" rx="1" fill="#1e293b" />
      
      {/* Arduino Headers (inner rows of female sockets, black background) */}
      <rect x="22" y="35" width="6" height="45" rx="1" fill="#0f172a" />
      <rect x="22" y="85" width="6" height="55" rx="1" fill="#0f172a" />
      <rect x="122" y="35" width="6" height="55" rx="1" fill="#0f172a" />
      <rect x="122" y="95" width="6" height="45" rx="1" fill="#0f172a" />
      
      {/* Main Microcontroller (STM32 LQFP-64 in center) */}
      <rect x="55" y="65" width="40" height="40" rx="1.5" fill="#475569" stroke="#1e293b" />
      <rect x="60" y="70" width="30" height="30" fill="#1e293b" />
      <circle cx="64" cy="74" r="1.5" fill="#cbd5e1" />
      <text x="75" y="87" fontSize="5" fontFamily="sans-serif" fill="#f8fafc" fontWeight="bold" textAnchor="middle">STM32</text>
      
      {/* Buttons: RESET (Black) and USER (Blue) at the top */}
      {/* User button (Blue) */}
      <rect x="35" y="10" width="14" height="14" rx="2" fill="#334155" stroke="#475569" />
      <circle cx="42" cy="17" r="4.5" fill="#3b82f6" />
      <text x="42" y="27" fontSize="5" fontFamily="monospace" fill="#64748b" textAnchor="middle" fontWeight="bold">USER</text>

      {/* Reset button (Black) */}
      <rect x="101" y="10" width="14" height="14" rx="2" fill="#334155" stroke="#475569" />
      <circle cx="108" cy="17" r="4.5" fill="#1e293b" />
      <text x="108" y="27" fontSize="5" fontFamily="monospace" fill="#64748b" textAnchor="middle" fontWeight="bold">RESET</text>
      
      {/* ST-LINK debugger section at the top (separated by a cut line) */}
      <line x1="5" y1="35" x2="145" y2="35" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3,3" />
      <text x="75" y="25" fontSize="6.5" fontFamily="sans-serif" fill="#64748b" fontWeight="bold" textAnchor="middle">{name || "NUCLEO-F401RE"}</text>
    </svg>
  );
}
