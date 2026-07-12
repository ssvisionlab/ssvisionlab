import React, { createContext, useContext, useMemo } from 'react';
import { EngineeringAPI } from '../kernel/EngineeringAPI';
import { EngineeringSocket } from '../kernel/EngineeringSocket';
import { EngineeringKernel } from '../kernel/EngineeringKernel';
import { WorkspaceRegistry } from '../workspace/WorkspaceRegistry';
import { SVGParser } from './render/SVGParser';

export interface WorkbenchServices {
  engineeringAPI: EngineeringAPI;
  engineeringSocket: EngineeringSocket;
  workspaceRegistry: typeof WorkspaceRegistry;
  svgParser: typeof SVGParser;
}

const WorkbenchContext = createContext<WorkbenchServices | undefined>(undefined);

export const WorkbenchProvider: React.FC<{ readonly children: React.ReactNode }> = ({ children }) => {
  const services = useMemo<WorkbenchServices>(() => {
    const kernel = EngineeringKernel.getInstance();
    return {
      engineeringAPI: kernel.api,
      engineeringSocket: kernel.socket,
      workspaceRegistry: WorkspaceRegistry,
      svgParser: SVGParser,
    };
  }, []);

  return (
    <WorkbenchContext.Provider value={services}>
      {children}
    </WorkbenchContext.Provider>
  );
};

export const useWorkbench = (): WorkbenchServices => {
  const context = useContext(WorkbenchContext);
  if (!context) {
    throw new Error('useWorkbench must be used within a WorkbenchProvider');
  }
  return context;
};
