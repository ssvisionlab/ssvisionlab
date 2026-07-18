import React, { useEffect, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ConstraintParser, ParsedConstraint } from '../../../core/tal/constraintParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { Grid, ChevronDown, ChevronRight } from 'lucide-react';

export const PinExplorer: React.FC = () => {
  const { project } = useFPGAContext();
  const [localConstraints, setLocalConstraints] = useState<ParsedConstraint[]>([]);
  const [activeTab, setActiveTab] = useState<'mappings' | 'datasheet'>('mappings');
  
  const [expandedBanks, setExpandedBanks] = useState<Record<number, boolean>>({
    14: true,
    15: false,
    34: true
  });

  const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W'];

  // Parse constraints on mount / project update
  useEffect(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    const xdcFile = model?.constraints[0];
    if (xdcFile) {
      const parsed = ConstraintParser.parse(xdcFile.content);
      setLocalConstraints(parsed);
    }
  }, [project]);

  // Compute bank stats and assigned pins per bank
  const bankData = useMemo(() => {
    const assigned14: ParsedConstraint[] = [];
    const assigned15: ParsedConstraint[] = [];
    const assigned34: ParsedConstraint[] = [];

    localConstraints.forEach(c => {
      if (!c.packagePin) return;
      const pinName = c.packagePin;
      const match = pinName.match(/^([A-W])(\d+)$/);
      if (!match) return;
      const r = match[1];
      const cNum = parseInt(match[2], 10);
      const rIdx = ROWS.indexOf(r);
      const cIdx = cNum - 1;

      let bank = 14;
      if (rIdx < 4 && cIdx < 8) {
        bank = 14;
      } else if (rIdx < 4 && cIdx >= 8) {
        bank = 15;
      } else {
        bank = 34;
      }

      if (bank === 14) {
        assigned14.push(c);
      } else if (bank === 15) {
        assigned15.push(c);
      } else {
        assigned34.push(c);
      }
    });

    // If empty (e.g. initial load before any constraint saving), fallback to default Basys 3 counts
    const counts = {
      14: localConstraints.length === 0 ? 12 : assigned14.length,
      15: localConstraints.length === 0 ? 0 : assigned15.length,
      34: localConstraints.length === 0 ? 4 : assigned34.length
    };

    return {
      counts,
      assigned: {
        14: assigned14,
        15: assigned15,
        34: assigned34
      }
    };
  }, [localConstraints]);

  const toggleBank = (bank: number) => {
    setExpandedBanks(prev => ({
      ...prev,
      [bank]: !prev[bank]
    }));
  };

  const renderBankDetails = (bankNum: number, items: ParsedConstraint[]) => {
    if (items.length === 0) {
      return (
        <div className="pl-6 pr-3 py-1 text-[9px] text-slate-500 italic">
          No pins mapped
        </div>
      );
    }

    return (
      <div className="pl-4 pr-2 py-1 space-y-1 max-h-[220px] overflow-y-auto scrollbar-thin">
        {items.map((c, idx) => (
          <div 
            key={`${c.packagePin}_${idx}`}
            className="flex items-center justify-between py-1 px-2 rounded hover:bg-[#1f242c]/40 font-mono text-[9px] text-slate-350"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-amber-400 font-bold w-6">{c.packagePin}</span>
              <span className="text-slate-200 font-semibold truncate max-w-[110px]">{c.portName}</span>
            </div>
            <span className="text-[8px] text-slate-500 bg-[#0d1117] px-1 py-0.5 rounded border border-slate-800">
              {c.ioStandard}
            </span>
          </div>
        ))}
      </div>
    );
  };

  // Categorized Basys 3 Pin datasheet references
  const datasheetCategories = [
    {
      title: 'Switches (Input)',
      pins: [
        { pin: 'V17', name: 'sw[0]' }, { pin: 'V16', name: 'sw[1]' },
        { pin: 'W16', name: 'sw[2]' }, { pin: 'W17', name: 'sw[3]' },
        { pin: 'W15', name: 'sw[4]' }, { pin: 'V15', name: 'sw[5]' },
        { pin: 'W14', name: 'sw[6]' }, { pin: 'W13', name: 'sw[7]' },
        { pin: 'V2',  name: 'sw[8]' }, { pin: 'T3',  name: 'sw[9]' },
        { pin: 'T2',  name: 'sw[10]' }, { pin: 'R3',  name: 'sw[11]' },
        { pin: 'W2',  name: 'sw[12]' }, { pin: 'U1',  name: 'sw[13]' },
        { pin: 'T1',  name: 'sw[14]' }, { pin: 'R2',  name: 'sw[15]' }
      ]
    },
    {
      title: 'LEDs (Output)',
      pins: [
        { pin: 'U16', name: 'led[0]' }, { pin: 'E19', name: 'led[1]' },
        { pin: 'U19', name: 'led[2]' }, { pin: 'V19', name: 'led[3]' },
        { pin: 'W18', name: 'led[4]' }, { pin: 'U15', name: 'led[5]' },
        { pin: 'U14', name: 'led[6]' }, { pin: 'V14', name: 'led[7]' },
        { pin: 'V13', name: 'led[8]' }, { pin: 'V3',  name: 'led[9]' },
        { pin: 'W3',  name: 'led[10]' }, { pin: 'U3',  name: 'led[11]' },
        { pin: 'P3',  name: 'led[12]' }, { pin: 'N3',  name: 'led[13]' },
        { pin: 'P1',  name: 'led[14]' }, { pin: 'L1',  name: 'led[15]' }
      ]
    },
    {
      title: 'Clock & Buttons',
      pins: [
        { pin: 'W5',  name: 'clk (Clock)' },
        { pin: 'U18', name: 'btnC (Center)' },
        { pin: 'T18', name: 'btnU (Up)' },
        { pin: 'W19', name: 'btnL (Left)' },
        { pin: 'T17', name: 'btnR (Right)' },
        { pin: 'U17', name: 'btnD (Down)' }
      ]
    },
    {
      title: '7-Segment display',
      pins: [
        { pin: 'W7', name: 'ca (Seg A)' }, { pin: 'W6', name: 'cb (Seg B)' },
        { pin: 'U8', name: 'cc (Seg C)' }, { pin: 'V8', name: 'cd (Seg D)' },
        { pin: 'U5', name: 'ce (Seg E)' }, { pin: 'V5', name: 'cf (Seg F)' },
        { pin: 'U7', name: 'cg (Seg G)' }, { pin: 'V7', name: 'dp (Decimal)' },
        { pin: 'U2', name: 'an[0] (Digit 0)' }, { pin: 'U4', name: 'an[1] (Digit 1)' },
        { pin: 'V4', name: 'an[2] (Digit 2)' }, { pin: 'W4', name: 'an[3] (Digit 3)' }
      ]
    }
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#161B22] text-slate-300 select-none">
      {/* Title / Header */}
      <div className="p-3 border-b border-[#30363D] flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Grid size={14} className="text-emerald-500" />
            <span className="text-[10px] font-black tracking-wider uppercase text-slate-200">
              Pin Explorer
            </span>
          </div>
        </div>

        {/* Tab switch */}
        <div className="flex bg-[#0d1117] p-0.5 rounded border border-slate-800">
          <button 
            onClick={() => setActiveTab('mappings')}
            className={`flex-1 py-1 rounded text-[9px] font-bold uppercase transition-all cursor-pointer ${
              activeTab === 'mappings' 
                ? 'bg-slate-800 text-white shadow-sm' 
                : 'text-slate-500 hover:text-slate-355'
            }`}
          >
            Mappings
          </button>
          <button 
            onClick={() => setActiveTab('datasheet')}
            className={`flex-1 py-1 rounded text-[9px] font-bold uppercase transition-all cursor-pointer ${
              activeTab === 'datasheet' 
                ? 'bg-slate-800 text-white shadow-sm' 
                : 'text-slate-500 hover:text-slate-355'
            }`}
          >
            Basys 3 Pinout
          </button>
        </div>
      </div>

      {activeTab === 'mappings' ? (
        /* Banks List */
        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2 min-h-0 scrollbar-thin">
          <div className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest px-2 mb-1">
            FPGA IO BANKS
          </div>

          {/* Bank 14 */}
          <div className="border border-[#30363D]/65 rounded overflow-hidden">
            <div 
              onClick={() => toggleBank(14)}
              className="flex items-center justify-between p-2 bg-[#0d1117]/40 hover:bg-[#1f242c]/30 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-1.5">
                {expandedBanks[14] ? <ChevronDown size={11} className="text-slate-400" /> : <ChevronRight size={11} className="text-slate-400" />}
                <span className="text-[10px] font-bold text-slate-200 font-mono">Bank 14 (3.3V)</span>
              </div>
              <span className="text-[9px] font-bold text-emerald-450 bg-emerald-550/10 px-1.5 py-0.5 rounded font-mono">
                {bankData.counts[14]} pins
              </span>
            </div>
            {expandedBanks[14] && renderBankDetails(14, bankData.assigned[14])}
          </div>

          {/* Bank 15 */}
          <div className="border border-[#30363D]/65 rounded overflow-hidden">
            <div 
              onClick={() => toggleBank(15)}
              className="flex items-center justify-between p-2 bg-[#0d1117]/40 hover:bg-[#1f242c]/30 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-1.5">
                {expandedBanks[15] ? <ChevronDown size={11} className="text-slate-400" /> : <ChevronRight size={11} className="text-slate-400" />}
                <span className="text-[10px] font-bold text-slate-200 font-mono">Bank 15 (2.5V)</span>
              </div>
              <span className="text-[9px] font-bold text-slate-400 bg-slate-800/40 px-1.5 py-0.5 rounded font-mono">
                {bankData.counts[15]} pins
              </span>
            </div>
            {expandedBanks[15] && renderBankDetails(15, bankData.assigned[15])}
          </div>

          {/* Bank 34 */}
          <div className="border border-[#30363D]/65 rounded overflow-hidden">
            <div 
              onClick={() => toggleBank(34)}
              className="flex items-center justify-between p-2 bg-[#0d1117]/40 hover:bg-[#1f242c]/30 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-1.5">
                {expandedBanks[34] ? <ChevronDown size={11} className="text-slate-400" /> : <ChevronRight size={11} className="text-slate-400" />}
                <span className="text-[10px] font-bold text-slate-200 font-mono">Bank 34 (1.8V)</span>
              </div>
              <span className="text-[9px] font-bold text-emerald-450 bg-emerald-550/10 px-1.5 py-0.5 rounded font-mono">
                {bankData.counts[34]} pins
              </span>
            </div>
            {expandedBanks[34] && renderBankDetails(34, bankData.assigned[34])}
          </div>
        </div>
      ) : (
        /* Basys 3 Datasheet Cheat Sheet */
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3 min-h-0 scrollbar-thin">
          {datasheetCategories.map((category) => (
            <div key={category.title} className="border border-[#30363D]/65 rounded overflow-hidden bg-[#0d1117]/10">
              <div className="p-2 bg-[#0d1117]/50 text-[9.5px] font-bold uppercase tracking-wider text-slate-300 border-b border-[#30363D]/65">
                {category.title}
              </div>
              <div className="p-1.5 space-y-0.5 max-h-[220px] overflow-y-auto scrollbar-thin">
                {category.pins.map((p) => (
                  <div 
                    key={p.pin}
                    className="flex items-center justify-between py-1 px-2 rounded hover:bg-[#1f242c]/40 font-mono text-[9px] text-slate-350"
                  >
                    <span className="text-amber-400 font-bold w-12">{p.pin}</span>
                    <span className="text-slate-250 font-semibold text-right">{p.name}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PinExplorer;
