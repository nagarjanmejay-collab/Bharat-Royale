import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import {
  CS_MAP_HALF,
  LW_MAP_HALF,
  MAP_HALF,
  type BotNetState,
  type GameMode,
  type GlooWall,
  type LootItem,
  type PlayerNetState,
  type RoundState,
  type WeaponKey,
  type ZoneState,
} from './shared/gameTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_NAMES = [
  'MumbaiKing',
  'BanarasBaba',
  'DelhiDon',
  'Raistar_IN',
  'GlooMaster',
  'DesiSniper',
  'JaipurRoyal',
  'GoaVibes',
  'GangaPutra',
  'VadaPavOp',
  'BiryaniBoss',
  'Thala_07',
];

const LONE_WOLF_WEAPONS: WeaponKey[] = ['M1887', 'AWM', 'AK47', 'MP40', 'USP'];

interface InternalBot extends BotNetState {
  isBot: true;
  armor: number;
  kills: number;
  tx: number;
  tz: number;
  thinkTimer: number;
  fireCd: number;
}

interface Room {
  key: string;
  code: string;
  mode: GameMode;
  mapHalf: number;
  players: Map<string, PlayerNetState>;
  playerCash: Map<string, number>;
  bots: InternalBot[];
  loot: LootItem[];
  glooWalls: GlooWall[];
  zone: ZoneState;
  roundState: RoundState | null;
  ended: boolean;
}

const rooms = new Map<string, Room>();

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function generateLoot(mapHalf: number, count: number): LootItem[] {
  const items: LootItem[] = [];
  const guns: WeaponKey[] = ['MP40', 'MP40', 'AK47', 'AK47', 'M1887', 'AWM'];
  for (let i = 0; i < count; i++) {
    const x = (Math.random() * 2 - 1) * (mapHalf - 16);
    const z = (Math.random() * 2 - 1) * (mapHalf - 16);
    const r = Math.random();
    if (r < 0.45) {
      items.push({
        id: `l_${i}`,
        kind: 'weapon',
        weaponKey: guns[Math.floor(Math.random() * guns.length)],
        x,
        z,
      });
    } else if (r < 0.68) {
      items.push({ id: `l_${i}`, kind: 'medkit', x, z });
    } else if (r < 0.88) {
      items.push({ id: `l_${i}`, kind: 'gloo', x, z });
    } else {
      items.push({ id: `l_${i}`, kind: 'armor', x, z });
    }
  }
  return items;
}

function createInitialZone(mode: GameMode): ZoneState {
  if (mode === 'BR') {
    return {
      x: 0,
      z: 0,
      r: 220,
      nextX: (Math.random() - 0.5) * 60,
      nextZ: (Math.random() - 0.5) * 60,
      nextR: 120,
      phase: 1,
      timer: 18,
      shrinking: false,
      dmgPerSec: 4,
    };
  }
  const r = mode === 'CS_RANKED' ? 68 : 42;
  return {
    x: 0,
    z: 0,
    r,
    nextX: 0,
    nextZ: 0,
    nextR: 10,
    phase: 1,
    timer: mode === 'CS_RANKED' ? 32 : 24,
    shrinking: false,
    dmgPerSec: 12,
  };
}

