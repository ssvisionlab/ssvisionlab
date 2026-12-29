import { Workspace } from './Workspace';
import { Wire } from '../../types';
import { ComponentTransform } from '../../electronics/component/ComponentTransform';
import { ComponentProperties } from '../../electronics/component/ComponentProperties';
import { SerializedPin } from '../../electronics/component/PinTypes';

export interface ProjectMetadata {
  name: string;
  description: string;
  version: string;
  timestamp: number;
  author?: string;
  cloudId?: string;
  isShared?: boolean;
}

export interface SerializedComponentData {
  id: string;
  definitionId: string;
  name: string;
  transform: ComponentTransform;
  properties: ComponentProperties;
  metadata: Record<string, any>;
  pins?: Pick<SerializedPin, 'id' | 'name'>[];
  isSelected?: boolean;
}

export interface SerializedCameraData {
  zoom: number;
  offset: { x: number; y: number };
}

export interface SerializedWireData {
  id: string;
  from: string;
  fromPin: string;
  to: string;
  toPin: string;
  color: string;
  bendPoints?: Array<{ x: number; y: number }>;
}

export interface ProjectData {
  version: string; // Document schema version (e.g., "1.0.0")
  timestamp: number;
  metadata: ProjectMetadata;
  camera: SerializedCameraData;
  components: SerializedComponentData[];
  wires?: SerializedWireData[];
  selection: {
    selectedComponentIds: string[];
  };
}

export class ProjectSerializer {
  /**
   * Serializes the current workspace state to a JSON string.
   */
  public static serialize(workspace: Workspace, projectName = 'Untitled Project', projectDesc = 'SSVisionLab Workspace Project'): string {
    const components = workspace.componentManager.getAllComponents();
    const serializedComponents: SerializedComponentData[] = components.map(comp => ({
      id: comp.id,
      definitionId: comp.definitionId,
      name: comp.name,
      transform: {
        position: { ...comp.transform.position },
        rotation: comp.transform.rotation,
        scale: { ...comp.transform.scale }
      },
      properties: { ...comp.properties },
      metadata: { ...comp.metadata },
      pins: comp.pins.map(pin => ({ id: pin.id, name: pin.name })),
      isSelected: comp.isSelected
    }));

    const projectData: ProjectData = {
      version: '1.0.0',
      timestamp: Date.now(),
      metadata: {
        name: projectName,
        description: projectDesc,
        version: '1.0.0',
        timestamp: Date.now()
      },
      camera: {
        zoom: workspace.camera.zoom,
        offset: {
          x: workspace.camera.offset.x,
          y: workspace.camera.offset.y
        }
      },
      components: serializedComponents,
      wires: workspace.wireManager ? workspace.wireManager.getWires() : [],
      selection: {
        selectedComponentIds: workspace.selection.selectedComponentIds
      }
    };

    return JSON.stringify(projectData, null, 2);
  }

  /**
   * Deserializes a project JSON string and applies it to the workspace.
   * Throws an error if the JSON is invalid or missing required fields.
   */
  public static async deserialize(workspace: Workspace, jsonString: string): Promise<ProjectData> {
    const data = JSON.parse(jsonString) as Partial<ProjectData>;

    // Validate essential properties
    if (!data.version) {
      throw new Error('Invalid project format: "version" is missing.');
    }
    if (!data.camera) {
      throw new Error('Invalid project format: "camera" data is missing.');
    }
    if (!data.camera.offset || typeof data.camera.zoom !== 'number') {
      throw new Error('Invalid project format: "camera" zoom or offset is invalid.');
    }
    if (!Array.isArray(data.components)) {
      throw new Error('Invalid project format: "components" must be an array.');
    }

    // Clear the active workspace session first
    workspace.reset();

    // Restore camera zoom and offset
    workspace.camera.setZoom(data.camera.zoom);
    const cameraOffset = workspace.camera.offset as any;
    cameraOffset.x = data.camera.offset.x;
    cameraOffset.y = data.camera.offset.y;

    // Load components sequentially to prevent dynamic package asset race conditions
    for (const compData of data.components) {
      if (!compData.id || !compData.definitionId || !compData.transform) {
        console.warn('Skipping invalid component data in project:', compData);
        continue;
      }

      try {
        const comp = await workspace.componentManager.createComponent(
          compData.id,
          compData.definitionId,
          compData.transform,
          compData.properties,
          compData.metadata
        );

        if (compData.name) {
          comp.setName(compData.name);
        }

        if (compData.isSelected) {
          workspace.selection.select(compData.id);
        }
      } catch (err) {
        console.error(`Failed to recreate component ${compData.id} during project load:`, err);
        throw new Error(`Failed to restore component "${compData.id}" (${compData.definitionId}): ${(err as Error).message}`);
      }
    }

    // Restore selection array if specified
    if (data.selection?.selectedComponentIds) {
      data.selection.selectedComponentIds.forEach(id => {
        if (workspace.componentManager.getComponent(id)) {
          workspace.selection.select(id);
        }
      });
    }

    // Restore wires list
    if (workspace.wireManager) {
      workspace.wireManager.clear();
      if (data.wires && Array.isArray(data.wires)) {
        data.wires.forEach(w => {
          const raw = w as any;
          const wire: Wire = {
            id: raw.id,
            from: raw.from,
            fromPin: raw.fromPin,
            to: raw.to,
            toPin: raw.toPin,
            color: raw.color,
            startComponentId: raw.startComponentId || raw.from,
            startPin: raw.startPin || raw.fromPin,
            endComponentId: raw.endComponentId || raw.to,
            endPin: raw.endPin || raw.toPin,
            segments: raw.segments || [],
            style: raw.style || 'solid',
            selected: raw.selected,
            bendPoints: raw.bendPoints || []
          };
          workspace.wireManager.registerWire(wire);
        });
      }
    }

    // Notify listeners that state has been restored and changed
    workspace.emit('stateRestore', { reason: 'load' });
    workspace.emit('historyChange', {});
    workspace.emit('selectionChange', { selectedIds: workspace.selection.selectedComponentIds });

    return data as ProjectData;
  }
}
