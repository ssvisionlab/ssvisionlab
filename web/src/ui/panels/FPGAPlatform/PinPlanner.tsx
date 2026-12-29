import React, { useEffect, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ConstraintParser, ParsedConstraint } from '../../../core/tal/constraintParser';
import { RTLParser } from '../../../core/tal/rtlParser';
import {
  AlertTriangle,
  CheckCircle,
  Download,
  FileSpreadsheet,
  Search,
  RotateCcw
} from 'lucide-react';

interface BGAPin {
  name: string;
  row: string;
  col: number;
  bank: number;
  voltage: number;
}

export const PinPlanner: React.FC = () => {
  const { project, setProject } = useFPGAContext();

  const [searchQuery, setSearchQuery] = useState('');
  const [localConstraints, setLocalConstraints] = useState<ParsedConstraint[]>([]);

  const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T'];
  const COLS = Array.from({ length: 16 }, (_, i) => i + 1);

  const bgaPins = useMemo(() => {
    const pins: BGAPin[] = [];
    ROWS.forEach((r, rIdx) => {
      COLS.forEach((c, cIdx) => {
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

        pins.push({ name: `${r}${c}`, row: r, col: c, bank, voltage });
      });
    });
    return pins;
  }, []);

  const assignablePorts = useMemo(() => {
    if (!project) return [];
    const topFile = Object.values(project.files).find(f => f.path.endsWith('top.v') || f.name === 'top.v');
    if (!topFile) return [];
    try {
      const parsed = RTLParser.parse(topFile.content);
      if (parsed && parsed[0]) {
        const list: { name: string; direction: string }[] = [];
        parsed[0].ports.forEach(port => {
          if (port.size > 1) {
            for (let i = 0; i < port.size; i++) {
              list.push({ name: `${port.name}[${i}]`, direction: port.direction });
            }
          } else {
            list.push({ name: port.name, direction: port.direction });
          }
        });
        return list;
      }
    } catch (e) {
      console.warn('[PinPlanner] Failed to parse top.v ports', e);
    }
    return [];
  }, [project]);

  useEffect(() => {
    if (!project) return;
    const xdcFile = Object.values(project.files).find(f => f.name.endsWith('.xdc') || f.path.endsWith('.xdc'));
    if (xdcFile) {
      setLocalConstraints(ConstraintParser.parse(xdcFile.content));
    }
  }, [project]);

  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    const pinsMap = new Map<string, string[]>();
    const bankVoltages = new Map<number, Set<string>>();

    localConstraints.forEach(c => {
      if (!c.packagePin) return;
      if (!pinsMap.has(c.packagePin)) pinsMap.set(c.packagePin, []);
      pinsMap.get(c.packagePin)!.push(c.portName);

      const bga = bgaPins.find(p => p.name === c.packagePin);
      if (bga) {
        if (!bankVoltages.has(bga.bank)) bankVoltages.set(bga.bank, new Set());
        let inferredV = '3.3';
        if (c.ioStandard.includes('18')) inferredV = '1.8';
        else if (c.ioStandard.includes('25')) inferredV = '2.5';
        else if (c.ioStandard.includes('15')) inferredV = '1.5';
        bankVoltages.get(bga.bank)!.add(inferredV);
      } else {
        errors.push(`Invalid pin ${c.packagePin} → ${c.portName}`);
      }
    });

    pinsMap.forEach((ports, pin) => {
      if (ports.length > 1) errors.push(`Pin ${pin}: ${ports.join(', ')}`);
    });

    bankVoltages.forEach((voltages, bank) => {
      if (voltages.size > 1) {
        errors.push(`Bank ${bank}: ${Array.from(voltages).map(v => `${v}V`).join(' / ')}`);
      }
    });

    return errors;
  }, [localConstraints, bgaPins]);

  const serializeConstraints = (constrs: ParsedConstraint[]) =>
    constrs.map(c => {
      let out = '';
      if (c.packagePin) out += `set_property PACKAGE_PIN ${c.packagePin} [get_ports {${c.portName}}]\n`;
      if (c.ioStandard) out += `set_property IOSTANDARD ${c.ioStandard} [get_ports {${c.portName}}]\n`;
      return out;
    }).filter(Boolean).join('\n');

  const saveConstraints = (nextList: ParsedConstraint[]) => {
    if (!project) return;
    const xdcContent = serializeConstraints(nextList);
    const xdcPath = Object.keys(project.files).find(p => p.endsWith('.xdc')) || 'constraints/top.xdc';
    const xdcFileName = xdcPath.split('/').pop() || 'top.xdc';
    const existingFile = project.files[xdcPath] || {
      path: xdcPath,
      name: xdcFileName,
      content: '',
      language: 'xdc',
      isDirty: false
    };

    setProject({
      ...project,
      files: {
        ...project.files,
        [xdcPath]: { ...existingFile, content: xdcContent, isDirty: true }
      }
    });
  };

  const handleAssignPort = (pinName: string, portName: string) => {
    if (!project) return;
    let next = localConstraints.filter(c => c.packagePin !== pinName);
    if (portName) {
      next = next.filter(c => c.portName !== portName);
      next.push({
        portName,
        packagePin: pinName,
        ioStandard: 'LVCMOS33',
        isClock: portName.toLowerCase().includes('clk')
      });
    }
    setLocalConstraints(next);
    saveConstraints(next);
  };

  const handleAssignIoStandard = (pinName: string, ioStd: string) => {
    if (!project) return;
    const next = localConstraints.map(c => (c.packagePin === pinName ? { ...c, ioStandard: ioStd } : c));
    setLocalConstraints(next);
    saveConstraints(next);
  };

  const handleClearAll = () => {
    if (!project) return;
    setLocalConstraints([]);
    saveConstraints([]);
  };

  const filteredPins = useMemo(() => {
    const list = [...bgaPins].sort((a, b) => a.row.localeCompare(b.row) || a.col - b.col);
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(p => {
      const constr = localConstraints.find(c => c.packagePin === p.name);
      return p.name.toLowerCase().includes(q) || p.bank.toString().includes(q) || (constr?.portName || '').toLowerCase().includes(q);
    });
  }, [bgaPins, localConstraints, searchQuery]);

  const stats = useMemo(() => {
    const total = bgaPins.length;
    const assigned = localConstraints.filter(c => c.packagePin).length;
    return { total, assigned, unassigned: total - assigned };
  }, [bgaPins, localConstraints]);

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
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#07090e] text-slate-300 h-full overflow-hidden select-none border border-slate-800/60 rounded-lg">
      {/* Compact Responsive Header */}
      <div className="min-h-11 bg-[#0c0f16] border-b border-slate-800 px-3 py-2 flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileSpreadsheet size={15} className="text-emerald-400 shrink-0" />
          <span className="text-xs font-bold text-white whitespace-nowrap">Pins</span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
            <strong className="text-emerald-400">{stats.assigned}</strong>/{stats.total}
          </span>
        </div>

        <div className="flex-1 min-w-[140px] max-w-[260px] h-8 sm:h-7 bg-[#080a0f] border border-slate-800 rounded-md flex items-center px-2">
          <Search size={12} className="text-slate-500 mr-1.5 shrink-0" />
          <input
            type="text"
            placeholder="Pin, bank, port..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-xs text-slate-200 w-full"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleClearAll}
            title="Reset all pins"
            aria-label="Reset all pins"
            className="h-8 sm:h-7 px-2.5 bg-transparent hover:bg-rose-950/30 border border-slate-800 hover:border-rose-900/50 rounded text-[11px] font-semibold text-slate-300 hover:text-rose-400 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw size={13} />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            onClick={exportToCSV}
            title="Export CSV"
            aria-label="Export CSV"
            className="h-8 sm:h-7 px-2.5 bg-transparent hover:bg-slate-800 border border-slate-800 rounded text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download size={13} className="text-amber-400" />
            <span className="hidden sm:inline">CSV</span>
          </button>
        </div>
      </div>

      {/* DRC Status Strip */}
      <div className="px-3 py-1.5 bg-[#0a0d14] border-b border-slate-800/80 shrink-0 flex flex-col gap-1">
        {validationErrors.map((err, i) => (
          <div key={i} className="flex gap-1.5 items-center text-[11px] text-rose-400 font-mono">
            <AlertTriangle size={12} className="shrink-0 text-rose-500" />
            <span className="truncate">{err}</span>
          </div>
        ))}
        {validationErrors.length === 0 && (
          <div className="flex gap-1.5 items-center text-[11px] text-emerald-400 font-mono">
            <CheckCircle size={12} className="shrink-0" />
            <span>0 conflicts</span>
          </div>
        )}
      </div>

      {/* Horizontally & Vertically Scrollable Table */}
      <div className="flex-1 overflow-auto bg-[#07090e] scrollbar-thin">
        <table className="w-full min-w-[600px] border-collapse text-left font-sans relative">
          <thead className="sticky top-0 z-10 bg-[#0c0f16]">
            <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 h-9">
              <th className="px-3">Pin</th>
              <th className="px-3">Bank</th>
              <th className="px-3">V</th>
              <th className="px-3">Dir</th>
              <th className="px-3">Signal</th>
              <th className="px-3">Standard</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50 text-[11px] font-mono text-slate-300 tabular-nums">
            {filteredPins.map((pin) => {
              const constr = localConstraints.find(c => c.packagePin === pin.name);
              const isAssigned = !!constr;

              let direction = '—';
              let dirStyle = 'text-slate-600';
              if (isAssigned) {
                const portInfo = assignablePorts.find(p => p.name === constr.portName);
                if (portInfo) {
                  direction = portInfo.direction === 'input' ? 'IN' : 'OUT';
                  dirStyle = portInfo.direction === 'input' ? 'text-indigo-400 font-bold' : 'text-emerald-400 font-bold';
                }
              }

              let bankStyle = 'text-blue-400';
              if (pin.bank === 15) bankStyle = 'text-purple-400';
              else if (pin.bank === 34) bankStyle = 'text-amber-400';
              else if (pin.bank === 35) bankStyle = 'text-emerald-400';

              return (
                <tr
                  key={pin.name}
                  className={`hover:bg-[#121826]/40 transition-colors h-10 sm:h-9 ${isAssigned ? 'bg-[#0b0f18]' : ''}`}
                >
                  <td className="px-3 font-bold text-white select-all">{pin.name}</td>
                  <td className={`px-3 font-semibold ${bankStyle}`}>B{pin.bank}</td>
                  <td className="px-3 text-slate-400">{pin.voltage.toFixed(1)}V</td>
                  <td className={`px-3 font-sans text-[10px] ${dirStyle}`}>{direction}</td>
                  <td className="px-3">
                    <select
                      value={constr?.portName || ''}
                      onChange={(e) => handleAssignPort(pin.name, e.target.value)}
                      className="w-full h-8 sm:h-7 bg-[#080a0f] border border-slate-800 rounded px-2 text-[11px] text-slate-200 outline-none focus:border-sky-500 cursor-pointer"
                    >
                      <option value="">—</option>
                      {assignablePorts.map(p => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({p.direction === 'input' ? 'IN' : 'OUT'})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3">
                    <select
                      disabled={!isAssigned}
                      value={constr?.ioStandard || 'LVCMOS33'}
                      onChange={(e) => handleAssignIoStandard(pin.name, e.target.value)}
                      className="w-full h-8 sm:h-7 bg-[#080a0f] disabled:opacity-25 border border-slate-800 rounded px-2 text-[11px] text-slate-200 outline-none focus:border-sky-500 cursor-pointer disabled:cursor-not-allowed"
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
                <td colSpan={6} className="text-center py-8 text-slate-500 text-xs">
                  No pins found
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