function spawnTeamBots(mode: GameMode): InternalBot[] {
  const bots: InternalBot[] = [];
  if (mode === 'BR') {
    for (let i = 0; i < 10; i++) {
      bots.push({
        id: `bot_${i}`,
        name: BOT_NAMES[i % BOT_NAMES.length],
        isBot: true,
        team: 1,
        x: (Math.random() * 2 - 1) * (MAP_HALF - 30),
        y: 0,
        z: (Math.random() * 2 - 1) * (MAP_HALF - 30),
        yaw: Math.random() * Math.PI * 2,
        hp: 100,
        armor: 25,
        alive: true,
        weapon: i % 3 === 0 ? 'AK47' : 'MP40',
        kills: 0,
        tx: 0,
        tz: 0,
        thinkTimer: 0,
        fireCd: 0,
      });
    }
  } else if (mode === 'CS_RANKED') {
    // 3 friendly bots on team 0, 4 enemy bots on team 1
    for (let i = 0; i < 7; i++) {
      const team: 0 | 1 = i < 3 ? 0 : 1;
      const zSpawn = team === 0 ? -38 : 38;
      bots.push({
        id: `bot_${i}`,
        name: team === 0 ? `Ally_${i + 1}` : BOT_NAMES[i % BOT_NAMES.length],
        isBot: true,
        team,
        x: (i % 4 - 1.5) * 8,
        y: 0,
        z: zSpawn,
        yaw: team === 0 ? 0 : Math.PI,
        hp: 100,
        armor: 40,
        alive: true,
        weapon: i % 2 === 0 ? 'MP40' : 'AK47',
        kills: 0,
        tx: 0,
        tz: 0,
        thinkTimer: 0,
        fireCd: 0,
      });
    }
  } else {
    // Lone Wolf 1v1 Duel Bot
    bots.push({
      id: 'bot_lw_0',
      name: 'Raistar_IN',
      isBot: true,
      team: 1,
      x: 0,
      y: 0,
      z: 22,
      yaw: Math.PI,
      hp: 100,
      armor: 50,
      alive: true,
      weapon: LONE_WOLF_WEAPONS[0],
      kills: 0,
      tx: 0,
      tz: 0,
      thinkTimer: 0,
      fireCd: 0,
    });
  }
  return bots;
}

function createRoom(roomKey: string, code: string, mode: GameMode): Room {
  const mapHalf = mode === 'BR' ? MAP_HALF : mode === 'CS_RANKED' ? CS_MAP_HALF : LW_MAP_HALF;
  const roundState: RoundState | null =
    mode === 'BR'
      ? null
      : {
          mode,
          round: 1,
          maxRounds: mode === 'CS_RANKED' ? 7 : 9,
          winsToTake: mode === 'CS_RANKED' ? 4 : 5,
          teamScore: 0,
          enemyScore: 0,
          phase: mode === 'CS_RANKED' ? 'buy' : 'combat',
          timer: mode === 'CS_RANKED' ? 9 : 45,
          csCash: 800,
          forcedWeapon: mode === 'LONE_WOLF' ? LONE_WOLF_WEAPONS[0] : undefined,
        };

  const room: Room = {
    key: roomKey,
    code,
    mode,
    mapHalf,
    players: new Map(),
    playerCash: new Map(),
    bots: spawnTeamBots(mode),
    loot: mode === 'BR' ? generateLoot(mapHalf, 65) : [],
    glooWalls: [],
    zone: createInitialZone(mode),
    roundState,
    ended: false,
  };
  rooms.set(roomKey, room);
  return room;
}

function prepareRoundPositions(room: Room, io: Server): void {
  room.glooWalls = [];
  room.zone = createInitialZone(room.mode);

  const forcedWeapon =
    room.mode === 'LONE_WOLF' && room.roundState
      ? LONE_WOLF_WEAPONS[(room.roundState.round - 1) % LONE_WOLF_WEAPONS.length]
      : undefined;

  if (room.roundState) {
    room.roundState.forcedWeapon = forcedWeapon;
    room.roundState.phase = room.mode === 'CS_RANKED' ? 'buy' : 'combat';
    room.roundState.timer = room.mode === 'CS_RANKED' ? 9 : 45;
  }

  let t0Idx = 0;
  let t1Idx = 0;
  for (const p of room.players.values()) {
    p.hp = 100;
    p.alive = true;
    p.parachuting = false;
    p.crouching = false;
    p.sprinting = false;
    p.y = 0;
    if (forcedWeapon) p.weapon = forcedWeapon;
    const idx = p.team === 0 ? t0Idx++ : t1Idx++;
    const zBase = room.mode === 'CS_RANKED' ? (p.team === 0 ? -38 : 38) : p.team === 0 ? -22 : 22;
    p.x = (idx - 1) * 5;
    p.z = zBase;
    p.yaw = p.team === 0 ? 0 : Math.PI;
  }

  room.bots.forEach((b) => {
    const idx = b.team === 0 ? t0Idx++ : t1Idx++;
    const zBase = room.mode === 'CS_RANKED' ? (b.team === 0 ? -38 : 38) : b.team === 0 ? -22 : 22;
    b.x = (idx - 1.5) * 6;
    b.z = zBase;
    b.y = 0;
    b.yaw = b.team === 0 ? 0 : Math.PI;
    b.hp = 100;
    b.armor = 50;
    b.alive = true;
    if (forcedWeapon) b.weapon = forcedWeapon;
  });

  io.to(room.key).emit('roundStarted', {
    roundState: room.roundState,
    zone: room.zone,
    players: [...room.players.values()],
    bots: room.bots,
  });
}

