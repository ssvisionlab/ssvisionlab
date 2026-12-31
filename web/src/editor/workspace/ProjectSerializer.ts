import { Workspace } from './Workspace';
import { Wire } from '../../types';
import { ComponentTransform } from '../../electronics/component/ComponentTransform';
import { ComponentProperties } from '../../electronics/component/ComponentProperties';
import { SerializedPin } from '../../electronics/component/PinTypes';
import {
  CustomIcDefinition,
  buildCustomIcReference,
  isCustomIcComponent,
  isPublicCustomIcVisibility,
  normalizeCustomIcVisibility,
  registerCustomIcInRegistry,
} from '../../electronics/customIc/customIcSchema';
import {
  ensureCatalogIcRegistered,
  isCatalogIcComponent,
  type CatalogIcPort,
} from '../../storage/catalogClient';

export interface ProjectMetadata {
  name: string;
  description: string;
  version: string;
  timestamp: number;
  author?: string;
  cloudId?: string;
  isShared?: boolean;
}

export interface SerializedCatalogIcData {
  id: string;
  type: 'ic';
  icId: string;
  version?: number | string;
  displayName: string;
  ports: CatalogIcPort[];
  params: Record<string, any>;
  transform: ComponentTransform;
  isSelected?: boolean;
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

export type SerializedProjectComponent = SerializedComponentData | SerializedCatalogIcData;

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
  components: SerializedProjectComponent[];
  wires?: SerializedWireData[];
  selection: {
    selectedComponentIds: string[];
  };
}

function buildCompactCatalogParams(properties: ComponentProperties | undefined): Record<string, any> {
  const params: Record<string, any> = {};
  if (!properties || typeof properties !== 'object') return params;
  for (const [k, v] of Object.entries(properties)) {
    if (
      k.startsWith('_') ||
      k === 'broken' ||
      k === 'blown' ||
      k === 'overheated' ||
      k === 'shortCircuit' ||
      k === 'spark' ||
      k === 'faultCode' ||
      k === 'faultMessage'
    ) {
      continue;
    }
    params[k] = v;
  }
  return params;
}

