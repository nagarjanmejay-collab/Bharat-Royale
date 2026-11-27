import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { io, type Socket } from 'socket.io-client';
import {
  CS_MAP_HALF,
  LW_MAP_HALF,
  MAP_HALF,
  WEAPONS,
  type BotNetState,
  type GameMode,
  type GameSettings,
  type GlooWall,
  type HudSnapshot,
  type KillFeedItem,
  type LootItem,
  type PlayerNetState,
  type RoundState,
  type WeaponKey,
  type ZoneState,
} from '../../shared/gameTypes.ts';
import { soundEngine } from './audio.ts';
import { applyWeaponVisual, createCharacterMesh, type CharacterUserData } from './characterMesh.ts';
import {
  buildArenaMap,
  getCityNameAt,
  groundHeightAt,
  type BuiltMap,
} from './mapBuilder.ts';
import { DEFAULT_SETTINGS } from './settingsStore.ts';
import { createProceduralTextures, type ProceduralTextures } from './textures.ts';

// Pre-allocated scratch math helpers (zero per-frame GC)
const _camDir = new THREE.Vector3();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();

const LONE_WOLF_WEAPONS: WeaponKey[] = ['M1887', 'AWM', 'AK47', 'MP40', 'USP'];
const BOT_NAMES = [
  'MumbaiKing',
  'BanarasBaba',
  'DelhiDon',
  'Raistar_IN',
  'GlooMaster',
  'DesiSniper',
  'JaipurRoyal',
  'GoaVibes',
];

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

interface ImpactSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface OfflineBot {
  id: string;
  name: string;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  armor: number;
  alive: boolean;
  weapon: WeaponKey;
  fireCd: number;
  tx: number;
  tz: number;
  thinkTimer: number;
  sprinting: boolean;
}

export interface EngineCallbacks {
  onServerStatus: (connected: boolean, label: string) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onHitPopup: (text: string, isHead: boolean) => void;
  onKillFeed: (item: KillFeedItem) => void;
  onMatchEnd: (won: boolean, subtitle: string, kills: number, mode: GameMode) => void;
  onRoundBanner: (text: string | null) => void;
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
  private sun: THREE.DirectionalLight;
  private isSoftwareGl: boolean;
  private tex: ProceduralTextures;

  private activeMap: BuiltMap;
  private currentMode: GameMode = 'BR';
  private settings: GameSettings = { ...DEFAULT_SETTINGS };

  private zoneCyl: THREE.Mesh;
  private nextZoneRing: THREE.Mesh;
  private localMesh: THREE.Group;

  private remoteActors = new Map<string, RemoteActor>();
  private lootMeshes = new Map<string, { mesh: THREE.Mesh; data: LootItem }>();
  private glooMeshes = new Map<string, { mesh: THREE.Mesh; data: GlooWall }>();
  private activeBullets: ActiveBullet[] = [];
  private sparks: ImpactSpark[] = [];
  private bulletGeo = new THREE.SphereGeometry(0.14, 6, 6);
  private sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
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
  private fpsSmoothed = 60;

  private recoilPitch = 0;
  private cameraShake = 0;

  private keys: Record<string, boolean> = {};
  private pcFiring = false;
  private mobFiring = false;
  public joyMove = { dx: 0, dy: 0 };

