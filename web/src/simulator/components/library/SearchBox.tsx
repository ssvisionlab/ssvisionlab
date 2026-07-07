import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchBoxProps {
  readonly value: string;
  readonly onChange: (val: string) => void;
  readonly placeholder?: string;
}

export const SearchBox: React.FC<SearchBoxProps> = ({ 
  value, 
  onChange, 
  placeholder = "Search components..." 
}) => {
  return (
    <div className="relative w-full">
      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
        <Search className="w-3.5 h-3.5" />
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded-md pl-9 pr-8 py-1.5 text-xs outline-none focus:border-cyan-500/50 transition-colors placeholder:text-slate-600"
        placeholder={placeholder}
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-500 hover:text-slate-300"
          title="Clear search"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
