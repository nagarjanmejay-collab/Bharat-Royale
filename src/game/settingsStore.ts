import type { CustomHudLayout, GameSettings } from '../../shared/gameTypes.ts';

const SETTINGS_KEY = 'bharat_royale_settings_v2';
const HUD_KEY = 'bharat_royale_hud_v2';
const PROFILE_KEY = 'bharat_royale_profile_v2';

export interface PlayerProfileStats {
  csRankPoints: number;
  brWins: number;
  lwWins: number;
  totalKills: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'ultra',
  shadows: true,
  showFps: true,
  generalSensitivity: 1.0,
  scopeSensitivity: 0.75,
  autoRunToggle: true,
  aimAssist: true,
  forceTouchHud: false,
  muted: false,
};

export const DEFAULT_HUD_LAYOUT: CustomHudLayout = {
  joy: { xPct: 11, yPct: 76, scale: 1.0, opacity: 0.85 },
  run: { xPct: 11, yPct: 50, scale: 0.95, opacity: 0.9 },
  med: { xPct: 23, yPct: 84, scale: 0.95, opacity: 0.92 },
  gloo: { xPct: 76, yPct: 83, scale: 1.0, opacity: 0.95 },
  crouch: { xPct: 77, yPct: 65, scale: 0.95, opacity: 0.92 },
  jump: { xPct: 86, yPct: 60, scale: 1.0, opacity: 0.92 },
  reload: { xPct: 84, yPct: 44, scale: 0.9, opacity: 0.9 },
  scope: { xPct: 92, yPct: 54, scale: 1.0, opacity: 0.95 },
  fire: { xPct: 90, yPct: 78, scale: 1.15, opacity: 0.96 },
};

export const DEFAULT_PROFILE: PlayerProfileStats = {
  csRankPoints: 260,
  brWins: 0,
  lwWins: 0,
  totalKills: 0,
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export function loadHudLayout(): CustomHudLayout {
  try {
    const raw = localStorage.getItem(HUD_KEY);
    if (!raw) return structuredClone(DEFAULT_HUD_LAYOUT);
    const parsed = JSON.parse(raw) as Partial<CustomHudLayout>;
    const merged = structuredClone(DEFAULT_HUD_LAYOUT);
    for (const key of Object.keys(merged) as (keyof CustomHudLayout)[]) {
      if (parsed[key]) {
        merged[key] = { ...merged[key], ...parsed[key] };
      }
    }
    return merged;
  } catch {
    return structuredClone(DEFAULT_HUD_LAYOUT);
  }
}

export function saveHudLayout(layout: CustomHudLayout): void {
  try {
    localStorage.setItem(HUD_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage errors
  }
}

export function loadProfileStats(): PlayerProfileStats {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfileStats(stats: PlayerProfileStats): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}
