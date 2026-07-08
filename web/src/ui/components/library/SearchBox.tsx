import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchBoxProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

export const SearchBox: React.FC<SearchBoxProps> = ({ value, onChange }) => {
  return (
    <div className="relative flex items-center">
      <Search className="absolute left-3 w-4 h-4 text-slate-500 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Filter components (e.g., Uno, LCD, LED)..."
        className="w-full pl-9 pr-8 py-1.5 bg-[#0b0f19] text-xs text-slate-200 placeholder-slate-500 border border-[#1e293b] rounded focus:outline-none focus:border-cyan-500/50 transition-colors"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute right-2.5 p-0.5 text-slate-500 hover:text-slate-300 rounded hover:bg-slate-800/50 transition-colors"
          type="button"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