function resetRoom(room: Room, io: Server): void {
  room.glooWalls = [];
  room.ended = false;
  room.zone = createInitialZone(room.mode);

  if (room.mode === 'BR') {
    room.loot = generateLoot(room.mapHalf, 65);
    room.bots.forEach((b) => {
      b.x = (Math.random() * 2 - 1) * (MAP_HALF - 30);
      b.z = (Math.random() * 2 - 1) * (MAP_HALF - 30);
      b.hp = 100;
      b.armor = 25;
      b.alive = true;
      b.kills = 0;
    });
    for (const p of room.players.values()) {
      p.x = (Math.random() - 0.5) * 90;
      p.y = 55;
      p.z = (Math.random() - 0.5) * 90;
      p.hp = 100;
      p.armor = 0;
      p.alive = true;
      p.kills = 0;
      p.parachuting = true;
      p.weapon = 'USP';
    }
    io.to(room.key).emit('roomReset', { loot: room.loot, zone: room.zone, roundState: null });
  } else {
    if (room.roundState) {
      room.roundState.round = 1;
      room.roundState.teamScore = 0;
      room.roundState.enemyScore = 0;
      room.roundState.csCash = 800;
    }
    for (const p of room.players.values()) {
      p.kills = 0;
      p.armor = 0;
      p.weapon = 'USP';
      room.playerCash.set(p.id, 800);
    }
    prepareRoundPositions(room, io);
    io.to(room.key).emit('roomReset', { loot: [], zone: room.zone, roundState: room.roundState });
  }
}

function checkWinner(room: Room, io: Server): void {
  if (room.ended) return;

  if (room.mode === 'BR') {
    const alivePlayers = [...room.players.values()].filter((p) => p.alive);
    const aliveBots = room.bots.filter((b) => b.alive);
    const totalAlive = alivePlayers.length + aliveBots.length;

    if (totalAlive <= 1 && room.players.size > 0) {
      room.ended = true;
      const winner = alivePlayers[0] || aliveBots[0] || null;
      io.to(room.key).emit('matchEnded', {
        winnerId: winner ? winner.id : null,
        winnerName: winner ? winner.name : 'Nobody',
        winnerTeam: winner ? winner.team : 1,
      });
    }
    return;
  }

  // CS_RANKED & LONE_WOLF round victory check
  if (!room.roundState || room.roundState.phase !== 'combat') return;

  const team0Alive =
    [...room.players.values()].filter((p) => p.team === 0 && p.alive).length +
    room.bots.filter((b) => b.team === 0 && b.alive).length;
  const team1Alive =
    [...room.players.values()].filter((p) => p.team === 1 && p.alive).length +
    room.bots.filter((b) => b.team === 1 && b.alive).length;

  if (team0Alive > 0 && team1Alive > 0) return;

  const roundWinnerTeam: 0 | 1 = team0Alive > 0 ? 0 : 1;
  if (roundWinnerTeam === 0) room.roundState.teamScore++;
  else room.roundState.enemyScore++;

  // Award CS cash
  for (const p of room.players.values()) {
    const curCash = room.playerCash.get(p.id) ?? 800;
    const bonus = p.team === roundWinnerTeam ? 1400 : 1000;
    room.playerCash.set(p.id, curCash + bonus);
  }

  if (
    room.roundState.teamScore >= room.roundState.winsToTake ||
    room.roundState.enemyScore >= room.roundState.winsToTake
  ) {
    room.ended = true;
    io.to(room.key).emit('matchEnded', {
      winnerId: null,
      winnerName: roundWinnerTeam === 0 ? 'BLUE SQUAD' : 'RED SQUAD',
      winnerTeam: roundWinnerTeam,
    });
  } else {
    room.roundState.phase = 'round_end';
    room.roundState.timer = 3;
    io.to(room.key).emit('roundEnded', {
      winnerTeam: roundWinnerTeam,
      roundState: room.roundState,
    });
  }
}

