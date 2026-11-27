import React from 'react';
import { Volume2, VolumeX, Users, Bot } from 'lucide-react';

interface LobbyOverlayProps {
  playerName: string;
  onNameChange: (name: string) => void;
  roomCode: string;
  onRoomCodeChange: (code: string) => void;
  serverConnected: boolean;
  serverLabel: string;
  preferOnline: boolean;
  onPreferOnlineChange: (online: boolean) => void;
  muted: boolean;
  onToggleMute: () => void;
  onPlay: () => void;
}

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  playerName,
  onNameChange,
  roomCode,
  onRoomCodeChange,
  serverConnected,
  serverLabel,
  preferOnline,
  onPreferOnlineChange,
  muted,
  onToggleMute,
  onPlay,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onPlay();
  };

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col items-center justify-center p-4"
      style={{
        background:
          'radial-gradient(circle at 50% 45%, rgba(9, 17, 30, 0.56) 0%, rgba(6, 10, 18, 0.88) 100%)',
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#0b1322]/95 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-amber-400">
            INDIA BATTLEGROUNDS · 3D ARENA
          </span>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/10"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
          BHARAT ROYALE 3D
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          Drop into Delhi, Banaras, Jaipur, Nagpur, Mumbai, and Goa. Loot weapons, deploy Gloo Walls,
          and survive the shrinking storm.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
          <div>
            <label htmlFor="playerName" className="mb-1 block text-xs font-medium text-slate-300">
              Player Name
            </label>
            <input
              id="playerName"
              type="text"
              maxLength={14}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="DesiHero"
              className="w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2.5 text-sm font-semibold text-white outline-none transition-colors focus:border-amber-400"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-black/40 p-1">
            <button
              type="button"
              onClick={() => onPreferOnlineChange(true)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                preferOnline
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Online Room
            </button>
            <button
              type="button"
              onClick={() => onPreferOnlineChange(false)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                !preferOnline
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              Offline vs Bots
            </button>
          </div>

          {preferOnline && (
            <div>
              <label htmlFor="roomCode" className="mb-1 block text-xs font-medium text-slate-300">
                Room Code (share with friends)
              </label>
              <input
                id="roomCode"
                type="text"
                maxLength={14}
                value={roomCode}
                onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
                placeholder="INDIA-1"
                className="font-display w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2.5 text-sm font-bold tracking-wider text-amber-300 uppercase outline-none transition-colors focus:border-amber-400"
              />
            </div>
          )}

          <button
            type="submit"
            className="font-display mt-1 w-full cursor-pointer rounded-lg bg-amber-500 px-6 py-3 text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-400 active:scale-[0.99]"
          >
            PLAY 3D MATCH
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-400">
          <span className={serverConnected ? 'text-emerald-400' : 'text-amber-300'}>
            {serverLabel}
          </span>
          <span>WASD Move · Q Gloo · E Med · R-Click Scope</span>
        </div>
      </div>
    </div>
  );
};
