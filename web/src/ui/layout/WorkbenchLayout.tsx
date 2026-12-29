import React from 'react';

export interface WorkbenchLayoutProps {
  readonly header: React.ReactNode;
  readonly sidebar?: React.ReactNode;
  readonly editor: React.ReactNode;
  readonly inspector?: React.ReactNode;
  readonly console?: React.ReactNode;
  readonly statusBar: React.ReactNode;
  readonly activeWorkspace: string;
}

export const WorkbenchLayout: React.FC<WorkbenchLayoutProps> = ({
  header,
  sidebar,
  editor,
  inspector,
  console: consolePanel,
  statusBar,
  activeWorkspace,
}) => {
  return (
    <div
      className="flex flex-col h-screen w-screen overflow-hidden"
      data-workspace={activeWorkspace}
    >
      <header className="h-12 border-b shrink-0 z-30 shadow-md">
        {header}
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        {sidebar && (
          <div className="relative shrink-0 flex flex-col border-r border-slate-800 bg-slate-950 z-20 w-[280px]">
            {sidebar}
          </div>
        )}

        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          <div className="flex-1 overflow-hidden relative">
            {editor}
          </div>
          {consolePanel && (
            <div className="border-t overflow-hidden shrink-0 z-20 h-[200px]">
              {consolePanel}
            </div>
          )}
        </div>

        {inspector && (
          <div className="flex flex-col border-l border-slate-800 bg-slate-950 h-full overflow-hidden shrink-0 z-20 w-[280px]">
            {inspector}
          </div>
        )}
      </div>

      <footer className="h-6 border-t shrink-0 z-30">
        {statusBar}
      </footer>
    </div>
  );
};

export default WorkbenchLayout;
