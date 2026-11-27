export const MAP_HALF = 175;

export type WeaponKey = 'USP' | 'MP40' | 'AK47' | 'M1887' | 'AWM';

export interface WeaponSpec {
  name: string;
  dmg: number;
  rate: number;
  mag: number;
  reload: number;
  range: number;
  color: number;
  tier: number;
}

export const WEAPONS: Record<WeaponKey, WeaponSpec> = {
  USP: { name: 'USP', dmg: 16, rate: 0.28, mag: 12, reload: 1.0, range: 65, color: 0xcbd5e1, tier: 0 },
  MP40: { name: 'MP40', dmg: 14, rate: 0.09, mag: 30, reload: 1.3, range: 55, color: 0x38bdf8, tier: 1 },
  AK47: { name: 'AK-47', dmg: 26, rate: 0.16, mag: 28, reload: 1.5, range: 85, color: 0xfbbf24, tier: 2 },
  M1887: { name: 'M1887', dmg: 65, rate: 0.72, mag: 2, reload: 1.4, range: 28, color: 0xfb7185, tier: 2 },
  AWM: { name: 'AWM', dmg: 80, rate: 1.05, mag: 5, reload: 1.8, range: 130, color: 0xc084fc, tier: 3 },
};

export interface PlayerNetState {
  id: string;
  name: string;
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  armor: number;
  weapon: WeaponKey;
  parachuting: boolean;
  alive: boolean;
  kills: number;
}

export interface BotNetState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  weapon: WeaponKey;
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

export interface HudSnapshot {
  hp: number;
  armor: number;
  aliveCount: number;
  kills: number;
  glooWalls: number;
  medkits: number;
  activeSlot: 0 | 1;
  weapons: [
    { name: string; ammo: number; mag: number; reloading: boolean } | null,
    { name: string; ammo: number; mag: number; reloading: boolean } | null
  ];
  zonePhase: number;
  outsideZone: boolean;
  zoneDmg: number;
  zoneShrinking: boolean;
  zoneTimer: number;
  scoped: boolean;
  parachuting: boolean;
  altitude: number;
  roomCode: string;
  cityName: string;
}

export interface KillFeedItem {
  id: string;
  text: string;
  isSelf: boolean;
}