export class ProjectSerializer {
  /**
   * Serializes the current workspace state to a JSON string.
   */
  public static serialize(workspace: Workspace, projectName = 'Untitled Project', projectDesc = 'SSVisionLab Workspace Project'): string {
    const components = workspace.componentManager.getAllComponents();
    const serializedComponents: SerializedProjectComponent[] = components.map((comp) => {
      if (isCatalogIcComponent(comp)) {
        const defMeta = (comp.definition as any)?.metadata || {};
        const compMeta = comp.metadata || {};
        const icId = String(compMeta.icId || defMeta.icId || comp.definitionId);
        const version = compMeta.icVersion ?? defMeta.icVersion;
        const displayName = String(
          compMeta.displayName || comp.definition?.displayName || comp.name || icId
        );
        const rawPorts: CatalogIcPort[] = Array.isArray(compMeta.ports)
          ? compMeta.ports
          : Array.isArray(defMeta.ports)
            ? defMeta.ports
            : comp.pins.map((pin, idx) => {
                const defPin = (comp.definition as any)?.pins?.find(
                  (dp: any) => dp.id === pin.name || dp.name === pin.name
                );
                return {
                  id: pin.name || pin.id,
                  name: pin.name || pin.id,
                  side: (defPin?.side || 'left') as CatalogIcPort['side'],
                  ...(pin.electricalType ? { type: pin.electricalType } : {}),
                  order: idx,
                };
              });

        const catalogEntry: SerializedCatalogIcData = {
          id: comp.id,
          type: 'ic',
          icId,
          ...(version !== undefined ? { version } : {}),
          displayName,
          ports: JSON.parse(JSON.stringify(rawPorts)),
          params: buildCompactCatalogParams(comp.properties),
          transform: {
            position: { ...comp.transform.position },
            rotation: comp.transform.rotation,
            scale: { ...comp.transform.scale },
          },
          ...(comp.isSelected ? { isSelected: true } : {}),
        };
        return catalogEntry;
      }

      const metadata: Record<string, any> = { ...comp.metadata };
      if (isCustomIcComponent(comp)) {
        const snap = metadata.customIcSnapshot as CustomIcDefinition | undefined;
        const ref = metadata.customIcRef;
        const vis = normalizeCustomIcVisibility(
          metadata.customIcVisibility ?? snap?.visibility ?? ref?.visibility ?? 'private'
        );
        if (isPublicCustomIcVisibility(vis)) {
          if (snap) {
            metadata.customIcRef = buildCustomIcReference({ ...snap, visibility: vis });
          } else if (ref) {
            metadata.customIcRef = { ...ref, type: 'custom_ic', visibility: vis };
          }
          delete metadata.customIcSnapshot;
          metadata.customIcVisibility = vis;
        }
      }

      return {
        id: comp.id,
        definitionId: comp.definitionId,
        name: comp.name,
        transform: {
          position: { ...comp.transform.position },
          rotation: comp.transform.rotation,
          scale: { ...comp.transform.scale },
        },
        properties: { ...comp.properties },
        metadata,
        pins: comp.pins.map((pin) => ({ id: pin.id, name: pin.name })),
        isSelected: comp.isSelected,
      };
    });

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
   * Serializes concurrent deserialization calls per workspace so reset() and async createComponent()
   * calls never interleave and trigger duplicate component/pin ID errors.
   */
  private static readonly deserializeQueue = new WeakMap<Workspace, Promise<unknown>>();

  /**
   * Deserializes a project JSON string and applies it to the workspace.
   * Throws an error if the JSON is invalid or missing required fields.
   */
  public static async deserialize(workspace: Workspace, jsonString: string): Promise<ProjectData> {
    const previous = this.deserializeQueue.get(workspace) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(() => this._deserializeInternal(workspace, jsonString));
    this.deserializeQueue.set(workspace, run);
    return run;
  }

  private static async _deserializeInternal(workspace: Workspace, jsonString: string): Promise<ProjectData> {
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
    const seenComponentIds = new Set<string>();
    for (const compData of data.components) {
      const rawComp = compData as any;
      const isCatalogIc = rawComp?.type === 'ic' || Boolean(rawComp?.icId);
      const effectiveDefinitionId = isCatalogIc
        ? String(rawComp.icId || rawComp.definitionId || '').trim()
        : String(rawComp?.definitionId || '').trim();

      if (!rawComp?.id || !effectiveDefinitionId || !rawComp?.transform) {
        console.warn('Skipping invalid component data in project:', compData);
        continue;
      }

      if (seenComponentIds.has(rawComp.id)) {
        console.warn(`Skipping duplicate component ID "${rawComp.id}" during project load.`);
        continue;
      }
      seenComponentIds.add(rawComp.id);

      try {
        const clonedTransform: ComponentTransform = {
          position: rawComp.transform.position
            ? { x: rawComp.transform.position.x, y: rawComp.transform.position.y }
            : { x: 0, y: 0 },
          rotation: rawComp.transform.rotation ?? 0,
          scale: rawComp.transform.scale
            ? { x: rawComp.transform.scale.x, y: rawComp.transform.scale.y }
            : { x: 1, y: 1 }
        };

        if (isCatalogIc) {
          const ports = Array.isArray(rawComp.ports) ? rawComp.ports : [];
          const params = rawComp.params && typeof rawComp.params === 'object'
            ? { ...rawComp.params }
            : rawComp.properties && typeof rawComp.properties === 'object'
              ? { ...rawComp.properties }
              : {};
          const displayName = String(rawComp.displayName || rawComp.name || effectiveDefinitionId);

          ensureCatalogIcRegistered(workspace.componentManager.getRegistry(), {
            id: effectiveDefinitionId,
            displayName,
            category: rawComp.category || 'Sequential',
            renderType: 'ic_box',
            ports,
            version: rawComp.version,
            params,
          });

          const comp = await workspace.componentManager.createComponent(
            rawComp.id,
            effectiveDefinitionId,
            clonedTransform,
            params,
            {
              catalogIc: true,
              icId: effectiveDefinitionId,
              ...(rawComp.version !== undefined ? { icVersion: rawComp.version } : {}),
              displayName,
              renderType: 'ic_box',
              ports,
            }
          );

          comp.setName(displayName);
          if (rawComp.isSelected) {
            workspace.selection.select(rawComp.id);
          }
          continue;
        }

        const clonedProperties: ComponentProperties = rawComp.properties
          ? { ...rawComp.properties }
          : {};

        // Restore pinned private custom IC snapshot OR lightweight public custom IC reference
        const snapshot = rawComp.metadata?.customIcSnapshot;
        const customIcRef = rawComp.metadata?.customIcRef;
        if (snapshot && Array.isArray(snapshot.ports) && snapshot.internal) {
          registerCustomIcInRegistry(
            workspace.componentManager.getRegistry(),
            snapshot,
            effectiveDefinitionId
          );
        } else if (customIcRef && Array.isArray(customIcRef.ports)) {
          const stubIc: CustomIcDefinition = {
            id: customIcRef.icId || effectiveDefinitionId,
            version: Number(customIcRef.version || 1),
            displayName: customIcRef.displayName || rawComp.name || effectiveDefinitionId,
            category: 'Custom ICs',
            description: '',
            author: customIcRef.author || 'Community Maker',
            authorId: customIcRef.authorId,
            visibility: normalizeCustomIcVisibility(customIcRef.visibility),
            verified: Boolean(customIcRef.verified),
            ports: customIcRef.ports,
            createdAt: new Date(0).toISOString(),
            updatedAt: new Date(0).toISOString(),
          };
          registerCustomIcInRegistry(
            workspace.componentManager.getRegistry(),
            stubIc,
            effectiveDefinitionId
          );
        }

        const comp = await workspace.componentManager.createComponent(
          rawComp.id,
          effectiveDefinitionId,
          clonedTransform,
          clonedProperties,
          rawComp.metadata
        );

        if (rawComp.name) {
          comp.setName(rawComp.name);
        }

        if (rawComp.isSelected) {
          workspace.selection.select(rawComp.id);
        }
      } catch (err) {
        console.error(`Failed to recreate component ${rawComp.id} during project load:`, err);
        throw new Error(`Failed to restore component "${rawComp.id}" (${effectiveDefinitionId}): ${(err as Error).message}`);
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
