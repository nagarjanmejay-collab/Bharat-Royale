import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import {
  MAP_HALF,
  type BotNetState,
  type GlooWall,
  type LootItem,
  type PlayerNetState,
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
  id: string;
  players: Map<string, PlayerNetState>;
  bots: InternalBot[];
  loot: LootItem[];
  glooWalls: GlooWall[];
  zone: ZoneState;
  ended: boolean;
}

const rooms = new Map<string, Room>();

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function generateLoot(): LootItem[] {
  const items: LootItem[] = [];
  const guns: WeaponKey[] = ['MP40', 'MP40', 'AK47', 'AK47', 'M1887', 'AWM'];
  for (let i = 0; i < 65; i++) {
    const x = (Math.random() * 2 - 1) * (MAP_HALF - 20);
    const z = (Math.random() * 2 - 1) * (MAP_HALF - 20);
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

function createRoom(roomId: string): Room {
  const bots: InternalBot[] = [];
  for (let i = 0; i < 10; i++) {
    bots.push({
      id: `bot_${i}`,
      name: BOT_NAMES[i % BOT_NAMES.length],
      isBot: true,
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

  const room: Room = {
    id: roomId,
    players: new Map(),
    bots,
    loot: generateLoot(),
    glooWalls: [],
    zone: {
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
    },
    ended: false,
  };
  rooms.set(roomId, room);
  return room;
}

function resetRoom(room: Room, io: Server): void {
  room.loot = generateLoot();
  room.glooWalls = [];
  room.ended = false;
  room.zone = {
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
  io.to(room.id).emit('roomReset', { loot: room.loot, zone: room.zone });
}

function checkWinner(room: Room, io: Server): void {
  if (room.ended) return;
  const alivePlayers = [...room.players.values()].filter((p) => p.alive);
  const aliveBots = room.bots.filter((b) => b.alive);
  const totalAlive = alivePlayers.length + aliveBots.length;

  if (totalAlive <= 1 && room.players.size > 0) {
    room.ended = true;
    const winner = alivePlayers[0] || aliveBots[0] || null;
    io.to(room.id).emit('matchEnded', {
      winnerId: winner ? winner.id : null,
      winnerName: winner ? winner.name : 'Nobody',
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
  let actual = dmg;
  if (victim.armor > 0) {
    const abs = Math.min(victim.armor, actual * 0.4);
    victim.armor -= abs;
    actual -= abs;
  }
  victim.hp -= actual;

  io.to(room.id).emit('damaged', {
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
    if (attacker) attacker.kills = (attacker.kills || 0) + 1;
    io.to(room.id).emit('eliminated', {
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

    socket.on('joinRoom', ({ name, roomCode }: { name?: string; roomCode?: string }) => {
      if (currentRoom) {
        currentRoom.players.delete(socket.id);
        socket.leave(currentRoom.id);
      }

      const code = String(roomCode || 'INDIA-1')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 14) || 'INDIA-1';

      const room = rooms.get(code) || createRoom(code);
      currentRoom = room;
      socket.join(code);

      const spawnX = (Math.random() - 0.5) * 110;
      const spawnZ = (Math.random() - 0.5) * 110;
      const player: PlayerNetState = {
        id: socket.id,
        name:
          String(name || 'DesiHero')
            .trim()
            .slice(0, 14) || 'DesiHero',
        isBot: false,
        x: spawnX,
        y: 55,
        z: spawnZ,
        yaw: 0,
        hp: 100,
        armor: 0,
        weapon: 'USP',
        parachuting: true,
        alive: true,
        kills: 0,
      };
      room.players.set(socket.id, player);

      socket.emit('initRoom', {
        selfId: socket.id,
        roomCode: code,
        loot: room.loot,
        glooWalls: room.glooWalls,
        zone: room.zone,
        players: [...room.players.values()],
        bots: room.bots,
      });
    });

    socket.on('playerUpdate', (data: Partial<PlayerNetState>) => {
      if (!currentRoom) return;
      const p = currentRoom.players.get(socket.id);
      if (!p || !p.alive) return;
      if (typeof data.x === 'number') p.x = clamp(data.x, -MAP_HALF, MAP_HALF);
      if (typeof data.y === 'number') p.y = clamp(data.y, 0, 80);
      if (typeof data.z === 'number') p.z = clamp(data.z, -MAP_HALF, MAP_HALF);
      if (typeof data.yaw === 'number') p.yaw = data.yaw;
      if (data.weapon) p.weapon = data.weapon;
      p.parachuting = Boolean(data.parachuting);
    });

    socket.on('shoot', (data: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; weapon: WeaponKey }) => {
      if (!currentRoom) return;
      socket.to(currentRoom.id).emit('bulletFired', {
        shooterId: socket.id,
        ox: data.ox,
        oy: data.oy,
        oz: data.oz,
        dx: data.dx,
        dy: data.dy,
        dz: data.dz,
        weapon: data.weapon,
      });
    });

    socket.on('hitTarget', ({ targetId, dmg, isHead, weapon }: { targetId: string; dmg: number; isHead?: boolean; weapon: string }) => {
      if (!currentRoom) return;
      const attacker = currentRoom.players.get(socket.id);
      if (!attacker || !attacker.alive) return;
      const victim =
        currentRoom.players.get(targetId) || currentRoom.bots.find((b) => b.id === targetId);
      if (victim) {
        applyDamage(currentRoom, io, victim, clamp(dmg, 1, 130), attacker, weapon, Boolean(isHead));
      }
    });

    socket.on('deployGloo', ({ x, y, z, yaw }: { x: number; y: number; z: number; yaw: number }) => {
      if (!currentRoom) return;
      const gloo: GlooWall = {
        id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        x: clamp(x, -MAP_HALF, MAP_HALF),
        y: clamp(y || 0, 0, 10),
        z: clamp(z, -MAP_HALF, MAP_HALF),
        yaw: Number(yaw) || 0,
        hp: 160,
      };
      currentRoom.glooWalls.push(gloo);
      io.to(currentRoom.id).emit('glooSpawned', gloo);
    });

    socket.on('damageGloo', ({ id, dmg }: { id: string; dmg: number }) => {
      if (!currentRoom) return;
      const idx = currentRoom.glooWalls.findIndex((g) => g.id === id);
      if (idx !== -1) {
        currentRoom.glooWalls[idx].hp -= clamp(dmg, 1, 130);
        if (currentRoom.glooWalls[idx].hp <= 0) {
          currentRoom.glooWalls.splice(idx, 1);
          io.to(currentRoom.id).emit('glooDestroyed', id);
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
        io.to(currentRoom.id).emit('lootRemoved', lootId);
      }
    });

    socket.on('healPlayer', () => {
      if (!currentRoom) return;
      const p = currentRoom.players.get(socket.id);
      if (p && p.alive) p.hp = Math.min(100, p.hp + 55);
    });

    socket.on('requestReset', () => {
      if (currentRoom && currentRoom.ended) {
        resetRoom(currentRoom, io);
      }
    });

    socket.on('disconnect', () => {
      if (!currentRoom) return;
      currentRoom.players.delete(socket.id);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.id);
      } else {
        checkWinner(currentRoom, io);
      }
    });
  });

  // Authoritative 20Hz Server Game Loop (Zone + AI Bots)
  setInterval(() => {
    const dt = 0.05;
    for (const room of rooms.values()) {
      if (room.players.size === 0 || room.ended) continue;

      const z = room.zone;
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
          z.nextR = Math.max(10, z.r * 0.55);
          z.nextX = clamp(z.x + (Math.random() - 0.5) * z.r * 0.4, -MAP_HALF + 35, MAP_HALF - 35);
          z.nextZ = clamp(z.z + (Math.random() - 0.5) * z.r * 0.4, -MAP_HALF + 35, MAP_HALF - 35);
        }
      }

      for (const p of room.players.values()) {
        if (p.alive && !p.parachuting && Math.hypot(p.x - z.x, p.z - z.z) > z.r) {
          applyDamage(room, io, p, z.dmgPerSec * dt, null, 'Zone');
        }
      }

      const allTargets: (PlayerNetState | InternalBot)[] = [...room.players.values(), ...room.bots];
      for (const bot of room.bots) {
        if (!bot.alive) continue;
        if (Math.hypot(bot.x - z.x, bot.z - z.z) > z.r) {
          applyDamage(room, io, bot, z.dmgPerSec * dt, null, 'Zone');
          if (!bot.alive) continue;
        }

        bot.fireCd = Math.max(0, bot.fireCd - dt);
        bot.thinkTimer -= dt;

        let nearest: PlayerNetState | InternalBot | null = null;
        let bestD = 42;
        for (const t of allTargets) {
          if (!t.alive || t.id === bot.id || (!t.isBot && (t as PlayerNetState).parachuting)) continue;
          const d = Math.hypot(t.x - bot.x, t.z - bot.z);
          if (d < bestD) {
            bestD = d;
            nearest = t;
          }
        }

        const outsideZone = Math.hypot(bot.x - z.x, bot.z - z.z) > z.r - 12;
        if (nearest && !outsideZone) {
          bot.yaw = Math.atan2(nearest.x - bot.x, nearest.z - bot.z);
          if (bestD > 16) {
            bot.x += Math.sin(bot.yaw) * 6.5 * dt;
            bot.z += Math.cos(bot.yaw) * 6.5 * dt;
          }
          if (bot.fireCd <= 0) {
            bot.fireCd = 0.65 + Math.random() * 0.5;
            const dx = nearest.x - bot.x;
            const dz = nearest.z - bot.z;
            const len = Math.hypot(dx, dz) || 1;
            io.to(room.id).emit('bulletFired', {
              shooterId: bot.id,
              ox: bot.x,
              oy: 1.35,
              oz: bot.z,
              dx: dx / len,
              dy: 0,
              dz: dz / len,
              weapon: bot.weapon,
            });
            if (Math.random() < 0.42) {
              applyDamage(room, io, nearest, 11, bot, bot.weapon, false);
            }
          }
        } else {
          if (bot.thinkTimer <= 0) {
            bot.thinkTimer = 2 + Math.random() * 2;
            if (outsideZone) {
              bot.tx = z.nextX + (Math.random() - 0.5) * z.nextR * 0.6;
              bot.tz = z.nextZ + (Math.random() - 0.5) * z.nextR * 0.6;
            } else {
              bot.tx = clamp(bot.x + (Math.random() - 0.5) * 60, -MAP_HALF + 15, MAP_HALF - 15);
              bot.tz = clamp(bot.z + (Math.random() - 0.5) * 60, -MAP_HALF + 15, MAP_HALF - 15);
            }
          }
          const dx = bot.tx - bot.x;
          const dz = bot.tz - bot.z;
          const d = Math.hypot(dx, dz);
          if (d > 1) {
            bot.yaw = Math.atan2(dx, dz);
            bot.x += (dx / d) * 7.2 * dt;
            bot.z += (dz / d) * 7.2 * dt;
          }
        }
      }

      io.to(room.id).emit('state', {
        players: [...room.players.values()],
        bots: room.bots.map((b) => ({
          id: b.id,
          name: b.name,
          x: b.x,
          y: b.y,
          z: b.z,
          yaw: b.yaw,
          hp: b.hp,
          alive: b.alive,
          weapon: b.weapon,
        })),
        zone: room.zone,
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
