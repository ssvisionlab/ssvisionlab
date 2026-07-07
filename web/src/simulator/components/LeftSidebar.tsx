import React from 'react';
import { Workspace } from '../../core/workspace/Workspace';
import { ComponentLibrary } from './library/ComponentLibrary';

import { ComponentRegistry } from '../../core/registry/ComponentRegistry';

interface LeftSidebarProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly width: number;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({ workspace, registry, width }) => {
  return (
    <div className="h-full shrink-0 overflow-hidden" style={{ width }}>
      <ComponentLibrary workspace={workspace} registry={registry} />
    </div>
  );
};
