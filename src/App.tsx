import { useEffect, useRef, useState } from 'react';
import type {
  CustomHudLayout,
  GameMode,
  GameSettings,
  HudSnapshot,
  KillFeedItem,
} from '../shared/gameTypes.ts';
import { soundEngine } from './game/audio.ts';
import { GameEngine } from './game/GameEngine.ts';
import {
  loadHudLayout,
  loadProfileStats,
  loadSettings,
  saveHudLayout,
  saveProfileStats,
  saveSettings,
  type PlayerProfileStats,
} from './game/settingsStore.ts';
import { CsShopModal } from './components/CsShopModal.tsx';
import { CustomHudEditor } from './components/CustomHudEditor.tsx';
import { EndScreenOverlay } from './components/EndScreenOverlay.tsx';
import { GameHud } from './components/GameHud.tsx';
import { LandscapeGuard } from './components/LandscapeGuard.tsx';
import { LobbyOverlay } from './components/LobbyOverlay.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';

type ScreenMode = 'lobby' | 'playing' | 'ended';

const INITIAL_HUD: HudSnapshot = {
  mode: 'BR',
  hp: 100,
  ep: 100,
  armor: 0,
  aliveCount: 11,
  teamAlive: 1,
  enemyAlive: 10,
  kills: 0,
  glooWalls: 2,
  medkits: 1,
  activeSlot: 0,
  weapons: [{ key: 'USP', name: 'USP', ammo: 12, mag: 12, reloading: false }, null],
  zonePhase: 1,
  outsideZone: false,
  zoneDmg: 4,
  zoneShrinking: false,
  zoneTimer: 18,
  scoped: false,
  sprinting: false,
  crouching: false,
  parachuting: true,
  altitude: 55,
  fps: 60,
  roomCode: 'INDIA-1',
  cityName: 'Bharat Plains',
  roundState: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('lobby');
  const [playerName, setPlayerName] = useState('DesiHero');
  const [roomCode, setRoomCode] = useState('INDIA-1');
  const [mode, setMode] = useState<GameMode>('BR');
  const [preferOnline, setPreferOnline] = useState(true);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverLabel, setServerLabel] = useState('Connecting to multiplayer server...');

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hudLayout, setHudLayout] = useState<CustomHudLayout>(() => loadHudLayout());
  const [profile, setProfile] = useState<PlayerProfileStats>(() => loadProfileStats());

  const [showSettings, setShowSettings] = useState(false);
  const [showCustomHud, setShowCustomHud] = useState(false);
  const [showCsShop, setShowCsShop] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [hitPopup, setHitPopup] = useState<{ text: string; isHead: boolean } | null>(null);
  const [roundBanner, setRoundBanner] = useState<string | null>(null);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [endResult, setEndResult] = useState<{
    won: boolean;
    subtitle: string;
    kills: number;
    mode: GameMode;
    rankDelta: number;
  }>({ won: false, subtitle: '', kills: 0, mode: 'BR', rankDelta: 0 });

  const isMobile =
    typeof window !== 'undefined' &&
    (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth <= 900);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(
      mount,
      {
        onServerStatus: (connected, label) => {
          setServerConnected(connected);
          setServerLabel(label);
        },
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
          if (snapshot.roundState?.mode === 'CS_RANKED' && snapshot.roundState.phase !== 'buy') {
            setShowCsShop(false);
          }
        },
        onHitPopup: (text, isHead) => {
          setHitPopup({ text, isHead });
          window.setTimeout(() => {
            setHitPopup((prev) => (prev?.text === text ? null : prev));
          }, 550);
        },
        onRoundBanner: (text) => {
          setRoundBanner(text);
          if (text && text.includes('BUY PHASE')) {
            setShowCsShop(true);
          }
        },
        onKillFeed: (item) => {
          setKillFeed((prev) => [item, ...prev].slice(0, 4));
        },
        onMatchEnd: (won, subtitle, kills, endedMode) => {
          const rankDelta = won ? 35 + kills * 4 : Math.max(-15, -20 + kills * 4);
          setProfile((prev) => {
            const next: PlayerProfileStats = {
              csRankPoints: Math.max(0, prev.csRankPoints + rankDelta),
              brWins: prev.brWins + (won && endedMode === 'BR' ? 1 : 0),
              lwWins: prev.lwWins + (won && endedMode === 'LONE_WOLF' ? 1 : 0),
              totalKills: prev.totalKills + kills,
            };
            saveProfileStats(next);
            return next;
          });
          setShowCsShop(false);
          setEndResult({ won, subtitle, kills, mode: endedMode, rankDelta });
          setScreen('ended');
        },
        onPointerLockChange: (locked) => {
          setPointerLocked(locked);
        },
        onWebGLContextLost: (lost) => {
          setContextLost(lost);
        },
      },
      isMobile,
      settings
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [isMobile]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setMinimapCanvas(screen === 'playing' ? minimapRef.current : null);
    }
  }, [screen]);

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  };

  const handleToggleMute = () => {
    const next = { ...settings, muted: !settings.muted };
    soundEngine.muted = next.muted;
    handleSettingsChange(next);
  };

  const handleModeChange = (nextMode: GameMode) => {
    setMode(nextMode);
    engineRef.current?.previewLobbyMode(nextMode);
  };

  const lockLandscapeIfPossible = () => {
    const orientation = screenRefOrientation();
    orientation?.lock?.('landscape')?.catch?.(() => {});
  };

  const handlePlay = () => {
    lockLandscapeIfPossible();
    setKillFeed([]);
    setHitPopup(null);
    setRoundBanner(null);
    setShowSettings(false);
    setShowCustomHud(false);
    setShowCsShop(mode === 'CS_RANKED');
    setScreen('playing');
    engineRef.current?.startMatch(playerName, roomCode, mode, preferOnline);
  };

  const handleReplay = () => {
    setKillFeed([]);
    setHitPopup(null);
    setRoundBanner(null);
    setShowCsShop(mode === 'CS_RANKED');
    setScreen('playing');
    engineRef.current?.requestReplay(playerName);
  };

  const handleExitMatch = () => {
    setShowCsShop(false);
    setRoundBanner(null);
    engineRef.current?.exitToLobby();
    setScreen('lobby');
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#09111e]">
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      <LandscapeGuard />

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#09111e]/95 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/15 bg-[#0b1322] p-6">
            <h2 className="font-display text-xl font-bold text-white">Graphics Context Interrupted</h2>
            <p className="mt-2 text-sm text-slate-300">
              WebGL rendering paused by the browser. Reload the page to restore the 3D arena.
            </p>
          </div>
        </div>
      )}

      {screen === 'lobby' && !showCustomHud && (
        <LobbyOverlay
          playerName={playerName}
          onNameChange={setPlayerName}
          roomCode={roomCode}
          onRoomCodeChange={setRoomCode}
          mode={mode}
          onModeChange={handleModeChange}
          serverConnected={serverConnected}
          serverLabel={serverLabel}
          preferOnline={preferOnline}
          onPreferOnlineChange={setPreferOnline}
          muted={settings.muted}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setShowSettings(true)}
          onOpenCustomHud={() => setShowCustomHud(true)}
          profile={profile}
          onPlay={handlePlay}
        />
      )}

      {screen === 'playing' && !showCustomHud && (
        <GameHud
          hud={hud}
          hudLayout={hudLayout}
          hitPopup={hitPopup}
          roundBanner={roundBanner}
          killFeed={killFeed}
          showTouchControls={isMobile || settings.forceTouchHud}
          showFps={settings.showFps}
          isMobile={isMobile}
          pointerLocked={pointerLocked}
          muted={settings.muted}
          minimapRef={minimapRef}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => {
            if (document.pointerLockElement) document.exitPointerLock();
            setShowSettings(true);
          }}
          onOpenCsShop={() => {
            if (document.pointerLockElement) document.exitPointerLock();
            setShowCsShop(true);
          }}
          onExitMatch={handleExitMatch}
          onRequestLock={() => engineRef.current?.requestPointerLock()}
          onSelectSlot={(slot) => engineRef.current?.switchSlot(slot)}
          onJoyMove={(dx, dy) => {
            if (engineRef.current) {
              engineRef.current.joyMove.dx = dx;
              engineRef.current.joyMove.dy = dy;
            }
          }}
          onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
          onFireChange={(firing) => engineRef.current?.setMobileFiring(firing)}
          onToggleScope={() => engineRef.current?.toggleScope()}
          onToggleSprint={() => engineRef.current?.toggleSprint()}
          onToggleCrouch={() => engineRef.current?.toggleCrouch()}
          onJump={() => engineRef.current?.jump()}
          onDeployGloo={() => engineRef.current?.deployGloo()}
          onUseMedkit={() => engineRef.current?.useMedkit()}
          onReload={() => engineRef.current?.reloadGun()}
        />
      )}

      {screen === 'playing' && showCsShop && hud.roundState?.mode === 'CS_RANKED' && hud.roundState.phase === 'buy' && (
        <CsShopModal
          csCash={hud.roundState.csCash}
          timer={Math.ceil(hud.roundState.timer)}
          onBuyWeapon={(key, price) => engineRef.current?.buyCsItem('weapon', key, price)}
          onBuyArmor={(price) => engineRef.current?.buyCsItem('armor', undefined, price)}
          onBuyGloo={(price) => engineRef.current?.buyCsItem('gloo', undefined, price)}
          onBuyMedkit={(price) => engineRef.current?.buyCsItem('medkit', undefined, price)}
          onClose={() => setShowCsShop(false)}
        />
      )}

      {screen === 'ended' && (
        <EndScreenOverlay
          won={endResult.won}
          subtitle={endResult.subtitle}
          kills={endResult.kills}
          mode={endResult.mode}
          rankDelta={endResult.rankDelta}
          onReplay={handleReplay}
          onBackToLobby={handleExitMatch}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onOpenCustomHud={() => {
            setShowSettings(false);
            setShowCustomHud(true);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showCustomHud && (
        <CustomHudEditor
          layout={hudLayout}
          onSave={(next) => {
            setHudLayout(next);
            saveHudLayout(next);
            setShowCustomHud(false);
          }}
          onCancel={() => setShowCustomHud(false)}
        />
      )}
    </div>
  );
}

function screenRefOrientation(): { lock?: (orientation: string) => Promise<void> } | null {
  if (typeof window !== 'undefined' && window.screen && 'orientation' in window.screen) {
    return window.screen.orientation as unknown as { lock?: (orientation: string) => Promise<void> };
  }
  return null;
}
