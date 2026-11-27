import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { io, type Socket } from 'socket.io-client';
import {
  MAP_HALF,
  WEAPONS,
  type BotNetState,
  type GlooWall,
  type HudSnapshot,
  type KillFeedItem,
  type LootItem,
  type PlayerNetState,
  type WeaponKey,
  type ZoneState,
} from '../../shared/gameTypes.ts';
import { soundEngine } from './audio.ts';
import { createCharacterMesh, type CharacterUserData } from './characterMesh.ts';
import { build3DIndiaMap, getCityNameAt, type BoxCollider } from './mapBuilder.ts';
import { createProceduralTextures, type ProceduralTextures } from './textures.ts';

// Pre-allocated scratch math helpers (zero per-frame GC)
const _camDir = new THREE.Vector3();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();

interface WeaponSlot {
  key: WeaponKey;
  ammo: number;
  reloading: boolean;
  rTimer: number;
}

interface RemoteActor {
  mesh: THREE.Group;
  data: PlayerNetState | BotNetState;
}

interface ActiveBullet {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface OfflineBot {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
  fireCd: number;
  tx: number;
  tz: number;
  thinkTimer: number;
}

export interface EngineCallbacks {
  onServerStatus: (connected: boolean, label: string) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onHitPopup: (text: string, isHead: boolean) => void;
  onKillFeed: (item: KillFeedItem) => void;
  onMatchEnd: (won: boolean, subtitle: string, kills: number) => void;
  onPointerLockChange: (locked: boolean) => void;
  onWebGLContextLost: (lost: boolean) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private callbacks: EngineCallbacks;
  private isMobile: boolean;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private tex: ProceduralTextures;
  private colliders: BoxCollider[];

  private zoneCyl: THREE.Mesh;
  private nextZoneRing: THREE.Mesh;
  private localMesh: THREE.Group;

  private remoteActors = new Map<string, RemoteActor>();
  private lootMeshes = new Map<string, { mesh: THREE.Mesh; data: LootItem }>();
  private glooMeshes = new Map<string, { mesh: THREE.Mesh; data: GlooWall }>();
  private activeBullets: ActiveBullet[] = [];
  private bulletGeo = new THREE.SphereGeometry(0.14, 6, 6);
  private lootGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  private glooGeo = new THREE.BoxGeometry(4.2, 2.8, 0.6);

  private socket: Socket | null = null;
  private serverConnected = false;
  private useOnline = true;
  private selfId = 'local';
  private roomCode = 'INDIA-1';

  private playing = false;
  private scoped = false;
  private hudTimer = 0;
  private netTimer = 0;
  private frameId = 0;
  private destroyed = false;
  private lastT = performance.now();
  private lobbyAngle = 0;

  private keys: Record<string, boolean> = {};
  private pcFiring = false;
  private mobFiring = false;
  public joyMove = { dx: 0, dy: 0 };

  private localPlayer = {
    x: 0,
    y: 55,
    z: 0,
    vy: 0,
    yaw: 0,
    pitch: 0.12,
    hp: 100,
    armor: 0,
    alive: true,
    parachuting: true,
    weapons: [
      { key: 'USP' as WeaponKey, ammo: 12, reloading: false, rTimer: 0 },
      null as WeaponSlot | null,
    ] as [WeaponSlot, WeaponSlot | null],
    activeSlot: 0 as 0 | 1,
    fireCd: 0,
    glooWalls: 2,
    medkits: 1,
    kills: 0,
  };

  private zone: ZoneState = {
    x: 0,
    z: 0,
    r: 220,
    nextX: 0,
    nextZ: 0,
    nextR: 120,
    phase: 1,
    timer: 18,
    shrinking: false,
    dmgPerSec: 4,
  };

  private offlineBots: OfflineBot[] = [];

