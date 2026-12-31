import React from 'react';
import { Workspace } from '../../editor/workspace/Workspace';
import { ComponentLibrary } from '../components/library/ComponentLibrary';

import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';

interface LeftSidebarProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly width: number;
  readonly onClose?: () => void;
  readonly side?: 'left' | 'right';
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({ workspace, registry, width, onClose, side = 'left' }) => {
  return (
    <div className="h-full shrink-0 overflow-hidden" style={{ width }}>
      <ComponentLibrary workspace={workspace} registry={registry} onClose={onClose} side={side} />
    </div>
  );
};
