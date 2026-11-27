import React from 'react';
import {
  Volume2,
  VolumeX,
  Settings,
  LayoutGrid,
  Users,
  Bot,
  Trophy,
  Swords,
  Crosshair,
  Shield,
} from 'lucide-react';
import { getRankForPoints, type GameMode } from '../../shared/gameTypes.ts';
import type { PlayerProfileStats } from '../game/settingsStore.ts';

interface LobbyOverlayProps {
  playerName: string;
  onNameChange: (name: string) => void;
  roomCode: string;
  onRoomCodeChange: (code: string) => void;
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  serverConnected: boolean;
  serverLabel: string;
  preferOnline: boolean;
  onPreferOnlineChange: (online: boolean) => void;
  muted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenCustomHud: () => void;
  profile: PlayerProfileStats;
  onPlay: () => void;
}

const MODES: { id: GameMode; title: string; subtitle: string; icon: React.ReactNode }[] = [
  {
    id: 'BR',
    title: 'BR INDIA',
    subtitle: 'Full 3D India Map · Parachute & Storm',
    icon: <Crosshair className="h-4 w-4" />,
  },
  {
    id: 'CS_RANKED',
    title: 'CS RANKED',
    subtitle: '4v4 Clash Squad · Buy Store · First to 4',
    icon: <Shield className="h-4 w-4" />,
  },
  {
    id: 'LONE_WOLF',
    title: 'LONE WOLF',
    subtitle: '1v1 Iron Cage Duel · Rotating Guns',
    icon: <Swords className="h-4 w-4" />,
  },
];

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  playerName,
  onNameChange,
  roomCode,
  onRoomCodeChange,
  mode,
  onModeChange,
  serverConnected,
  serverLabel,
  preferOnline,
  onPreferOnlineChange,
  muted,
  onToggleMute,
  onOpenSettings,
  onOpenCustomHud,
  profile,
  onPlay,
}) => {
  const rank = getRankForPoints(profile.csRankPoints);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* TOP BAR (Free Fire Style: Profile + Rank + Utility Icons) */}
      <div className="pointer-events-auto flex items-center justify-between gap-4">
        {/* Left Player Card */}
        <div className="flex items-center gap-3 rounded-md border border-white/15 bg-[#0b1322]/90 px-3.5 py-2 shadow-lg">
          <div
            className="font-display flex h-10 w-10 items-center justify-center rounded border-2 text-sm font-bold"
            style={{ borderColor: rank.color, color: rank.color, backgroundColor: 'rgba(0,0,0,0.4)' }}
          >
            {rank.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="flex flex-col">
            <input
              type="text"
              maxLength={14}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              aria-label="Player Name"
              className="font-display w-36 border-b border-transparent bg-transparent text-sm font-bold text-white outline-none focus:border-amber-400"
            />
            <div className="flex items-center gap-2 text-[11px] text-slate-300 tabular-nums">
              <span style={{ color: rank.color }} className="font-semibold">
                {rank.name}
              </span>
              <span>·</span>
              <span>{profile.csRankPoints} RP</span>
              <span>·</span>
              <span className="flex items-center gap-1 text-amber-300">
                <Trophy className="h-3 w-3" /> {profile.brWins + profile.lwWins}
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <div className="hidden rounded border border-white/15 bg-[#0b1322]/90 px-3 py-1.5 text-xs font-medium sm:block">
            <span className={serverConnected ? 'text-emerald-400' : 'text-amber-300'}>
              {serverLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenCustomHud}
            className="font-display flex cursor-pointer items-center gap-1.5 rounded border border-white/15 bg-[#0b1322]/90 px-3 py-2 text-xs font-bold text-slate-100 hover:border-amber-400/60 hover:text-amber-300"
          >
            <LayoutGrid className="h-4 w-4" />
            <span className="hidden sm:inline">HUD</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="font-display flex cursor-pointer items-center gap-1.5 rounded border border-white/15 bg-[#0b1322]/90 px-3 py-2 text-xs font-bold text-slate-100 hover:border-amber-400/60 hover:text-amber-300"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">SETTINGS</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-white/15 bg-[#0b1322]/90 text-slate-200 hover:border-amber-400/60"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* MIDDLE ROW: Left Mode Panel + Unobstructed Center 3D Character */}
      <div className="flex items-end justify-between gap-4">
        {/* Left Mode & Room Selector */}
        <div className="pointer-events-auto flex w-64 flex-col gap-2 rounded-md border border-white/15 bg-[#0b1322]/90 p-3 shadow-xl sm:w-72">
          <div className="font-display text-[11px] font-bold tracking-wider text-amber-400">
            SELECT GAME MODE
          </div>

          <div className="flex flex-col gap-1.5">
            {MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onModeChange(m.id)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-white'
                      : 'border-white/10 bg-black/35 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <div className={active ? 'text-amber-400' : 'text-slate-400'}>{m.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xs font-bold tracking-wide">{m.title}</div>
                    <div className="truncate text-[10px] text-slate-400">{m.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Online vs Offline Switcher */}
          <div className="mt-1 flex items-center gap-1 rounded bg-black/45 p-1">
            <button
              type="button"
              onClick={() => onPreferOnlineChange(true)}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-1 rounded py-1.5 text-[11px] font-bold transition-colors ${
                preferOnline ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3 w-3" />
              Online Room
            </button>
            <button
              type="button"
              onClick={() => onPreferOnlineChange(false)}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-1 rounded py-1.5 text-[11px] font-bold transition-colors ${
                !preferOnline ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Bot className="h-3 w-3" />
              Offline Bots
            </button>
          </div>

          {preferOnline && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-400">ROOM</span>
              <input
                type="text"
                maxLength={14}
                value={roomCode}
                onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
                placeholder="INDIA-1"
                className="font-display flex-1 rounded border border-white/15 bg-black/45 px-2.5 py-1.5 text-xs font-bold tracking-wider text-amber-300 uppercase outline-none focus:border-amber-400"
              />
            </div>
          )}
        </div>

        {/* Bottom-Right Free Fire Slanted START CTA */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="rounded border border-white/10 bg-[#0b1322]/85 px-3 py-1 text-[11px] text-slate-300">
            PC: Click to aim · WASD Move · Shift Run · C Crouch · Q Gloo · E Med · R-Click Scope
          </div>

          <button
            type="button"
            onClick={onPlay}
            style={{ clipPath: 'polygon(8% 0%, 100% 0%, 92% 100%, 0% 100%)' }}
            className="font-display cursor-pointer bg-gradient-to-b from-amber-400 to-orange-600 px-14 py-3.5 text-2xl font-bold tracking-widest text-slate-950 shadow-[0_6px_28px_rgba(245,158,11,0.45)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            START
          </button>
        </div>
      </div>
    </div>
  );
};
