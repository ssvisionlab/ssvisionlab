import React, { useState } from 'react';
import * as Icons from 'lucide-react';

export interface ToolbarItem {
  id: string;
  type: 'button' | 'toggle' | 'separator' | 'custom';
  label?: string;
  tooltip?: string;
  icon?: keyof typeof Icons | React.ComponentType<{ className?: string }>;
  disabled?: boolean;
  checked?: boolean;
  onClick?: () => void;
  customRender?: () => React.ReactNode;
}

export interface ToolbarGroup {
  id: string;
  items: ToolbarItem[];
}

export interface ToolbarFrameworkProps {
  readonly groups: ToolbarGroup[];
  readonly className?: string;
}

export const ToolbarFramework: React.FC<ToolbarFrameworkProps> = ({
  groups,
  className = '',
}) => {
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);

  const renderIcon = (icon: ToolbarItem['icon']) => {
    if (!icon) return null;
    if (typeof icon === 'string') {
      const LucideIcon = (Icons as any)[icon];
      if (LucideIcon) {
        return <LucideIcon className="w-3.5 h-3.5" />;
      }
      return null;
    }
    const CustomIcon = icon;
    return <CustomIcon className="w-3.5 h-3.5" />;
  };

  return (
    <div 
      className={`h-11 bg-[#090d13] border-b border-[#1e293b]/70 flex items-center justify-between px-3 select-none text-slate-300 font-sans ${className}`}
      id="workbench-toolbar-framework"
    >
      <div className="flex items-center space-x-3 overflow-x-auto no-scrollbar scroll-smooth py-1">
        {groups.map((group, gIdx) => (
          <div key={group.id || gIdx} className="flex items-center space-x-1">
            {group.items.map((item) => {
              if (item.type === 'separator') {
                return (
                  <div 
                    key={item.id} 
                    className="w-[1px] h-4 bg-[#1e293b] mx-1.5 shrink-0" 
                    id={`toolbar-sep-${item.id}`} 
                  />
                );
              }

              if (item.type === 'custom' && item.customRender) {
                return (
                  <div key={item.id} id={`toolbar-custom-${item.id}`} className="flex items-center">
                    {item.customRender()}
                  </div>
                );
              }

              const isToggle = item.type === 'toggle';
              const isChecked = item.checked;
              
              const baseButtonClasses = `p-1.5 rounded-md flex items-center space-x-1.5 text-xs font-medium transition-all duration-150 relative shrink-0 ${
                item.disabled
                  ? 'text-slate-600 cursor-not-allowed opacity-50'
                  : isToggle && isChecked
                    ? 'bg-sky-950/40 text-sky-400 border border-sky-500/30'
                    : 'text-[#94a3b8] hover:text-slate-100 hover:bg-[#141b27]/80'
              }`;

              return (
                <div
                  key={item.id}
                  className="relative group"
                  onMouseEnter={() => !item.disabled && setHoveredItemId(item.id)}
                  onMouseLeave={() => setHoveredItemId(null)}
                  id={`toolbar-item-container-${item.id}`}
                >
                  <button
                    id={`toolbar-btn-${item.id}`}
                    type="button"
                    disabled={item.disabled}
                    onClick={item.onClick}
                    className={baseButtonClasses}
                  >
                    {renderIcon(item.icon)}
                    {item.label && <span className="text-[11px] font-sans tracking-tight">{item.label}</span>}
                  </button>

                  {/* Micro Tooltip */}
                  {item.tooltip && hoveredItemId === item.id && (
                    <div 
                      className="absolute top-10 left-1/2 -translate-x-1/2 px-2 py-1 bg-[#0f172a] text-slate-100 text-[10px] rounded-md border border-[#1e293b] shadow-xl z-50 whitespace-nowrap animate-fade-in pointer-events-none"
                      id={`toolbar-tooltip-${item.id}`}
                    >
                      {item.tooltip}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

export default ToolbarFramework;
