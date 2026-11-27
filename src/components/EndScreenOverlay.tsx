import React from 'react';
import type { GameMode } from '../../shared/gameTypes.ts';

interface EndScreenOverlayProps {
  won: boolean;
  subtitle: string;
  kills: number;
  mode: GameMode;
  rankDelta: number;
  onReplay: () => void;
  onBackToLobby: () => void;
}

export const EndScreenOverlay: React.FC<EndScreenOverlayProps> = ({
  won,
  subtitle,
  kills,
  mode,
  rankDelta,
  onReplay,
  onBackToLobby,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{
        background:
          'radial-gradient(circle at center, rgba(12, 18, 32, 0.78), rgba(6, 10, 18, 0.94))',
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-amber-400/35 bg-[#0b1322]/96 p-6 text-center shadow-2xl">
        <div className="font-display text-xs font-bold tracking-widest text-slate-400">
          {mode === 'CS_RANKED'
            ? 'CS RANKED RESULT'
            : mode === 'LONE_WOLF'
              ? 'LONE WOLF DUEL'
              : 'BATTLE ROYALE'}
        </div>
        <h2
          className={`font-display mt-1 text-5xl font-bold tracking-tight ${
            won ? 'text-amber-400' : 'text-rose-400'
          }`}
        >
          {won ? 'BOOYAH!' : 'DEFEAT'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-300">{subtitle}</p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded border border-white/10 bg-black/35 py-3">
            <div className="text-xs text-slate-400">Eliminations</div>
            <div className="font-display text-3xl font-bold tabular-nums text-white">{kills}</div>
          </div>

          <div className="rounded border border-white/10 bg-black/35 py-3">
            <div className="text-xs text-slate-400">Rank Points</div>
            <div
              className={`font-display text-3xl font-bold tabular-nums ${
                rankDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {rankDelta >= 0 ? `+${rankDelta}` : rankDelta}
            </div>
          </div>
        </div>

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex-1 cursor-pointer rounded border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            Lobby
          </button>
          <button
            type="button"
            onClick={onReplay}
            style={{ clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)' }}
            className="font-display flex-1 cursor-pointer bg-amber-500 px-5 py-3 text-base font-bold text-slate-950 transition-colors hover:bg-amber-400"
          >
            PLAY AGAIN
          </button>
        </div>
      </div>
    </div>
  );
};
