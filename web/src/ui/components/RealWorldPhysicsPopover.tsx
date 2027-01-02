import React, { useState } from 'react';
import { Activity, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import {
  updateRealWorldPhysicsSettings,
  useRealWorldPhysicsSettings,
} from '../../core/api/realWorldPhysicsSettings';

export const RealWorldPhysicsPopover: React.FC = () => {
  const settings = useRealWorldPhysicsSettings();
  const [open, setOpen] = useState(false);
  const { config } = settings;

  const updateConfig = (key: keyof typeof config, value: boolean | number) => {
    updateRealWorldPhysicsSettings({ config: { [key]: value } });
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        data-testid="physics-settings-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
          settings.includeRealWorld
            ? 'border-amber-400/45 bg-amber-950/35 text-amber-200'
            : 'border-slate-600/50 bg-slate-900/60 text-slate-300 hover:text-white'
        }`}
        title="Configure ideal or real-world component and instrument physics"
      >
        <Activity className="h-3.5 w-3.5" />
        {settings.includeRealWorld ? 'Real-World' : 'Ideal'}
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>

      {open && (
        <div
          data-testid="physics-settings-popover"
          className="absolute right-0 top-full z-[80] mt-2 w-72 rounded-lg border border-[#26344d] bg-[#0b1220] p-3 text-slate-200 shadow-2xl"
        >
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold">
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
            Real-World Physics
          </div>
          <div className="mb-2 grid grid-cols-2 gap-1 rounded-md border border-[#26344d] bg-[#070c17] p-1">
            {[
              { label: 'Ideal', value: false },
              { label: 'Real-World', value: true },
            ].map(({ label, value }) => (
              <button
                key={label}
                type="button"
                aria-pressed={settings.includeRealWorld === value}
                onClick={() => updateRealWorldPhysicsSettings({ includeRealWorld: value })}
                className={`rounded px-2 py-1 text-[10px] font-semibold ${
                  settings.includeRealWorld === value
                    ? value ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-700/70 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {settings.includeRealWorld && (
            <div className="space-y-2 border-t border-[#1e293b] pt-2">
              {([
                ['enable_noise', 'Thermal & shot noise'],
                ['enable_tolerance', 'Component tolerances'],
                ['enable_thermal_drift', 'Thermal drift'],
                ['enable_instrument_loading', 'Instrument loading (10 MΩ / 1x-10x probe)'],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={config[key]}
                    onChange={(event) => updateConfig(key, event.target.checked)}
                    className="accent-amber-400"
                  />
                </label>
              ))}

              <label className="block text-[10px] text-slate-300">
                <span className="flex justify-between">
                  <span>Ambient temperature</span>
                  <span className="font-mono text-amber-200">{config.ambient_temp_c.toFixed(0)} °C</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="85"
                  step="1"
                  value={config.ambient_temp_c}
                  onChange={(event) => updateConfig('ambient_temp_c', Number(event.target.value))}
                  className="mt-1 w-full accent-amber-400"
                  aria-label="Ambient temperature in degrees Celsius"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                <span>Mains frequency</span>
                <select
                  value={config.mains_freq_hz}
                  onChange={(event) => updateConfig('mains_freq_hz', Number(event.target.value))}
                  className="rounded border border-[#26344d] bg-[#070c17] px-2 py-1 text-[10px] text-slate-200"
                >
                  <option value={50}>50 Hz</option>
                  <option value={60}>60 Hz</option>
                </select>
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
