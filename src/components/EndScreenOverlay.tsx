import React from 'react';

interface EndScreenOverlayProps {
  won: boolean;
  subtitle: string;
  kills: number;
  onReplay: () => void;
  onBackToLobby: () => void;
}

export const EndScreenOverlay: React.FC<EndScreenOverlayProps> = ({
  won,
  subtitle,
  kills,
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
      <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0b1322]/95 p-6 text-center shadow-2xl">
        <div className="text-xs font-semibold tracking-wider text-slate-400">
          MATCH COMPLETE
        </div>
        <h2
          className={`font-display mt-2 text-5xl font-bold tracking-tight ${
            won ? 'text-amber-400' : 'text-rose-400'
          }`}
        >
          {won ? 'BOOYAH!' : 'ELIMINATED'}
        </h2>
        <p className="mt-2 text-sm text-slate-300">{subtitle}</p>

        <div className="mt-5 rounded-lg border border-white/10 bg-black/35 py-3">
          <div className="text-xs text-slate-400">Eliminations</div>
          <div className="font-display text-3xl font-bold tabular-nums text-white">{kills}</div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onReplay}
            className="font-display w-full cursor-pointer rounded-lg bg-amber-500 px-5 py-3 text-base font-bold text-slate-950 transition-colors hover:bg-amber-400"
          >
            PLAY AGAIN
          </button>
          <button
            type="button"
            onClick={onBackToLobby}
            className="w-full cursor-pointer rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            Return to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};
