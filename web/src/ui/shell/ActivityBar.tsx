import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { Files, Search, Play, Settings, Cpu } from 'lucide-react';

export const ActivityBar: React.FC = () => {
  const activePanel = useWorkbenchStore(state => state.layout.activeSidebarPanel);
  const setActiveSidebarPanel = useWorkbenchStore(state => state.setActiveSidebarPanel);
  const setSidebarVisible = useWorkbenchStore(state => state.setSidebarVisible);
  const isSidebarVisible = useWorkbenchStore(state => state.layout.sidebarVisible);

  const navItems = [
    { id: 'explorer', icon: Files, title: 'Explorer' },
    { id: 'search', icon: Search, title: 'Search' },
    { id: 'simulation', icon: Play, title: 'Simulation' },
    { id: 'hardware', icon: Cpu, title: 'Virtual Board' }
  ];

  const bottomItems = [
    { id: 'settings', icon: Settings, title: 'Settings' }
  ];

  const handlePanelClick = (id: string) => {
    if (activePanel === id && isSidebarVisible) {
      setSidebarVisible(false);
    } else {
      setActiveSidebarPanel(id);
    }
  };

  const NavButton = ({ item, isActive }: { item: any; isActive: boolean; key?: any }) => (
    <button
      onClick={() => handlePanelClick(item.id)}
      title={item.title}
      className={`w-12 h-12 flex items-center justify-center border-l-2 transition-all cursor-pointer bg-transparent ${
        isActive 
          ? 'text-cyan-500 border-cyan-500' 
          : 'text-slate-500 border-transparent hover:text-slate-300'
      }`}
    >
      <item.icon size={22} strokeWidth={1.5} />
    </button>
  );

  return (
    <div className="w-12 h-full bg-[#161b22] border-r border-[#30363d] flex flex-col justify-between shrink-0 z-30">
      <div className="flex flex-col">
        {navItems.map(item => (
          <NavButton key={item.id} item={item} isActive={activePanel === item.id && isSidebarVisible} />
        ))}
      </div>
      <div className="flex flex-col mb-2">
        {bottomItems.map(item => (
          <button
            key={item.id}
            title={item.title}
            className="w-12 h-12 flex items-center justify-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer border-none bg-transparent"
          >
            <item.icon size={22} strokeWidth={1.5} />
          </button>
        ))}
      </div>
    </div>
  );
};
