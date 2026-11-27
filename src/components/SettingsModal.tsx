import React, { useState } from 'react';
import { X, Sliders, Monitor, Crosshair, Volume2, LayoutGrid } from 'lucide-react';
import type { GameSettings, GraphicsPreset } from '../../shared/gameTypes.ts';
import { DEFAULT_SETTINGS } from '../game/settingsStore.ts';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onOpenCustomHud: () => void;
  onClose: () => void;
}

type SettingsTab = 'display' | 'sensitivity' | 'controls' | 'sound';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onOpenCustomHud,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('display');

  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'display', label: 'Display', icon: <Monitor className="h-4 w-4" /> },
    { id: 'sensitivity', label: 'Sensitivity', icon: <Crosshair className="h-4 w-4" /> },
    { id: 'controls', label: 'Controls', icon: <Sliders className="h-4 w-4" /> },
    { id: 'sound', label: 'Sound', icon: <Volume2 className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
      <div className="flex h-[min(86vh,460px)] w-[min(92vw,760px)] flex-col overflow-hidden rounded-lg border border-amber-400/35 bg-[#0c1322] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#121c30] px-5 py-3">
          <div className="font-display text-lg font-bold tracking-wider text-amber-400">
            SETTINGS
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_SETTINGS })}
              className="cursor-pointer rounded border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-white/10"
            >
              Reset Default
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-rose-600/80"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Free Fire Sidebar Tabs + Right Options */}
        <div className="flex flex-1 overflow-hidden">
          <div className="flex w-40 shrink-0 flex-col gap-1 border-r border-white/10 bg-[#090f1b] p-2.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`font-display flex cursor-pointer items-center gap-2.5 rounded px-3 py-2.5 text-left text-xs font-bold tracking-wide transition-colors ${
                  tab === t.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {tab === 'display' && (
              <div className="flex flex-col gap-5">
                <div>
                  <div className="mb-2 text-xs font-semibold text-slate-300">Graphics Quality</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['smooth', 'standard', 'ultra'] as GraphicsPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => update({ graphics: preset })}
                        className={`font-display cursor-pointer rounded border py-2.5 text-xs font-bold uppercase transition-colors ${
                          settings.graphics === preset
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-white/15 bg-black/30 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Real-Time Shadows</div>
                    <div className="text-xs text-slate-400">Dynamic sunlight shadows on buildings and players</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ shadows: !settings.shadows })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      settings.shadows ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.shadows ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Show FPS Counter</div>
                    <div className="text-xs text-slate-400">Display frame rate in top corner</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ showFps: !settings.showFps })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      settings.showFps ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.showFps ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {tab === 'sensitivity' && (
              <div className="flex flex-col gap-5">
                <div className="rounded border border-white/10 bg-black/25 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">General Camera Sensitivity</span>
                    <span className="font-display text-sm font-bold tabular-nums text-amber-400">
                      {Math.round(settings.generalSensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.05}
                    value={settings.generalSensitivity}
                    onChange={(e) => update({ generalSensitivity: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="rounded border border-white/10 bg-black/25 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Scope / Red Dot Sensitivity</span>
                    <span className="font-display text-sm font-bold tabular-nums text-amber-400">
                      {Math.round(settings.scopeSensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.8}
                    step={0.05}
                    value={settings.scopeSensitivity}
                    onChange={(e) => update({ scopeSensitivity: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>
            )}

            {tab === 'controls' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between rounded border border-amber-400/35 bg-amber-500/10 px-4 py-3">
                  <div>
                    <div className="text-sm font-bold text-amber-300">Custom HUD Layout</div>
                    <div className="text-xs text-slate-300">
                      Drag, resize, and adjust opacity of all combat buttons
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCustomHud}
                    className="font-display flex cursor-pointer items-center gap-1.5 rounded bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    CUSTOM HUD
                  </button>
                </div>

                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Aim Precision Assist</div>
                    <div className="text-xs text-slate-400">Subtle target tracking on touch controls</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ aimAssist: !settings.aimAssist })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      settings.aimAssist ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.aimAssist ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Auto-Sprint Toggle</div>
                    <div className="text-xs text-slate-400">Run button latches sprint until stopped</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ autoRunToggle: !settings.autoRunToggle })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      settings.autoRunToggle ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.autoRunToggle ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Show On-Screen Touch HUD</div>
                    <div className="text-xs text-slate-400">Display custom HUD buttons even on desktop</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ forceTouchHud: !settings.forceTouchHud })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      settings.forceTouchHud ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {settings.forceTouchHud ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {tab === 'sound' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between rounded border border-white/10 bg-black/25 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Game Sound Effects</div>
                    <div className="text-xs text-slate-400">Gunfire, reload clicks, hit markers, and heals</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ muted: !settings.muted })}
                    className={`font-display cursor-pointer rounded px-4 py-1.5 text-xs font-bold ${
                      !settings.muted ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {!settings.muted ? 'ENABLED' : 'MUTED'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