  constructor(container: HTMLElement, callbacks: EngineCallbacks, isMobile: boolean) {
    this.container = container;
    this.callbacks = callbacks;
    this.isMobile = isMobile;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') as WebGL2RenderingContext | null;
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.FogExp2(0x9ec5e6, 0.0034);

    this.camera = new THREE.PerspectiveCamera(
      65,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      620
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Studio Environment Map (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Warm Golden Hour Sun + Cool Hemisphere Fill
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x5c4d3c, 0.85);
    this.scene.add(hemiLight);

    const sun = new THREE.DirectionalLight(0xfff1d0, 1.35);
    sun.position.set(110, 150, -90);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 420;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    const d = 175;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    // Rim Fill Light for crisp landmark silhouettes
    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.38);
    rimLight.position.set(-120, 75, 130);
    this.scene.add(rimLight);

    // Sun Disk
    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe484 })
    );
    sunMesh.position.set(210, 240, -180);
    this.scene.add(sunMesh);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.tex = createProceduralTextures(maxAniso);
    this.colliders = build3DIndiaMap(this.scene, this.tex);

    // 3D Shrinking Storm Cylinder + Next Safe Ring
    this.zoneCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(220, 220, 48, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00bfff,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.zoneCyl.position.y = 24;
    this.scene.add(this.zoneCyl);

    this.nextZoneRing = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    );
    this.nextZoneRing.rotation.x = -Math.PI / 2;
    this.nextZoneRing.position.y = 0.22;
    this.scene.add(this.nextZoneRing);

    this.localMesh = createCharacterMesh(true, 0xf97316, this.tex.contactShadow);
    this.localMesh.visible = false;
    this.scene.add(this.localMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.initSocketProbe();
    this.scheduleNextTick();
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
  }

  private initSocketProbe(): void {
    try {
      this.socket = io({
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
      });

      this.socket.on('connect', () => {
        this.serverConnected = true;
        this.callbacks.onServerStatus(true, 'Online Multiplayer Ready');
      });

      this.socket.on('connect_error', () => {
        this.serverConnected = false;
        this.callbacks.onServerStatus(false, 'Offline Bot Arena (Server unreachable)');
      });

      this.socket.on('disconnect', () => {
        this.serverConnected = false;
        this.callbacks.onServerStatus(false, 'Reconnecting to server...');
      });

      this.socket.on(
        'initRoom',
        (data: {
          selfId: string;
          roomCode: string;
          loot: LootItem[];
          glooWalls: GlooWall[];
          zone: ZoneState;
        }) => {
          this.selfId = data.selfId;
          this.roomCode = data.roomCode;
          this.syncLootVisuals(data.loot);
          for (const g of glooMeshesClear(this.glooMeshes, this.scene)) {
            void g;
          }
          for (const g of data.glooWalls) {
            this.spawnGlooVisual(g);
          }
          this.zone = data.zone;
        }
      );

      this.socket.on('state', (data: { players: PlayerNetState[]; bots: BotNetState[]; zone: ZoneState }) => {
        if (!this.useOnline) return;
        this.zone = data.zone;
        const seen = new Set<string>();

        for (const p of data.players) {
          if (p.id === this.selfId) {
            this.localPlayer.hp = p.hp;
            this.localPlayer.armor = p.armor;
            this.localPlayer.alive = p.alive;
            this.localPlayer.kills = p.kills;
            continue;
          }
          seen.add(p.id);
          let actor = this.remoteActors.get(p.id);
          if (!actor) {
            const mesh = createCharacterMesh(false, 0x3b82f6, this.tex.contactShadow);
            this.scene.add(mesh);
            actor = { mesh, data: p };
            this.remoteActors.set(p.id, actor);
          }
          actor.data = p;
          actor.mesh.visible = p.alive;
        }

        for (const b of data.bots) {
          seen.add(b.id);
          let actor = this.remoteActors.get(b.id);
          if (!actor) {
            const mesh = createCharacterMesh(false, 0xef4444, this.tex.contactShadow);
            this.scene.add(mesh);
            actor = { mesh, data: b };
            this.remoteActors.set(b.id, actor);
          }
          actor.data = b;
          actor.mesh.visible = b.alive;
        }

        for (const [id, actor] of this.remoteActors.entries()) {
          if (!seen.has(id)) {
            this.scene.remove(actor.mesh);
            this.remoteActors.delete(id);
          }
        }
      });

      this.socket.on(
        'bulletFired',
        (b: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; weapon: WeaponKey }) => {
          const col = WEAPONS[b.weapon] ? WEAPONS[b.weapon].color : 0xffffff;
          this.spawnBulletTracer(b.ox, b.oy, b.oz, b.dx, b.dy, b.dz, col);
        }
      );

      this.socket.on('glooSpawned', (g: GlooWall) => this.spawnGlooVisual(g));

      this.socket.on('glooDestroyed', (id: string) => {
        const g = this.glooMeshes.get(id);
        if (g) {
          this.scene.remove(g.mesh);
          this.glooMeshes.delete(id);
        }
      });

      this.socket.on('lootRemoved', (id: string) => {
        const l = this.lootMeshes.get(id);
        if (l) {
          this.scene.remove(l.mesh);
          this.lootMeshes.delete(id);
        }
      });

      this.socket.on(
        'damaged',
        (d: { targetId: string; attackerId: string | null; dmg: number; isHead: boolean; hp: number; armor: number }) => {
          if (d.attackerId === this.selfId) {
            soundEngine.playHit(d.isHead);
            this.callbacks.onHitPopup(`${d.dmg}${d.isHead ? ' HEAD!' : ''}`, d.isHead);
          }
          if (d.targetId === this.selfId) {
            this.localPlayer.hp = d.hp;
            this.localPlayer.armor = d.armor;
          }
        }
      );

      this.socket.on(
        'eliminated',
        (e: { victimId: string; victimName: string; killerId: string | null; killerName: string; weapon: string }) => {
          this.callbacks.onKillFeed({
            id: `${Date.now()}_${Math.random()}`,
            text: `${e.killerName} [${e.weapon}] ${e.victimName}`,
            isSelf: e.killerId === this.selfId,
          });
          if (e.victimId === this.selfId) {
            this.finishMatch(false, 'You were eliminated!');
          }
        }
      );

      this.socket.on('matchEnded', (e: { winnerId: string | null; winnerName: string }) => {
        this.finishMatch(e.winnerId === this.selfId, `Winner: ${e.winnerName}`);
      });

      this.socket.on('roomReset', (data: { loot: LootItem[]; zone: ZoneState }) => {
        glooMeshesClear(this.glooMeshes, this.scene);
        this.syncLootVisuals(data.loot);
        this.zone = data.zone;
        this.resetLocalPlayer();
        this.playing = true;
      });
    } catch {
      this.serverConnected = false;
      this.callbacks.onServerStatus(false, 'Offline Bot Arena');
    }
  }

  public startMatch(playerName: string, roomCode: string, onlinePreferred: boolean): void {
    soundEngine.unlock();
    this.useOnline = onlinePreferred && this.serverConnected && Boolean(this.socket);
    this.roomCode = roomCode.trim().toUpperCase() || 'INDIA-1';

    glooMeshesClear(this.glooMeshes, this.scene);
    for (const actor of this.remoteActors.values()) {
      this.scene.remove(actor.mesh);
    }
    this.remoteActors.clear();

    this.resetLocalPlayer();
    this.localMesh.visible = true;
    this.playing = true;
    this.scoped = false;

    if (this.useOnline && this.socket) {
      this.socket.emit('joinRoom', { name: playerName, roomCode: this.roomCode });
    } else {
      this.setupOfflineMatch();
    }
    this.pushHud();
  }

  public requestReplay(playerName: string): void {
    if (this.useOnline && this.socket) {
      this.socket.emit('requestReset');
    } else {
      this.startMatch(playerName, this.roomCode, false);
    }
  }

  private resetLocalPlayer(): void {
    this.localPlayer = {
      x: (Math.random() - 0.5) * 90,
      y: 55,
      z: (Math.random() - 0.5) * 90,
      vy: 0,
      yaw: 0,
      pitch: 0.12,
      hp: 100,
      armor: 0,
      alive: true,
      parachuting: true,
      weapons: [{ key: 'USP', ammo: 12, reloading: false, rTimer: 0 }, null],
      activeSlot: 0,
      fireCd: 0,
      glooWalls: 2,
      medkits: 1,
      kills: 0,
    };
  }

  private setupOfflineMatch(): void {
    const guns: WeaponKey[] = ['MP40', 'AK47', 'M1887', 'AWM'];
    const loot: LootItem[] = [];
    for (let i = 0; i < 60; i++) {
      const r = Math.random();
      loot.push({
        id: `ol_${i}`,
        kind: r < 0.45 ? 'weapon' : r < 0.7 ? 'medkit' : r < 0.9 ? 'gloo' : 'armor',
        weaponKey: guns[Math.floor(Math.random() * guns.length)],
        x: (Math.random() * 2 - 1) * (MAP_HALF - 20),
        z: (Math.random() * 2 - 1) * (MAP_HALF - 20),
      });
    }
    this.syncLootVisuals(loot);

    this.zone = {
      x: 0,
      z: 0,
      r: 220,
      nextX: (Math.random() - 0.5) * 55,
      nextZ: (Math.random() - 0.5) * 55,
      nextR: 120,
      phase: 1,
      timer: 18,
      shrinking: false,
      dmgPerSec: 4,
    };

    const botNames = [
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
    this.offlineBots = [];
    for (let i = 0; i < 12; i++) {
      const b: OfflineBot = {
        id: `obot_${i}`,
        name: botNames[i % botNames.length],
        x: (Math.random() * 2 - 1) * (MAP_HALF - 25),
        y: 0,
        z: (Math.random() * 2 - 1) * (MAP_HALF - 25),
        yaw: Math.random() * Math.PI * 2,
        hp: 100,
        alive: true,
        fireCd: 0,
        tx: 0,
        tz: 0,
        thinkTimer: 0,
      };
      this.offlineBots.push(b);
      const mesh = createCharacterMesh(false, 0xef4444, this.tex.contactShadow);
      this.scene.add(mesh);
      this.remoteActors.set(b.id, {
        mesh,
        data: { ...b, weapon: i % 3 === 0 ? 'AK47' : 'MP40' },
      });
    }
  }

  private syncLootVisuals(lootArr: LootItem[]): void {
    for (const m of this.lootMeshes.values()) {
      this.scene.remove(m.mesh);
      (m.mesh.material as THREE.Material).dispose();
    }
    this.lootMeshes.clear();

    for (const item of lootArr) {
      const col =
        item.kind === 'weapon' && item.weaponKey
          ? WEAPONS[item.weaponKey].color
          : item.kind === 'medkit'
            ? 0x2ed573
            : item.kind === 'gloo'
              ? 0x00e5ff
              : 0x3b82f6;
      const mesh = new THREE.Mesh(
        this.lootGeo,
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.25,
        })
      );
      mesh.position.set(item.x, 0.72, item.z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.lootMeshes.set(item.id, { mesh, data: item });
    }
  }

  private spawnGlooVisual(g: GlooWall): void {
    if (this.glooMeshes.has(g.id)) return;
    const mesh = new THREE.Mesh(
      this.glooGeo,
      new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.78,
        roughness: 0.18,
        metalness: 0.1,
      })
    );
    mesh.position.set(g.x, 1.4, g.z);
    mesh.rotation.y = g.yaw;
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.glooMeshes.set(g.id, { mesh, data: g });
  }

  private spawnBulletTracer(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, colorHex: number): void {
    const mesh = new THREE.Mesh(this.bulletGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
    mesh.position.set(ox, oy, oz);
    this.scene.add(mesh);
    this.activeBullets.push({ mesh, vx: dx * 95, vy: dy * 95, vz: dz * 95, life: 0.7 });
  }

  private finishMatch(won: boolean, subtitle: string): void {
    this.playing = false;
    this.pcFiring = false;
    this.mobFiring = false;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.callbacks.onMatchEnd(won, subtitle, this.localPlayer.kills);
  }

  // Public Controls API for React HUD & Touch Controls
  public getCurWeapon(): WeaponSlot {
    return this.localPlayer.weapons[this.localPlayer.activeSlot] || this.localPlayer.weapons[0];
  }

  public switchSlot(slot: 0 | 1): void {
    if (slot === 0 || this.localPlayer.weapons[1]) {
      this.localPlayer.activeSlot = slot;
    }
  }

  public toggleScope(): void {
    this.scoped = !this.scoped;
  }

  public jump(): void {
    if (!this.localPlayer.parachuting && this.localPlayer.y <= 0.05) {
      this.localPlayer.vy = 9.5;
    }
  }

  public reloadGun(): void {
    const w = this.getCurWeapon();
    if (!w || w.reloading || w.ammo >= WEAPONS[w.key].mag) return;
    w.reloading = true;
    w.rTimer = WEAPONS[w.key].reload;
    soundEngine.playReload();
  }

  public useMedkit(): void {
    if (this.localPlayer.medkits <= 0 || this.localPlayer.hp >= 100 || !this.localPlayer.alive) return;
    this.localPlayer.medkits--;
    this.localPlayer.hp = Math.min(100, this.localPlayer.hp + 55);
    soundEngine.playHeal();
    if (this.useOnline && this.socket) {
      this.socket.emit('healPlayer');
    }
  }

  public deployGloo(): void {
    if (this.localPlayer.glooWalls <= 0 || this.localPlayer.parachuting || !this.localPlayer.alive) return;
    this.localPlayer.glooWalls--;
    soundEngine.playGloo();
    const gx = this.localPlayer.x + Math.sin(this.localPlayer.yaw) * 3.8;
    const gz = this.localPlayer.z + Math.cos(this.localPlayer.yaw) * 3.8;
    const g: GlooWall = {
      id: `lg_${Date.now()}_${Math.random()}`,
      x: gx,
      y: 0,
      z: gz,
      yaw: this.localPlayer.yaw,
      hp: 160,
    };
    if (this.useOnline && this.socket) {
      this.socket.emit('deployGloo', g);
    } else {
      this.spawnGlooVisual(g);
    }
  }

  public setMobileFiring(firing: boolean): void {
    this.mobFiring = firing;
  }

  public addLookDelta(dx: number, dy: number): void {
    if (!this.playing) return;
    this.localPlayer.yaw -= dx;
    this.localPlayer.pitch = Math.max(-0.55, Math.min(0.65, this.localPlayer.pitch + dy));
  }

  public requestPointerLock(): void {
    if (!this.playing || this.isMobile) return;
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  private fireGun(): void {
    if (!this.localPlayer.alive || this.localPlayer.parachuting || this.localPlayer.fireCd > 0) return;
    const w = this.getCurWeapon();
    if (!w || w.reloading) return;
    if (w.ammo <= 0) {
      this.reloadGun();
      return;
    }

    const spec = WEAPONS[w.key];
    w.ammo--;
    this.localPlayer.fireCd = spec.rate;
    soundEngine.playShoot(w.key);

    const localData = this.localMesh.userData as CharacterUserData;
    localData.muzzleFlash.visible = true;
    localData.flashTimer = 0.055;

    this.camera.getWorldDirection(_camDir);
    const ox = this.localPlayer.x + Math.sin(this.localPlayer.yaw) * 0.6;
    const oy = this.localPlayer.y + 1.45;
    const oz = this.localPlayer.z + Math.cos(this.localPlayer.yaw) * 0.6;

    // Mobile subtle aim assist cone
    if (this.isMobile) {
      let bestScore = 0.94;
      let hasAssist = false;
      for (const actor of this.remoteActors.values()) {
        if (!actor.data.alive) continue;
        _vecA.set(actor.data.x - ox, (actor.data.y || 0) + 1.3 - oy, actor.data.z - oz);
        const dist = _vecA.length();
        if (dist > spec.range) continue;
        _vecA.normalize();
        const dot = _camDir.dot(_vecA);
        if (dot > bestScore) {
          bestScore = dot;
          _vecB.copy(_vecA);
          hasAssist = true;
        }
      }
      if (hasAssist) _camDir.copy(_vecB);
    }

    this.spawnBulletTracer(ox, oy, oz, _camDir.x, _camDir.y, _camDir.z, spec.color);
    if (this.useOnline && this.socket) {
      this.socket.emit('shoot', {
        ox,
        oy,
        oz,
        dx: _camDir.x,
        dy: _camDir.y,
        dz: _camDir.z,
        weapon: w.key,
      });
    }

    // Ray-Sphere Hit Check vs Gloo Walls & Remote Players/Bots
    let hitDist = spec.range;
    let hitGlooId: string | null = null;

    for (const [gid, g] of this.glooMeshes.entries()) {
      _vecA.set(g.data.x - this.camera.position.x, 1.4 - this.camera.position.y, g.data.z - this.camera.position.z);
      const t = _vecA.dot(_camDir);
      if (t > 0 && t < hitDist) {
        _vecB.copy(this.camera.position).addScaledVector(_camDir, t);
        if (Math.hypot(_vecB.x - g.data.x, _vecB.z - g.data.z) < 2.2 && _vecB.y >= 0 && _vecB.y <= 3.0) {
          hitDist = t;
          hitGlooId = gid;
        }
      }
    }

    let hitEnemyId: string | null = null;
    let isHead = false;
    for (const [id, actor] of this.remoteActors.entries()) {
      if (!actor.data.alive) continue;
      const ex = actor.data.x;
      const ey = (actor.data.y || 0) + 1.25;
      const ez = actor.data.z;
      _vecA.set(ex - this.camera.position.x, ey - this.camera.position.y, ez - this.camera.position.z);
      const t = _vecA.dot(_camDir);
      if (t > 0 && t < hitDist) {
        _vecB.copy(this.camera.position).addScaledVector(_camDir, t);
        const rad = Math.hypot(_vecB.x - ex, _vecB.z - ez);
        const baseY = actor.data.y || 0;
        if (rad < 0.95 && _vecB.y >= baseY && _vecB.y <= baseY + 2.45) {
          hitDist = t;
          hitEnemyId = id;
          hitGlooId = null;
          isHead = _vecB.y > baseY + 1.75;
        }
      }
    }

    if (hitGlooId) {
      if (this.useOnline && this.socket) {
        this.socket.emit('damageGloo', { id: hitGlooId, dmg: spec.dmg });
      } else {
        const g = this.glooMeshes.get(hitGlooId);
        if (g) {
          g.data.hp -= spec.dmg;
          if (g.data.hp <= 0) {
            this.scene.remove(g.mesh);
            this.glooMeshes.delete(hitGlooId);
          }
        }
      }
    } else if (hitEnemyId) {
      const finalDmg = isHead ? Math.round(spec.dmg * 1.45) : spec.dmg;
      if (this.useOnline && this.socket) {
        this.socket.emit('hitTarget', { targetId: hitEnemyId, dmg: finalDmg, isHead, weapon: w.key });
      } else {
        const actor = this.remoteActors.get(hitEnemyId);
        const bot = this.offlineBots.find((x) => x.id === hitEnemyId);
        if (actor && bot) {
          bot.hp -= finalDmg;
          actor.data.hp = bot.hp;
          soundEngine.playHit(isHead);
          this.callbacks.onHitPopup(`${finalDmg}${isHead ? ' HEAD!' : ''}`, isHead);
          if (bot.hp <= 0) {
            bot.alive = false;
            actor.data.alive = false;
            actor.mesh.visible = false;
            this.localPlayer.kills++;
            this.callbacks.onKillFeed({
              id: `${Date.now()}_${Math.random()}`,
              text: `YOU [${spec.name}] ${bot.name}`,
              isSelf: true,
            });
            if (this.offlineBots.every((x) => !x.alive)) {
              this.finishMatch(true, 'Offline Practice Won!');
            }
          }
        }
      }
    }

    if (w.ammo <= 0) {
      this.reloadGun();
    }
  }

  private resolveCollisions(ent: { x: number; y: number; z: number }): void {
    ent.x = Math.max(-MAP_HALF + 1, Math.min(MAP_HALF - 1, ent.x));
    ent.z = Math.max(-MAP_HALF + 1, Math.min(MAP_HALF - 1, ent.z));
    for (const c of this.colliders) {
      const hw = c.w / 2 + 0.65;
      const hd = c.d / 2 + 0.65;
      const dx = ent.x - c.x;
      const dz = ent.z - c.z;
      if (Math.abs(dx) < hw && Math.abs(dz) < hd && ent.y < c.h) {
        if (hw - Math.abs(dx) < hd - Math.abs(dz)) {
          ent.x += dx > 0 ? hw - dx : -(hw + dx);
        } else {
          ent.z += dz > 0 ? hd - dz : -(hd + dz);
        }
      }
    }
  }

  private updateOfflineLoop(dt: number): void {
    // Zone update in offline mode
    const z = this.zone;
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
        z.nextX = Math.max(-MAP_HALF + 35, Math.min(MAP_HALF - 35, z.x + (Math.random() - 0.5) * z.r * 0.4));
        z.nextZ = Math.max(-MAP_HALF + 35, Math.min(MAP_HALF - 35, z.z + (Math.random() - 0.5) * z.r * 0.4));
      }
    }

    if (!this.localPlayer.parachuting && Math.hypot(this.localPlayer.x - z.x, this.localPlayer.z - z.z) > z.r) {
      this.localPlayer.hp -= z.dmgPerSec * dt;
      if (this.localPlayer.hp <= 0) {
        this.localPlayer.hp = 0;
        this.localPlayer.alive = false;
        this.finishMatch(false, 'Eliminated by the Storm!');
        return;
      }
    }

    for (const b of this.offlineBots) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - z.x, b.z - z.z) > z.r) {
        b.hp -= z.dmgPerSec * dt;
        if (b.hp <= 0) {
          b.alive = false;
          const actor = this.remoteActors.get(b.id);
          if (actor) {
            actor.data.alive = false;
            actor.mesh.visible = false;
          }
          continue;
        }
      }

      const dx = this.localPlayer.x - b.x;
      const dz = this.localPlayer.z - b.z;
      const d = Math.hypot(dx, dz);
      b.fireCd -= dt;
      b.thinkTimer -= dt;

      if (d < 44 && !this.localPlayer.parachuting) {
        b.yaw = Math.atan2(dx, dz);
        if (d > 15) {
          b.x += (dx / d) * 6.2 * dt;
          b.z += (dz / d) * 6.2 * dt;
        }
        if (b.fireCd <= 0) {
          b.fireCd = 0.95 + Math.random() * 0.5;
          this.spawnBulletTracer(b.x, 1.35, b.z, dx / (d || 1), 0, dz / (d || 1), 0xff4757);
          if (Math.random() < 0.34) {
            let dmg = 9;
            if (this.localPlayer.armor > 0) {
              const abs = Math.min(this.localPlayer.armor, dmg * 0.4);
              this.localPlayer.armor -= abs;
              dmg -= abs;
            }
            this.localPlayer.hp -= dmg;
            if (this.localPlayer.hp <= 0) {
              this.localPlayer.hp = 0;
              this.localPlayer.alive = false;
              this.finishMatch(false, `Eliminated by ${b.name}`);
            }
          }
        }
      } else {
        if (b.thinkTimer <= 0) {
          b.thinkTimer = 2 + Math.random() * 2;
          b.tx = Math.max(-MAP_HALF + 15, Math.min(MAP_HALF - 15, b.x + (Math.random() - 0.5) * 50));
          b.tz = Math.max(-MAP_HALF + 15, Math.min(MAP_HALF - 15, b.z + (Math.random() - 0.5) * 50));
        }
        const tdx = b.tx - b.x;
        const tdz = b.tz - b.z;
        const td = Math.hypot(tdx, tdz);
        if (td > 1) {
          b.yaw = Math.atan2(tdx, tdz);
          b.x += (tdx / td) * 6.0 * dt;
          b.z += (tdz / td) * 6.0 * dt;
        }
      }

      const actor = this.remoteActors.get(b.id);
      if (actor) {
        actor.data.x = b.x;
        actor.data.y = b.y;
        actor.data.z = b.z;
        actor.data.yaw = b.yaw;
      }
    }
  }

  private pushHud(): void {
    const aliveRemote = [...this.remoteActors.values()].filter((a) => a.data.alive).length;
    const aliveCount = aliveRemote + (this.localPlayer.alive ? 1 : 0);
    const outsideZone = Math.hypot(this.localPlayer.x - this.zone.x, this.localPlayer.z - this.zone.z) > this.zone.r;

    const w0 = this.localPlayer.weapons[0];
    const w1 = this.localPlayer.weapons[1];

    this.callbacks.onHudUpdate({
      hp: Math.ceil(this.localPlayer.hp),
      armor: Math.ceil(this.localPlayer.armor),
      aliveCount,
      kills: this.localPlayer.kills,
      glooWalls: this.localPlayer.glooWalls,
      medkits: this.localPlayer.medkits,
      activeSlot: this.localPlayer.activeSlot,
      weapons: [
        w0 ? { name: WEAPONS[w0.key].name, ammo: w0.ammo, mag: WEAPONS[w0.key].mag, reloading: w0.reloading } : null,
        w1 ? { name: WEAPONS[w1.key].name, ammo: w1.ammo, mag: WEAPONS[w1.key].mag, reloading: w1.reloading } : null,
      ],
      zonePhase: this.zone.phase,
      outsideZone,
      zoneDmg: this.zone.dmgPerSec,
      zoneShrinking: this.zone.shrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.timer)),
      scoped: this.scoped,
      parachuting: this.localPlayer.parachuting,
      altitude: Math.round(this.localPlayer.y),
      roomCode: this.roomCode,
      cityName: getCityNameAt(this.localPlayer.x, this.localPlayer.z),
    });
  }

  private drawMinimap(): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const s = w / (MAP_HALF * 2);
    ctx.clearRect(0, 0, w, w);

    // Subtle city dots
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, (MAP_HALF - 4) * s, w, 8 * s);
    ctx.fillRect((MAP_HALF - 4) * s, 0, 8 * s, w);

    // Next safe zone ring
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc((this.zone.nextX + MAP_HALF) * s, (this.zone.nextZ + MAP_HALF) * s, this.zone.nextR * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active storm ring
    ctx.strokeStyle = '#00d2ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc((this.zone.x + MAP_HALF) * s, (this.zone.z + MAP_HALF) * s, this.zone.r * s, 0, Math.PI * 2);
    ctx.stroke();

    // Player dot + look direction
    const px = (this.localPlayer.x + MAP_HALF) * s;
    const pz = (this.localPlayer.z + MAP_HALF) * s;
    ctx.fillStyle = '#ffbe3b';
    ctx.beginPath();
    ctx.arc(px, pz, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffbe3b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.lineTo(px + Math.sin(this.localPlayer.yaw) * 8, pz + Math.cos(this.localPlayer.yaw) * 8);
    ctx.stroke();
  }

  private tick = (now = performance.now()): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000));
    this.lastT = now;

    // Smooth FOV Scope Transition
    const targetFov = this.scoped ? 38 : 65;
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.playing && this.localPlayer.alive) {
      if (this.localPlayer.fireCd > 0) this.localPlayer.fireCd -= dt;

      for (const w of this.localPlayer.weapons) {
        if (w && w.reloading) {
          w.rTimer -= dt;
          if (w.rTimer <= 0) {
            w.reloading = false;
            w.ammo = WEAPONS[w.key].mag;
          }
        }
      }

      const fwd =
        (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
        (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
        this.joyMove.dy;
      const right =
        (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
        (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
        this.joyMove.dx;

      const localData = this.localMesh.userData as CharacterUserData;

      if (this.localPlayer.parachuting) {
        this.localPlayer.y -= 13 * dt;
        this.localPlayer.x += (Math.sin(this.localPlayer.yaw) * fwd - Math.cos(this.localPlayer.yaw) * right) * 14 * dt;
        this.localPlayer.z += (Math.cos(this.localPlayer.yaw) * fwd + Math.sin(this.localPlayer.yaw) * right) * 14 * dt;
        if (this.localPlayer.y <= 0) {
          this.localPlayer.y = 0;
          this.localPlayer.parachuting = false;
        }
      } else {
        const len = Math.hypot(fwd, right);
        if (len > 0.05) {
          const nf = fwd / Math.max(1, len);
          const nr = right / Math.max(1, len);
          const spd = this.scoped ? 6.5 : 10.5;
          this.localPlayer.x += (Math.sin(this.localPlayer.yaw) * nf - Math.cos(this.localPlayer.yaw) * nr) * spd * dt;
          this.localPlayer.z += (Math.cos(this.localPlayer.yaw) * nf + Math.sin(this.localPlayer.yaw) * nr) * spd * dt;
          localData.walkPhase += dt * 11;
        } else {
          localData.walkPhase = 0;
        }
        this.localPlayer.vy -= 24 * dt;
        this.localPlayer.y += this.localPlayer.vy * dt;
        if (this.localPlayer.y < 0) {
          this.localPlayer.y = 0;
          this.localPlayer.vy = 0;
        }
        this.resolveCollisions(this.localPlayer);
      }

      // Loot Pickups
      for (const [id, l] of this.lootMeshes.entries()) {
        l.mesh.rotation.y += dt * 2;
        if (
          !this.localPlayer.parachuting &&
          Math.hypot(this.localPlayer.x - l.data.x, this.localPlayer.z - l.data.z) < 2.3
        ) {
          let take = false;
          if (l.data.kind === 'weapon' && l.data.weaponKey) {
            if (!this.localPlayer.weapons[1]) {
              this.localPlayer.weapons[1] = {
                key: l.data.weaponKey,
                ammo: WEAPONS[l.data.weaponKey].mag,
                reloading: false,
                rTimer: 0,
              };
              this.localPlayer.activeSlot = 1;
              take = true;
            } else if (this.localPlayer.weapons[0].key === 'USP') {
              this.localPlayer.weapons[0] = {
                key: l.data.weaponKey,
                ammo: WEAPONS[l.data.weaponKey].mag,
                reloading: false,
                rTimer: 0,
              };
              take = true;
            }
          } else if (l.data.kind === 'medkit' && this.localPlayer.medkits < 5) {
            this.localPlayer.medkits++;
            take = true;
          } else if (l.data.kind === 'gloo' && this.localPlayer.glooWalls < 6) {
            this.localPlayer.glooWalls += 2;
            take = true;
          } else if (l.data.kind === 'armor' && this.localPlayer.armor < 100) {
            this.localPlayer.armor = 100;
            take = true;
          }

          if (take) {
            if (this.useOnline && this.socket) {
              this.socket.emit('pickupLoot', { lootId: id });
            } else {
              this.scene.remove(l.mesh);
              (l.mesh.material as THREE.Material).dispose();
              this.lootMeshes.delete(id);
            }
          }
        }
      }

      if (this.pcFiring || this.mobFiring) {
        this.fireGun();
      }

      // Muzzle Flash Fade
      if (localData.flashTimer > 0) {
        localData.flashTimer -= dt;
        if (localData.flashTimer <= 0) localData.muzzleFlash.visible = false;
      }

      // Update Local Character Mesh
      this.localMesh.position.set(this.localPlayer.x, this.localPlayer.y, this.localPlayer.z);
      this.localMesh.rotation.y = this.localPlayer.yaw;
      localData.para.visible = this.localPlayer.parachuting;
      localData.shadowDisc.position.y = Math.max(0.04, 0.04 - this.localPlayer.y);
      const swing = Math.sin(localData.walkPhase) * 0.45;
      localData.legL.rotation.x = swing;
      localData.legR.rotation.x = -swing;

      // Third-person Over-the-Shoulder Camera with smooth exponential damping
      const camDist = this.scoped ? 2.4 : 5.4;
      const shoulderOffset = this.scoped ? 0.85 : 1.15;
      const cx =
        this.localPlayer.x - Math.sin(this.localPlayer.yaw) * camDist - Math.cos(this.localPlayer.yaw) * shoulderOffset;
      const cz =
        this.localPlayer.z - Math.cos(this.localPlayer.yaw) * camDist + Math.sin(this.localPlayer.yaw) * shoulderOffset;
      const cy = Math.max(0.8, this.localPlayer.y + 2.4 + Math.sin(this.localPlayer.pitch) * 2.5);

      _vecA.set(cx, cy, cz);
      const followAlpha = 1 - Math.exp(-22 * dt);
      this.camera.position.lerp(_vecA, followAlpha);
      _vecB.set(
        this.localPlayer.x + Math.sin(this.localPlayer.yaw) * 14,
        this.localPlayer.y + 1.6 - Math.sin(this.localPlayer.pitch) * 10,
        this.localPlayer.z + Math.cos(this.localPlayer.yaw) * 14
      );
      this.camera.lookAt(_vecB);

      // Network Sync (20 Hz)
      this.netTimer += dt;
      if (this.useOnline && this.socket && this.netTimer >= 0.05) {
        this.netTimer = 0;
        this.socket.emit('playerUpdate', {
          x: this.localPlayer.x,
          y: this.localPlayer.y,
          z: this.localPlayer.z,
          yaw: this.localPlayer.yaw,
          weapon: this.getCurWeapon().key,
          parachuting: this.localPlayer.parachuting,
        });
      }

      if (!this.useOnline) {
        this.updateOfflineLoop(dt);
      }

      // Remote 3D Actors smooth interpolation
      for (const a of this.remoteActors.values()) {
        if (!a.data.alive) continue;
        _vecC.set(a.data.x, a.data.y || 0, a.data.z);
        a.mesh.position.lerp(_vecC, 1 - Math.exp(-15 * dt));
        a.mesh.rotation.y = a.data.yaw || 0;
        const rData = a.mesh.userData as CharacterUserData;
        rData.para.visible = Boolean(a.data.parachuting);
      }

      // Zone Visuals
      this.zoneCyl.position.set(this.zone.x, 24, this.zone.z);
      this.zoneCyl.scale.set(this.zone.r / 220, 1, this.zone.r / 220);
      this.nextZoneRing.position.set(this.zone.nextX, 0.25, this.zone.nextZ);
      this.nextZoneRing.scale.set(this.zone.nextR, this.zone.nextR, 1);

      this.drawMinimap();

      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.pushHud();
      }
    } else {
      // Live 3D Flyover Camera while in Lobby / End Screen
      this.lobbyAngle += dt * 0.14;
      const radius = 128;
      this.camera.position.set(
        Math.cos(this.lobbyAngle) * radius,
        46 + Math.sin(this.lobbyAngle * 2) * 8,
        Math.sin(this.lobbyAngle) * radius
      );
      this.camera.lookAt(0, 6, 0);
    }

    // Bullet Tracers
    for (let i = this.activeBullets.length - 1; i >= 0; i--) {
      const b = this.activeBullets[i];
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        this.activeBullets.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  private scheduleNextTick(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (!this.playing) return;
    if (e.code === 'Space') this.jump();
    if (e.code === 'Digit1') this.switchSlot(0);
    if (e.code === 'Digit2') this.switchSlot(1);
    if (e.code === 'KeyR') this.reloadGun();
    if (e.code === 'KeyE') this.useMedkit();
    if (e.code === 'KeyQ') this.deployGloo();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.playing || this.isMobile) return;
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
      return;
    }
    if (e.button === 0) this.pcFiring = true;
    if (e.button === 2) this.toggleScope();
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.pcFiring = false;
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (document.pointerLockElement === this.renderer.domElement && this.playing) {
      this.addLookDelta(e.movementX * 0.0026, e.movementY * 0.0022);
    }
  };

  private onPointerLockChange = (): void => {
    this.callbacks.onPointerLockChange(document.pointerLockElement === this.renderer.domElement);
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost(true);
  };

  private onContextRestored = (): void => {
    this.callbacks.onWebGLContextLost(false);
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.socket?.disconnect();
    this.bulletGeo.dispose();
    this.lootGeo.dispose();
    this.glooGeo.dispose();
    this.tex.grass.dispose();
    this.tex.sandstone.dispose();
    this.tex.asphalt.dispose();
    this.tex.water.dispose();
    this.tex.contactShadow.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function glooMeshesClear(
  glooMeshes: Map<string, { mesh: THREE.Mesh; data: GlooWall }>,
  scene: THREE.Scene
): GlooWall[] {
  for (const g of glooMeshes.values()) {
    scene.remove(g.mesh);
    (g.mesh.material as THREE.Material).dispose();
  }
  glooMeshes.clear();
  return [];
}