function applyDamage(
  room: Room,
  io: Server,
  victim: PlayerNetState | InternalBot,
  dmg: number,
  attacker: PlayerNetState | InternalBot | null,
  weaponName: string,
  isHead = false
): void {
  if (!victim || !victim.alive || room.ended) return;
  if (room.roundState && room.roundState.phase !== 'combat') return;
  if (attacker && room.mode !== 'BR' && attacker.team === victim.team && attacker.id !== victim.id) return;

  let actual = dmg;
  if (victim.armor > 0) {
    const abs = Math.min(victim.armor, actual * 0.4);
    victim.armor -= abs;
    actual -= abs;
  }
  victim.hp -= actual;

  io.to(room.key).emit('damaged', {
    targetId: victim.id,
    attackerId: attacker ? attacker.id : null,
    dmg: Math.round(actual),
    isHead,
    hp: Math.max(0, victim.hp),
    armor: Math.max(0, victim.armor),
  });

  if (victim.hp <= 0) {
    victim.hp = 0;
    victim.alive = false;
    if (attacker) {
      attacker.kills = (attacker.kills || 0) + 1;
      if (room.mode === 'CS_RANKED' && !attacker.isBot) {
        room.playerCash.set(attacker.id, (room.playerCash.get(attacker.id) ?? 800) + 300);
      }
    }
    io.to(room.key).emit('eliminated', {
      victimId: victim.id,
      victimName: victim.name,
      killerId: attacker ? attacker.id : null,
      killerName: attacker ? attacker.name : 'STORM',
      weapon: weaponName || 'Zone',
    });
    checkWinner(room, io);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*' },
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  io.on('connection', (socket) => {
    let currentRoom: Room | null = null;

    socket.on(
      'joinRoom',
      ({ name, roomCode, mode }: { name?: string; roomCode?: string; mode?: GameMode }) => {
        if (currentRoom) {
          currentRoom.players.delete(socket.id);
          socket.leave(currentRoom.key);
        }

        const safeMode: GameMode =
          mode === 'CS_RANKED' || mode === 'LONE_WOLF' ? mode : 'BR';
        const code =
          String(roomCode || 'INDIA-1')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
            .slice(0, 14) || 'INDIA-1';
        const roomKey = `${safeMode}_${code}`;

        const room = rooms.get(roomKey) || createRoom(roomKey, code, safeMode);
        currentRoom = room;
        socket.join(roomKey);

        // Assign team in CS/LW
        let team: 0 | 1 = 0;
        if (safeMode !== 'BR') {
          const t0 = [...room.players.values()].filter((p) => p.team === 0).length;
          const t1 = [...room.players.values()].filter((p) => p.team === 1).length;
          team = t0 <= t1 ? 0 : 1;
        }

        const spawnX = safeMode === 'BR' ? (Math.random() - 0.5) * 110 : 0;
        const spawnZ =
          safeMode === 'BR'
            ? (Math.random() - 0.5) * 110
            : safeMode === 'CS_RANKED'
              ? team === 0
                ? -38
                : 38
              : team === 0
                ? -22
                : 22;

        const player: PlayerNetState = {
          id: socket.id,
          name:
            String(name || 'DesiHero')
              .trim()
              .slice(0, 14) || 'DesiHero',
          isBot: false,
          team,
          x: spawnX,
          y: safeMode === 'BR' ? 55 : 0,
          z: spawnZ,
          yaw: team === 0 ? 0 : Math.PI,
          hp: 100,
          armor: safeMode === 'LONE_WOLF' ? 50 : 0,
          weapon: room.roundState?.forcedWeapon ?? 'USP',
          parachuting: safeMode === 'BR',
          crouching: false,
          sprinting: false,
          alive: true,
          kills: 0,
        };
        room.players.set(socket.id, player);
        room.playerCash.set(socket.id, 800);

        socket.emit('initRoom', {
          selfId: socket.id,
          roomCode: code,
          mode: safeMode,
          team,
          loot: room.loot,
          glooWalls: room.glooWalls,
          zone: room.zone,
          roundState: room.roundState
            ? { ...room.roundState, csCash: room.playerCash.get(socket.id) ?? 800 }
            : null,
          players: [...room.players.values()],
          bots: room.bots,
        });
      }
    );

    socket.on('playerUpdate', (data: Partial<PlayerNetState>) => {
      if (!currentRoom) return;
      const p = currentRoom.players.get(socket.id);
      if (!p || !p.alive) return;
      const mh = currentRoom.mapHalf;
      if (typeof data.x === 'number') p.x = clamp(data.x, -mh, mh);
      if (typeof data.y === 'number') p.y = clamp(data.y, 0, 80);
      if (typeof data.z === 'number') p.z = clamp(data.z, -mh, mh);
      if (typeof data.yaw === 'number') p.yaw = data.yaw;
      if (data.weapon) p.weapon = data.weapon;
      p.parachuting = Boolean(data.parachuting);
      p.crouching = Boolean(data.crouching);
      p.sprinting = Boolean(data.sprinting);
    });

    socket.on(
      'shoot',
      (data: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; weapon: WeaponKey }) => {
        if (!currentRoom) return;
        socket.to(currentRoom.key).emit('bulletFired', {
          shooterId: socket.id,
          ox: data.ox,
          oy: data.oy,
          oz: data.oz,
          dx: data.dx,
          dy: data.dy,
          dz: data.dz,
          weapon: data.weapon,
        });
      }
    );

    socket.on(
      'hitTarget',
      ({ targetId, dmg, isHead, weapon }: { targetId: string; dmg: number; isHead?: boolean; weapon: string }) => {
        if (!currentRoom) return;
        const attacker = currentRoom.players.get(socket.id);
        if (!attacker || !attacker.alive) return;
        const victim =
          currentRoom.players.get(targetId) || currentRoom.bots.find((b) => b.id === targetId);
        if (victim) {
          applyDamage(currentRoom, io, victim, clamp(dmg, 1, 130), attacker, weapon, Boolean(isHead));
        }
      }
    );

    socket.on('deployGloo', ({ x, y, z, yaw }: { x: number; y: number; z: number; yaw: number }) => {
      if (!currentRoom) return;
      const mh = currentRoom.mapHalf;
      const gloo: GlooWall = {
        id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        x: clamp(x, -mh, mh),
        y: clamp(y || 0, 0, 12),
        z: clamp(z, -mh, mh),
        yaw: Number(yaw) || 0,
        hp: 160,
      };
      currentRoom.glooWalls.push(gloo);
      io.to(currentRoom.key).emit('glooSpawned', gloo);
    });

    socket.on('damageGloo', ({ id, dmg }: { id: string; dmg: number }) => {
      if (!currentRoom) return;
      const idx = currentRoom.glooWalls.findIndex((g) => g.id === id);
      if (idx !== -1) {
        currentRoom.glooWalls[idx].hp -= clamp(dmg, 1, 130);
        if (currentRoom.glooWalls[idx].hp <= 0) {
          currentRoom.glooWalls.splice(idx, 1);
          io.to(currentRoom.key).emit('glooDestroyed', id);
        }
      }
    });

    socket.on('pickupLoot', ({ lootId }: { lootId: string }) => {
      if (!currentRoom) return;
      const idx = currentRoom.loot.findIndex((l) => l.id === lootId);
      if (idx !== -1) {
        const item = currentRoom.loot.splice(idx, 1)[0];
        const p = currentRoom.players.get(socket.id);
        if (p && item.kind === 'armor') p.armor = 100;
        io.to(currentRoom.key).emit('lootRemoved', lootId);
      }
    });

    socket.on('healPlayer', () => {
      if (!currentRoom) return;
      const p = currentRoom.players.get(socket.id);
      if (p && p.alive) p.hp = Math.min(100, p.hp + 55);
    });

    socket.on('csBuyItem', ({ cost, armor }: { cost: number; armor?: number }) => {
      if (!currentRoom || currentRoom.mode !== 'CS_RANKED') return;
      const cash = currentRoom.playerCash.get(socket.id) ?? 0;
      if (cash >= cost) {
        currentRoom.playerCash.set(socket.id, cash - cost);
        const p = currentRoom.players.get(socket.id);
        if (p && armor) p.armor = armor;
      }
    });

    socket.on('requestReset', () => {
      if (currentRoom && currentRoom.ended) {
        resetRoom(currentRoom, io);
      }
    });

    socket.on('disconnect', () => {
      if (!currentRoom) return;
      currentRoom.players.delete(socket.id);
      currentRoom.playerCash.delete(socket.id);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.key);
      } else {
        checkWinner(currentRoom, io);
      }
    });
  });

  // Authoritative 20Hz Server Game Loop
  setInterval(() => {
    const dt = 0.05;
    for (const room of rooms.values()) {
      if (room.players.size === 0 || room.ended) continue;

      // Round State Machine for CS_RANKED & LONE_WOLF
      if (room.roundState) {
        const rs = room.roundState;
        if (rs.phase === 'buy') {
          rs.timer -= dt;
          if (rs.timer <= 0) {
            rs.phase = 'combat';
            rs.timer = 45;
          }
        } else if (rs.phase === 'round_end') {
          rs.timer -= dt;
          if (rs.timer <= 0) {
            rs.round++;
            prepareRoundPositions(room, io);
          }
        }
      }

      const inCombat = !room.roundState || room.roundState.phase === 'combat';

      // Zone Update
      const z = room.zone;
      if (inCombat) {
        if (!z.shrinking) {
          z.timer -= dt;
          if (z.timer <= 0) {
            z.shrinking = true;
            z.timer = 14;
          }
        } else {
          const t = dt / 14;
          z.r = Math.max(z.nextR, z.r - (z.r - z.nextR) * t * 1.4);
          z.x += (z.nextX - z.x) * t * 1.4;
          z.z += (z.nextZ - z.z) * t * 1.4;
          z.timer -= dt;
          if (z.timer <= 0 || Math.abs(z.r - z.nextR) < 1) {
            z.r = z.nextR;
            z.shrinking = false;
            z.phase++;
            z.timer = Math.max(8, 16 - z.phase * 2);
            z.dmgPerSec = 3 + z.phase * 3;
            z.nextR = Math.max(8, z.r * 0.55);
            z.nextX = clamp(z.x + (Math.random() - 0.5) * z.r * 0.4, -room.mapHalf + 15, room.mapHalf - 15);
            z.nextZ = clamp(z.z + (Math.random() - 0.5) * z.r * 0.4, -room.mapHalf + 15, room.mapHalf - 15);
          }
        }

        for (const p of room.players.values()) {
          if (p.alive && !p.parachuting && Math.hypot(p.x - z.x, p.z - z.z) > z.r) {
            applyDamage(room, io, p, z.dmgPerSec * dt, null, 'Zone');
          }
        }
      }

      // Bots AI
      const allTargets: (PlayerNetState | InternalBot)[] = [...room.players.values(), ...room.bots];
      for (const bot of room.bots) {
        if (!bot.alive || !inCombat) continue;

        if (Math.hypot(bot.x - z.x, bot.z - z.z) > z.r) {
          applyDamage(room, io, bot, z.dmgPerSec * dt, null, 'Zone');
          if (!bot.alive) continue;
        }

        bot.fireCd = Math.max(0, bot.fireCd - dt);
        bot.thinkTimer -= dt;

        let nearest: PlayerNetState | InternalBot | null = null;
        let bestD = room.mode === 'BR' ? 42 : 64;
        for (const t of allTargets) {
          if (!t.alive || t.id === bot.id) continue;
          if (!t.isBot && (t as PlayerNetState).parachuting) continue;
          if (room.mode !== 'BR' && t.team === bot.team) continue;
          const d = Math.hypot(t.x - bot.x, t.z - bot.z);
          if (d < bestD) {
            bestD = d;
            nearest = t;
          }
        }

        const outsideZone = Math.hypot(bot.x - z.x, bot.z - z.z) > z.r - 10;
        if (nearest && !outsideZone) {
          bot.yaw = Math.atan2(nearest.x - bot.x, nearest.z - bot.z);
          if (bestD > 14) {
            bot.x = clamp(bot.x + Math.sin(bot.yaw) * 6.5 * dt, -room.mapHalf + 2, room.mapHalf - 2);
            bot.z = clamp(bot.z + Math.cos(bot.yaw) * 6.5 * dt, -room.mapHalf + 2, room.mapHalf - 2);
            bot.sprinting = true;
          } else {
            bot.sprinting = false;
          }
          if (bot.fireCd <= 0) {
            bot.fireCd = 0.72 + Math.random() * 0.55;
            const dx = nearest.x - bot.x;
            const dz = nearest.z - bot.z;
            const len = Math.hypot(dx, dz) || 1;
            io.to(room.key).emit('bulletFired', {
              shooterId: bot.id,
              ox: bot.x,
              oy: 1.35,
              oz: bot.z,
              dx: dx / len,
              dy: 0,
              dz: dz / len,
              weapon: bot.weapon,
            });
            if (Math.random() < 0.38) {
              applyDamage(room, io, nearest, 11, bot, bot.weapon, false);
            }
          }
        } else {
          bot.sprinting = false;
          if (bot.thinkTimer <= 0) {
            bot.thinkTimer = 2 + Math.random() * 2;
            if (outsideZone) {
              bot.tx = z.nextX + (Math.random() - 0.5) * z.nextR * 0.6;
              bot.tz = z.nextZ + (Math.random() - 0.5) * z.nextR * 0.6;
            } else {
              bot.tx = clamp(bot.x + (Math.random() - 0.5) * 40, -room.mapHalf + 8, room.mapHalf - 8);
              bot.tz = clamp(bot.z + (Math.random() - 0.5) * 40, -room.mapHalf + 8, room.mapHalf - 8);
            }
          }
          const dx = bot.tx - bot.x;
          const dz = bot.tz - bot.z;
          const d = Math.hypot(dx, dz);
          if (d > 1) {
            bot.yaw = Math.atan2(dx, dz);
            bot.x += (dx / d) * 7.0 * dt;
            bot.z += (dz / d) * 7.0 * dt;
          }
        }
      }

      io.to(room.key).emit('state', {
        players: [...room.players.values()],
        bots: room.bots.map((b) => ({
          id: b.id,
          name: b.name,
          team: b.team,
          x: b.x,
          y: b.y,
          z: b.z,
          yaw: b.yaw,
          hp: b.hp,
          alive: b.alive,
          weapon: b.weapon,
          sprinting: b.sprinting,
        })),
        zone: room.zone,
        roundState: room.roundState,
      });
    }
  }, 50);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Bharat Royale 3D Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
