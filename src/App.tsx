import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot, KillFeedItem } from '../shared/gameTypes.ts';
import { soundEngine } from './game/audio.ts';
import { GameEngine } from './game/GameEngine.ts';
import { EndScreenOverlay } from './components/EndScreenOverlay.tsx';
import { GameHud } from './components/GameHud.tsx';
import { LobbyOverlay } from './components/LobbyOverlay.tsx';

type ScreenMode = 'lobby' | 'playing' | 'ended';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  armor: 0,
  aliveCount: 11,
  kills: 0,
  glooWalls: 2,
  medkits: 1,
  activeSlot: 0,
  weapons: [{ name: 'USP', ammo: 12, mag: 12, reloading: false }, null],
  zonePhase: 1,
  outsideZone: false,
  zoneDmg: 4,
  zoneShrinking: false,
  zoneTimer: 18,
  scoped: false,
  parachuting: true,
  altitude: 55,
  roomCode: 'INDIA-1',
  cityName: 'Bharat Plains',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('lobby');
  const [playerName, setPlayerName] = useState('DesiHero');
  const [roomCode, setRoomCode] = useState('INDIA-1');
  const [preferOnline, setPreferOnline] = useState(true);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverLabel, setServerLabel] = useState('Connecting to multiplayer server...');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [hitPopup, setHitPopup] = useState<{ text: string; isHead: boolean } | null>(null);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [endResult, setEndResult] = useState({ won: false, subtitle: '', kills: 0 });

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
        },
        onHitPopup: (text, isHead) => {
          setHitPopup({ text, isHead });
          window.setTimeout(() => {
            setHitPopup((prev) => (prev?.text === text ? null : prev));
          }, 550);
        },
        onKillFeed: (item) => {
          setKillFeed((prev) => [item, ...prev].slice(0, 4));
        },
        onMatchEnd: (won, subtitle, kills) => {
          setEndResult({ won, subtitle, kills });
          setScreen('ended');
        },
        onPointerLockChange: (locked) => {
          setPointerLocked(locked);
        },
        onWebGLContextLost: (lost) => {
          setContextLost(lost);
        },
      },
      isMobile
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

  const handleToggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  const handlePlay = () => {
    setKillFeed([]);
    setHitPopup(null);
    setScreen('playing');
    engineRef.current?.startMatch(playerName, roomCode, preferOnline);
  };

  const handleReplay = () => {
    setKillFeed([]);
    setHitPopup(null);
    setScreen('playing');
    engineRef.current?.requestReplay(playerName);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#09111e]">
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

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

      {screen === 'lobby' && (
        <LobbyOverlay
          playerName={playerName}
          onNameChange={setPlayerName}
          roomCode={roomCode}
          onRoomCodeChange={setRoomCode}
          serverConnected={serverConnected}
          serverLabel={serverLabel}
          preferOnline={preferOnline}
          onPreferOnlineChange={setPreferOnline}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPlay={handlePlay}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          hud={hud}
          hitPopup={hitPopup}
          killFeed={killFeed}
          isMobile={isMobile}
          pointerLocked={pointerLocked}
          muted={muted}
          minimapRef={minimapRef}
          onToggleMute={handleToggleMute}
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
          onJump={() => engineRef.current?.jump()}
          onDeployGloo={() => engineRef.current?.deployGloo()}
          onUseMedkit={() => engineRef.current?.useMedkit()}
          onReload={() => engineRef.current?.reloadGun()}
        />
      )}

      {screen === 'ended' && (
        <EndScreenOverlay
          won={endResult.won}
          subtitle={endResult.subtitle}
          kills={endResult.kills}
          onReplay={handleReplay}
          onBackToLobby={() => setScreen('lobby')}
        />
      )}
    </div>
  );
}
