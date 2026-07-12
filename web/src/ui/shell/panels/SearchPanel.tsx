import React from 'react';
import { Type, CaseSensitive, Regex } from 'lucide-react';

export const SearchPanel: React.FC = () => {
  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#c9d1d9] text-[11px] font-sans select-none">
      <div className="flex items-center justify-between px-3 py-2 shrink-0">
        <span className="font-bold tracking-widest text-[9px] uppercase text-slate-500">Search</span>
      </div>
      
      <div className="flex flex-col px-3 py-2 gap-2">
        <div className="relative flex items-center">
          <input 
            type="text" 
            placeholder="Search" 
            className="w-full bg-[#010409] border border-[#30363d] rounded px-2 py-1 text-[#c9d1d9] placeholder:text-[#484f58] focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-colors"
          />
          <div className="absolute right-1 flex space-x-0.5">
            <button className="p-0.5 hover:bg-[#30363d] rounded bg-transparent border-none cursor-pointer text-slate-500"><CaseSensitive size={14} /></button>
            <button className="p-0.5 hover:bg-[#30363d] rounded bg-transparent border-none cursor-pointer text-slate-500"><Type size={14} /></button>
            <button className="p-0.5 hover:bg-[#30363d] rounded bg-transparent border-none cursor-pointer text-slate-500"><Regex size={14} /></button>
          </div>
        </div>

        <input 
          type="text" 
          placeholder="Replace" 
          className="w-full bg-[#010409] border border-[#30363d] rounded px-2 py-1 text-[#c9d1d9] placeholder:text-[#484f58] focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-colors"
        />
      </div>
      
      <div className="flex-1 px-3 py-4 text-xs text-slate-500 italic">
        No results found.
      </div>
    </div>
  );
};
