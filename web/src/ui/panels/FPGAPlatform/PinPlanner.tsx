import React, { useEffect, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ConstraintParser, ParsedConstraint } from '../../../core/tal/constraintParser';
import { RTLParser } from '../../../core/tal/rtlParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { 
  AlertTriangle, 
  CheckCircle, 
  Download, 
  FileSpreadsheet, 
  Search, 
  RefreshCw, 
  Cpu, 
  Info, 
  Wand2,
  Zap,
  Save
} from 'lucide-react';

interface BGAPin {
  name: string; // e.g. "A1", "T16"
  row: string;  // e.g. "A"
  col: number;  // e.g. 1
  bank: number;
  voltage: number; // Volts e.g. 3.3
}

export const PinPlanner: React.FC = () => {
  const { project, setProject, handlePlaceAndRoute, activeJob, handleSave } = useFPGAContext();
  
  // Search and local states
  const [searchQuery, setSearchQuery] = useState('');
  const [localConstraints, setLocalConstraints] = useState<ParsedConstraint[]>([]);

  // Add global Ctrl+S key listener for saving the project constraints
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleSave]);

  const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W'];
  const COLS = Array.from({ length: 19 }, (_, i) => i + 1);

  // 1. Generate BGA-256 package pins mapping
  const bgaPins = useMemo(() => {
    const pins: BGAPin[] = [];
    ROWS.forEach((r, rIdx) => {
      COLS.forEach((c, cIdx) => {
        // Assign banks based on quadrants/sectors
        let bank = 14;
        let voltage = 3.3;
        
        if (rIdx < 4 && cIdx < 8) {
          bank = 14;
          voltage = 3.3;
        } else if (rIdx < 4 && cIdx >= 8) {
          bank = 15;
          voltage = 2.5;
        } else if (rIdx >= 4 && rIdx < 8) {
          bank = 34;
          voltage = 3.3;
        } else {
          bank = 35;
          voltage = 1.8;
        }

        pins.push({
          name: `${r}${c}`,
          row: r,
          col: c,
          bank,
          voltage
        });
      });
    });
    return pins;
  }, []);

  // 2. Parse active ports from top verilog file via AuthoritativeProjectManager
  const assignablePorts = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    if (!model || !model.modules) return [];
    
    // Find the module corresponding to the top module, or fallback to the first module
    const topModuleName = project?.topModule || model.topModule;
    const topModule = model.modules.find(m => m.name === topModuleName) || model.modules[0];
    if (!topModule) return [];
    
    const list: { name: string; direction: string }[] = [];
    topModule.ports.forEach(port => {
      const size = port.width || 1;
      if (size > 1) {
        for (let i = 0; i < size; i++) {
          list.push({
            name: `${port.name}[${i}]`,
            direction: port.direction
          });
        }
      } else {
        list.push({
          name: port.name,
          direction: port.direction
        });
      }
    });
    return list;
  }, [project]);

  // 3. Parse XDC constraints from files on load via AuthoritativeProjectManager
  useEffect(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    const xdcFile = model?.constraints[0];
    if (xdcFile) {
      const parsed = ConstraintParser.parse(xdcFile.content);
      setLocalConstraints(parsed);
    }
  }, [project?.id]);

  // 4. Live Validation Engine
  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    const pinsMap = new Map<string, string[]>(); // pin -> ports mapping
    const bankVoltages = new Map<number, Set<string>>(); // bank -> IOStandard voltages

    localConstraints.forEach(c => {
      if (!c.packagePin) return;

      // Duplicate pin check
      if (!pinsMap.has(c.packagePin)) {
        pinsMap.set(c.packagePin, []);
      }
      pinsMap.get(c.packagePin)!.push(c.portName);

      // Bank voltage conflict check
      const bga = bgaPins.find(p => p.name === c.packagePin);
      if (bga) {
        if (!bankVoltages.has(bga.bank)) {
          bankVoltages.set(bga.bank, new Set());
        }
        
        let inferredV = '3.3';
        if (c.ioStandard.includes('18')) inferredV = '1.8';
        else if (c.ioStandard.includes('25')) inferredV = '2.5';
        else if (c.ioStandard.includes('15')) inferredV = '1.5';
        
        bankVoltages.get(bga.bank)!.add(inferredV);
      } else {
        errors.push(`Invalid package pin ${c.packagePin} assigned to ${c.portName}`);
      }
    });

    // Check duplicate pins
    pinsMap.forEach((ports, pin) => {
      if (ports.length > 1) {
        errors.push(`Duplicate pin assignment: Pin ${pin} is assigned to multiple ports [${ports.join(', ')}]`);
      }
    });

    // Check Bank Voltage conflicts
    bankVoltages.forEach((voltages, bank) => {
      if (voltages.size > 1) {
        errors.push(`Voltage conflict in Bank ${bank}: conflicting IO Standard voltages [${Array.from(voltages).map(v => v + 'V').join(', ')}] are mapped together.`);
      }
    });

    return errors;
  }, [localConstraints, bgaPins]);

  // Constraint serializer
  const serializeConstraints = (constrs: ParsedConstraint[]) => {
    return constrs.map(c => {
      let out = '';
      if (c.packagePin) {
        out += `set_property PACKAGE_PIN ${c.packagePin} [get_ports {${c.portName}}]\n`;
      }
      if (c.ioStandard) {
        out += `set_property IOSTANDARD ${c.ioStandard} [get_ports {${c.portName}}]\n`;
      }
      return out;
    }).filter(Boolean).join('\n');
  };

  // Dropdown Assignment updates
  const handleAssignPort = (pinName: string, portName: string) => {
    if (!project) return;
    
    let next = [...localConstraints];
    
    // Remove previous mapping for this pin
    next = next.filter(c => c.packagePin !== pinName);
    
    if (portName) {
      // Remove previous mapping of this port on ANY other pin (prevent duplicate port conflict!)
      next = next.filter(c => c.portName !== portName);
      
      const isClock = portName.toLowerCase().includes('clk');
      next.push({
        portName,
        packagePin: pinName,
        ioStandard: 'LVCMOS33',
        isClock
      });
    }

    setLocalConstraints(next);
    saveConstraints(next);
  };

  const handleAssignIoStandard = (pinName: string, ioStd: string) => {
    if (!project) return;
    
    const next = localConstraints.map(c => {
      if (c.packagePin === pinName) {
        return { ...c, ioStandard: ioStd };
      }
      return c;
    });

    setLocalConstraints(next);
    saveConstraints(next);
  };

  const handleClearAll = () => {
    if (!project) return;
    setLocalConstraints([]);
    saveConstraints([]);
  };

  const handleAutoAssignBasys3 = () => {
    if (!project) return;
    
    // Standard Basys 3 physical pin mappings
    const standardBasys3Pins: Record<string, string> = {
      // Switches
      'sw[0]': 'V17', 'sw[1]': 'V16', 'sw[2]': 'W16', 'sw[3]': 'W17',
      'sw[4]': 'W15', 'sw[5]': 'V15', 'sw[6]': 'W14', 'sw[7]': 'W13',
      'sw[8]': 'V2',   'sw[9]': 'T3',  'sw[10]': 'T2', 'sw[11]': 'R3',
      'sw[12]': 'W2',  'sw[13]': 'U1', 'sw[14]': 'T1', 'sw[15]': 'R2',
      // LEDs
      'led[0]': 'U16', 'led[1]': 'E19', 'led[2]': 'U19', 'led[3]': 'V19',
      'led[4]': 'W18', 'led[5]': 'U15', 'led[6]': 'U14', 'led[7]': 'V14',
      'led[8]': 'V13', 'led[9]': 'V3',  'led[10]': 'W3', 'led[11]': 'U3',
      'led[12]': 'P3', 'led[13]': 'N3', 'led[14]': 'P1', 'led[15]': 'L1',
      // Clock & Buttons
      'clk': 'W5',
      'btnc': 'U18', 'btnu': 'T18', 'btnl': 'W19', 'btnr': 'T17', 'btnd': 'U17'
    };

    const next: ParsedConstraint[] = [];
    assignablePorts.forEach(port => {
      const portLower = port.name.toLowerCase();
      
      // 1. Try exact match first
      let standardPin = standardBasys3Pins[portLower] || standardBasys3Pins[port.name];
      
      // 2. Fuzzy match fallback
      if (!standardPin) {
        if (portLower === 'clk' || portLower === 'clock' || portLower.includes('clk')) {
          standardPin = 'W5';
        } else if (portLower.startsWith('led') || portLower.includes('led')) {
          const match = portLower.match(/\d+/);
          const index = match ? parseInt(match[0], 10) : 0;
          standardPin = standardBasys3Pins[`led[${index}]`] || 'U16';
        } else if (portLower.startsWith('sw') || portLower.includes('switch') || portLower.startsWith('btn') || portLower.includes('button')) {
          if (portLower.startsWith('sw') || portLower.includes('switch')) {
            const match = portLower.match(/\d+/);
            const index = match ? parseInt(match[0], 10) : 0;
            standardPin = standardBasys3Pins[`sw[${index}]`] || 'V17';
          } else {
            // Button mapping
            if (portLower.includes('c') || portLower.includes('center')) standardPin = 'U18';
            else if (portLower.includes('u') || portLower.includes('up')) standardPin = 'T18';
            else if (portLower.includes('l') || portLower.includes('left')) standardPin = 'W19';
            else if (portLower.includes('r') || portLower.includes('right')) standardPin = 'T17';
            else if (portLower.includes('d') || portLower.includes('down')) standardPin = 'U17';
            else standardPin = 'U18'; // default center button
          }
        } else if (portLower.startsWith('an')) {
          const match = portLower.match(/\d+/);
          const index = match ? parseInt(match[0], 10) : 0;
          const anodes = ['U2', 'U4', 'V4', 'W4'];
          standardPin = anodes[index] || 'U2';
        } else if (portLower.startsWith('seg') || portLower.startsWith('ca') || portLower.startsWith('cb') || portLower.startsWith('cc')) {
          const cathodes: Record<string, string> = {
            'seg[0]': 'W7', 'seg[1]': 'W6', 'seg[2]': 'U8', 'seg[3]': 'V8',
            'seg[4]': 'U5', 'seg[5]': 'V5', 'seg[6]': 'U7', 'dp': 'V7',
            'ca': 'W7', 'cb': 'W6', 'cc': 'U8', 'cd': 'V8', 'ce': 'U5', 'cf': 'V5', 'cg': 'U7'
          };
          standardPin = cathodes[portLower] || cathodes[`seg[${portLower.match(/\d+/)?.[0] || '0'}]`];
        }
      }

      if (standardPin) {
        next.push({
          portName: port.name,
          packagePin: standardPin,
          ioStandard: 'LVCMOS33',
          isClock: portLower.includes('clk') || portLower.includes('clock')
        });
      }
    });

    setLocalConstraints(next);
    saveConstraints(next);
  };

  const saveConstraints = async (nextList: ParsedConstraint[]) => {
    if (!project) return;
    const xdcContent = serializeConstraints(nextList);
    const model = ProjectManager.getInstance().getProjectModel();
    const xdcPath = model?.constraints[0]?.path || Object.keys(project.files).find(p => p.endsWith('.xdc')) || 'constraints/top.xdc';
    const xdcFileName = xdcPath.split('/').pop() || 'top.xdc';

    const existingFile = project.files[xdcPath] || {
      path: xdcPath,
      name: xdcFileName,
      content: '',
      language: 'xdc',
      isDirty: false
    };

    const updatedProject = {
      ...project,
      files: {
        ...project.files,
        [xdcPath]: {
          ...existingFile,
          content: xdcContent,
          isDirty: true
        }
      }
    };

    setProject(updatedProject);

    try {
      const kernel = EngineeringKernel.getInstance();
      await kernel.projectService.saveProject({ project: updatedProject });
      setProject(prev => {
        if (!prev) return null;
        return {
          ...prev,
          files: {
            ...prev.files,
            [xdcPath]: { ...prev.files[xdcPath], isDirty: false }
          }
        };
      });
    } catch (e) {
      console.error('[PinPlanner] Auto-save constraints failed:', e);
    }
  };

  // Filter package pins sequence
  const filteredPins = useMemo(() => {
    let list = bgaPins;
    
    // Excel sequences (A1, A2... B1, B2...)
    list = [...list].sort((a, b) => {
      const rowDiff = a.row.localeCompare(b.row);
      if (rowDiff !== 0) return rowDiff;
      return a.col - b.col;
    });

    if (!searchQuery.trim()) return list;
    
    const q = searchQuery.toLowerCase();
    return list.filter(p => {
      const constr = localConstraints.find(c => c.packagePin === p.name);
      const mappedPort = constr ? constr.portName : '';
      return p.name.toLowerCase().includes(q) || 
             p.bank.toString().includes(q) || 
             mappedPort.toLowerCase().includes(q);
    });
  }, [bgaPins, localConstraints, searchQuery]);

  // Statistics
  const stats = useMemo(() => {
    const total = bgaPins.length;
    const assigned = localConstraints.filter(c => c.packagePin).length;
    return {
      total,
      assigned,
      unassigned: total - assigned
    };
  }, [bgaPins, localConstraints]);

  // Export CSV
  const exportToCSV = () => {
    let csv = 'Pin,Port,IO Standard,Bank,Voltage\n';
    bgaPins.forEach(p => {
      const constr = localConstraints.find(c => c.packagePin === p.name);
      csv += `${p.name},${constr?.portName || 'Unassigned'},${constr?.ioStandard || 'N/A'},Bank ${p.bank},${p.voltage}V\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project?.name || 'project'}_pins.csv`;
    link.click();
  };

  return (
    <div className="flex-1 flex flex-col bg-[#07090e] text-slate-350 h-full overflow-hidden select-none border border-slate-800/40 rounded-lg">
      
      {/* 1. TOP RIBBON: SEARCH, SUMMARY STATS & CLEAR */}
      <div className="h-[48px] bg-[#0c0f16] border-b border-slate-850 px-4 flex items-center justify-between shrink-0 select-none">
        
        {/* Left: Table title & Icon */}
        <div className="flex items-center gap-2">
          <FileSpreadsheet size={14} className="text-emerald-500" />
          <span className="text-[11.5px] font-bold text-white font-sans uppercase tracking-wider hidden sm:inline">Pin Planner</span>
        </div>

        {/* Middle: Search Box */}
        <div className="w-[160px] h-[26px] bg-[#080a0f] border border-slate-800 rounded-md flex items-center px-2">
          <Search size={11} className="text-slate-650 mr-1.5" />
          <input 
            type="text"
            placeholder="Search pin..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full font-sans"
          />
        </div>

        {/* Right: Action Icon Buttons */}
        <div className="flex items-center gap-2">
          


          {/* Action Icon Buttons */}
          <button 
            onClick={handleSave}
            className="h-7 w-7 bg-[#111622]/50 hover:bg-[#1a2335] border border-slate-800 hover:border-sky-500 rounded-md flex items-center justify-center text-slate-350 hover:text-sky-400 cursor-pointer transition-colors"
            title="Save Project Constraints (Ctrl+S)"
          >
            <Save size={11} />
          </button>

          <button 
            onClick={handleAutoAssignBasys3}
            className="h-7 w-7 bg-gradient-to-r from-indigo-950 to-purple-950 hover:from-indigo-900 hover:to-purple-900 border border-indigo-700/60 hover:border-indigo-500 rounded-md flex items-center justify-center text-white cursor-pointer transition-all shadow-[0_0_8px_rgba(99,102,241,0.2)]"
            title="Auto-Assign Pins: Map Verilog ports to Basys 3 board pins"
          >
            <Wand2 size={12} className="text-indigo-400" />
          </button>

          <button 
            onClick={handleClearAll}
            className="h-7 w-7 bg-[#111622]/50 hover:bg-[#1a2335] border border-slate-800 hover:border-rose-900/40 rounded-md flex items-center justify-center text-slate-450 hover:text-rose-400 cursor-pointer transition-colors"
            title="Reset All Pin Assignments"
          >
            <RefreshCw size={11} />
          </button>
          
          <button 
            onClick={exportToCSV}
            className="h-7 w-7 bg-[#111622]/50 hover:bg-[#1a2335] border border-slate-800 rounded-md flex items-center justify-center text-slate-350 hover:text-white cursor-pointer transition-colors"
            title="Export Pin Planner to CSV"
          >
            <Download size={11} className="text-amber-500" />
          </button>
        </div>

      </div>



      {/* 3. EXCEL SPREADSHEET SCROLLABLE GRID */}
      <div className="flex-1 overflow-auto bg-[#07090e] scrollbar-thin">
        <table className="w-full border-collapse text-left font-sans select-none relative">
          
          {/* Sticky header */}
          <thead className="sticky top-0 z-20 bg-[#0c0f16] shadow-sm select-none">
            <tr className="border-b border-slate-800 text-[10px] font-extrabold uppercase tracking-widest text-slate-500 h-9">
              <th className="px-4 border-r border-slate-850">Package Pin</th>
              <th className="px-4 border-r border-slate-850">Bank</th>
              <th className="px-4 border-r border-slate-850">Vcco Domain</th>
              <th className="px-4 border-r border-slate-850">Direction</th>
              <th className="px-4 border-r border-slate-850">Assigned Signal</th>
              <th className="px-4">I/O Standard</th>
            </tr>
          </thead>
          
          {/* Table content rows */}
          <tbody className="divide-y divide-slate-850/50 text-[10.5px] font-mono text-slate-350">
            {filteredPins.map((pin) => {
              const constr = localConstraints.find(c => c.packagePin === pin.name);
              const isAssigned = !!constr;

              // Resolve direction dynamically based on assigned port info
              let direction = 'Unassigned';
              let dirStyle = 'text-slate-600';
              if (isAssigned) {
                const portInfo = assignablePorts.find(p => p.name === constr.portName);
                if (portInfo) {
                  direction = portInfo.direction === 'input' ? 'Input' : 'Output';
                  dirStyle = portInfo.direction === 'input' ? 'text-indigo-400 font-bold' : 'text-emerald-500 font-bold';
                }
              }

              // Color-coded banks
              let bankTagStyle = 'bg-blue-950/45 text-blue-400 border border-blue-900/30';
              if (pin.bank === 15) bankTagStyle = 'bg-purple-950/45 text-purple-400 border border-purple-900/30';
              else if (pin.bank === 34) bankTagStyle = 'bg-yellow-950/20 text-yellow-500 border border-yellow-900/20';
              else if (pin.bank === 35) bankTagStyle = 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/30';

              return (
                <tr 
                  key={pin.name} 
                  className={`hover:bg-[#121826]/30 transition-colors h-[32px] ${
                    isAssigned ? 'bg-[#0b0d15]/40' : ''
                  }`}
                >
                  {/* Pin name */}
                  <td className="px-4 border-r border-slate-900 font-bold text-white select-all">
                    {pin.name}
                  </td>
                  
                  {/* Bank tag */}
                  <td className="px-4 border-r border-slate-900">
                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-sans font-bold uppercase ${bankTagStyle}`}>
                      Bank {pin.bank}
                    </span>
                  </td>

                  {/* Vcco Domain */}
                  <td className="px-4 border-r border-slate-900 text-slate-450">
                    {pin.voltage.toFixed(1)} V
                  </td>

                  {/* Direction */}
                  <td className={`px-4 border-r border-slate-900 font-sans text-[10px] ${dirStyle}`}>
                    {direction}
                  </td>

                  {/* Assigned Signal dropdown selection */}
                  <td className="px-3 border-r border-slate-900">
                    <select
                      value={constr?.portName || ''}
                      onChange={(e) => handleAssignPort(pin.name, e.target.value)}
                      className="w-full bg-[#080a0f] border border-slate-800 rounded px-2 py-0.5 text-[10px] text-slate-200 outline-none focus:border-sky-500 cursor-pointer font-semibold"
                    >
                      <option value="" className="text-slate-600">-- Unassigned --</option>
                      {assignablePorts.map(p => {
                        // Check if this port is already assigned to a DIFFERENT physical pin
                        const isAssignedElsewhere = localConstraints.some(
                          c => c.portName === p.name && c.packagePin && c.packagePin !== pin.name
                        );
                        if (isAssignedElsewhere) return null;
                        return (
                          <option key={p.name} value={p.name} className="text-slate-300 font-mono">
                            {p.name} ({p.direction === 'input' ? 'IN' : 'OUT'})
                          </option>
                        );
                      })}
                    </select>
                  </td>

                  {/* I/O Standard dropdown */}
                  <td className="px-3">
                    <select
                      disabled={!isAssigned}
                      value={constr?.ioStandard || 'LVCMOS33'}
                      onChange={(e) => handleAssignIoStandard(pin.name, e.target.value)}
                      className="w-full bg-[#080a0f] disabled:opacity-20 border border-slate-800 rounded px-2 py-0.5 text-[10px] text-slate-200 outline-none focus:border-sky-500 cursor-pointer disabled:cursor-not-allowed font-semibold"
                    >
                      <option value="LVCMOS33">LVCMOS33</option>
                      <option value="LVCMOS25">LVCMOS25</option>
                      <option value="LVCMOS18">LVCMOS18</option>
                      <option value="LVCMOS15">LVCMOS15</option>
                    </select>
                  </td>

                </tr>
              );
            })}
            
            {filteredPins.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center py-8 text-slate-500 italic text-[10px]">
                  No matching package pins found.
                </td>
              </tr>
            )}
          </tbody>

        </table>
      </div>

    </div>
  );
};
export default PinPlanner;