  private localPlayer = {
    team: 0 as 0 | 1,
    x: 0,
    y: 55,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0.12,
    hp: 100,
    ep: 100,
    armor: 0,
    alive: true,
    parachuting: true,
    crouching: false,
    sprinting: false,
    grounded: false,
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

  private roundState: RoundState | null = null;
  private offlineBots: OfflineBot[] = [];

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    isMobile: boolean,
    initialSettings: GameSettings
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isMobile = isMobile;
    this.settings = { ...initialSettings };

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
    this.scene.fog = new THREE.FogExp2(0x9ec5e6, 0.003);

    this.camera = new THREE.PerspectiveCamera(
      65,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      650
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x5c4d3c, 0.88);
    this.scene.add(hemiLight);

    this.sun = new THREE.DirectionalLight(0xfff1d0, 1.38);
    this.sun.position.set(110, 150, -90);
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 420;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    const d = 175;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.scene.add(this.sun);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.42);
    rimLight.position.set(-120, 75, 130);
    this.scene.add(rimLight);

    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe484 })
    );
    sunMesh.position.set(210, 240, -180);
    this.scene.add(sunMesh);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.tex = createProceduralTextures(maxAniso);

    this.activeMap = buildArenaMap('BR', this.tex);
    this.scene.add(this.activeMap.group);

    this.zoneCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(220, 220, 48, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00bfff,
        transparent: true,
        opacity: 0.25,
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
    this.localMesh.visible = true;
    this.localMesh.position.set(-95, 0, -68);
    this.scene.add(this.localMesh);

    this.applySettings(this.settings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.initSocketProbe();
    this.scheduleNextTick();
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    soundEngine.muted = next.muted;

    if (!this.isSoftwareGl) {
      const ratioCap = next.graphics === 'smooth' ? 1 : next.graphics === 'standard' ? 1.35 : 2;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, ratioCap));
      const useShadows = next.shadows && next.graphics !== 'smooth';
      this.renderer.shadowMap.enabled = useShadows;
      this.sun.castShadow = useShadows;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
    }
    this.renderer.setSize(this.container.clientWidth, Math.max(1, this.container.clientHeight));
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
  }

  public previewLobbyMode(mode: GameMode): void {
    if (this.playing || mode === this.currentMode) return;
    this.swapArenaMap(mode);
  }

  private swapArenaMap(mode: GameMode): void {
    if (this.currentMode === mode && this.activeMap) return;
    this.currentMode = mode;
    this.scene.remove(this.activeMap.group);
    this.activeMap.dispose();
    this.activeMap = buildArenaMap(mode, this.tex);
    this.scene.add(this.activeMap.group);

    if (!this.playing) {
      this.localMesh.visible = true;
      if (mode === 'BR') {
        this.localMesh.position.set(-95, 0, -68);
      } else {
        this.localMesh.position.set(0, 0, 0);
      }
      this.localMesh.rotation.y = 0;
    }
  }

  private initSocketProbe(): void {
    try {
      this.socket = io({
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
      });

      this.socket.on('connect', () => {
        this.serverConnected = true;
        this.callbacks.onServerStatus(true, 'Online Server Connected');
      });

      this.socket.on('connect_error', () => {
        this.serverConnected = false;
        this.callbacks.onServerStatus(false, 'Offline Bot Arena (Server unreachable)');
      });

      this.socket.on('disconnect', () => {
        this.serverConnected = false;
        this.callbacks.onServerStatus(false, 'Reconnecting...');
      });

      this.socket.on(
        'initRoom',
        (data: {
          selfId: string;
          roomCode: string;
          mode: GameMode;
          team: 0 | 1;
          loot: LootItem[];
          glooWalls: GlooWall[];
          zone: ZoneState;
          roundState: RoundState | null;
        }) => {
          this.selfId = data.selfId;
          this.roomCode = data.roomCode;
          this.localPlayer.team = data.team;
          this.roundState = data.roundState;
          this.syncLootVisuals(data.loot);
          this.clearGlooWalls();
          for (const g of data.glooWalls) this.spawnGlooVisual(g);
          this.zone = data.zone;
          if (data.roundState?.forcedWeapon) {
            this.assignForcedWeapon(data.roundState.forcedWeapon);
          }
          this.pushRoundBanner();
        }
      );

      this.socket.on(
        'state',
        (data: {
          players: PlayerNetState[];
          bots: BotNetState[];
          zone: ZoneState;
          roundState: RoundState | null;
        }) => {
          if (!this.useOnline) return;
          this.zone = data.zone;
          if (data.roundState) {
            const cashBackup = this.roundState?.csCash ?? data.roundState.csCash;
            this.roundState = { ...data.roundState, csCash: cashBackup };
          }
          const seen = new Set<string>();

          for (const p of data.players) {
            if (p.id === this.selfId) {
              this.localPlayer.hp = p.hp;
              this.localPlayer.armor = p.armor;
              this.localPlayer.alive = p.alive;
              this.localPlayer.kills = p.kills;
              this.localPlayer.team = p.team;
              continue;
            }
            seen.add(p.id);
            let actor = this.remoteActors.get(p.id);
            if (!actor) {
              const isAlly = this.currentMode !== 'BR' && p.team === this.localPlayer.team;
              const mesh = createCharacterMesh(
                false,
                isAlly ? 0x2563eb : 0x3b82f6,
                this.tex.contactShadow,
                isAlly ? 0x38bdf8 : 0xef4444
              );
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
              const isAlly = this.currentMode !== 'BR' && b.team === this.localPlayer.team;
              const mesh = createCharacterMesh(
                false,
                isAlly ? 0x1d4ed8 : 0xef4444,
                this.tex.contactShadow,
                isAlly ? 0x38bdf8 : 0xef4444
              );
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
        }
      );

      this.socket.on(
        'roundStarted',
        (data: { roundState: RoundState; zone: ZoneState; players: PlayerNetState[] }) => {
          this.clearGlooWalls();
          this.zone = data.zone;
          const prevCash = this.roundState?.csCash ?? 800;
          this.roundState = { ...data.roundState, csCash: prevCash };
          const me = data.players.find((p) => p.id === this.selfId);
          this.resetForRound(me?.x ?? 0, me?.z ?? -36, me?.yaw ?? 0);
          if (data.roundState.forcedWeapon) {
            this.assignForcedWeapon(data.roundState.forcedWeapon);
          }
          this.pushRoundBanner();
        }
      );

      this.socket.on('roundEnded', (data: { winnerTeam: 0 | 1; roundState: RoundState }) => {
        const wonRound = data.winnerTeam === this.localPlayer.team;
        const prevCash = this.roundState?.csCash ?? 800;
        this.roundState = {
          ...data.roundState,
          csCash: prevCash + (wonRound ? 1400 : 1000),
        };
        this.callbacks.onRoundBanner(wonRound ? 'ROUND WON' : 'ROUND LOST');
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
            this.cameraShake = 0.22;
          }
        }
      );

      this.socket.on(
        'eliminated',
        (e: { victimId: string; victimName: string; killerId: string | null; killerName: string; weapon: string }) => {
          if (e.killerId === this.selfId && this.currentMode === 'CS_RANKED' && this.roundState) {
            this.roundState.csCash += 300;
          }
          this.callbacks.onKillFeed({
            id: `${Date.now()}_${Math.random()}`,
            text: `${e.killerName} [${e.weapon}] ${e.victimName}`,
            isSelf: e.killerId === this.selfId,
          });
          if (e.victimId === this.selfId && this.currentMode === 'BR') {
            this.finishMatch(false, 'You were eliminated!');
          }
        }
      );

      this.socket.on('matchEnded', (e: { winnerId: string | null; winnerName: string; winnerTeam?: 0 | 1 }) => {
        const won =
          this.currentMode === 'BR'
            ? e.winnerId === this.selfId
            : e.winnerTeam === this.localPlayer.team;
        this.finishMatch(won, `Winner: ${e.winnerName}`);
      });

      this.socket.on('roomReset', (data: { loot: LootItem[]; zone: ZoneState; roundState: RoundState | null }) => {
        this.clearGlooWalls();
        this.syncLootVisuals(data.loot);
        this.zone = data.zone;
        this.roundState = data.roundState;
        this.resetLocalPlayer(this.currentMode);
        this.playing = true;
      });
    } catch {
      this.serverConnected = false;
      this.callbacks.onServerStatus(false, 'Offline Bot Arena');
    }
  }

  public startMatch(
    playerName: string,
    roomCode: string,
    mode: GameMode,
    onlinePreferred: boolean
  ): void {
    soundEngine.unlock();
    this.swapArenaMap(mode);
    this.useOnline = onlinePreferred && this.serverConnected && Boolean(this.socket);
    this.roomCode = roomCode.trim().toUpperCase() || 'INDIA-1';

    this.clearGlooWalls();
    for (const actor of this.remoteActors.values()) {
      this.scene.remove(actor.mesh);
    }
    this.remoteActors.clear();

    this.resetLocalPlayer(mode);
    this.localMesh.visible = true;
    this.playing = true;
    this.scoped = false;
    applyWeaponVisual(this.localMesh, this.getCurWeapon().key);

    if (this.useOnline && this.socket) {
      this.socket.emit('joinRoom', { name: playerName, roomCode: this.roomCode, mode });
    } else {
      this.setupOfflineMatch(mode);
    }
    this.pushHud();
  }

  public requestReplay(playerName: string): void {
    if (this.useOnline && this.socket) {
      this.socket.emit('requestReset');
    } else {
      this.startMatch(playerName, this.roomCode, this.currentMode, false);
    }
  }

  public exitToLobby(): void {
    this.playing = false;
    this.pcFiring = false;
    this.mobFiring = false;
    this.scoped = false;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.callbacks.onRoundBanner(null);
    this.localMesh.visible = true;
    this.localMesh.position.set(this.currentMode === 'BR' ? -95 : 0, 0, this.currentMode === 'BR' ? -68 : 0);
  }

  public buyCsItem(kind: 'weapon' | 'armor' | 'gloo' | 'medkit', weaponKey?: WeaponKey, price = 0): boolean {
    if (!this.roundState || this.roundState.mode !== 'CS_RANKED' || this.roundState.phase !== 'buy') {
      return false;
    }
    if (this.roundState.csCash < price) return false;
    this.roundState.csCash -= price;

    if (kind === 'weapon' && weaponKey) {
      this.localPlayer.weapons[1] = {
        key: weaponKey,
        ammo: WEAPONS[weaponKey].mag,
        reloading: false,
        rTimer: 0,
      };
      this.localPlayer.activeSlot = 1;
      applyWeaponVisual(this.localMesh, weaponKey);
      soundEngine.playReload();
    } else if (kind === 'armor') {
      this.localPlayer.armor = 100;
    } else if (kind === 'gloo') {
      this.localPlayer.glooWalls = Math.min(6, this.localPlayer.glooWalls + 2);
      soundEngine.playGloo();
    } else if (kind === 'medkit') {
      this.localPlayer.medkits = Math.min(4, this.localPlayer.medkits + 1);
      soundEngine.playHeal();
    }

    if (this.useOnline && this.socket) {
      this.socket.emit('csBuyItem', { cost: price, armor: kind === 'armor' ? 100 : undefined });
    }
    this.pushHud();
    return true;
  }

  private assignForcedWeapon(weaponKey: WeaponKey): void {
    this.localPlayer.weapons[0] = {
      key: weaponKey,
      ammo: WEAPONS[weaponKey].mag,
      reloading: false,
      rTimer: 0,
    };
    this.localPlayer.weapons[1] = null;
    this.localPlayer.activeSlot = 0;
    applyWeaponVisual(this.localMesh, weaponKey);
  }

  private resetForRound(x: number, z: number, yaw: number): void {
    this.localPlayer.x = x;
    this.localPlayer.y = 0;
    this.localPlayer.z = z;
    this.localPlayer.vx = 0;
    this.localPlayer.vy = 0;
    this.localPlayer.vz = 0;
    this.localPlayer.yaw = yaw;
    this.localPlayer.hp = 100;
    this.localPlayer.alive = true;
    this.localPlayer.parachuting = false;
    this.localPlayer.crouching = false;
    this.localPlayer.sprinting = false;
    this.localPlayer.glooWalls = Math.max(2, this.localPlayer.glooWalls);
    for (const w of this.localPlayer.weapons) {
      if (w) {
        w.ammo = WEAPONS[w.key].mag;
        w.reloading = false;
      }
    }
  }

  private resetLocalPlayer(mode: GameMode): void {
    const isBr = mode === 'BR';
    const spawnZ = isBr ? (Math.random() - 0.5) * 90 : mode === 'CS_RANKED' ? -38 : -22;
    this.localPlayer = {
      team: 0,
      x: isBr ? (Math.random() - 0.5) * 90 : 0,
      y: isBr ? 55 : 0,
      z: spawnZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0.12,
      hp: 100,
      ep: 100,
      armor: mode === 'LONE_WOLF' ? 50 : 0,
      alive: true,
      parachuting: isBr,
      crouching: false,
      sprinting: false,
      grounded: !isBr,
      weapons: [{ key: 'USP', ammo: 12, reloading: false, rTimer: 0 }, null],
      activeSlot: 0,
      fireCd: 0,
      glooWalls: isBr ? 2 : 3,
      medkits: isBr ? 1 : 2,
      kills: 0,
    };
  }

  private setupOfflineMatch(mode: GameMode): void {
    this.offlineBots = [];

    if (mode === 'BR') {
      this.roundState = null;
      const guns: WeaponKey[] = ['MP40', 'AK47', 'M1887', 'AWM'];
      const loot: LootItem[] = [];
      for (let i = 0; i < 65; i++) {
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
      for (let i = 0; i < 12; i++) {
        this.spawnOfflineBot(`obot_${i}`, BOT_NAMES[i % BOT_NAMES.length], 1, (Math.random() * 2 - 1) * (MAP_HALF - 25), (Math.random() * 2 - 1) * (MAP_HALF - 25), i % 3 === 0 ? 'AK47' : 'MP40');
      }
      this.callbacks.onRoundBanner(null);
    } else if (mode === 'CS_RANKED') {
      this.syncLootVisuals([]);
      this.roundState = {
        mode: 'CS_RANKED',
        round: 1,
        maxRounds: 7,
        winsToTake: 4,
        teamScore: 0,
        enemyScore: 0,
        phase: 'buy',
        timer: 9,
        csCash: 800,
      };
      this.zone = {
        x: 0,
        z: 0,
        r: 68,
        nextX: 0,
        nextZ: 0,
        nextR: 10,
        phase: 1,
        timer: 32,
        shrinking: false,
        dmgPerSec: 12,
      };
      for (let i = 0; i < 7; i++) {
        const team: 0 | 1 = i < 3 ? 0 : 1;
        const x = (i % 4 - 1.5) * 8;
        const z = team === 0 ? -38 : 38;
        this.spawnOfflineBot(`cs_bot_${i}`, team === 0 ? `Ally_${i + 1}` : BOT_NAMES[i % BOT_NAMES.length], team, x, z, i % 2 === 0 ? 'MP40' : 'AK47');
      }
      this.pushRoundBanner();
    } else {
      // LONE_WOLF 1v1
      this.syncLootVisuals([]);
      this.roundState = {
        mode: 'LONE_WOLF',
        round: 1,
        maxRounds: 9,
        winsToTake: 5,
        teamScore: 0,
        enemyScore: 0,
        phase: 'combat',
        timer: 45,
        csCash: 0,
        forcedWeapon: LONE_WOLF_WEAPONS[0],
      };
      this.zone = {
        x: 0,
        z: 0,
        r: 42,
        nextX: 0,
        nextZ: 0,
        nextR: 8,
        phase: 1,
        timer: 24,
        shrinking: false,
        dmgPerSec: 14,
      };
      this.assignForcedWeapon(LONE_WOLF_WEAPONS[0]);
      this.spawnOfflineBot('lw_bot_0', 'Raistar_IN', 1, 0, 22, LONE_WOLF_WEAPONS[0]);
      this.pushRoundBanner();
    }
  }

  private spawnOfflineBot(id: string, name: string, team: 0 | 1, x: number, z: number, weapon: WeaponKey): void {
    const b: OfflineBot = {
      id,
      name,
      team,
      x,
      y: 0,
      z,
      yaw: team === 0 ? 0 : Math.PI,
      hp: 100,
      armor: this.currentMode === 'BR' ? 25 : 50,
      alive: true,
      weapon,
      fireCd: 0,
      tx: x,
      tz: z,
      thinkTimer: 0,
      sprinting: false,
    };
    this.offlineBots.push(b);
    const isAlly = this.currentMode !== 'BR' && team === 0;
    const mesh = createCharacterMesh(
      false,
      isAlly ? 0x2563eb : 0xef4444,
      this.tex.contactShadow,
      isAlly ? 0x38bdf8 : 0xef4444
    );
    applyWeaponVisual(mesh, weapon);
    this.scene.add(mesh);
    this.remoteActors.set(id, {
      mesh,
      data: { ...b },
    });
  }

  private pushRoundBanner(): void {
    if (!this.roundState) {
      this.callbacks.onRoundBanner(null);
      return;
    }
    if (this.roundState.phase === 'buy') {
      this.callbacks.onRoundBanner(`ROUND ${this.roundState.round} · BUY PHASE`);
    } else if (this.roundState.mode === 'LONE_WOLF') {
      this.callbacks.onRoundBanner(`ROUND ${this.roundState.round} · ${WEAPONS[this.roundState.forcedWeapon || 'M1887'].name}`);
      window.setTimeout(() => {
        if (this.roundState?.phase === 'combat') this.callbacks.onRoundBanner(null);
      }, 2200);
    } else {
      this.callbacks.onRoundBanner('FIGHT!');
      window.setTimeout(() => {
        if (this.roundState?.phase === 'combat') this.callbacks.onRoundBanner(null);
      }, 1500);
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

  private clearGlooWalls(): void {
    for (const g of this.glooMeshes.values()) {
      this.scene.remove(g.mesh);
      (g.mesh.material as THREE.Material).dispose();
    }
    this.glooMeshes.clear();
  }

  private spawnGlooVisual(g: GlooWall): void {
    if (this.glooMeshes.has(g.id)) return;
    const mesh = new THREE.Mesh(
      this.glooGeo,
      new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.8,
        roughness: 0.16,
        metalness: 0.12,
      })
    );
    mesh.position.set(g.x, (g.y || 0) + 1.4, g.z);
    mesh.rotation.y = g.yaw;
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.glooMeshes.set(g.id, { mesh, data: g });
  }

  private spawnBulletTracer(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    colorHex: number
  ): void {
    const mesh = new THREE.Mesh(this.bulletGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
    mesh.position.set(ox, oy, oz);
    this.scene.add(mesh);
    this.activeBullets.push({ mesh, vx: dx * 105, vy: dy * 105, vz: dz * 105, life: 0.65 });
  }

  private spawnImpactSparks(x: number, y: number, z: number, colorHex: number): void {
    const count = this.settings.graphics === 'smooth' ? 2 : 5;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vx: (Math.random() - 0.5) * 9,
        vy: 2 + Math.random() * 5,
        vz: (Math.random() - 0.5) * 9,
        life: 0.28 + Math.random() * 0.14,
      });
    }
  }

  private finishMatch(won: boolean, subtitle: string): void {
    this.playing = false;
    this.pcFiring = false;
    this.mobFiring = false;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.callbacks.onRoundBanner(null);
    this.callbacks.onMatchEnd(won, subtitle, this.localPlayer.kills, this.currentMode);
  }

  // ==================== PUBLIC CONTROLS ====================
  public getCurWeapon(): WeaponSlot {
    return this.localPlayer.weapons[this.localPlayer.activeSlot] || this.localPlayer.weapons[0];
  }

  public switchSlot(slot: 0 | 1): void {
    if (slot === 0 || this.localPlayer.weapons[1]) {
      this.localPlayer.activeSlot = slot;
      applyWeaponVisual(this.localMesh, this.getCurWeapon().key);
    }
  }

  public toggleScope(): void {
    this.scoped = !this.scoped;
    if (this.scoped) this.localPlayer.sprinting = false;
  }

  public toggleSprint(explicit?: boolean): void {
    if (this.localPlayer.parachuting) return;
    this.localPlayer.sprinting = explicit !== undefined ? explicit : !this.localPlayer.sprinting;
    if (this.localPlayer.sprinting) {
      this.localPlayer.crouching = false;
      this.scoped = false;
    }
  }

  public toggleCrouch(): void {
    if (this.localPlayer.parachuting) return;
    this.localPlayer.crouching = !this.localPlayer.crouching;
    if (this.localPlayer.crouching) this.localPlayer.sprinting = false;
  }

  public jump(): void {
    if (!this.localPlayer.parachuting && this.localPlayer.grounded) {
      this.localPlayer.vy = 10.2;
      this.localPlayer.grounded = false;
      this.localPlayer.crouching = false;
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
      y: this.localPlayer.y,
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
    const sens = this.scoped ? this.settings.scopeSensitivity : this.settings.generalSensitivity;
    this.localPlayer.yaw -= dx * sens;
    this.localPlayer.pitch = Math.max(-0.55, Math.min(0.65, this.localPlayer.pitch + dy * sens));
  }

  public requestPointerLock(): void {
    if (!this.playing || this.isMobile) return;
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  // Ray vs AABB intersection for solid buildings/cover
  private raycastCover(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): number {
    let closest = maxDist;
    for (const c of this.activeMap.colliders) {
      const minX = c.x - c.w / 2;
      const maxX = c.x + c.w / 2;
      const minZ = c.z - c.d / 2;
      const maxZ = c.z + c.d / 2;

      const invX = dx !== 0 ? 1 / dx : 1e9;
      const invY = dy !== 0 ? 1 / dy : 1e9;
      const invZ = dz !== 0 ? 1 / dz : 1e9;

      const t1 = (minX - ox) * invX;
      const t2 = (maxX - ox) * invX;
      const t3 = (c.yMin - oy) * invY;
      const t4 = (c.yMax - oy) * invY;
      const t5 = (minZ - oz) * invZ;
      const t6 = (maxZ - oz) * invZ;

      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
      if (tmax >= 0 && tmin <= tmax && tmin > 0 && tmin < closest) {
        closest = tmin;
      }
    }
    return closest;
  }

  private fireGun(): void {
    if (!this.localPlayer.alive || this.localPlayer.parachuting || this.localPlayer.fireCd > 0) return;
    if (this.roundState && this.roundState.phase !== 'combat') return;

    const w = this.getCurWeapon();
    if (!w || w.reloading) return;
    if (w.ammo <= 0) {
      this.reloadGun();
      return;
    }

    const spec = WEAPONS[w.key];
    w.ammo--;
    this.localPlayer.fireCd = spec.rate;
    this.localPlayer.sprinting = false;
    this.recoilPitch = Math.min(0.14, this.recoilPitch + spec.recoil);
    soundEngine.playShoot(w.key);

    const localData = this.localMesh.userData as CharacterUserData;
    localData.muzzleFlash.visible = true;
    localData.flashTimer = 0.055;

    this.camera.getWorldDirection(_camDir);
    const ox = this.localPlayer.x + Math.sin(this.localPlayer.yaw) * 0.6;
    const oy = this.localPlayer.y + (this.localPlayer.crouching ? 1.05 : 1.45);
    const oz = this.localPlayer.z + Math.cos(this.localPlayer.yaw) * 0.6;

    // Subtle aim assist when enabled
    if (this.settings.aimAssist && this.isMobile) {
      let bestScore = 0.94;
      let hasAssist = false;
      for (const actor of this.remoteActors.values()) {
        if (!actor.data.alive) continue;
        if (this.currentMode !== 'BR' && actor.data.team === this.localPlayer.team) continue;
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

    // Physical cover raycast first! Cannot shoot through buildings/containers
    let hitDist = this.raycastCover(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      spec.range
    );
    const hitWallDist = hitDist;

    let hitGlooId: string | null = null;
    for (const [gid, g] of this.glooMeshes.entries()) {
      _vecA.set(
        g.data.x - this.camera.position.x,
        (g.data.y || 0) + 1.4 - this.camera.position.y,
        g.data.z - this.camera.position.z
      );
      const t = _vecA.dot(_camDir);
      if (t > 0 && t < hitDist) {
        _vecB.copy(this.camera.position).addScaledVector(_camDir, t);
        if (
          Math.hypot(_vecB.x - g.data.x, _vecB.z - g.data.z) < 2.2 &&
          _vecB.y >= (g.data.y || 0) &&
          _vecB.y <= (g.data.y || 0) + 3.0
        ) {
          hitDist = t;
          hitGlooId = gid;
        }
      }
    }

    let hitEnemyId: string | null = null;
    let isHead = false;
    for (const [id, actor] of this.remoteActors.entries()) {
      if (!actor.data.alive) continue;
      if (this.currentMode !== 'BR' && actor.data.team === this.localPlayer.team) continue;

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
      _vecB.copy(this.camera.position).addScaledVector(_camDir, hitDist);
      this.spawnImpactSparks(_vecB.x, _vecB.y, _vecB.z, 0x38bdf8);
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
      _vecB.copy(this.camera.position).addScaledVector(_camDir, hitDist);
      this.spawnImpactSparks(_vecB.x, _vecB.y, _vecB.z, isHead ? 0xf43f5e : 0xfbbf24);
      const finalDmg = isHead ? Math.round(spec.dmg * 1.45) : spec.dmg;
      if (this.useOnline && this.socket) {
        this.socket.emit('hitTarget', { targetId: hitEnemyId, dmg: finalDmg, isHead, weapon: w.key });
      } else {
        this.applyOfflineDamage(hitEnemyId, finalDmg, isHead, spec.name, 'YOU');
      }
    } else if (hitWallDist < spec.range) {
      _vecB.copy(this.camera.position).addScaledVector(_camDir, hitWallDist);
      this.spawnImpactSparks(_vecB.x, _vecB.y, _vecB.z, 0xfef08a);
    }

    if (w.ammo <= 0) {
      this.reloadGun();
    }
  }

  private applyOfflineDamage(
    targetId: string,
    rawDmg: number,
    isHead: boolean,
    weaponName: string,
    killerName: string
  ): void {
    const actor = this.remoteActors.get(targetId);
    const bot = this.offlineBots.find((x) => x.id === targetId);
    if (!actor || !bot || !bot.alive) return;

    let actual = rawDmg;
    if (bot.armor > 0) {
      const abs = Math.min(bot.armor, actual * 0.4);
      bot.armor -= abs;
      actual -= abs;
    }
    bot.hp -= actual;
    actor.data.hp = bot.hp;

    if (killerName === 'YOU') {
      soundEngine.playHit(isHead);
      this.callbacks.onHitPopup(`${Math.round(actual)}${isHead ? ' HEAD!' : ''}`, isHead);
    }

    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      actor.data.alive = false;
      actor.mesh.visible = false;
      if (killerName === 'YOU') {
        this.localPlayer.kills++;
        if (this.roundState?.mode === 'CS_RANKED') {
          this.roundState.csCash += 300;
        }
      }
      this.callbacks.onKillFeed({
        id: `${Date.now()}_${Math.random()}`,
        text: `${killerName} [${weaponName}] ${bot.name}`,
        isSelf: killerName === 'YOU',
      });
      this.checkOfflineVictory();
    }
  }

  private checkOfflineVictory(): void {
    if (!this.playing) return;
    if (this.currentMode === 'BR') {
      if (this.offlineBots.every((b) => !b.alive)) {
        this.finishMatch(true, 'All opponents eliminated!');
      }
      return;
    }

    if (!this.roundState || this.roundState.phase !== 'combat') return;
    const t0Alive =
      (this.localPlayer.alive ? 1 : 0) +
      this.offlineBots.filter((b) => b.team === 0 && b.alive).length;
    const t1Alive = this.offlineBots.filter((b) => b.team === 1 && b.alive).length;

    if (t0Alive > 0 && t1Alive > 0) return;

    const wonRound = t0Alive > 0;
    if (wonRound) this.roundState.teamScore++;
    else this.roundState.enemyScore++;
    this.roundState.csCash += wonRound ? 1400 : 1000;

    if (
      this.roundState.teamScore >= this.roundState.winsToTake ||
      this.roundState.enemyScore >= this.roundState.winsToTake
    ) {
      this.finishMatch(wonRound, wonRound ? 'Squad Victory!' : 'Enemy Squad Won');
    } else {
      this.roundState.phase = 'round_end';
      this.roundState.timer = 2.8;
      this.callbacks.onRoundBanner(wonRound ? 'ROUND WON' : 'ROUND LOST');
    }
  }

  private resolveCollisions(ent: { x: number; y: number; z: number; vx?: number; vz?: number }): void {
    const mh = this.activeMap.mapHalf;
    ent.x = Math.max(-mh + 1, Math.min(mh - 1, ent.x));
    ent.z = Math.max(-mh + 1, Math.min(mh - 1, ent.z));

    for (const c of this.activeMap.colliders) {
      // Allow standing on top of walkable buildings/crates
      if (ent.y >= c.yMax - 0.15) continue;
      if (ent.y + 1.8 <= c.yMin) continue;

      const hw = c.w / 2 + 0.62;
      const hd = c.d / 2 + 0.62;
      const dx = ent.x - c.x;
      const dz = ent.z - c.z;
      if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
        if (hw - Math.abs(dx) < hd - Math.abs(dz)) {
          ent.x += dx > 0 ? hw - dx : -(hw + dx);
          if (ent.vx !== undefined) ent.vx = 0;
        } else {
          ent.z += dz > 0 ? hd - dz : -(hd + dz);
          if (ent.vz !== undefined) ent.vz = 0;
        }
      }
    }

    // Collide with deployed Gloo Walls
    for (const g of this.glooMeshes.values()) {
      const gy = g.data.y || 0;
      if (ent.y >= gy + 2.6) continue;
      const dx = ent.x - g.data.x;
      const dz = ent.z - g.data.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.1 && dist > 0.001) {
        ent.x += (dx / dist) * (2.1 - dist);
        ent.z += (dz / dist) * (2.1 - dist);
      }
    }
  }

  private updateOfflineLoop(dt: number): void {
    // Round progression for CS_RANKED & LONE_WOLF
    if (this.roundState) {
      const rs = this.roundState;
      if (rs.phase === 'buy') {
        rs.timer -= dt;
        if (rs.timer <= 0) {
          rs.phase = 'combat';
          rs.timer = 45;
          this.pushRoundBanner();
        }
      } else if (rs.phase === 'round_end') {
        rs.timer -= dt;
        if (rs.timer <= 0) {
          rs.round++;
          this.clearGlooWalls();
          rs.phase = rs.mode === 'CS_RANKED' ? 'buy' : 'combat';
          rs.timer = rs.mode === 'CS_RANKED' ? 9 : 45;
          const forced =
            rs.mode === 'LONE_WOLF'
              ? LONE_WOLF_WEAPONS[(rs.round - 1) % LONE_WOLF_WEAPONS.length]
              : undefined;
          rs.forcedWeapon = forced;
          this.zone = {
            x: 0,
            z: 0,
            r: rs.mode === 'CS_RANKED' ? 68 : 42,
            nextX: 0,
            nextZ: 0,
            nextR: 10,
            phase: 1,
            timer: rs.mode === 'CS_RANKED' ? 32 : 24,
            shrinking: false,
            dmgPerSec: 12,
          };
          this.resetForRound(0, rs.mode === 'CS_RANKED' ? -38 : -22, 0);
          if (forced) this.assignForcedWeapon(forced);

          let t0i = 1;
          let t1i = 0;
          for (const b of this.offlineBots) {
            const idx = b.team === 0 ? t0i++ : t1i++;
            b.x = rs.mode === 'CS_RANKED' ? (idx - 1.5) * 8 : 0;
            b.z = rs.mode === 'CS_RANKED' ? (b.team === 0 ? -38 : 38) : 22;
            b.y = 0;
            b.hp = 100;
            b.armor = 50;
            b.alive = true;
            if (forced) b.weapon = forced;
            const actor = this.remoteActors.get(b.id);
            if (actor) {
              actor.data.alive = true;
              actor.data.hp = 100;
              actor.mesh.visible = true;
              applyWeaponVisual(actor.mesh, b.weapon);
            }
          }
          this.pushRoundBanner();
        }
        return;
      }
    }

    const inCombat = !this.roundState || this.roundState.phase === 'combat';
    if (!inCombat) return;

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
        z.nextR = Math.max(8, z.r * 0.55);
      }
    }

    if (
      this.localPlayer.alive &&
      !this.localPlayer.parachuting &&
      Math.hypot(this.localPlayer.x - z.x, this.localPlayer.z - z.z) > z.r
    ) {
      this.localPlayer.hp -= z.dmgPerSec * dt;
      if (this.localPlayer.hp <= 0) {
        this.localPlayer.hp = 0;
        this.localPlayer.alive = false;
        if (this.currentMode === 'BR') this.finishMatch(false, 'Eliminated by the Storm!');
        else this.checkOfflineVictory();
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
          this.checkOfflineVictory();
          continue;
        }
      }

      // Find nearest enemy target (player or opposing team bot)
      let targetX = this.localPlayer.x;
      let targetY = this.localPlayer.y;
      let targetZ = this.localPlayer.z;
      let targetDist = b.team !== this.localPlayer.team && this.localPlayer.alive && !this.localPlayer.parachuting
        ? Math.hypot(targetX - b.x, targetZ - b.z)
        : 999;
      let targetId: 'player' | string = 'player';

      for (const other of this.offlineBots) {
        if (!other.alive || other.id === b.id || other.team === b.team) continue;
        const d = Math.hypot(other.x - b.x, other.z - b.z);
        if (d < targetDist) {
          targetDist = d;
          targetX = other.x;
          targetY = other.y;
          targetZ = other.z;
          targetId = other.id;
        }
      }

      b.fireCd -= dt;
      b.thinkTimer -= dt;
      const detectRange = this.currentMode === 'BR' ? 46 : 68;

      if (targetDist < detectRange) {
        const dx = targetX - b.x;
        const dz = targetZ - b.z;
        b.yaw = Math.atan2(dx, dz);
        if (targetDist > 14) {
          b.x += (dx / targetDist) * 6.4 * dt;
          b.z += (dz / targetDist) * 6.4 * dt;
          b.sprinting = true;
        } else {
          b.sprinting = false;
        }
        this.resolveCollisions(b);
        b.y = groundHeightAt(b.x, b.z, b.y, this.activeMap.walkables);

        if (b.fireCd <= 0) {
          b.fireCd = 0.85 + Math.random() * 0.55;
          const len = Math.hypot(dx, dz) || 1;
          // Check cover occlusion before hitting!
          const wallDist = this.raycastCover(b.x, b.y + 1.35, b.z, dx / len, 0, dz / len, targetDist);
          this.spawnBulletTracer(b.x, b.y + 1.35, b.z, dx / len, 0, dz / len, 0xff4757);

          if (wallDist >= targetDist - 1.0 && Math.random() < 0.36) {
            if (targetId === 'player') {
              let dmg = 9;
              if (this.localPlayer.armor > 0) {
                const abs = Math.min(this.localPlayer.armor, dmg * 0.4);
                this.localPlayer.armor -= abs;
                dmg -= abs;
              }
              this.localPlayer.hp -= dmg;
              this.cameraShake = 0.18;
              if (this.localPlayer.hp <= 0) {
                this.localPlayer.hp = 0;
                this.localPlayer.alive = false;
                if (this.currentMode === 'BR') this.finishMatch(false, `Eliminated by ${b.name}`);
                else this.checkOfflineVictory();
              }
            } else {
              this.applyOfflineDamage(targetId, 11, false, WEAPONS[b.weapon].name, b.name);
            }
          }
        }
      } else {
        b.sprinting = false;
        if (b.thinkTimer <= 0) {
          b.thinkTimer = 2 + Math.random() * 2;
          const mh = this.activeMap.mapHalf;
          b.tx = Math.max(-mh + 8, Math.min(mh - 8, b.x + (Math.random() - 0.5) * 40));
          b.tz = Math.max(-mh + 8, Math.min(mh - 8, b.z + (Math.random() - 0.5) * 40));
        }
        const tdx = b.tx - b.x;
        const tdz = b.tz - b.z;
        const td = Math.hypot(tdx, tdz);
        if (td > 1) {
          b.yaw = Math.atan2(tdx, tdz);
          b.x += (tdx / td) * 6.0 * dt;
          b.z += (tdz / td) * 6.0 * dt;
          this.resolveCollisions(b);
          b.y = groundHeightAt(b.x, b.z, b.y, this.activeMap.walkables);
        }
      }

      const actor = this.remoteActors.get(b.id);
      if (actor) {
        actor.data.x = b.x;
        actor.data.y = b.y;
        actor.data.z = b.z;
        actor.data.yaw = b.yaw;
        actor.data.sprinting = b.sprinting;
      }
    }
  }

  private pushHud(): void {
    const teamAlive =
      (this.localPlayer.alive ? 1 : 0) +
      [...this.remoteActors.values()].filter(
        (a) => a.data.alive && a.data.team === this.localPlayer.team
      ).length;
    const enemyAlive = [...this.remoteActors.values()].filter(
      (a) => a.data.alive && (this.currentMode === 'BR' || a.data.team !== this.localPlayer.team)
    ).length;
    const aliveCount =
      this.currentMode === 'BR'
        ? enemyAlive + (this.localPlayer.alive ? 1 : 0)
        : teamAlive + enemyAlive;

    const outsideZone =
      Math.hypot(this.localPlayer.x - this.zone.x, this.localPlayer.z - this.zone.z) > this.zone.r;

    const w0 = this.localPlayer.weapons[0];
    const w1 = this.localPlayer.weapons[1];

    this.callbacks.onHudUpdate({
      mode: this.currentMode,
      hp: Math.ceil(this.localPlayer.hp),
      ep: Math.ceil(this.localPlayer.ep),
      armor: Math.ceil(this.localPlayer.armor),
      aliveCount,
      teamAlive,
      enemyAlive,
      kills: this.localPlayer.kills,
      glooWalls: this.localPlayer.glooWalls,
      medkits: this.localPlayer.medkits,
      activeSlot: this.localPlayer.activeSlot,
      weapons: [
        w0 ? { key: w0.key, name: WEAPONS[w0.key].name, ammo: w0.ammo, mag: WEAPONS[w0.key].mag, reloading: w0.reloading } : null,
        w1 ? { key: w1.key, name: WEAPONS[w1.key].name, ammo: w1.ammo, mag: WEAPONS[w1.key].mag, reloading: w1.reloading } : null,
      ],
      zonePhase: this.zone.phase,
      outsideZone,
      zoneDmg: this.zone.dmgPerSec,
      zoneShrinking: this.zone.shrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.timer)),
      scoped: this.scoped,
      sprinting: this.localPlayer.sprinting,
      crouching: this.localPlayer.crouching,
      parachuting: this.localPlayer.parachuting,
      altitude: Math.round(this.localPlayer.y),
      fps: Math.round(this.fpsSmoothed),
      roomCode: this.roomCode,
      cityName: getCityNameAt(this.localPlayer.x, this.localPlayer.z, this.currentMode),
      roundState: this.roundState ? { ...this.roundState } : null,
    });
  }

  private drawMinimap(): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mh = this.activeMap.mapHalf;
    const w = canvas.width;
    const s = w / (mh * 2);
    ctx.clearRect(0, 0, w, w);

    // Subtle roads/structure lines
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, (mh - 4) * s, w, 8 * s);
    ctx.fillRect((mh - 4) * s, 0, 8 * s, w);

    // Next safe zone
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc((this.zone.nextX + mh) * s, (this.zone.nextZ + mh) * s, this.zone.nextR * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active zone
    ctx.strokeStyle = '#00d2ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc((this.zone.x + mh) * s, (this.zone.z + mh) * s, this.zone.r * s, 0, Math.PI * 2);
    ctx.stroke();

    // Allies in CS mode
    if (this.currentMode !== 'BR') {
      ctx.fillStyle = '#38bdf8';
      for (const a of this.remoteActors.values()) {
        if (!a.data.alive || a.data.team !== this.localPlayer.team) continue;
        ctx.beginPath();
        ctx.arc((a.data.x + mh) * s, (a.data.z + mh) * s, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player indicator
    const px = (this.localPlayer.x + mh) * s;
    const pz = (this.localPlayer.z + mh) * s;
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
    this.fpsSmoothed = THREE.MathUtils.damp(this.fpsSmoothed, 1 / dt, 6, dt);

    // Recoil & camera shake recovery
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 14, dt);

    // Smooth FOV Transition (Scope vs Sprint vs Normal)
    const curWeapon = this.getCurWeapon().key;
    const targetFov = this.scoped
      ? curWeapon === 'AWM'
        ? 24
        : 38
      : this.localPlayer.sprinting
        ? 71
        : 65;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.playing) {
      const localData = this.localMesh.userData as CharacterUserData;

      if (this.localPlayer.alive) {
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

        let fwd =
          (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
          (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
          this.joyMove.dy;
        const right =
          (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
          (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
          this.joyMove.dx;

        // Auto-sprint forward when Run toggle is active!
        if (this.localPlayer.sprinting && Math.abs(fwd) < 0.05 && Math.abs(right) < 0.05) {
          fwd = 1;
        }
        if (this.keys['ShiftLeft'] || this.keys['ShiftRight']) {
          this.localPlayer.sprinting = true;
          this.localPlayer.crouching = false;
        }

        const frozenInBuy = this.roundState?.phase === 'buy';

        if (this.localPlayer.parachuting) {
          this.localPlayer.y -= 13.5 * dt;
          this.localPlayer.x += (Math.sin(this.localPlayer.yaw) * fwd - Math.cos(this.localPlayer.yaw) * right) * 14.5 * dt;
          this.localPlayer.z += (Math.cos(this.localPlayer.yaw) * fwd + Math.sin(this.localPlayer.yaw) * right) * 14.5 * dt;
          const floorY = groundHeightAt(this.localPlayer.x, this.localPlayer.z, this.localPlayer.y, this.activeMap.walkables);
          if (this.localPlayer.y <= floorY) {
            this.localPlayer.y = floorY;
            this.localPlayer.parachuting = false;
            this.localPlayer.grounded = true;
          }
        } else if (!frozenInBuy) {
          // Real Velocity-Based Physics (Acceleration, Friction, Gravity, Step-up on Ramps/Platforms)
          const len = Math.hypot(fwd, right);
          const maxSpd = this.scoped
            ? 5.8
            : this.localPlayer.crouching
              ? 5.6
              : this.localPlayer.sprinting
                ? 14.2
                : 9.8;

          let targetVx = 0;
          let targetVz = 0;
          if (len > 0.05) {
            const nf = fwd / Math.max(1, len);
            const nr = right / Math.max(1, len);
            targetVx = (Math.sin(this.localPlayer.yaw) * nf - Math.cos(this.localPlayer.yaw) * nr) * maxSpd;
            targetVz = (Math.cos(this.localPlayer.yaw) * nf + Math.sin(this.localPlayer.yaw) * nr) * maxSpd;
            localData.walkPhase += dt * (this.localPlayer.sprinting ? 15 : 10.5);
          } else {
            localData.walkPhase = 0;
          }

          const accelRate = this.localPlayer.grounded ? (len > 0.05 ? 18 : 14) : 4.5;
          const blend = 1 - Math.exp(-accelRate * dt);
          this.localPlayer.vx += (targetVx - this.localPlayer.vx) * blend;
          this.localPlayer.vz += (targetVz - this.localPlayer.vz) * blend;

          this.localPlayer.x += this.localPlayer.vx * dt;
          this.localPlayer.z += this.localPlayer.vz * dt;

          // Gravity & Ground Elevation (Ramps, Ghats, Fort Walls, Containers)
          this.localPlayer.vy -= 26 * dt;
          this.localPlayer.y += this.localPlayer.vy * dt;

          const floorY = groundHeightAt(
            this.localPlayer.x,
            this.localPlayer.z,
            this.localPlayer.y,
            this.activeMap.walkables
          );
          if (this.localPlayer.y <= floorY) {
            this.localPlayer.y = floorY;
            this.localPlayer.vy = 0;
            this.localPlayer.grounded = true;
          } else {
            this.localPlayer.grounded = false;
          }

          this.resolveCollisions(this.localPlayer);
        }

        // Loot Pickups (BR mode)
        for (const [id, l] of this.lootMeshes.entries()) {
          l.mesh.rotation.y += dt * 2;
          if (
            !this.localPlayer.parachuting &&
            Math.hypot(this.localPlayer.x - l.data.x, this.localPlayer.z - l.data.z) < 2.35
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
                applyWeaponVisual(this.localMesh, l.data.weaponKey);
                take = true;
              } else if (this.localPlayer.weapons[0].key === 'USP') {
                this.localPlayer.weapons[0] = {
                  key: l.data.weaponKey,
                  ammo: WEAPONS[l.data.weaponKey].mag,
                  reloading: false,
                  rTimer: 0,
                };
                applyWeaponVisual(this.localMesh, this.getCurWeapon().key);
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

        if (localData.flashTimer > 0) {
          localData.flashTimer -= dt;
          if (localData.flashTimer <= 0) localData.muzzleFlash.visible = false;
        }

        // Character Pose & Crouch/Sprint Kinematics
        this.localMesh.position.set(this.localPlayer.x, this.localPlayer.y, this.localPlayer.z);
        this.localMesh.rotation.y = this.localPlayer.yaw;
        localData.para.visible = this.localPlayer.parachuting;
        localData.shadowDisc.position.y = Math.max(0.04, 0.04 - this.localPlayer.y);

        const targetBodyY = this.localPlayer.crouching ? -0.45 : 0;
        const targetLean = this.localPlayer.sprinting ? 0.22 : this.localPlayer.crouching ? 0.14 : 0;
        localData.bodyPivot.position.y = THREE.MathUtils.damp(localData.bodyPivot.position.y, targetBodyY, 16, dt);
        localData.bodyPivot.rotation.x = THREE.MathUtils.damp(localData.bodyPivot.rotation.x, targetLean, 14, dt);

        const swingAmp = this.localPlayer.sprinting ? 0.68 : 0.45;
        const swing = Math.sin(localData.walkPhase) * swingAmp;
        localData.legL.rotation.x = swing;
        localData.legR.rotation.x = -swing;

        // Third-Person Over-the-Shoulder Camera with Recoil & Crouch Offset
        const camDist = this.scoped ? 2.3 : this.localPlayer.sprinting ? 5.9 : 5.3;
        const shoulderOffset = this.scoped ? 0.85 : 1.15;
        const crouchCamDrop = this.localPlayer.crouching ? -0.52 : 0;
        const shakeX = (Math.random() - 0.5) * this.cameraShake;
        const shakeY = (Math.random() - 0.5) * this.cameraShake;

        const effectivePitch = this.localPlayer.pitch - this.recoilPitch;
        const cx =
          this.localPlayer.x -
          Math.sin(this.localPlayer.yaw) * camDist -
          Math.cos(this.localPlayer.yaw) * shoulderOffset +
          shakeX;
        const cz =
          this.localPlayer.z -
          Math.cos(this.localPlayer.yaw) * camDist +
          Math.sin(this.localPlayer.yaw) * shoulderOffset;
        const cy = Math.max(
          0.7,
          this.localPlayer.y + 2.4 + crouchCamDrop + Math.sin(effectivePitch) * 2.5 + shakeY
        );

        _vecA.set(cx, cy, cz);
        this.camera.position.lerp(_vecA, 1 - Math.exp(-24 * dt));
        _vecB.set(
          this.localPlayer.x + Math.sin(this.localPlayer.yaw) * 14,
          this.localPlayer.y + 1.6 + crouchCamDrop - Math.sin(effectivePitch) * 10,
          this.localPlayer.z + Math.cos(this.localPlayer.yaw) * 14
        );
        this.camera.lookAt(_vecB);
      }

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
          crouching: this.localPlayer.crouching,
          sprinting: this.localPlayer.sprinting,
        });
      }

      if (!this.useOnline) {
        this.updateOfflineLoop(dt);
      }

      // Update Remote Actors
      for (const a of this.remoteActors.values()) {
        if (!a.data.alive) continue;
        _vecC.set(a.data.x, a.data.y || 0, a.data.z);
        a.mesh.position.lerp(_vecC, 1 - Math.exp(-15 * dt));
        a.mesh.rotation.y = a.data.yaw || 0;
        const rData = a.mesh.userData as CharacterUserData;
        rData.para.visible = Boolean(a.data.parachuting);
        rData.bodyPivot.rotation.x = THREE.MathUtils.damp(
          rData.bodyPivot.rotation.x,
          a.data.sprinting ? 0.22 : 0,
          12,
          dt
        );
        if (a.data.sprinting) {
          rData.walkPhase += dt * 13;
          rData.legL.rotation.x = Math.sin(rData.walkPhase) * 0.6;
          rData.legR.rotation.x = -Math.sin(rData.walkPhase) * 0.6;
        }
      }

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
      // Free Fire Lobby Character Showcase Camera
      this.lobbyAngle += dt * 0.16;
      const basePos = this.localMesh.position;
      this.localMesh.rotation.y = Math.sin(this.lobbyAngle * 0.7) * 0.45;
      this.camera.position.set(
        basePos.x + Math.sin(this.lobbyAngle * 0.4) * 2.8,
        basePos.y + 1.85,
        basePos.z + 5.2
      );
      this.camera.lookAt(basePos.x - 1.1, basePos.y + 1.25, basePos.z);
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

    // Impact Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.vy -= 18 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.life -= dt;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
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
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.toggleSprint(true);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !this.settings.autoRunToggle) {
      this.toggleSprint(false);
    }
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
    this.activeMap.dispose();
    this.bulletGeo.dispose();
    this.sparkGeo.dispose();
    this.lootGeo.dispose();
    this.glooGeo.dispose();
    this.tex.grass.dispose();
    this.tex.sandstone.dispose();
    this.tex.stoneBump.dispose();
    this.tex.asphalt.dispose();
    this.tex.concrete.dispose();
    this.tex.wood.dispose();
    this.tex.metalRib.dispose();
    this.tex.water.dispose();
    this.tex.contactShadow.dispose();
    this.tex.skyDome.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { CS_MAP_HALF, LW_MAP_HALF };
