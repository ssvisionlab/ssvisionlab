import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchBoxProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

export const SearchBox: React.FC<SearchBoxProps> = ({ value, onChange }) => {
  return (
    <div className="h-8 px-2.5 rounded-lg bg-[#0d1424] border border-[#1d2942] focus-within:border-cyan-500/45 flex items-center gap-2 transition-colors">
      <Search className="w-3 h-3 text-slate-500 shrink-0 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search resistor, LED, MCU..."
        className="w-full bg-transparent border-none outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="p-0.5 text-slate-500 hover:text-slate-200 rounded hover:bg-[#19233a] transition-colors bg-transparent border-none cursor-pointer shrink-0"
          type="button"
          aria-label="Clear search"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};
