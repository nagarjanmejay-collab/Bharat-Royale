import React, { useState } from 'react';
import { RotateCcw, Check, X } from 'lucide-react';
import type { CustomHudLayout, HudButtonId } from '../../shared/gameTypes.ts';
import { DEFAULT_HUD_LAYOUT } from '../game/settingsStore.ts';

interface CustomHudEditorProps {
  layout: CustomHudLayout;
  onSave: (next: CustomHudLayout) => void;
  onCancel: () => void;
}

const BUTTON_LABELS: Record<HudButtonId, { label: string; sizePx: number; color: string }> = {
  joy: { label: 'MOVE JOYSTICK', sizePx: 108, color: 'border-white/50 bg-white/15 text-white' },
  run: { label: 'RUN', sizePx: 52, color: 'border-amber-400 bg-[#080e1a]/90 text-amber-300' },
  med: { label: 'MED', sizePx: 52, color: 'border-emerald-400 bg-[#080e1a]/90 text-emerald-300' },
  gloo: { label: 'GLOO', sizePx: 56, color: 'border-cyan-400 bg-[#080e1a]/90 text-cyan-300' },
  crouch: { label: 'CROUCH', sizePx: 50, color: 'border-white/75 bg-[#080e1a]/90 text-white' },
  jump: { label: 'JUMP', sizePx: 52, color: 'border-white/75 bg-[#080e1a]/90 text-white' },
  reload: { label: 'RLD', sizePx: 46, color: 'border-white/70 bg-[#080e1a]/90 text-white' },
  scope: { label: 'SCOPE', sizePx: 54, color: 'border-amber-400 bg-[#080e1a]/90 text-amber-300' },
  fire: { label: 'FIRE', sizePx: 74, color: 'border-white bg-rose-600/85 text-white' },
};

export const CustomHudEditor: React.FC<CustomHudEditorProps> = ({
  layout,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<CustomHudLayout>(() => structuredClone(layout));
  const [selected, setSelected] = useState<HudButtonId>('fire');

  const handlePointerDown = (id: HudButtonId, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setSelected(id);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const xPct = Math.max(4, Math.min(96, (ev.clientX / window.innerWidth) * 100));
      const yPct = Math.max(8, Math.min(92, (ev.clientY / window.innerHeight) * 100));
      setDraft((prev) => ({
        ...prev,
        [id]: { ...prev[id], xPct, yPct },
      }));
    };

    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const sel = draft[selected];

  return (
    <div className="fixed inset-0 z-50 bg-black/65">
      {/* Top Toolbar */}
      <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-400/40 bg-[#0b1322]/95 px-4 py-2 shadow-xl">
        <span className="font-display text-xs font-bold tracking-wider text-amber-400">
          CUSTOM HUD · {BUTTON_LABELS[selected].label}
        </span>

        <div className="flex items-center gap-2 text-xs text-slate-200">
          <span>Size</span>
          <input
            type="range"
            min={0.6}
            max={1.6}
            step={0.05}
            value={sel.scale}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                [selected]: { ...prev[selected], scale: Number(e.target.value) },
              }))
            }
            className="w-24 accent-amber-400"
          />
          <span className="font-display w-9 tabular-nums">{Math.round(sel.scale * 100)}%</span>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-200">
          <span>Opacity</span>
          <input
            type="range"
            min={0.3}
            max={1.0}
            step={0.05}
            value={sel.opacity}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                [selected]: { ...prev[selected], opacity: Number(e.target.value) },
              }))
            }
            className="w-24 accent-amber-400"
          />
          <span className="font-display w-9 tabular-nums">{Math.round(sel.opacity * 100)}%</span>
        </div>

        <button
          type="button"
          onClick={() => setDraft(structuredClone(DEFAULT_HUD_LAYOUT))}
          className="flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/10"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-rose-600/80"
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </button>

        <button
          type="button"
          onClick={() => onSave(draft)}
          className="font-display flex cursor-pointer items-center gap-1 rounded bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <Check className="h-3.5 w-3.5" />
          SAVE
        </button>
      </div>

      {/* Draggable Buttons */}
      {(Object.keys(draft) as HudButtonId[]).map((id) => {
        const cfg = draft[id];
        const meta = BUTTON_LABELS[id];
        const isSel = selected === id;
        return (
          <button
            key={id}
            type="button"
            onPointerDown={(e) => handlePointerDown(id, e)}
            style={{
              left: `${cfg.xPct}%`,
              top: `${cfg.yPct}%`,
              width: `${meta.sizePx}px`,
              height: `${meta.sizePx}px`,
              opacity: cfg.opacity,
              transform: `translate(-50%, -50%) scale(${cfg.scale})`,
            }}
            className={`font-display absolute flex cursor-grab touch-none items-center justify-center rounded-full border-2 text-[11px] font-bold active:cursor-grabbing ${
              meta.color
            } ${isSel ? 'ring-4 ring-amber-400/70' : ''}`}
          >
            {meta.label}
          </button>
        );
      })}
    </div>
  );
};
