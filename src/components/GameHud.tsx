import React, { useRef } from 'react';
import { Volume2, VolumeX, Shield, Heart, Crosshair } from 'lucide-react';
import type { HudSnapshot, KillFeedItem } from '../../shared/gameTypes.ts';

interface GameHudProps {
  hud: HudSnapshot;
  hitPopup: { text: string; isHead: boolean } | null;
  killFeed: KillFeedItem[];
  isMobile: boolean;
  pointerLocked: boolean;
  muted: boolean;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  onToggleMute: () => void;
  onRequestLock: () => void;
  onSelectSlot: (slot: 0 | 1) => void;
  onJoyMove: (dx: number, dy: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFireChange: (firing: boolean) => void;
  onToggleScope: () => void;
  onJump: () => void;
  onDeployGloo: () => void;
  onUseMedkit: () => void;
  onReload: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  hitPopup,
  killFeed,
  isMobile,
  pointerLocked,
  muted,
  minimapRef,
  onToggleMute,
  onRequestLock,
  onSelectSlot,
  onJoyMove,
  onLookDelta,
  onFireChange,
  onToggleScope,
  onJump,
  onDeployGloo,
  onUseMedkit,
  onReload,
}) => {
  const moveJoyRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const moveTouchId = useRef<number | null>(null);
  const lookTouchRef = useRef<{ id: number | null; lx: number; ly: number }>({
    id: null,
    lx: 0,
    ly: 0,
  });

  const handleJoyStart = (e: React.TouchEvent) => {
    e.preventDefault();
    moveTouchId.current = e.changedTouches[0].identifier;
  };

  const handleJoyMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const joy = moveJoyRef.current;
    const knob = moveKnobRef.current;
    if (!joy || !knob) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === moveTouchId.current) {
        const r = joy.getBoundingClientRect();
        let dx = t.clientX - (r.left + r.width / 2);
        let dy = t.clientY - (r.top + r.height / 2);
        const maxR = r.width / 2 - 12;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        onJoyMove(dx / maxR, dy / maxR);
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === moveTouchId.current) {
        moveTouchId.current = null;
        if (moveKnobRef.current) {
          moveKnobRef.current.style.transform = 'translate(0px, 0px)';
        }
        onJoyMove(0, 0);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    lookTouchRef.current = { id: t.identifier, lx: t.clientX, ly: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchRef.current.id) {
        onLookDelta(
          (t.clientX - lookTouchRef.current.lx) * 0.006,
          (t.clientY - lookTouchRef.current.ly) * 0.005
        );
        lookTouchRef.current.lx = t.clientX;
        lookTouchRef.current.ly = t.clientY;
      }
    }
  };

  const handleLookEnd = () => {
    lookTouchRef.current.id = null;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      {/* Center Crosshair */}
      <div
        className={`pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 ${
          hud.scoped ? 'scale-75' : 'scale-100'
        }`}
      >
        <div className="relative h-6 w-6">
          <span className="absolute left-1/2 top-0.5 h-2 w-0.5 -translate-x-1/2 bg-white/90" />
          <span className="absolute bottom-0.5 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-white/90" />
          <span className="absolute left-0.5 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-white/90" />
          <span className="absolute right-0.5 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-white/90" />
          <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400" />
        </div>
      </div>

      {/* Hit Damage Popup */}
      {hitPopup && (
        <div
          className={`font-display pointer-events-none fixed left-1/2 top-[43%] z-20 -translate-x-1/2 -translate-y-1/2 text-2xl font-bold drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
            hitPopup.isHead ? 'text-rose-400' : 'text-white'
          }`}
        >
          {hitPopup.text}
        </div>
      )}

      {/* Top Left: Minimap + Current Landmark */}
      <div className="absolute left-3 top-3 flex flex-col gap-1.5">
        <canvas
          ref={minimapRef}
          width={120}
          height={120}
          className="rounded-lg border border-white/25 bg-[#080e1a]/88"
        />
        <div className="rounded-md border border-white/15 bg-[#080e1a]/88 px-2 py-1 text-[11px] font-medium text-slate-200">
          {hud.cityName}
        </div>
      </div>

      {/* Top Center: Zone Status */}
      <div className="absolute left-1/2 top-3 -translate-x-1/2">
        <div
          className={`font-display rounded-lg border px-3.5 py-1.5 text-xs font-bold tracking-wide whitespace-nowrap ${
            hud.outsideZone
              ? 'border-rose-500 bg-rose-950/92 text-rose-200'
              : 'border-white/15 bg-[#080e1a]/88 text-slate-100'
          }`}
        >
          {hud.outsideZone
            ? `OUTSIDE SAFE ZONE · -${hud.zoneDmg} HP/s`
            : hud.zoneShrinking
              ? `SAFE ZONE ${hud.zonePhase} SHRINKING · ${hud.zoneTimer}s`
              : `SAFE ZONE ${hud.zonePhase} · ${hud.zoneTimer}s`}
        </div>
        {hud.parachuting && (
          <div className="mt-1.5 text-center text-xs font-semibold text-amber-300 drop-shadow">
            Parachuting · Altitude {hud.altitude}m
          </div>
        )}
      </div>

      {/* Top Right: Alive / Kills / Mute + Kill Feed */}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="font-display rounded-lg border border-white/15 bg-[#080e1a]/88 px-3 py-1.5 text-xs font-bold tabular-nums text-slate-200">
            ALIVE <span className="ml-1 text-sm text-amber-400">{hud.aliveCount}</span>
          </div>
          <div className="font-display rounded-lg border border-white/15 bg-[#080e1a]/88 px-3 py-1.5 text-xs font-bold tabular-nums text-slate-200">
            KILLS <span className="ml-1 text-sm text-amber-400">{hud.kills}</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#080e1a]/88 text-slate-200 hover:bg-slate-800"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex flex-col items-end gap-1">
          {killFeed.map((item) => (
            <div
              key={item.id}
              className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                item.isSelf
                  ? 'border-amber-400/50 bg-amber-950/85 text-amber-200'
                  : 'border-white/10 bg-[#080e1a]/82 text-slate-200'
              }`}
            >
              {item.text}
            </div>
          ))}
        </div>
      </div>

      {/* PC Pointer Lock Hint */}
      {!isMobile && !pointerLocked && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={onRequestLock}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-400/50 bg-[#080e1a]/92 px-4 py-2 text-xs font-semibold text-amber-300 shadow-lg hover:bg-slate-900"
          >
            <Crosshair className="h-3.5 w-3.5" />
            Click game to lock aim · WASD Move · Q Gloo · E Medkit · R-Click Scope
          </button>
        </div>
      )}

      {/* Bottom Bar: Vitals + Weapon Slots + Quick Actions */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2">
        {/* Vitals */}
        <div className="w-44 rounded-lg border border-white/15 bg-[#080e1a]/90 p-2.5">
          <div className="mb-1.5 flex items-center gap-2 text-[10px] font-bold tabular-nums text-sky-300">
            <Shield className="h-3 w-3 shrink-0" />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
              />
            </div>
            <span className="w-6 text-right">{hud.armor}</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-bold tabular-nums text-emerald-300">
            <Heart className="h-3 w-3 shrink-0" />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
              />
            </div>
            <span className="w-6 text-right">{hud.hp}</span>
          </div>
        </div>

        {/* Weapon Slots */}
        {[0, 1].map((idx) => {
          const slotIdx = idx as 0 | 1;
          const w = hud.weapons[slotIdx];
          const active = hud.activeSlot === slotIdx;
          return (
            <button
              key={slotIdx}
              type="button"
              onClick={() => onSelectSlot(slotIdx)}
              className={`min-w-[92px] cursor-pointer rounded-lg border-2 px-3 py-2 text-left transition-colors ${
                active
                  ? 'border-amber-400 bg-amber-950/80'
                  : 'border-white/15 bg-[#080e1a]/90 hover:border-white/30'
              }`}
            >
              <div className="font-display text-xs font-bold text-white">
                {w ? w.name : 'Empty'}
              </div>
              <div className="font-display text-[11px] font-semibold tabular-nums text-amber-400">
                {w ? (w.reloading ? 'Reloading...' : `${w.ammo}/${w.mag}`) : '--'}
              </div>
            </button>
          );
        })}

        {/* Desktop Quick Utility Buttons (Q Gloo / E Med) */}
        {!isMobile && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onDeployGloo}
              className="font-display cursor-pointer rounded-lg border border-cyan-400/50 bg-[#080e1a]/90 px-2.5 py-2 text-xs font-bold tabular-nums text-cyan-300 hover:bg-cyan-950/60"
            >
              GLOO [Q] · {hud.glooWalls}
            </button>
            <button
              type="button"
              onClick={onUseMedkit}
              className="font-display cursor-pointer rounded-lg border border-emerald-400/50 bg-[#080e1a]/90 px-2.5 py-2 text-xs font-bold tabular-nums text-emerald-300 hover:bg-emerald-950/60"
            >
              MED [E] · {hud.medkits}
            </button>
          </div>
        )}
      </div>

      {/* Mobile Touch Controls */}
      {isMobile && (
        <div className="pointer-events-none fixed inset-0 z-15">
          <div
            onTouchStart={handleLookStart}
            onTouchMove={handleLookMove}
            onTouchEnd={handleLookEnd}
            className="pointer-events-auto absolute right-0 top-0 h-full w-[55%] touch-none"
          />

          <div
            ref={moveJoyRef}
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
            className="pointer-events-auto absolute bottom-5 left-4 h-28 w-28 touch-none rounded-full border-2 border-white/25 bg-white/10"
          >
            <div
              ref={moveKnobRef}
              className="pointer-events-none absolute left-1/2 top-1/2 -ml-6 -mt-6 h-12 w-12 rounded-full border-2 border-white bg-white/45"
            />
          </div>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onFireChange(true);
            }}
            onTouchEnd={() => onFireChange(false)}
            className="font-display pointer-events-auto absolute bottom-6 right-6 z-20 flex h-20 w-20 touch-none items-center justify-center rounded-full border-2 border-white bg-rose-600/85 text-sm font-bold text-white"
          >
            FIRE
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onToggleScope();
            }}
            className="font-display pointer-events-auto absolute bottom-30 right-6 z-20 flex h-13 w-13 touch-none items-center justify-center rounded-full border-2 border-amber-400 bg-[#080e1a]/85 text-[11px] font-bold text-amber-300"
          >
            SCOPE
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onJump();
            }}
            className="font-display pointer-events-auto absolute bottom-28 right-28 z-20 flex h-13 w-13 touch-none items-center justify-center rounded-full border-2 border-white/75 bg-[#080e1a]/85 text-[11px] font-bold text-white"
          >
            JUMP
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onDeployGloo();
            }}
            className="font-display pointer-events-auto absolute bottom-8 right-28 z-20 flex h-14 w-14 touch-none flex-col items-center justify-center rounded-full border-2 border-cyan-400 bg-[#080e1a]/85 text-[10px] font-bold tabular-nums text-cyan-300"
          >
            <span>GLOO</span>
            <span>{hud.glooWalls}</span>
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onUseMedkit();
            }}
            className="font-display pointer-events-auto absolute bottom-6 left-36 z-20 flex h-13 w-13 touch-none flex-col items-center justify-center rounded-full border-2 border-emerald-400 bg-[#080e1a]/85 text-[10px] font-bold tabular-nums text-emerald-300"
          >
            <span>MED</span>
            <span>{hud.medkits}</span>
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onReload();
            }}
            className="font-display pointer-events-auto absolute bottom-44 right-22 z-20 flex h-11 w-11 touch-none items-center justify-center rounded-full border-2 border-white/70 bg-[#080e1a]/85 text-[10px] font-bold text-white"
          >
            RLD
          </button>
        </div>
      )}
    </div>
  );
};
