import { create } from 'zustand';
import { HENZIA_MISSIONS } from './henziaWorld';
import { HenziaMode, henziaRefs } from './henziaRefs';

export type HenziaScreen = 'title' | 'servers' | 'playing';
export type TimeOfDay = 'afternoon' | 'sunset' | 'night';
export type HenziaCameraMode = 'chase' | 'hood' | 'orbit';
export type HenziaGraphics = 'ultra' | 'high' | 'balanced';

export interface HenziaPaintOption {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
}

export const CAR_PAINTS: HenziaPaintOption[] = [
  { id: 'rosso', name: 'Rosso Corsa', hex: '#d40d1d', metalness: 0.82, roughness: 0.15 },
  { id: 'sunset_gold', name: 'Vice Gold', hex: '#f59e0b', metalness: 0.88, roughness: 0.14 },
  { id: 'miami_cyan', name: 'Miami Cyan', hex: '#0891b2', metalness: 0.84, roughness: 0.14 },
  { id: 'obsidian', name: 'Obsidian Black', hex: '#14161c', metalness: 0.90, roughness: 0.12 },
  { id: 'pearl', name: 'Bianco Pearl', hex: '#eef0f4', metalness: 0.65, roughness: 0.16 },
  { id: 'emerald', name: 'Emerald GT', hex: '#047857', metalness: 0.86, roughness: 0.14 },
];

export interface HenziaServer {
  code: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  isPublic: boolean;
}

interface HenziaState {
  screen: HenziaScreen;
  sceneReady: boolean;

  // Player Profile
  playerId: string;
  playerName: string;
  mode: HenziaMode;
  activeRideTargetId: string | null;
  activeSeatIdx: number;
  carPaintId: string;
  timeOfDay: TimeOfDay;
  cameraMode: HenziaCameraMode;
  headlightsOn: boolean;
  graphics: HenziaGraphics;
  audioMuted: boolean;
  showControls: boolean;
  showMenu: boolean;
  worldMapOpen: boolean;

  // RPG Progression & World Telemetry
  district: string;
  districtFlashNonce: number;
  cash: number;
  rep: number;
  topSpeedKmh: number;
  odometerKm: number;
  activeMissionId: string | null;
  missionCheckpointIdx: number;
  missionStartTime: number;
  missionBanner: string | null;

  // Multiplayer (Supabase Realtime)
  roomCode: string;
  activeServer: HenziaServer;
  publicServers: HenziaServer[];
  onlineConnected: boolean;
  onlineCount: number;
  pingMs: number | null;
  remotePlayerIds: string[];

  // Actions
  setScreen: (screen: HenziaScreen) => void;
  setSceneReady: (ready: boolean) => void;
  setPlayerName: (name: string) => void;
  toggleMode: () => void;
  setMode: (mode: HenziaMode, rideTargetId?: string | null, seatIdx?: number) => void;
  setCarPaint: (id: string) => void;
  cycleTimeOfDay: () => void;
  setTimeOfDay: (tod: TimeOfDay) => void;
  syncTimeOfDayPhase: (tod: TimeOfDay) => void;
  cycleCameraMode: () => void;
  toggleHeadlights: () => void;
  cycleGraphics: () => void;
  toggleMute: () => void;
  toggleControls: () => void;
  setShowMenu: (open: boolean) => void;
  setWorldMapOpen: (open: boolean) => void;
  toggleWorldMap: () => void;
  setDistrict: (district: string) => void;
  addOdometer: (km: number, speedKmh: number) => void;
  startMission: (missionId: string) => void;
  advanceCheckpoint: () => void;
  clearMissionBanner: () => void;

  // Multiplayer Actions
  setPublicServers: (servers: HenziaServer[]) => void;
  joinRoom: (srv: HenziaServer) => void;
  setOnlineStatus: (connected: boolean, count: number) => void;
  setPingMs: (ms: number | null) => void;
  setRemotePlayerIds: (ids: string[]) => void;
}

const randomId = () => `hz_${Math.random().toString(36).slice(2, 9)}`;

const urlRoom = (() => {
  if (typeof window !== 'undefined') {
    const p = new URLSearchParams(window.location.search).get('room');
    if (p) return p.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
  }
  return 'HENZIA-01';
})();

const defaultServer: HenziaServer = {
  code: urlRoom,
  name: 'Henzia City Main — Free Roam',
  hostName: 'Studio Server',
  playerCount: 1,
  maxPlayers: 16,
  isPublic: true,
};

