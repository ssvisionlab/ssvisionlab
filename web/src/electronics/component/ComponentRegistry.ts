import { ComponentCategory } from './ComponentCategory';
import { ComponentDefinition } from './ComponentDefinition';

/**
 * Event listener interface for extending ComponentRegistry behavior.
 * This supports the Open-Closed Principle (SOLID) for plugin integration.
 */
export interface RegistryListener {
  /**
   * Fired when a new component definition is registered.
   */
  onRegistered?(definition: ComponentDefinition): void;

  /**
   * Fired when a component definition is unregistered.
   */
  onUnregistered?(definitionId: string): void;

  /**
   * Fired when a component category is registered.
   */
  onCategoryRegistered?(category: ComponentCategory): void;

  /**
   * Fired when a component category is unregistered.
   */
  onCategoryUnregistered?(categoryId: string): void;
}

export interface IComponentRegistry {
  addListener(listener: RegistryListener): () => void;
  registerCategory(category: ComponentCategory): void;
  unregisterCategory(categoryId: string): void;
  registerComponent(definition: ComponentDefinition): void;
  unregisterComponent(definitionId: string): void;
  getComponent(id: string): ComponentDefinition | undefined;
  getCategory(id: string): ComponentCategory | undefined;
  getAllCategories(): ComponentCategory[];
  getAllComponents(): ComponentDefinition[];
  getComponentsByCategory(categoryId: string): ComponentDefinition[];
  search(query: string): ComponentDefinition[];
}

/**
 * Registry class for managing categories and component definitions.
 * Follows SOLID principles and does not contain hardcoded components or switch statements.
 */
export class ComponentRegistry implements IComponentRegistry {
  private readonly definitions = new Map<string, ComponentDefinition>();
  private readonly categories = new Map<string, ComponentCategory>();
  private readonly listeners = new Set<RegistryListener>();

  /**
   * Adds a listener to monitor registry events.
   * Returns a cleanup function to unregister the listener.
   * 
   * @param listener The listener object containing callback hooks.
   * @returns Unregister callback function.
   */
  public addListener(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Registers a new component category.
   * 
   * @param category The classification category.
   */
  public registerCategory(category: ComponentCategory): void {
    if (this.categories.has(category.id)) {
      throw new Error(`ComponentCategory with ID "${category.id}" is already registered.`);
    }
    this.categories.set(category.id, category);
    this.notifyListeners('onCategoryRegistered', category);
  }

  /**
   * Unregisters a component category by ID.
   * 
   * @param categoryId ID of the category.
   */
  public unregisterCategory(categoryId: string): void {
    if (!this.categories.has(categoryId)) {
      throw new Error(`ComponentCategory with ID "${categoryId}" is not registered.`);
    }
    this.categories.delete(categoryId);
    this.notifyListeners('onCategoryUnregistered', categoryId);
  }

  /**
   * Registers a new component definition.
   * Enforces that the component's category must be registered first.
   * 
   * @param definition The component definition specification.
   */
  public registerComponent(definition: ComponentDefinition): void {
    if (this.definitions.has(definition.id)) {
      throw new Error(`ComponentDefinition with ID "${definition.id}" is already registered.`);
    }
    if (!this.categories.has(definition.categoryId)) {
      throw new Error(`Cannot register component "${definition.id}" because category "${definition.categoryId}" is not registered.`);
    }
    this.definitions.set(definition.id, definition);
    this.notifyListeners('onRegistered', definition);
  }

  /**
   * Unregisters a component definition.
   * 
   * @param definitionId ID of the component definition.
   */
  public unregisterComponent(definitionId: string): void {
    if (!this.definitions.has(definitionId)) {
      throw new Error(`ComponentDefinition with ID "${definitionId}" is not registered.`);
    }
    this.definitions.delete(definitionId);
    this.notifyListeners('onUnregistered', definitionId);
  }

  /**
   * Retrieves a registered component definition by ID.
   * 
   * @param id The component definition ID.
   * @returns ComponentDefinition or undefined if not found.
   */
  public getComponent(id: string): ComponentDefinition | undefined {
    return this.definitions.get(id);
  }

  /**
   * Retrieves a registered category by ID.
   * 
   * @param id The category ID.
   * @returns ComponentCategory or undefined if not found.
   */
  public getCategory(id: string): ComponentCategory | undefined {
    return this.categories.get(id);
  }

  /**
   * Retrieves all registered component categories.
   * 
   * @returns List of all categories.
   */
  public getAllCategories(): ComponentCategory[] {
    return Array.from(this.categories.values());
  }

  /**
   * Retrieves all registered component definitions.
   * 
   * @returns List of all component definitions.
   */
  public getAllComponents(): ComponentDefinition[] {
    return Array.from(this.definitions.values());
  }

  /**
   * Retrieves all components associated with a specific category ID.
   * 
   * @param categoryId ID of the category.
   * @returns List of matching component definitions.
   */
  public getComponentsByCategory(categoryId: string): ComponentDefinition[] {
    return this.getAllComponents().filter(comp => comp.categoryId === categoryId);
  }

  /**
   * Searches and filters registered components by name, description, or tags.
   * Matching is case-insensitive.
   * 
   * @param query The search query term.
   * @returns Array of matching component definitions.
   */
  public search(query: string): ComponentDefinition[] {
    const term = query.trim().toLowerCase();
    if (!term) {
      return this.getAllComponents();
    }
    return this.getAllComponents().filter(comp => {
      return (
        comp.displayName.toLowerCase().includes(term) ||
        comp.description.toLowerCase().includes(term) ||
        comp.tags.some(tag => tag.toLowerCase().includes(term))
      );
    });
  }

  /**
   * Safely dispatches callback notifications to registered listeners.
   */
  private notifyListeners<Event extends keyof RegistryListener>(
    event: Event,
    ...args: Parameters<Required<RegistryListener>[Event]>
  ): void {
    for (const listener of this.listeners) {
      const callback = listener[event];
      if (callback) {
        try {
          (callback as (...params: typeof args) => void)(...args);
        } catch (error) {
          console.error(`Registry listener failed on event "${String(event)}":`, error);
        }
      }
    }
  }
}
