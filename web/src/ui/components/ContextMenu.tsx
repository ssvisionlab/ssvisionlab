import React, { useEffect, useRef, useState } from 'react';
import * as Icons from 'lucide-react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: keyof typeof Icons | React.ComponentType<{ className?: string }>;
  shortcut?: string;
  disabled?: boolean;
  onClick?: () => void;
  separator?: boolean;
}

export interface ContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly items: ContextMenuItem[];
  readonly onClose: () => void;
  readonly className?: string;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  items,
  onClose,
  className = '',
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ left: x, top: y });

  useEffect(() => {
    if (!menuRef.current) return;

    const rect = menuRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let adjustedX = x;
    let adjustedY = y;

    // Check right edge overflow
    if (x + rect.width > viewportWidth) {
      adjustedX = Math.max(10, viewportWidth - rect.width - 10);
    }

    // Check bottom edge overflow
    if (y + rect.height > viewportHeight) {
      adjustedY = Math.max(10, viewportHeight - rect.height - 10);
    }

    setCoords((prev) =>
      prev.left === adjustedX && prev.top === adjustedY
        ? prev
        : { left: adjustedX, top: adjustedY }
    );
  }, [x, y, items]);

  // Close context menu on clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleScroll = () => {
      onClose();
    };

    document.addEventListener('mousedown', handleOutsideClick, true);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick, true);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [onClose]);

  const renderIcon = (icon: ContextMenuItem['icon']) => {
    if (!icon) return <div className="w-4 h-4 shrink-0" />;
    if (typeof icon === 'string') {
      const LucideIcon = (Icons as any)[icon];
      if (LucideIcon) {
        return <LucideIcon className="w-4 h-4 shrink-0" />;
      }
      return <div className="w-4 h-4 shrink-0" />;
    }
    const CustomIcon = icon;
    return <CustomIcon className="w-4 h-4 shrink-0" />;
  };

  return (
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        zIndex: 99999,
      }}
      className={`min-w-[180px] bg-[#0c111a] border border-[#1e293b] rounded-lg shadow-2xl p-1.5 flex flex-col font-sans select-none text-slate-300 animate-fade-in ${className}`}
      id="workbench-context-menu"
    >
      {items.map((item, idx) => {
        if (item.separator) {
          return (
            <div 
              key={`sep-${item.id || idx}`} 
              className="h-[1px] bg-[#1e293b] my-1 mx-1.5 shrink-0" 
              id={`context-sep-${idx}`}
            />
          );
        }

        return (
          <button
            key={item.id}
            id={`context-item-${item.id}`}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled && item.onClick) {
                item.onClick();
              }
              onClose();
            }}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-medium text-left border-none bg-transparent transition-colors duration-100 ${
              item.disabled
                ? 'text-slate-600 cursor-not-allowed'
                : 'text-slate-300 hover:bg-[#1a2333] hover:text-slate-100 cursor-pointer'
            }`}
          >
            <div className="flex items-center space-x-2.5">
              {renderIcon(item.icon)}
              <span className="text-[11px] font-sans leading-none">{item.label}</span>
            </div>
            {item.shortcut && (
              <span className="text-[9px] font-mono text-slate-500 pl-4 uppercase tracking-wider">
                {item.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default ContextMenu;
