export const MAP_HALF = 175;
export const CS_MAP_HALF = 56;
export const LW_MAP_HALF = 34;

export type GameMode = 'BR' | 'CS_RANKED' | 'LONE_WOLF';
export type WeaponKey = 'USP' | 'MP40' | 'AK47' | 'M1887' | 'AWM';
export type GraphicsPreset = 'smooth' | 'standard' | 'ultra';

export interface WeaponSpec {
  name: string;
  category: string;
  dmg: number;
  rate: number;
  mag: number;
  reload: number;
  range: number;
  recoil: number;
  spread: number;
  color: number;
  tier: number;
  csPrice: number;
}

export const WEAPONS: Record<WeaponKey, WeaponSpec> = {
  USP: {
    name: 'USP',
    category: 'Pistol',
    dmg: 18,
    rate: 0.26,
    mag: 12,
    reload: 0.95,
    range: 65,
    recoil: 0.015,
    spread: 0.01,
    color: 0xcbd5e1,
    tier: 0,
    csPrice: 0,
  },
  MP40: {
    name: 'MP40',
    category: 'SMG',
    dmg: 15,
    rate: 0.085,
    mag: 30,
    reload: 1.25,
    range: 55,
    recoil: 0.012,
    spread: 0.022,
    color: 0x38bdf8,
    tier: 1,
    csPrice: 1200,
  },
  AK47: {
    name: 'AK-47',
    category: 'Assault Rifle',
    dmg: 27,
    rate: 0.15,
    mag: 28,
    reload: 1.45,
    range: 92,
    recoil: 0.024,
    spread: 0.014,
    color: 0xfbbf24,
    tier: 2,
    csPrice: 1800,
  },
  M1887: {
    name: 'M1887',
    category: 'Shotgun',
    dmg: 68,
    rate: 0.72,
    mag: 2,
    reload: 1.35,
    range: 28,
    recoil: 0.048,
    spread: 0.035,
    color: 0xfb7185,
    tier: 2,
    csPrice: 1600,
  },
  AWM: {
    name: 'AWM',
    category: 'Sniper',
    dmg: 86,
    rate: 1.05,
    mag: 5,
    reload: 1.75,
    range: 150,
    recoil: 0.06,
    spread: 0.002,
    color: 0xc084fc,
    tier: 3,
    csPrice: 2400,
  },
};

export interface RankTier {
  name: string;
  minPts: number;
  color: string;
}

export const RANK_TIERS: RankTier[] = [
  { name: 'Bronze I', minPts: 0, color: '#cd7f32' },
  { name: 'Silver II', minPts: 100, color: '#cbd5e1' },
  { name: 'Gold III', minPts: 250, color: '#fbbf24' },
  { name: 'Platinum IV', minPts: 450, color: '#38bdf8' },
  { name: 'Diamond II', minPts: 700, color: '#a855f7' },
  { name: 'Heroic', minPts: 1000, color: '#ef4444' },
  { name: 'Grandmaster', minPts: 1400, color: '#f59e0b' },
];

export function getRankForPoints(pts: number): RankTier {
  let current: RankTier = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (pts >= tier.minPts) current = tier;
  }
  return current;
}

export type HudButtonId =
  | 'fire'
  | 'scope'
  | 'jump'
  | 'run'
  | 'crouch'
  | 'gloo'
  | 'med'
  | 'reload'
  | 'joy';

export interface HudControlPlacement {
  xPct: number; // % from left (0..100)
  yPct: number; // % from top (0..100)
  scale: number; // 0.6..1.6
  opacity: number; // 0.3..1.0
}

export type CustomHudLayout = Record<HudButtonId, HudControlPlacement>;

export interface GameSettings {
  graphics: GraphicsPreset;
  shadows: boolean;
  showFps: boolean;
  generalSensitivity: number; // 0.4..2.0
  scopeSensitivity: number; // 0.3..1.8
  autoRunToggle: boolean;
  aimAssist: boolean;
  forceTouchHud: boolean;
  muted: boolean;
}

export interface PlayerNetState {
  id: string;
  name: string;
  isBot: boolean;
  team: 0 | 1; // 0 = Blue / Player Team, 1 = Red / Enemy Team (used in CS/LW)
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  armor: number;
  weapon: WeaponKey;
  parachuting: boolean;
  crouching: boolean;
  sprinting: boolean;
  alive: boolean;
  kills: number;
}

export interface BotNetState {
  id: string;
  name: string;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  weapon: WeaponKey;
  crouching?: boolean;
  sprinting?: boolean;
  parachuting?: boolean;
}

export type LootKind = 'weapon' | 'medkit' | 'gloo' | 'armor';

export interface LootItem {
  id: string;
  kind: LootKind;
  weaponKey?: WeaponKey;
  x: number;
  z: number;
}

export interface GlooWall {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
}

export interface ZoneState {
  x: number;
  z: number;
  r: number;
  nextX: number;
  nextZ: number;
  nextR: number;
  phase: number;
  timer: number;
  shrinking: boolean;
  dmgPerSec: number;
}

export interface RoundState {
  mode: GameMode;
  round: number;
  maxRounds: number;
  winsToTake: number;
  teamScore: number;
  enemyScore: number;
  phase: 'buy' | 'combat' | 'round_end';
  timer: number;
  csCash: number;
  forcedWeapon?: WeaponKey;
}

export interface HudSnapshot {
  mode: GameMode;
  hp: number;
  ep: number;
  armor: number;
  aliveCount: number;
  teamAlive: number;
  enemyAlive: number;
  kills: number;
  glooWalls: number;
  medkits: number;
  activeSlot: 0 | 1;
  weapons: [
    { key: WeaponKey; name: string; ammo: number; mag: number; reloading: boolean } | null,
    { key: WeaponKey; name: string; ammo: number; mag: number; reloading: boolean } | null
  ];
  zonePhase: number;
  outsideZone: boolean;
  zoneDmg: number;
  zoneShrinking: boolean;
  zoneTimer: number;
  scoped: boolean;
  sprinting: boolean;
  crouching: boolean;
  parachuting: boolean;
  altitude: number;
  fps: number;
  roomCode: string;
  cityName: string;
  roundState: RoundState | null;
}

export interface KillFeedItem {
  id: string;
  text: string;
  isSelf: boolean;
}
