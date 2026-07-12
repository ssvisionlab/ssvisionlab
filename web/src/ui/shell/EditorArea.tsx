import React from 'react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { EditorTabGroup } from './EditorTabGroup';

export const EditorArea: React.FC = () => {
  const groups = useEditorStore(state => state.groups);

  // For now, we render the first group. Split-view support will tile these.
  const mainGroup = groups[0];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#0d1117] h-full overflow-hidden relative">
      <EditorTabGroup group={mainGroup} />
    </div>
  );
};