export const useHenziaStore = create<HenziaState>((set, get) => ({
  screen: 'title',
  sceneReady: false,

  playerId: randomId(),
  playerName: 'Driver',
  mode: 'driving',
  activeRideTargetId: null,
  activeSeatIdx: 0,
  carPaintId: 'rosso',
  timeOfDay: 'afternoon',
  cameraMode: 'chase',
  headlightsOn: false,
  graphics: 'ultra',
  audioMuted: false,
  showControls: false,
  showMenu: false,
  worldMapOpen: false,

  district: 'OCEAN DRIVE',
  districtFlashNonce: 0,
  cash: 25000,
  rep: 120,
  topSpeedKmh: 0,
  odometerKm: 0,
  activeMissionId: 'vice_sunset_run',
  missionCheckpointIdx: 0,
  missionStartTime: performance.now(),
  missionBanner: null,

  roomCode: urlRoom,
  activeServer: defaultServer,
  publicServers: [],
  onlineConnected: false,
  onlineCount: 1,
  pingMs: null,
  remotePlayerIds: [],

  setScreen: (screen) => set({ screen }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setPlayerName: (name) => set({ playerName: name.slice(0, 16) || 'Driver' }),
  toggleMode: () =>
    set((s) => ({
      mode: s.mode === 'driving' ? 'on_foot' : 'driving',
      activeRideTargetId: null,
      activeSeatIdx: 0,
    })),
  setMode: (mode, rideTargetId = null, seatIdx = 0) => {
    henziaRefs.activeRideTargetId = rideTargetId;
    henziaRefs.activeSeatIdx = seatIdx;
    set({ mode, activeRideTargetId: rideTargetId, activeSeatIdx: seatIdx });
  },
  setCarPaint: (carPaintId) => set({ carPaintId }),
  cycleTimeOfDay: () =>
    set((s) => {
      const next: TimeOfDay = s.timeOfDay === 'afternoon' ? 'sunset' : s.timeOfDay === 'sunset' ? 'night' : 'afternoon';
      henziaRefs.cycleClockSec = next === 'afternoon' ? 0 : next === 'sunset' ? 180 : 360;
      return { timeOfDay: next, headlightsOn: next === 'night' };
    }),
  setTimeOfDay: (timeOfDay) => {
    henziaRefs.cycleClockSec = timeOfDay === 'afternoon' ? 0 : timeOfDay === 'sunset' ? 180 : 360;
    set({ timeOfDay, headlightsOn: timeOfDay === 'night' });
  },
  syncTimeOfDayPhase: (timeOfDay) =>
    set((s) => (s.timeOfDay === timeOfDay ? s : { timeOfDay, headlightsOn: timeOfDay === 'night' })),
  cycleCameraMode: () =>
    set((s) => ({
      cameraMode: s.cameraMode === 'chase' ? 'hood' : s.cameraMode === 'hood' ? 'orbit' : 'chase',
    })),
  toggleHeadlights: () => set((s) => ({ headlightsOn: !s.headlightsOn })),
  cycleGraphics: () =>
    set((s) => ({
      graphics: s.graphics === 'ultra' ? 'high' : s.graphics === 'high' ? 'balanced' : 'ultra',
    })),
  toggleMute: () => set((s) => ({ audioMuted: !s.audioMuted })),
  toggleControls: () => set((s) => ({ showControls: !s.showControls })),
  setShowMenu: (showMenu) => set({ showMenu }),
  setWorldMapOpen: (worldMapOpen) => set({ worldMapOpen }),
  toggleWorldMap: () => set((s) => ({ worldMapOpen: !s.worldMapOpen })),
  setDistrict: (district) =>
    set((s) =>
      s.district === district ? s : { district, districtFlashNonce: s.districtFlashNonce + 1 }
    ),
  addOdometer: (km, speedKmh) =>
    set((s) => ({
      odometerKm: s.odometerKm + km,
      topSpeedKmh: Math.max(s.topSpeedKmh, Math.round(speedKmh)),
    })),
  startMission: (missionId) =>
    set({
      activeMissionId: missionId,
      missionCheckpointIdx: 0,
      missionStartTime: performance.now(),
      missionBanner: null,
    }),
  advanceCheckpoint: () => {
    const s = get();
    const mission = HENZIA_MISSIONS.find((m) => m.id === s.activeMissionId);
    if (!mission) return;
    const cp = mission.checkpoints[s.missionCheckpointIdx];
    const nextIdx = s.missionCheckpointIdx + 1;
    if (nextIdx >= mission.checkpoints.length) {
      const elapsedSec = ((performance.now() - s.missionStartTime) / 1000).toFixed(1);
      const nextMission = HENZIA_MISSIONS.find((m) => m.id !== mission.id) || mission;
      set({
        cash: s.cash + (cp?.reward ?? 0) + mission.reward,
        rep: s.rep + 450,
        activeMissionId: nextMission.id,
        missionCheckpointIdx: 0,
        missionStartTime: performance.now(),
        missionBanner: `${mission.title} COMPLETE (${elapsedSec}s) · +$${mission.reward.toLocaleString()}`,
      });
    } else {
      set({
        cash: s.cash + (cp?.reward ?? 1000),
        rep: s.rep + 85,
        missionCheckpointIdx: nextIdx,
        missionBanner: `${cp?.name} · +$${(cp?.reward ?? 1000).toLocaleString()}`,
      });
    }
  },
  clearMissionBanner: () => set({ missionBanner: null }),

  setPublicServers: (publicServers) => set({ publicServers }),
  joinRoom: (srv) => set({ activeServer: srv, roomCode: srv.code, screen: 'playing', showMenu: false, worldMapOpen: false }),
  setOnlineStatus: (onlineConnected, onlineCount) => set({ onlineConnected, onlineCount }),
  setPingMs: (pingMs) => set({ pingMs }),
  setRemotePlayerIds: (remotePlayerIds) => set({ remotePlayerIds }),
}));
