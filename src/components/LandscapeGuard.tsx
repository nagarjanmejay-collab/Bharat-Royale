import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

export const LandscapeGuard: React.FC = () => {
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  useEffect(() => {
    const check = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortrait) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070c16] p-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/10 text-amber-400">
        <Smartphone className="h-10 w-10 -rotate-90" />
      </div>
      <h2 className="font-display mt-5 text-2xl font-bold tracking-wide text-white">
        ROTATE TO LANDSCAPE
      </h2>
      <p className="mt-2 max-w-xs text-sm text-slate-300">
        Bharat Royale 3D is built for horizontal play only. Turn your device sideways to enter the
        arena.
      </p>
    </div>
  );
};
