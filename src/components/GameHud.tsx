import React, { useRef } from 'react';
import {
  Volume2,
  VolumeX,
  Settings,
  Shield,
  Heart,
  Crosshair,
  ShoppingBag,
  LogOut,
} from 'lucide-react';
import type {
  CustomHudLayout,
  HudButtonId,
  HudSnapshot,
  KillFeedItem,
} from '../../shared/gameTypes.ts';

interface GameHudProps {
  hud: HudSnapshot;
  hudLayout: CustomHudLayout;
  hitPopup: { text: string; isHead: boolean } | null;
  roundBanner: string | null;
  killFeed: KillFeedItem[];
  showTouchControls: boolean;
  showFps: boolean;
  isMobile: boolean;
  pointerLocked: boolean;
  muted: boolean;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenCsShop: () => void;
  onExitMatch: () => void;
  onRequestLock: () => void;
  onSelectSlot: (slot: 0 | 1) => void;
  onJoyMove: (dx: number, dy: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFireChange: (firing: boolean) => void;
  onToggleScope: () => void;
  onToggleSprint: () => void;
  onToggleCrouch: () => void;
  onJump: () => void;
  onDeployGloo: () => void;
  onUseMedkit: () => void;
  onReload: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  hudLayout,
  hitPopup,
  roundBanner,
  killFeed,
  showTouchControls,
  showFps,
  isMobile,
  pointerLocked,
  muted,
  minimapRef,
  onToggleMute,
  onOpenSettings,
  onOpenCsShop,
  onExitMatch,
  onRequestLock,
  onSelectSlot,
  onJoyMove,
  onLookDelta,
  onFireChange,
  onToggleScope,
  onToggleSprint,
  onToggleCrouch,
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

  const placementStyle = (id: HudButtonId, sizePx: number): React.CSSProperties => {
    const cfg = hudLayout[id];
    return {
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      width: `${sizePx}px`,
      height: `${sizePx}px`,
      opacity: cfg.opacity,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
    };
  };

  const rs = hud.roundState;

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      {/* Center Crosshair */}
      <div
        className={`pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 ${
          hud.scoped ? 'scale-75' : hud.sprinting ? 'scale-125' : 'scale-100'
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

      {/* Round Banner (CS Ranked / Lone Wolf) */}
      {roundBanner && (
        <div className="pointer-events-none fixed left-1/2 top-[22%] z-20 -translate-x-1/2">
          <div
            style={{ clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)' }}
            className="font-display bg-gradient-to-r from-amber-500 to-orange-600 px-8 py-2 text-xl font-bold tracking-widest text-slate-950 shadow-xl"
          >
            {roundBanner}
          </div>
        </div>
      )}

      {/* TOP LEFT: Minimap + City Name + FPS */}
      <div className="absolute left-3 top-2.5 flex items-start gap-2.5">
        <canvas
          ref={minimapRef}
          width={112}
          height={112}
          className="rounded border border-white/25 bg-[#080e1a]/90"
        />
        <div className="flex flex-col gap-1">
          <div className="rounded border border-white/15 bg-[#080e1a]/88 px-2.5 py-1 text-[11px] font-semibold text-slate-100">
            {hud.cityName}
          </div>
          {showFps && (
            <div className="font-display self-start rounded border border-white/10 bg-[#080e1a]/85 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-400">
              {hud.fps} FPS
            </div>
          )}
        </div>
      </div>

      {/* TOP CENTER: BR Zone OR CS/LoneWolf Round Scoreboard */}
      <div className="absolute left-1/2 top-2.5 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {rs ? (
          <div className="flex items-center gap-3 rounded border border-white/15 bg-[#080e1a]/92 px-4 py-1.5 shadow-lg">
            <div className="font-display text-sm font-bold tabular-nums text-sky-400">
              BLUE {rs.teamScore}
            </div>
            <div className="flex flex-col items-center border-x border-white/15 px-3">
              <span className="font-display text-[10px] font-bold text-amber-400">
                ROUND {rs.round}/{rs.maxRounds}
              </span>
              <span className="font-display text-xs font-bold tabular-nums text-white">
                {rs.phase === 'buy'
                  ? `BUY ${Math.ceil(rs.timer)}s`
                  : hud.zoneShrinking
                    ? 'ZONE CLOSING'
                    : `${hud.zoneTimer}s`}
              </span>
            </div>
            <div className="font-display text-sm font-bold tabular-nums text-rose-400">
              {rs.enemyScore} RED
            </div>
          </div>
        ) : (
          <div
            className={`font-display rounded border px-3.5 py-1.5 text-xs font-bold tracking-wide whitespace-nowrap ${
              hud.outsideZone
                ? 'border-rose-500 bg-rose-950/92 text-rose-200'
                : 'border-white/15 bg-[#080e1a]/90 text-slate-100'
            }`}
          >
            {hud.outsideZone
              ? `OUTSIDE SAFE ZONE · -${hud.zoneDmg} HP/s`
              : hud.zoneShrinking
                ? `ZONE ${hud.zonePhase} SHRINKING · ${hud.zoneTimer}s`
                : `SAFE ZONE ${hud.zonePhase} · ${hud.zoneTimer}s`}
          </div>
        )}

        {hud.parachuting && (
          <div className="font-display text-xs font-bold text-amber-300 drop-shadow">
            PARACHUTING · {hud.altitude}m
          </div>
        )}

        {rs?.mode === 'CS_RANKED' && rs.phase === 'buy' && (
          <button
            type="button"
            onClick={onOpenCsShop}
            className="font-display pointer-events-auto flex cursor-pointer items-center gap-1.5 rounded border border-amber-400 bg-amber-500 px-3.5 py-1 text-xs font-bold text-slate-950 shadow-lg hover:bg-amber-400"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            OPEN CS STORE · ${rs.csCash}
          </button>
        )}
      </div>

      {/* TOP RIGHT: Free Fire Slanted Alive/Kills + Settings/Mute/Exit + Kill Feed */}
      <div className="absolute right-3 top-2.5 flex flex-col items-end gap-1.5">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="font-display flex items-center gap-3 rounded border border-white/15 bg-[#080e1a]/90 px-3 py-1.5 text-xs font-bold tabular-nums text-slate-200">
            <span>
              ALIVE <span className="ml-1 text-sm text-amber-400">{hud.aliveCount}</span>
            </span>
            <span className="text-white/20">|</span>
            <span>
              KILLS <span className="ml-1 text-sm text-amber-400">{hud.kills}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-white/15 bg-[#080e1a]/90 text-slate-200 hover:border-amber-400/60"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-white/15 bg-[#080e1a]/90 text-slate-200 hover:border-amber-400/60"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onExitMatch}
            aria-label="Leave Match"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-white/15 bg-[#080e1a]/90 text-slate-200 hover:bg-rose-600/80"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col items-end gap-1">
          {killFeed.map((item) => (
            <div
              key={item.id}
              className={`rounded border px-2.5 py-0.5 text-[11px] font-semibold ${
                item.isSelf
                  ? 'border-amber-400/50 bg-amber-950/90 text-amber-200'
                  : 'border-white/10 bg-[#080e1a]/85 text-slate-200'
              }`}
            >
              {item.text}
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT SIDE: Free Fire Weapon Cards */}
      <div className="pointer-events-auto absolute right-3 top-24 flex flex-col gap-1.5">
        {[0, 1].map((idx) => {
          const slotIdx = idx as 0 | 1;
          const w = hud.weapons[slotIdx];
          const active = hud.activeSlot === slotIdx;
          return (
            <button
              key={slotIdx}
              type="button"
              onClick={() => onSelectSlot(slotIdx)}
              style={{ clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)' }}
              className={`min-w-[126px] cursor-pointer border-l-4 px-3.5 py-1.5 text-left transition-colors ${
                active
                  ? 'border-l-amber-400 bg-amber-500/25'
                  : 'border-l-slate-500 bg-[#080e1a]/88 hover:bg-slate-900'
              }`}
            >
              <div className="font-display text-xs font-bold text-white">
                {w ? w.name : 'Empty Slot'}
              </div>
              <div className="font-display text-[11px] font-bold tabular-nums text-amber-400">
                {w ? (w.reloading ? 'Reloading...' : `${w.ammo} / ${w.mag}`) : '--'}
              </div>
            </button>
          );
        })}
      </div>

      {/* BOTTOM CENTER: Free Fire HP + EP + Armor Bars & Desktop Run/Gloo/Med */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2.5">
        <div className="w-60 rounded border border-white/15 bg-[#080e1a]/90 px-3 py-2">
          <div className="mb-1 flex items-center gap-2 text-[10px] font-bold tabular-nums text-sky-300">
            <Shield className="h-3 w-3 shrink-0" />
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
              />
            </div>
            <span className="w-7 text-right">{hud.armor}</span>
          </div>

          <div className="mb-1 flex items-center gap-2 text-[10px] font-bold tabular-nums text-amber-300">
            <span className="w-3 text-center text-[9px]">EP</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
              <div className="h-full bg-amber-400" style={{ width: `${hud.ep}%` }} />
            </div>
            <span className="w-7 text-right">{hud.ep}</span>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-bold tabular-nums text-white">
            <Heart className="h-3 w-3 shrink-0 text-emerald-400" />
            <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-white/15">
              <div
                className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
              />
            </div>
            <span className="font-display w-7 text-right text-xs">{hud.hp}</span>
          </div>
        </div>

        {!showTouchControls && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSprint}
              className={`font-display cursor-pointer rounded border px-2.5 py-2 text-xs font-bold ${
                hud.sprinting
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-white/20 bg-[#080e1a]/90 text-slate-200'
              }`}
            >
              RUN [SHIFT]
            </button>
            <button
              type="button"
              onClick={onToggleCrouch}
              className={`font-display cursor-pointer rounded border px-2.5 py-2 text-xs font-bold ${
                hud.crouching
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-white/20 bg-[#080e1a]/90 text-slate-200'
              }`}
            >
              CROUCH [C]
            </button>
            <button
              type="button"
              onClick={onDeployGloo}
              className="font-display cursor-pointer rounded border border-cyan-400/60 bg-[#080e1a]/90 px-2.5 py-2 text-xs font-bold tabular-nums text-cyan-300"
            >
              GLOO [Q] · {hud.glooWalls}
            </button>
            <button
              type="button"
              onClick={onUseMedkit}
              className="font-display cursor-pointer rounded border border-emerald-400/60 bg-[#080e1a]/90 px-2.5 py-2 text-xs font-bold tabular-nums text-emerald-300"
            >
              MED [E] · {hud.medkits}
            </button>
          </div>
        )}
      </div>

      {/* PC Pointer Lock Prompt */}
      {!isMobile && !pointerLocked && (
        <div className="pointer-events-auto absolute bottom-20 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={onRequestLock}
            className="flex cursor-pointer items-center gap-2 rounded border border-amber-400/50 bg-[#080e1a]/92 px-4 py-1.5 text-xs font-semibold text-amber-300 shadow-lg hover:bg-slate-900"
          >
            <Crosshair className="h-3.5 w-3.5" />
            Click arena to lock mouse aim · Shift Run · C Crouch · Q Gloo · E Med · R-Click Scope
          </button>
        </div>
      )}

      {/* CUSTOMIZABLE TOUCH HUD OVERLAY */}
      {showTouchControls && (
        <div className="pointer-events-none fixed inset-0 z-15">
          {isMobile && (
            <div
              onTouchStart={handleLookStart}
              onTouchMove={handleLookMove}
              onTouchEnd={handleLookEnd}
              className="pointer-events-auto absolute right-0 top-0 h-full w-[55%] touch-none"
            />
          )}

          {/* Move Joystick */}
          <div
            ref={moveJoyRef}
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
            style={placementStyle('joy', 108)}
            className="pointer-events-auto absolute touch-none rounded-full border-2 border-white/30 bg-white/10"
          >
            <div
              ref={moveKnobRef}
              className="pointer-events-none absolute left-1/2 top-1/2 -ml-6 -mt-6 h-12 w-12 rounded-full border-2 border-white bg-white/45"
            />
          </div>

          {/* RUN Button */}
          <button
            type="button"
            onClick={onToggleSprint}
            onTouchStart={(e) => {
              e.preventDefault();
              onToggleSprint();
            }}
            style={placementStyle('run', 52)}
            className={`font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 text-[11px] font-bold ${
              hud.sprinting
                ? 'border-amber-300 bg-amber-500 text-slate-950'
                : 'border-amber-400/80 bg-[#080e1a]/88 text-amber-300'
            }`}
          >
            RUN
          </button>

          {/* MED Button */}
          <button
            type="button"
            onClick={onUseMedkit}
            onTouchStart={(e) => {
              e.preventDefault();
              onUseMedkit();
            }}
            style={placementStyle('med', 52)}
            className="font-display pointer-events-auto absolute z-20 flex touch-none flex-col items-center justify-center rounded-full border-2 border-emerald-400 bg-[#080e1a]/88 text-[10px] font-bold tabular-nums text-emerald-300"
          >
            <span>MED</span>
            <span>{hud.medkits}</span>
          </button>

          {/* GLOO Button */}
          <button
            type="button"
            onClick={onDeployGloo}
            onTouchStart={(e) => {
              e.preventDefault();
              onDeployGloo();
            }}
            style={placementStyle('gloo', 56)}
            className="font-display pointer-events-auto absolute z-20 flex touch-none flex-col items-center justify-center rounded-full border-2 border-cyan-400 bg-[#080e1a]/88 text-[10px] font-bold tabular-nums text-cyan-300"
          >
            <span>GLOO</span>
            <span>{hud.glooWalls}</span>
          </button>

          {/* CROUCH Button */}
          <button
            type="button"
            onClick={onToggleCrouch}
            onTouchStart={(e) => {
              e.preventDefault();
              onToggleCrouch();
            }}
            style={placementStyle('crouch', 50)}
            className={`font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 text-[10px] font-bold ${
              hud.crouching
                ? 'border-amber-300 bg-amber-500 text-slate-950'
                : 'border-white/75 bg-[#080e1a]/88 text-white'
            }`}
          >
            CROUCH
          </button>

          {/* JUMP Button */}
          <button
            type="button"
            onClick={onJump}
            onTouchStart={(e) => {
              e.preventDefault();
              onJump();
            }}
            style={placementStyle('jump', 52)}
            className="font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 border-white/75 bg-[#080e1a]/88 text-[11px] font-bold text-white"
          >
            JUMP
          </button>

          {/* RELOAD Button */}
          <button
            type="button"
            onClick={onReload}
            onTouchStart={(e) => {
              e.preventDefault();
              onReload();
            }}
            style={placementStyle('reload', 46)}
            className="font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 border-white/70 bg-[#080e1a]/88 text-[10px] font-bold text-white"
          >
            RLD
          </button>

          {/* SCOPE Button */}
          <button
            type="button"
            onClick={onToggleScope}
            onTouchStart={(e) => {
              e.preventDefault();
              onToggleScope();
            }}
            style={placementStyle('scope', 54)}
            className={`font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 text-[11px] font-bold ${
              hud.scoped
                ? 'border-amber-300 bg-amber-500 text-slate-950'
                : 'border-amber-400 bg-[#080e1a]/88 text-amber-300'
            }`}
          >
            SCOPE
          </button>

          {/* FIRE Button */}
          <button
            type="button"
            onMouseDown={() => onFireChange(true)}
            onMouseUp={() => onFireChange(false)}
            onTouchStart={(e) => {
              e.preventDefault();
              onFireChange(true);
            }}
            onTouchEnd={() => onFireChange(false)}
            style={placementStyle('fire', 74)}
            className="font-display pointer-events-auto absolute z-20 flex touch-none items-center justify-center rounded-full border-2 border-white bg-rose-600/88 text-sm font-bold text-white shadow-lg"
          >
            FIRE
          </button>
        </div>
      )}
    </div>
  );
};
