import { useSyncExternalStore } from 'react';

export interface RealWorldConfig {
  ambient_temp_c: number;
  enable_tolerance: boolean;
  enable_thermal_drift: boolean;
  enable_noise: boolean;
  enable_instrument_loading: boolean;
  mains_freq_hz: 50 | 60;
  mains_hum_vrms: number;
  bandwidth_hz: number;
  seed?: number;
}

export interface RealWorldPhysicsSettings {
  includeRealWorld: boolean;
  config: RealWorldConfig;
}

const STORAGE_KEY = 'ssvisionlab.realWorldPhysics';

export const DEFAULT_REAL_WORLD_CONFIG: RealWorldConfig = {
  ambient_temp_c: 25,
  enable_tolerance: true,
  enable_thermal_drift: true,
  enable_noise: true,
  enable_instrument_loading: true,
  mains_freq_hz: 50,
  mains_hum_vrms: 0.015,
  bandwidth_hz: 1e6,
};

function clampAmbient(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(85, n)) : DEFAULT_REAL_WORLD_CONFIG.ambient_temp_c;
}

function readInitialSettings(): RealWorldPhysicsSettings {
  if (typeof window === 'undefined') {
    return { includeRealWorld: false, config: DEFAULT_REAL_WORLD_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { includeRealWorld: false, config: DEFAULT_REAL_WORLD_CONFIG };
    const saved = JSON.parse(raw) as Partial<RealWorldPhysicsSettings>;
    const config: Partial<RealWorldConfig> = saved.config || {};
    return {
      includeRealWorld: saved.includeRealWorld === true,
      config: {
        ambient_temp_c: clampAmbient(config.ambient_temp_c),
        enable_tolerance: config.enable_tolerance !== false,
        enable_thermal_drift: config.enable_thermal_drift !== false,
        enable_noise: config.enable_noise !== false,
        enable_instrument_loading: config.enable_instrument_loading !== false,
        mains_freq_hz: config.mains_freq_hz === 60 ? 60 : 50,
        mains_hum_vrms: Number.isFinite(Number(config.mains_hum_vrms))
          ? Math.max(0, Number(config.mains_hum_vrms))
          : DEFAULT_REAL_WORLD_CONFIG.mains_hum_vrms,
        bandwidth_hz: Number.isFinite(Number(config.bandwidth_hz))
          ? Math.max(1, Number(config.bandwidth_hz))
          : DEFAULT_REAL_WORLD_CONFIG.bandwidth_hz,
        ...(Number.isInteger(config.seed) ? { seed: Number(config.seed) } : {}),
      },
    };
  } catch {
    return { includeRealWorld: false, config: DEFAULT_REAL_WORLD_CONFIG };
  }
}

let settings = readInitialSettings();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): RealWorldPhysicsSettings {
  return settings;
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function useRealWorldPhysicsSettings(): RealWorldPhysicsSettings {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function getRealWorldPhysicsSettings(): RealWorldPhysicsSettings {
  return settings;
}

export function updateRealWorldPhysicsSettings(
  patch: Partial<Omit<RealWorldPhysicsSettings, 'config'>> & { config?: Partial<RealWorldConfig> },
): void {
  settings = {
    includeRealWorld: patch.includeRealWorld ?? settings.includeRealWorld,
    config: {
      ...settings.config,
      ...patch.config,
      ambient_temp_c: clampAmbient(patch.config?.ambient_temp_c ?? settings.config.ambient_temp_c),
      mains_freq_hz: patch.config?.mains_freq_hz === 60 ? 60 : patch.config?.mains_freq_hz === 50
        ? 50
        : settings.config.mains_freq_hz,
    },
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
  emit();
}
