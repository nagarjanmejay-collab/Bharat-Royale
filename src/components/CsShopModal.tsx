import React from 'react';
import { X, Shield, Heart } from 'lucide-react';
import { WEAPONS, type WeaponKey } from '../../shared/gameTypes.ts';

interface CsShopModalProps {
  csCash: number;
  timer: number;
  onBuyWeapon: (key: WeaponKey, price: number) => void;
  onBuyArmor: (price: number) => void;
  onBuyGloo: (price: number) => void;
  onBuyMedkit: (price: number) => void;
  onClose: () => void;
}

const SHOP_GUNS: WeaponKey[] = ['MP40', 'M1887', 'AK47', 'AWM'];

export const CsShopModal: React.FC<CsShopModalProps> = ({
  csCash,
  timer,
  onBuyWeapon,
  onBuyArmor,
  onBuyGloo,
  onBuyMedkit,
  onClose,
}) => {
  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
      <div className="w-[min(92vw,680px)] rounded-lg border border-amber-400/40 bg-[#0b1322]/96 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-3">
            <span className="font-display text-lg font-bold tracking-wide text-amber-400">
              CS RANKED STORE
            </span>
            <span className="font-display rounded bg-emerald-500/20 px-2.5 py-0.5 text-sm font-bold tabular-nums text-emerald-300">
              ${csCash}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-display text-xs font-bold tabular-nums text-slate-300">
              ROUND STARTS IN {timer}s
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close store"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SHOP_GUNS.map((key) => {
            const spec = WEAPONS[key];
            const canAfford = csCash >= spec.csPrice;
            return (
              <button
                key={key}
                type="button"
                disabled={!canAfford}
                onClick={() => onBuyWeapon(key, spec.csPrice)}
                className={`flex flex-col justify-between rounded border p-3 text-left transition-colors ${
                  canAfford
                    ? 'cursor-pointer border-white/20 bg-white/5 hover:border-amber-400 hover:bg-amber-500/15'
                    : 'cursor-not-allowed border-white/5 bg-black/30 opacity-45'
                }`}
              >
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">
                    {spec.category}
                  </div>
                  <div className="font-display text-base font-bold text-white">{spec.name}</div>
                  <div className="mt-1 text-[11px] text-slate-300">
                    DMG {spec.dmg} · MAG {spec.mag}
                  </div>
                </div>
                <div className="font-display mt-2 text-sm font-bold tabular-nums text-amber-400">
                  ${spec.csPrice}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-3">
          <button
            type="button"
            disabled={csCash < 400}
            onClick={() => onBuyArmor(400)}
            className={`flex items-center justify-between rounded border px-3 py-2.5 text-left ${
              csCash >= 400
                ? 'cursor-pointer border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20'
                : 'cursor-not-allowed border-white/5 opacity-45'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Shield className="h-4 w-4 text-sky-400" />
              Level 2 Vest
            </div>
            <span className="font-display text-xs font-bold tabular-nums text-amber-400">$400</span>
          </button>

          <button
            type="button"
            disabled={csCash < 300}
            onClick={() => onBuyGloo(300)}
            className={`flex items-center justify-between rounded border px-3 py-2.5 text-left ${
              csCash >= 300
                ? 'cursor-pointer border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20'
                : 'cursor-not-allowed border-white/5 opacity-45'
            }`}
          >
            <div className="text-xs font-bold text-white">2x Gloo Wall</div>
            <span className="font-display text-xs font-bold tabular-nums text-amber-400">$300</span>
          </button>

          <button
            type="button"
            disabled={csCash < 200}
            onClick={() => onBuyMedkit(200)}
            className={`flex items-center justify-between rounded border px-3 py-2.5 text-left ${
              csCash >= 200
                ? 'cursor-pointer border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20'
                : 'cursor-not-allowed border-white/5 opacity-45'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Heart className="h-4 w-4 text-emerald-400" />
              Medkit
            </div>
            <span className="font-display text-xs font-bold tabular-nums text-amber-400">$200</span>
          </button>
        </div>
      </div>
    </div>
  );
};
