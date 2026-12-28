import { create } from 'zustand';
import {
  ACCESSORY_CYCLE,
  AccessoryType,
  ActiveSlot,
  AppScreen,
  BulletTracer,
  CameraMode,
  CoinItem,
  DroppedGun,
  FireSpot,
  GameId,
  GraphicsQuality,
  Operative,
  Role,
  RoundPhase,
  RoundStatRow,
  ServerConfig,
  ThrownKnife,
} from './types';
import {
  BOT_NAMES,
  COIN_SPAWNS,
  FIRE_SPAWN_POINTS,
  SPAWN_POINTS,
  SUIT_ACCENTS,
  WAYPOINTS,
  findNearestWaypoint,
  findNextWaypointBFS,
} from './mapData';
import { soundEngine } from './sound';
import { henziaAudio } from './henziaAudio';

export interface LobbyMember {
  id: string;
  name: string;
  accent: string;
  joinedAt: number;
  joinSeq: number;
}

export interface SyncedRoundPayload {
  roles: Record<string, Role>;
  spawns: Record<string, [number, number, number]>;
  slots: Record<string, number>;
  roundDuration: number;
  bots: Operative[];
}

interface GameStore {
  // Navigation & Server Browser
  screen: AppScreen;
  selectedGame: GameId;
  publicServers: ServerConfig[];
  activeServer: ServerConfig;
  sceneReady: boolean;

  // Player Profile & Settings (100% real working settings!)
  playerId: string;
  playerJoinedAt: number;
  playerJoinSeq: number;
  playerName: string;
  playerAccent: string;
  playerAccessory: AccessoryType;
  masterVolume: number;      // 0..10
  mouseSensitivity: number;  // 1..10
  fov: number;               // 60 | 66 | 75 | 85
  cameraMode: CameraMode;
  graphicsQuality: GraphicsQuality;
  escapeMenuOpen: boolean;
  pointerLocked: boolean;
  freeCursor: boolean;
  wantsFullscreen: boolean;
  playerCrouching: boolean;

  // Round & Gameplay State
  phase: RoundPhase;
  phaseTimer: number;             // countdown for disco (10s), blackout (1.5s), round_over (3s)
  roundDuration: number;
  roundTimeLeft: number;
  roundStartedAt: number;
  weaponsUnlockIn: number;        // 5s countdown after round start
  itemsUnlocked: boolean;
  playerRole: Role;
  playerAlive: boolean;
  playerSurvivedSec: number;
  playerPos: [number, number, number];
  playerYaw: number;
  playerPitch: number;
  weaponEquipped: boolean;        // Roblox hotbar Slot [1] toggle (starts false!)
  activeSlot: ActiveSlot;         // 'none' | 'weapon' (1) | 'extinguisher' (2)
  hasExtinguisher: boolean;       // Pickable ONLY during active fire emergency!
  isSprayingExtinguisher: boolean;
  spectateTargetId: string | null;

  // Interactive Office Fire Emergency (10 dense fires over 5s, 5s extinguish each, 10s burn death!)
  fireAlarmActive: boolean;
  fireElapsed: number;
  fires: FireSpot[];
  fireBurnLevel: number;          // 0..1 (10s standing in fire -> orange vignette -> death!)

  coinsCollected: number;
  totalScore: number;
  roundWinner: 'innocents' | 'murderer' | null;
  roundReason: string;
  roundStats: RoundStatRow[];
  attackCooldownUntil: number;
  throwCooldownUntil: number;
  damageFlash: number;
  respawnNonce: number;

  // Realtime Multiplayer State
  onlineConnected: boolean;
  onlineCount: number;
  pingMs: number | null;
  lobbyMembers: LobbyMember[];
  hostId: string;
  hostLocked: boolean;
  hostConfirmedAt: number;
  slotMap: Record<string, number>; // Host-authoritative join-order slot per playerId (0..11) -> 100% identical skins everywhere!

  operatives: Operative[];
  coins: CoinItem[];
  droppedGun: DroppedGun;
  thrownKnives: ThrownKnife[];
  tracers: BulletTracer[];

  // Actions
  setScreen: (screen: AppScreen) => void;
  setSelectedGame: (game: GameId) => void;
  setSceneReady: (ready: boolean) => void;
  setPublicServers: (servers: ServerConfig[]) => void;
  setPlayerName: (name: string) => void;
  setMasterVolume: (step: number) => void;
  setMouseSensitivity: (step: number) => void;
  setFov: (fov: number) => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => void;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  toggleGraphicsQuality: () => void;
  setEscapeMenuOpen: (open: boolean) => void;
  setPointerLocked: (locked: boolean) => void;
  setFreeCursor: (free: boolean) => void;
  setWantsFullscreen: (wants: boolean) => void;
  setPlayerCrouching: (crouching: boolean) => void;
  toggleCrouch: () => void;
  setOnlineStatus: (connected: boolean, count: number) => void;
  setPingMs: (ms: number | null) => void;
  setPlayerJoinSeq: (seq: number) => void;
  setLobbyMembers: (members: LobbyMember[]) => void;
  applyAuthoritativeHost: (hostId: string, incomingTenureMs?: number) => boolean;
  applyAuthoritativeSlots: (slots: Record<string, number>) => void;

  joinServer: (cfg: ServerConfig, isCreator?: boolean) => void;
  leaveServer: () => void;
  respawnLocalPlayer: () => void;
  toggleInventorySlot1: () => void;
  toggleInventorySlot2: () => void;
  setSprayingExtinguisher: (spraying: boolean) => void;
  triggerFireAlarm: (remote?: boolean) => void;
  pickupExtinguisher: () => void;
  damageFire: (fireId: string, amount: number) => { health: number; extinguished: boolean } | null;
  syncFireState: (fireId: string, health: number, extinguished: boolean) => void;
  clearFireEmergency: () => void;
  cycleSpectateTarget: (dir: 1 | -1) => void;
  setPlayerTransform: (pos: [number, number, number], yaw: number, pitch: number) => void;

  // Synced MM2 Phase Transitions
  startDiscoLobby: (syncedBots?: Operative[]) => void;
  triggerBlackout: () => void;
  buildRoundPayload: () => SyncedRoundPayload;
  applySyncedRoundStart: (payload: SyncedRoundPayload) => void;
  applySyncedRoundOver: (winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) => void;

  tickGameLoop: (dt: number, callbacks?: {
    onHostStartBlackout?: () => void;
    onHostStartRound?: (payload: SyncedRoundPayload) => void;
    onHostStartDisco?: () => void;
    onRoundOver?: (winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) => void;
    onThrownKnifeKill?: (targetId: string, killerName: string) => void;
  }) => void;
  collectCoin: (coinId: string, remote?: boolean) => void;
  pickupDroppedGun: (pickerId?: string, pickerName?: string) => void;
  eliminateTarget: (
    targetId: string,
    killerName: string,
    method: 'knife' | 'gun' | 'thrown_knife',
    callbacks?: {
      onSelfEliminated?: (playerId: string, killerName: string) => void;
      onRoundOver?: (winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) => void;
    }
  ) => void;
  eliminateLocalPlayer: (
    killerName: string,
    onRoundOver?: (winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) => void
  ) => void;
  addTracer: (from: [number, number, number], to: [number, number, number]) => void;
  spawnThrownKnife: (pos: [number, number, number], dir: [number, number, number], ownerId?: string) => void;
  setAttackCooldown: (ms: number) => void;
  setThrowCooldown: (ms: number) => void;
  upsertRemoteOperative: (op: Partial<Operative> & { id: string }) => void;
  removeRemoteOperative: (id: string) => void;
  updateBots: (
    dt: number,
    callbacks?: {
      hasLineOfSight?: (ax: number, az: number, bx: number, bz: number) => boolean;
      isStepBlocked?: (ax: number, az: number, dirX: number, dirZ: number, checkDist?: number) => boolean;
      onBotShot?: (from: [number, number, number], to: [number, number, number]) => void;
      onBotElimination?: (targetId: string, killerName: string, method: 'knife' | 'gun') => void;
      onBotGunPickup?: (pickerId: string, pickerName: string) => void;
      onRoundOver?: (winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) => void;
    }
  ) => void;
}

const randomId = () => `op_${Math.random().toString(36).slice(2, 9)}`;
const initialId = randomId();
const initialJoinedAt = Date.now();
const initialAccent = SUIT_ACCENTS[Math.floor(Math.random() * SUIT_ACCENTS.length)];

const urlInviteCode = (() => {
  if (typeof window !== 'undefined') {
    const p = new URLSearchParams(window.location.search).get('room');
    if (p) return p.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
  }
  return null;
})();

const urlGameId: GameId = (() => {
  if (typeof window !== 'undefined') {
    const g = new URLSearchParams(window.location.search).get('game');
    if (g === 'henzia') return 'henzia';
  }
  return 'murder_mystery';
})();

const defaultServer: ServerConfig = {
  code: urlInviteCode || (urlGameId === 'henzia' ? 'HENZIA-01' : 'FLOOR24'),
  name: urlInviteCode
    ? `Server ${urlInviteCode}`
    : urlGameId === 'henzia'
    ? 'Henzia City Main'
    : 'Floor 24 Main',
  gameId: urlGameId,
  isPublic: true,
  maxPlayers: 8,
  fillWithBots: true,
  roundDuration: 180,
  hostName: 'Agent Max',
  playerCount: 1,
};

function computeStats(state: GameStore): RoundStatRow[] {
  const elapsed = Math.max(0, Math.round((performance.now() - state.roundStartedAt) / 1000));
  const rows: RoundStatRow[] = [
    {
      id: state.playerId,
      name: state.playerName,
      role: state.playerRole,
      alive: state.playerAlive,
      survivedSec: state.playerAlive ? elapsed : state.playerSurvivedSec,
    },
    ...state.operatives.map((o) => ({
      id: o.id,
      name: o.name,
      role: o.role,
      alive: o.alive,
      survivedSec: o.alive ? elapsed : o.survivedSec ?? elapsed,
    })),
  ];
  return rows.sort((a, b) => Number(b.alive) - Number(a.alive) || b.survivedSec - a.survivedSec);
}

export const useGameStore = create<GameStore>((set, get) => ({
  screen: urlInviteCode ? 'servers' : 'home',
  selectedGame: urlGameId,
  publicServers: [],
  activeServer: defaultServer,
  sceneReady: false,

  playerId: initialId,
  playerJoinedAt: initialJoinedAt,
  playerJoinSeq: 0,
  playerName: 'Agent Max',
  playerAccent: initialAccent,
  playerAccessory: ACCESSORY_CYCLE[0],
  masterVolume: 7,
  mouseSensitivity: 5,
  fov: 66,
  cameraMode: 'fps',
  graphicsQuality: 'ultra',
  escapeMenuOpen: false,
  pointerLocked: false,
  freeCursor: false,
  wantsFullscreen: true,
  playerCrouching: false,

  phase: 'waiting_host',
  phaseTimer: 0,
  roundDuration: 180,
  roundTimeLeft: 180,
  roundStartedAt: performance.now(),
  weaponsUnlockIn: 5,
  itemsUnlocked: false,
  playerRole: 'innocent',
  playerAlive: true,
  playerSurvivedSec: 0,
  playerPos: [0.2, 0.0, 3.5],
  playerYaw: Math.PI,
  playerPitch: 0,
  weaponEquipped: false,
  activeSlot: 'none',
  hasExtinguisher: false,
  isSprayingExtinguisher: false,
  spectateTargetId: null,
  fireAlarmActive: false,
  fireElapsed: 0,
  fires: [],
  fireBurnLevel: 0,
  coinsCollected: 0,
  totalScore: 0,
  roundWinner: null,
  roundReason: '',
  roundStats: [],
  attackCooldownUntil: 0,
  throwCooldownUntil: 0,
  damageFlash: 0,
  respawnNonce: 0,

  onlineConnected: false,
  onlineCount: 1,
  pingMs: null,
  lobbyMembers: [{ id: initialId, name: 'Agent Max', accent: initialAccent, joinedAt: initialJoinedAt, joinSeq: 1 }],
  hostId: initialId,
  hostLocked: false,
  hostConfirmedAt: 0,
  slotMap: { [initialId]: 0 },

  operatives: [],
  coins: COIN_SPAWNS.map((pos, idx) => ({ id: `coin_${idx}`, position: pos, collected: false })),
  droppedGun: { position: [0, 0.3, 0], active: false },
  thrownKnives: [],
  tracers: [],

  setScreen: (screen) => set({ screen }),
  setSelectedGame: (selectedGame) => set({ selectedGame }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setPublicServers: (publicServers) => set({ publicServers }),
  setPlayerName: (name) => set({ playerName: name.slice(0, 18) || 'Operative' }),
  setMasterVolume: (step) => {
    const clamped = Math.max(0, Math.min(10, Math.round(step)));
    soundEngine.setVolume(clamped / 10);
    henziaAudio.setVolume(clamped / 10);
    set({ masterVolume: clamped });
  },
  setMouseSensitivity: (step) => set({ mouseSensitivity: Math.max(1, Math.min(10, Math.round(step))) }),
  setFov: (fov) => set({ fov }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  toggleCameraMode: () => set((s) => ({ cameraMode: s.cameraMode === 'fps' ? 'tps' : 'fps' })),
  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
  toggleGraphicsQuality: () => set((s) => ({ graphicsQuality: s.graphicsQuality === 'ultra' ? 'balanced' : 'ultra' })),
  setEscapeMenuOpen: (escapeMenuOpen) => set({ escapeMenuOpen }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setFreeCursor: (freeCursor) => set({ freeCursor }),
  setWantsFullscreen: (wantsFullscreen) => set({ wantsFullscreen }),
  setPlayerCrouching: (playerCrouching) => set({ playerCrouching }),
  toggleCrouch: () => set((s) => ({ playerCrouching: !s.playerCrouching })),
  setOnlineStatus: (onlineConnected, onlineCount) => set({ onlineConnected, onlineCount }),
  setPingMs: (pingMs) => set({ pingMs }),
  setPlayerJoinSeq: (playerJoinSeq) => set({ playerJoinSeq }),
  setLobbyMembers: (members) => {
    const sorted = [...members].sort(
      (a, b) => a.joinSeq - b.joinSeq || a.joinedAt - b.joinedAt || a.id.localeCompare(b.id)
    );
    const state = get();
    const activeIds = new Set(sorted.map((m) => m.id));

    // STICKY FIRST-JOINER HOST RULE (clock-skew-proof!):
    // - Once a Host is confirmed in this room (`hostLocked`), NEVER transfer Host when a new player joins!
    // - Host ONLY transfers if the current Host has actually LEFT the room (`!activeIds.has(state.hostId)`),
    //   passing cleanly to the next earliest remaining player (`sorted[0]`, lowest `joinSeq`).
    let hostId: string;
    let hostLocked = state.hostLocked;
    let hostConfirmedAt = state.hostConfirmedAt;
    if (sorted.length === 0) {
      hostId = state.playerId;
      hostLocked = false;
      hostConfirmedAt = 0;
    } else if (state.hostLocked && activeIds.has(state.hostId)) {
      hostId = state.hostId;
    } else {
      hostId = sorted[0].id;
      hostLocked = true;
      hostConfirmedAt = performance.now();
    }

    const isHost = hostId === state.playerId;

    // Build / preserve stable join-order slot assignments (Host is single source of truth!)
    const nextSlots: Record<string, number> = { ...state.slotMap };
    // Clean up departed players from slotMap so rejoining or new players take free slots cleanly
    for (const k of Object.keys(nextSlots)) {
      if (!activeIds.has(k)) delete nextSlots[k];
    }

    if (isHost || Object.keys(nextSlots).length === 0) {
      const used = new Set(Object.values(nextSlots));
      for (const m of sorted) {
        if (nextSlots[m.id] === undefined) {
          let slot = 0;
          while (used.has(slot)) slot++;
          nextSlots[m.id] = slot;
          used.add(slot);
        }
      }
    }

    const mySlot = nextSlots[state.playerId] ?? Math.max(0, sorted.findIndex((m) => m.id === state.playerId));
    const myAcc = ACCESSORY_CYCLE[mySlot % ACCESSORY_CYCLE.length];

    const updatedOps = state.operatives.map((o) => {
      if (o.isBot) return o;
      const slot = nextSlots[o.id];
      if (slot === undefined) return o;
      return { ...o, accessory: ACCESSORY_CYCLE[slot % ACCESSORY_CYCLE.length] };
    });

    set({
      lobbyMembers: sorted,
      hostId,
      hostLocked,
      hostConfirmedAt,
      slotMap: nextSlots,
      onlineCount: Math.max(1, sorted.length),
      playerAccessory: myAcc,
      operatives: updatedOps,
    });
  },

  applyAuthoritativeHost: (incomingHostId, incomingTenureMs = 0) => {
    const state = get();
    if (!incomingHostId || incomingHostId === state.hostId) return false;
    const inRoom = state.lobbyMembers.some((m) => m.id === incomingHostId);
    if (!state.hostLocked) {
      set({ hostId: incomingHostId, hostLocked: true, hostConfirmedAt: performance.now() });
      return true;
    }
    if (!inRoom) return false;
    // If we currently believe WE are Host, ONLY yield if the other peer has genuinely been Host longer (duration is clock-skew-proof!)
    // or if both joined simultaneously (<500ms apart) and they win deterministic tiebreak.
    if (state.hostId === state.playerId) {
      const myTenureMs = state.hostConfirmedAt > 0 ? performance.now() - state.hostConfirmedAt : 0;
      const incomingClearlyOlder = incomingTenureMs > myTenureMs + 500;
      const simultaneous = Math.abs(incomingTenureMs - myTenureMs) <= 500;
      const existing = state.lobbyMembers.find((m) => m.id === incomingHostId);
      const me = state.lobbyMembers.find((m) => m.id === state.playerId);
      const tieWin =
        simultaneous &&
        existing &&
        me &&
        (existing.joinSeq < me.joinSeq || (existing.joinSeq === me.joinSeq && existing.id.localeCompare(me.id) < 0));
      if (!incomingClearlyOlder && !tieWin) return false;
    }
    set({ hostId: incomingHostId, hostLocked: true, hostConfirmedAt: performance.now() });
    return true;
  },

  applyAuthoritativeSlots: (slots) => {
    const state = get();
    const mySlot = slots[state.playerId];
    const myAcc =
      mySlot !== undefined ? ACCESSORY_CYCLE[mySlot % ACCESSORY_CYCLE.length] : state.playerAccessory;

    const updatedOps = state.operatives.map((o) => {
      if (o.isBot) return o;
      const sIdx = slots[o.id];
      if (sIdx === undefined) return o;
      return { ...o, accessory: ACCESSORY_CYCLE[sIdx % ACCESSORY_CYCLE.length] };
    });

    set({
      slotMap: { ...slots },
      playerAccessory: myAcc,
      operatives: updatedOps,
    });
  },

  joinServer: (cfg, _isCreator = false) => {
    soundEngine.stopAllLoops();
    const resolvedGame: GameId = cfg.gameId ?? get().selectedGame ?? 'murder_mystery';
    const normalizedCfg: ServerConfig = { ...cfg, gameId: resolvedGame };
    const joinedNow = Date.now();
    const pid = get().playerId;
    set({
      screen: 'in_server',
      selectedGame: resolvedGame,
      activeServer: normalizedCfg,
      cameraMode: resolvedGame === 'henzia' ? 'tps' : 'fps',
      playerJoinedAt: joinedNow,
      playerJoinSeq: 0,
      hostId: pid,
      hostLocked: false,
      hostConfirmedAt: 0,
      lobbyMembers: [{ id: pid, name: get().playerName, accent: get().playerAccent, joinedAt: joinedNow, joinSeq: 1 }],
      slotMap: { [pid]: 0 },
      playerAccessory: ACCESSORY_CYCLE[0],
      roundDuration: cfg.roundDuration,
      roundTimeLeft: cfg.roundDuration,
      sceneReady: false,
      phase: 'waiting_host',
      phaseTimer: 0,
      itemsUnlocked: false,
      weaponEquipped: false,
      activeSlot: 'none',
      hasExtinguisher: false,
      isSprayingExtinguisher: false,
      spectateTargetId: null,
      fireAlarmActive: false,
      fireElapsed: 0,
      fires: [],
      fireBurnLevel: 0,
      playerAlive: true,
      playerRole: 'innocent',
      playerPos: [0.2, 0.0, 3.5],
      escapeMenuOpen: false,
      freeCursor: false,
      wantsFullscreen: true,
      playerCrouching: false,
      operatives: [],
      droppedGun: { position: [0, 0.3, 0], active: false },
      thrownKnives: [],
      tracers: [],
      respawnNonce: get().respawnNonce + 1,
    });
  },

  leaveServer: () => {
    soundEngine.stopAllLoops();
    if (typeof document !== 'undefined') {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch?.(() => {});
      }
    }
    set({
      screen: 'servers',
      sceneReady: false,
      escapeMenuOpen: false,
      pointerLocked: false,
      freeCursor: false,
      wantsFullscreen: false,
      playerCrouching: false,
      hostLocked: false,
      hostConfirmedAt: 0,
      playerJoinSeq: 0,
      lobbyMembers: [],
      phase: 'waiting_host',
      operatives: [],
      weaponEquipped: false,
      activeSlot: 'none',
      hasExtinguisher: false,
      isSprayingExtinguisher: false,
      spectateTargetId: null,
      fireAlarmActive: false,
      fireElapsed: 0,
      fires: [],
      fireBurnLevel: 0,
      itemsUnlocked: false,
    });
  },

  respawnLocalPlayer: () => {
    const sp = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
    set((s) => ({
      playerPos: [sp[0], 0.0, sp[2]],
      playerCrouching: false,
      respawnNonce: s.respawnNonce + 1,
      escapeMenuOpen: false,
      freeCursor: false,
    }));
  },

  toggleInventorySlot1: () =>
    set((s) => {
      if (!s.playerAlive || !s.itemsUnlocked || s.playerRole === 'innocent' || s.phase !== 'playing') {
        return s;
      }
      const nextWeapon = s.activeSlot !== 'weapon';
      if (s.isSprayingExtinguisher) soundEngine.setExtinguisherSpraying(false);
      return {
        weaponEquipped: nextWeapon,
        activeSlot: nextWeapon ? 'weapon' : 'none',
        isSprayingExtinguisher: false,
      };
    }),

  toggleInventorySlot2: () =>
    set((s) => {
      if (!s.playerAlive || !s.hasExtinguisher || !s.fireAlarmActive) return s;
      const nextExt = s.activeSlot !== 'extinguisher';
      if (!nextExt) soundEngine.setExtinguisherSpraying(false);
      return {
        weaponEquipped: false,
        activeSlot: nextExt ? 'extinguisher' : 'none',
        isSprayingExtinguisher: false,
      };
    }),

  setSprayingExtinguisher: (spraying) => {
    const s = get();
    const canSpray = Boolean(spraying && s.playerAlive && s.fireAlarmActive && s.activeSlot === 'extinguisher');
    soundEngine.setExtinguisherSpraying(canSpray);
    if (s.isSprayingExtinguisher !== canSpray) {
      set({ isSprayingExtinguisher: canSpray });
    }
  },

  triggerFireAlarm: (_remote = false) => {
    const s = get();
    if (s.fireAlarmActive) return;
    const fires: FireSpot[] = FIRE_SPAWN_POINTS.map((pos, idx) => ({
      id: `fire_${idx}`,
      position: pos,
      spawnDelay: idx * 0.5, // 10 fires spawn gradually over 5.0 seconds (0.0s .. 4.5s)!
      ignited: idx === 0,
      health: 5.0,
      maxHealth: 5.0,
      extinguished: false,
    }));
    soundEngine.startFireEmergency();
    set({
      fireAlarmActive: true,
      fireElapsed: 0,
      fires,
      fireBurnLevel: 0,
    });
  },

  pickupExtinguisher: () => {
    const s = get();
    if (!s.fireAlarmActive || !s.playerAlive) return;
    soundEngine.playAlarmPullClick();
    set({
      hasExtinguisher: true,
      activeSlot: 'extinguisher',
      weaponEquipped: false,
      isSprayingExtinguisher: false,
    });
  },

  damageFire: (fireId, amount) => {
    const s = get();
    if (!s.fireAlarmActive) return null;
    const target = s.fires.find((f) => f.id === fireId && f.ignited && !f.extinguished);
    if (!target) return null;
    const nextHealth = Math.max(0, target.health - amount);
    const nowOut = nextHealth <= 0.01;
    const nextFires = s.fires.map((f) =>
      f.id === fireId ? { ...f, health: nowOut ? 0 : nextHealth, extinguished: nowOut } : f
    );
    if (nowOut) {
      soundEngine.playFireExtinguishedChime();
    }
    const allOut = nextFires.every((f) => f.extinguished);
    if (allOut) {
      soundEngine.stopFireEmergency();
      set({
        fireAlarmActive: false,
        fireElapsed: 0,
        fires: [],
        fireBurnLevel: 0,
        hasExtinguisher: false,
        isSprayingExtinguisher: false,
        activeSlot: s.activeSlot === 'extinguisher' ? 'none' : s.activeSlot,
      });
    } else {
      set({ fires: nextFires });
    }
    return { health: nowOut ? 0 : nextHealth, extinguished: nowOut };
  },

  syncFireState: (fireId, health, extinguished) => {
    const s = get();
    if (!s.fireAlarmActive) return;
    const nextFires = s.fires.map((f) =>
      f.id === fireId ? { ...f, health: Math.min(f.health, health), extinguished: f.extinguished || extinguished } : f
    );
    if (nextFires.every((f) => f.extinguished)) {
      soundEngine.stopFireEmergency();
      set({
        fireAlarmActive: false,
        fireElapsed: 0,
        fires: [],
        fireBurnLevel: 0,
        hasExtinguisher: false,
        isSprayingExtinguisher: false,
        activeSlot: s.activeSlot === 'extinguisher' ? 'none' : s.activeSlot,
      });
    } else {
      set({ fires: nextFires });
    }
  },

  clearFireEmergency: () => {
    soundEngine.stopFireEmergency();
    set((s) => ({
      fireAlarmActive: false,
      fireElapsed: 0,
      fires: [],
      fireBurnLevel: 0,
      hasExtinguisher: false,
      isSprayingExtinguisher: false,
      activeSlot: s.activeSlot === 'extinguisher' ? 'none' : s.activeSlot,
    }));
  },

  cycleSpectateTarget: (dir) => {
    const s = get();
    const aliveOps = s.operatives.filter((o) => o.alive);
    if (aliveOps.length === 0) {
      set({ spectateTargetId: null });
      return;
    }
    const curIdx = aliveOps.findIndex((o) => o.id === s.spectateTargetId);
    const nextIdx = curIdx === -1 ? 0 : (curIdx + dir + aliveOps.length) % aliveOps.length;
    set({ spectateTargetId: aliveOps[nextIdx].id });
  },

  setPlayerTransform: (playerPos, playerYaw, playerPitch) => set({ playerPos, playerYaw, playerPitch }),

  addTracer: (from, to) =>
    set((s) => ({
      tracers: [...s.tracers.slice(-6), { id: randomId(), from, to, createdAt: performance.now() }],
    })),

  spawnThrownKnife: (pos, dir, ownerId) =>
    set((s) => ({
      thrownKnives: [
        ...s.thrownKnives.slice(-4),
        {
          id: randomId(),
          ownerId: ownerId || s.playerId,
          position: pos,
          velocity: [dir[0] * 17, dir[1] * 17, dir[2] * 17],
          createdAt: performance.now(),
        },
      ],
    })),

  setAttackCooldown: (ms) => set({ attackCooldownUntil: performance.now() + ms }),
  setThrowCooldown: (ms) => set({ throwCooldownUntil: performance.now() + ms }),

  startDiscoLobby: (syncedBots) => {
    soundEngine.stopFireEmergency();
    soundEngine.startDiscoMusic();
    set((s) => {
      const isHost = !s.onlineConnected || s.hostId === s.playerId;
      const humanOps = s.operatives
        .filter((o) => !o.isBot)
        .map((o) => ({
          ...o,
          alive: true,
          role: 'innocent' as Role,
          weaponEquipped: false,
          holdingExtinguisher: false,
          sprayingExtinguisher: false,
        }));

      let botOps: Operative[] = [];

      if (syncedBots) {
        // Guest receives the EXACT authoritative bot list (names, skins, ties, positions) from Host!
        botOps = syncedBots.map((b) => ({
          ...b,
          alive: true,
          role: 'innocent' as Role,
          weaponEquipped: false,
          holdingExtinguisher: false,
          sprayingExtinguisher: false,
        }));
      } else if (isHost && s.activeServer.fillWithBots) {
        const existingBots = s.operatives.filter((o) => o.isBot);
        const totalHumans = Math.max(1, s.lobbyMembers.length);
        const botsCount = Math.max(0, Math.min(s.activeServer.maxPlayers, 6) - totalHumans);

        // Find free accessory slots NOT occupied by human players so everyone in the room has a distinct skin!
        const usedHumanSlots = new Set(Object.values(s.slotMap));
        const freeSlots: number[] = [];
        for (let slot = 0; slot < 12; slot++) {
          if (!usedHumanSlots.has(slot)) freeSlots.push(slot);
        }

        const shuffled = [...SPAWN_POINTS].sort(() => Math.random() - 0.5);
        botOps = Array.from({ length: botsCount }).map((_, i) => {
          const prev = existingBots.find((b) => b.id === `bot_${i}`);
          const sp = prev ? prev.position : shuffled[(i + 1) % shuffled.length];
          const botSlot = freeSlots[i] ?? totalHumans + i;
          return {
            id: `bot_${i}`,
            name: BOT_NAMES[i % BOT_NAMES.length],
            role: 'innocent' as Role,
            isBot: true,
            alive: true,
            position: [sp[0], 0, sp[2]] as [number, number, number],
            yaw: prev ? prev.yaw : Math.random() * Math.PI * 2,
            speed: 0,
            weaponEquipped: false,
            holdingExtinguisher: false,
            sprayingExtinguisher: false,
            accessory: ACCESSORY_CYCLE[botSlot % ACCESSORY_CYCLE.length],
            suitAccent: SUIT_ACCENTS[(i + 1) % SUIT_ACCENTS.length],
            targetWaypoint: prev?.targetWaypoint ?? i % WAYPOINTS.length,
            attackCooldown: 10,
            swingAnim: 0,
            survivedSec: 0,
          };
        });
      }

      return {
        phase: 'disco_lobby',
        phaseTimer: 10.0,
        playerAlive: true,
        playerRole: 'innocent',
        itemsUnlocked: false,
        weaponEquipped: false,
        activeSlot: 'none',
        hasExtinguisher: false,
        isSprayingExtinguisher: false,
        spectateTargetId: null,
        fireAlarmActive: false,
        fireElapsed: 0,
        fires: [],
        fireBurnLevel: 0,
        weaponsUnlockIn: 5,
        droppedGun: { position: [0, 0.3, 0], active: false },
        thrownKnives: [],
        tracers: [],
        roundWinner: null,
        roundReason: '',
        operatives: [...humanOps, ...botOps],
      };
    });
  },

  triggerBlackout: () => {
    soundEngine.stopAllLoops();
    soundEngine.playPowerDown();
    set({
      phase: 'blackout',
      phaseTimer: 1.5,
      itemsUnlocked: false,
      weaponEquipped: false,
      activeSlot: 'none',
      hasExtinguisher: false,
      isSprayingExtinguisher: false,
      fireAlarmActive: false,
      fires: [],
      fireBurnLevel: 0,
    });
  },

  buildRoundPayload: () => {
    const state = get();
    const humans =
      state.lobbyMembers.length > 0
        ? state.lobbyMembers
        : [{ id: state.playerId, name: state.playerName, accent: state.playerAccent, joinedAt: state.playerJoinedAt }];

    const humanIds = humans.map((h) => h.id);
    const totalHumans = humanIds.length;
    const fillBots = state.activeServer.fillWithBots;
    const targetSize = Math.min(state.activeServer.maxPlayers, 6);
    const botsCount = fillBots ? Math.max(0, targetSize - totalHumans) : totalHumans < 2 ? 3 : 0;

    const roles: Record<string, Role> = {};
    const spawns: Record<string, [number, number, number]> = {};
    const shuffledSpawns = [...SPAWN_POINTS].sort(() => Math.random() - 0.5);

    const botIds: string[] = [];
    for (let i = 0; i < botsCount; i++) botIds.push(`bot_${i}`);
    const allIds = [...humanIds, ...botIds];

    // Fairly distribute 1 Murderer + 1 Sheriff across ALL players AND bots (unbiased Fisher-Yates shuffle!)
    const allPool = [...allIds];
    for (let i = allPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allPool[i], allPool[j]] = [allPool[j], allPool[i]];
    }
    const murdererId = allPool[0];
    const sheriffId = allPool.length > 1 ? allPool[1] : allPool[0];

    allIds.forEach((id, idx) => {
      roles[id] = id === murdererId ? 'murderer' : id === sheriffId ? 'sheriff' : 'innocent';
      spawns[id] = shuffledSpawns[idx % shuffledSpawns.length];
    });

    // Assign deterministic non-overlapping accessory slots to bots based on Host's authoritative slotMap!
    const usedHumanSlots = new Set(Object.values(state.slotMap));
    const freeSlots: number[] = [];
    for (let slot = 0; slot < 12; slot++) {
      if (!usedHumanSlots.has(slot)) freeSlots.push(slot);
    }

    const bots: Operative[] = botIds.map((bid, i) => {
      const sp = spawns[bid];
      let bestWp = 0;
      let bestDist = Infinity;
      WAYPOINTS.forEach((wp, idx) => {
        const d = Math.hypot(wp.pos[0] - sp[0], wp.pos[2] - sp[2]);
        if (d < bestDist) {
          bestDist = d;
          bestWp = idx;
        }
      });
      const botSlot = freeSlots[i] ?? totalHumans + i;
      return {
        id: bid,
        name: BOT_NAMES[i % BOT_NAMES.length],
        role: roles[bid],
        isBot: true,
        alive: true,
        position: [sp[0], 0, sp[2]],
        yaw: Math.random() * Math.PI * 2,
        speed: 0,
        weaponEquipped: false,
        accessory: ACCESSORY_CYCLE[botSlot % ACCESSORY_CYCLE.length],
        suitAccent: SUIT_ACCENTS[(i + 1) % SUIT_ACCENTS.length],
        targetWaypoint: bestWp,
        attackCooldown: 5.5 + Math.random() * 3,
        aimTimer: 0,
        shotsFired: 0,
        pauseTimer: Math.random() * 1.5,
        knownMurdererUntil: 0,
        swingAnim: 0,
        survivedSec: 0,
      };
    });

    return {
      roles,
      spawns,
      slots: { ...state.slotMap },
      roundDuration: state.activeServer.roundDuration,
      bots,
    };
  },

  applySyncedRoundStart: (payload) => {
    soundEngine.stopAllLoops();
    soundEngine.playLightsSnapOn();
    const state = get();
    const activeSlots = payload.slots && Object.keys(payload.slots).length > 0 ? payload.slots : state.slotMap;
    const mySlot = activeSlots[state.playerId];
    const myAcc =
      mySlot !== undefined ? ACCESSORY_CYCLE[mySlot % ACCESSORY_CYCLE.length] : state.playerAccessory;
    const myRole: Role = payload.roles[state.playerId] || 'innocent';
    const mySpawn = payload.spawns[state.playerId] || SPAWN_POINTS[0];

    const remotes: Operative[] = state.lobbyMembers
      .filter((m) => m.id !== state.playerId)
      .map((m, idx) => {
        const sp = payload.spawns[m.id] || SPAWN_POINTS[1];
        const slot = activeSlots[m.id] ?? idx + 1;
        return {
          id: m.id,
          name: m.name,
          role: payload.roles[m.id] || 'innocent',
          isBot: false,
          alive: true,
          position: [sp[0], 0, sp[2]],
          yaw: Math.PI,
          speed: 0,
          weaponEquipped: false,
          accessory: ACCESSORY_CYCLE[slot % ACCESSORY_CYCLE.length],
          suitAccent: m.accent,
          survivedSec: 0,
        };
      });

    soundEngine.playRoleReveal(myRole);

    set((s) => ({
      phase: 'role_reveal',
      phaseTimer: 2.6,
      slotMap: { ...activeSlots },
      playerAccessory: myAcc,
      playerRole: myRole,
      playerAlive: true,
      playerCrouching: false,
      playerSurvivedSec: 0,
      playerPos: [mySpawn[0], 0.0, mySpawn[2]],
      playerYaw: Math.atan2(-mySpawn[0], -mySpawn[2]),
      playerPitch: 0,
      respawnNonce: s.respawnNonce + 1,
      // Weapons stay locked for 5s and NEVER auto-equip (must press [1] like Roblox!)
      itemsUnlocked: false,
      weaponsUnlockIn: 5.0,
      weaponEquipped: false,
      activeSlot: 'none',
      hasExtinguisher: false,
      isSprayingExtinguisher: false,
      spectateTargetId: null,
      fireAlarmActive: false,
      fireElapsed: 0,
      fires: [],
      fireBurnLevel: 0,
      coinsCollected: 0,
      roundDuration: payload.roundDuration,
      roundTimeLeft: payload.roundDuration,
      roundStartedAt: performance.now(),
      roundWinner: null,
      roundReason: '',
      roundStats: [],
      damageFlash: 0,
      operatives: [...remotes, ...payload.bots],
      coins: COIN_SPAWNS.map((pos, idx) => ({ id: `coin_${idx}`, position: pos, collected: false })),
      droppedGun: { position: [0, 0.3, 0], active: false },
      thrownKnives: [],
      tracers: [],
    }));
  },

  applySyncedRoundOver: (winner, reason, stats) => {
    const s = get();
    if (s.phase === 'round_over' || s.phase === 'disco_lobby' || s.phase === 'blackout') return;
    soundEngine.setExtinguisherSpraying(false);
    set({
      phase: 'round_over',
      phaseTimer: 3.0,
      roundWinner: winner,
      roundReason: reason,
      roundStats: stats && stats.length > 0 ? stats : computeStats(s),
      isSprayingExtinguisher: false,
    });
  },

  collectCoin: (coinId, remote = false) => {
    const s = get();
    const target = s.coins.find((c) => c.id === coinId && !c.collected);
    if (!target) return;
    if (!remote) soundEngine.playCoinPickup();
    set({
      coins: s.coins.map((c) => (c.id === coinId ? { ...c, collected: true } : c)),
      coinsCollected: remote ? s.coinsCollected : s.coinsCollected + 1,
      totalScore: remote ? s.totalScore : s.totalScore + 25,
    });
  },

  pickupDroppedGun: (pickerId, _pickerName) => {
    const s = get();
    if (!s.droppedGun.active) return;
    const isLocal = !pickerId || pickerId === s.playerId;

    if (isLocal) {
      if (!s.playerAlive || s.playerRole !== 'innocent') return;
      soundEngine.playRoleReveal('sheriff');
      // Goes into inventory Slot [1] (not forced equipped, user presses [1] or equips cleanly!)
      set({
        playerRole: 'sheriff',
        itemsUnlocked: true,
        weaponEquipped: false,
        droppedGun: { ...s.droppedGun, active: false },
      });
    } else {
      set({
        droppedGun: { ...s.droppedGun, active: false },
        operatives: s.operatives.map((o) =>
          o.id === pickerId ? { ...o, role: 'sheriff', weaponEquipped: false } : o
        ),
      });
    }
  },

  eliminateTarget: (targetId, killerName, _method, callbacks) => {
    const s = get();
    if (s.phase !== 'playing') return;
    const target = s.operatives.find((o) => o.id === targetId);
    if (!target || !target.alive) return;

    soundEngine.playElimination();
    const survived = Math.max(0, Math.round((performance.now() - s.roundStartedAt) / 1000));

    let newDroppedGun = s.droppedGun;
    if (target.role === 'sheriff') {
      newDroppedGun = {
        position: [target.position[0], 0.35, target.position[2]],
        active: true,
      };
    }

    const updatedOps = s.operatives.map((o) =>
      o.id === targetId
        ? { ...o, alive: false, speed: 0, weaponEquipped: false, deathTime: performance.now(), survivedSec: survived }
        : o
    );

    const isSelfShotInnocent = killerName === s.playerName && s.playerRole === 'sheriff' && target.role === 'innocent';

    set({
      operatives: updatedOps,
      droppedGun: newDroppedGun,
      totalScore: killerName === s.playerName && !isSelfShotInnocent ? s.totalScore + 100 : s.totalScore,
    });

    if (target.role === 'murderer') {
      const nextState = get();
      const stats = computeStats(nextState);
      const reason = `${killerName} neutralized the Murderer.`;
      set({
        phase: 'round_over',
        phaseTimer: 3.0,
        roundWinner: 'innocents',
        roundReason: reason,
        roundStats: stats,
      });
      callbacks?.onRoundOver?.('innocents', reason, stats);
      return;
    }

    if (isSelfShotInnocent) {
      const firstAlive = updatedOps.find((o) => o.alive);
      soundEngine.setExtinguisherSpraying(false);
      set({
        playerAlive: false,
        playerSurvivedSec: survived,
        weaponEquipped: false,
        activeSlot: 'none',
        isSprayingExtinguisher: false,
        spectateTargetId: firstAlive ? firstAlive.id : null,
        droppedGun: { position: [s.playerPos[0], 0.35, s.playerPos[2]], active: true },
        damageFlash: 1.0,
      });
      callbacks?.onSelfEliminated?.(s.playerId, `${s.playerName} (misfire)`);
    }

    // If the currently spectated operative just died, auto-switch to next alive player!
    if (!get().playerAlive && s.spectateTargetId === targetId) {
      const nextAlive = updatedOps.find((o) => o.alive);
      set({ spectateTargetId: nextAlive ? nextAlive.id : null });
    }

    const curAfter = get();
    const aliveNonMurderers =
      updatedOps.filter((o) => o.alive && o.role !== 'murderer').length +
      (curAfter.playerAlive && curAfter.playerRole !== 'murderer' ? 1 : 0);

    if (aliveNonMurderers === 0) {
      const stats = computeStats(curAfter);
      const reason = 'The Murderer eliminated every operative.';
      set({
        phase: 'round_over',
        phaseTimer: 3.0,
        roundWinner: 'murderer',
        roundReason: reason,
        roundStats: stats,
      });
      callbacks?.onRoundOver?.('murderer', reason, stats);
    }
  },

  eliminateLocalPlayer: (killerName, onRoundOver) => {
    const s = get();
    if (!s.playerAlive || s.phase !== 'playing') return;
    soundEngine.playElimination();
    const survived = Math.max(0, Math.round((performance.now() - s.roundStartedAt) / 1000));

    let newDroppedGun = s.droppedGun;
    if (s.playerRole === 'sheriff') {
      newDroppedGun = { position: [s.playerPos[0], 0.35, s.playerPos[2]], active: true };
    }

    const firstAlive = s.operatives.find((o) => o.alive);
    soundEngine.setExtinguisherSpraying(false);
    set({
      playerAlive: false,
      playerSurvivedSec: survived,
      weaponEquipped: false,
      activeSlot: 'none',
      isSprayingExtinguisher: false,
      spectateTargetId: firstAlive ? firstAlive.id : null,
      damageFlash: 1.0,
      droppedGun: newDroppedGun,
    });

    if (s.playerRole === 'murderer') {
      const nextState = get();
      const stats = computeStats(nextState);
      const reason = `${killerName} stopped the Murderer.`;
      set({
        phase: 'round_over',
        phaseTimer: 3.0,
        roundWinner: 'innocents',
        roundReason: reason,
        roundStats: stats,
      });
      onRoundOver?.('innocents', reason, stats);
    } else {
      // Only end round when ALL non-murderers (both players & bots) are eliminated — lets dead player spectate others!
      const aliveNonMurderers = s.operatives.filter((o) => o.alive && o.role !== 'murderer').length;
      if (aliveNonMurderers === 0) {
        const nextState = get();
        const stats = computeStats(nextState);
        const reason = `Eliminated by ${killerName}.`;
        set({
          phase: 'round_over',
          phaseTimer: 3.0,
          roundWinner: 'murderer',
          roundReason: reason,
          roundStats: stats,
        });
        onRoundOver?.('murderer', reason, stats);
      }
    }
  },

  upsertRemoteOperative: (op) =>
    set((s) => {
      const idx = s.operatives.findIndex((o) => o.id === op.id);
      if (idx === -1) {
        const slot = s.slotMap[op.id];
        const derivedAcc =
          op.accessory ??
          (slot !== undefined
            ? ACCESSORY_CYCLE[slot % ACCESSORY_CYCLE.length]
            : ACCESSORY_CYCLE[0]);
        return {
          operatives: [
            ...s.operatives,
            {
              id: op.id,
              name: op.name || 'Operative',
              role: op.role || 'innocent',
              isBot: op.isBot ?? false,
              alive: op.alive ?? true,
              position: op.position || [0, 0, 3.5],
              yaw: op.yaw || 0,
              speed: op.speed || 0,
              weaponEquipped: op.weaponEquipped ?? false,
              holdingExtinguisher: op.holdingExtinguisher ?? false,
              sprayingExtinguisher: op.sprayingExtinguisher ?? false,
              crouching: op.crouching ?? false,
              accessory: derivedAcc,
              suitAccent: op.suitAccent || '#38bdf8',
              survivedSec: 0,
            },
          ],
        };
      }
      const next = [...s.operatives];
      const existing = next[idx];
      // CRITICAL: During active 'playing' phase, NEVER allow a stale in-flight mv/bots packet to resurrect an already dead operative!
      const safeAlive =
        s.phase === 'playing' && !existing.alive
          ? false
          : op.alive !== undefined
          ? op.alive
          : existing.alive;
      next[idx] = {
        ...existing,
        ...op,
        alive: safeAlive,
        role: op.role ?? existing.role,
        name: op.name || existing.name,
        accessory: op.accessory ?? existing.accessory,
        suitAccent: op.suitAccent || existing.suitAccent,
      };
      return { operatives: next };
    }),

  removeRemoteOperative: (id) =>
    set((s) => ({ operatives: s.operatives.filter((o) => o.id !== id) })),

  tickGameLoop: (dt, callbacks) => {
    const s = get();
    const now = performance.now();
    const isHost = !s.onlineConnected || s.hostId === s.playerId;

    const tracers = s.tracers.filter((t) => now - t.createdAt < 180);
    const damageFlash = Math.max(0, s.damageFlash - dt * 1.8);

    // Tick Office Fire Emergency: ignite 10 fires over 5s + 10s fire burn vignette/death + fire roar audio!
    if (s.fireAlarmActive) {
      const nextElapsed = s.fireElapsed + dt;
      let firesChanged = false;
      let closestDist = 999;
      let activeFireCount = 0;

      const updatedFires = s.fires.map((f) => {
        if (!f.ignited && !f.extinguished && nextElapsed >= f.spawnDelay) {
          firesChanged = true;
          return { ...f, ignited: true };
        }
        return f;
      });

      for (const f of updatedFires) {
        if (f.ignited && !f.extinguished) {
          activeFireCount++;
          const d = Math.hypot(s.playerPos[0] - f.position[0], s.playerPos[2] - f.position[2]);
          if (d < closestDist) closestDist = d;
        }
      }

      soundEngine.updateFireAudio(activeFireCount / 10, closestDist);

      // Standing directly inside fire radius (< 1.85m): screen grows increasingly orange -> die at 10.0 seconds!
      let nextBurn = s.fireBurnLevel;
      if (s.playerAlive && closestDist < 1.85) {
        nextBurn = Math.min(1, s.fireBurnLevel + dt / 10.0);
      } else {
        nextBurn = Math.max(0, s.fireBurnLevel - dt * 0.28);
      }

      if (firesChanged || Math.abs(nextBurn - s.fireBurnLevel) > 0.0005 || nextElapsed !== s.fireElapsed) {
        set({
          fireElapsed: nextElapsed,
          fires: firesChanged ? updatedFires : s.fires,
          fireBurnLevel: nextBurn,
        });
      }

      if (s.playerAlive && nextBurn >= 1.0) {
        if (s.phase === 'playing') {
          get().eliminateLocalPlayer('Office Fire');
        } else {
          // During waiting lobby / disco, respawn player safely out of the blaze
          get().respawnLocalPlayer();
          set({ fireBurnLevel: 0 });
        }
      }
    } else if (s.fireBurnLevel > 0) {
      set({ fireBurnLevel: Math.max(0, s.fireBurnLevel - dt * 0.5) });
    }

    // Move thrown knives
    const survivingKnives: ThrownKnife[] = [];
    for (const k of s.thrownKnives) {
      if (now - k.createdAt > 2400) continue;
      const nx = k.position[0] + k.velocity[0] * dt;
      const ny = k.position[1] + k.velocity[1] * dt - 0.8 * dt;
      const nz = k.position[2] + k.velocity[2] * dt;
      if (nx < -12.8 || nx > 12.8 || nz < -8.8 || nz > 8.8 || ny < 0.05 || ny > 3.2) continue;

      let hit = false;
      if (k.ownerId === s.playerId && s.phase === 'playing') {
        for (const op of s.operatives) {
          if (!op.alive || op.id === k.ownerId) continue;
          const d = Math.hypot(op.position[0] - nx, op.position[2] - nz);
          if (d < 0.72 && Math.abs(ny - 1.05) < 0.9) {
            get().eliminateTarget(op.id, s.playerName, 'thrown_knife', {
              onRoundOver: callbacks?.onRoundOver,
            });
            callbacks?.onThrownKnifeKill?.(op.id, s.playerName);
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        survivingKnives.push({ ...k, position: [nx, ny, nz] });
      }
    }

    // State machine timers!
    if (s.phase === 'disco_lobby') {
      const nextT = Math.max(0, s.phaseTimer - dt);
      set({ phaseTimer: nextT, tracers, damageFlash, thrownKnives: survivingKnives });
      if (nextT <= 0 && isHost) {
        get().triggerBlackout();
        callbacks?.onHostStartBlackout?.();
      }
      return;
    }

    if (s.phase === 'blackout') {
      const nextT = Math.max(0, s.phaseTimer - dt);
      set({ phaseTimer: nextT, tracers, damageFlash, thrownKnives: survivingKnives });
      if (nextT <= 0 && isHost) {
        const payload = get().buildRoundPayload();
        get().applySyncedRoundStart(payload);
        callbacks?.onHostStartRound?.(payload);
      }
      return;
    }

    if (s.phase === 'role_reveal') {
      const nextT = Math.max(0, s.phaseTimer - dt);
      const nextUnlock = Math.max(0, s.weaponsUnlockIn - dt);
      set({
        phaseTimer: nextT,
        weaponsUnlockIn: nextUnlock,
        tracers,
        damageFlash,
        thrownKnives: survivingKnives,
      });
      if (nextT <= 0) {
        set({ phase: 'playing', weaponsUnlockIn: nextUnlock, itemsUnlocked: nextUnlock <= 0 });
      }
      return;
    }

    if (s.phase === 'round_over') {
      const nextT = s.phaseTimer - dt;
      set({ phaseTimer: Math.max(0, nextT), tracers, damageFlash, thrownKnives: survivingKnives });
      // Host transitions cleanly after 3s into 10-second DISKOTEKA lobby!
      if (nextT <= 0 && isHost) {
        get().startDiscoLobby();
        callbacks?.onHostStartDisco?.();
      }
      return;
    }

    if (s.phase === 'playing') {
      const nextUnlock = Math.max(0, s.weaponsUnlockIn - dt);
      const unlocked = s.itemsUnlocked || nextUnlock <= 0;
      const nextTime = Math.max(0, s.roundTimeLeft - dt);

      // Authoritative Host safety check: if all non-murderers are dead OR murderer is dead (e.g. disconnected!), end round cleanly!
      if (isHost) {
        const curState = get();
        const murdererAlive =
          (curState.playerRole === 'murderer' && curState.playerAlive) ||
          curState.operatives.some((o) => o.role === 'murderer' && o.alive);
        const anyNonMurdererAlive =
          (curState.playerRole !== 'murderer' && curState.playerAlive) ||
          curState.operatives.some((o) => o.role !== 'murderer' && o.alive);

        if (!murdererAlive) {
          const stats = computeStats(curState);
          const reason = 'The Murderer was eliminated.';
          set({
            phase: 'round_over',
            phaseTimer: 3.0,
            roundWinner: 'innocents',
            roundReason: reason,
            roundStats: stats,
            tracers,
            damageFlash,
            thrownKnives: survivingKnives,
          });
          callbacks?.onRoundOver?.('innocents', reason, stats);
          return;
        }
        if (!anyNonMurdererAlive) {
          const stats = computeStats(curState);
          const reason = 'The Murderer eliminated every operative.';
          set({
            phase: 'round_over',
            phaseTimer: 3.0,
            roundWinner: 'murderer',
            roundReason: reason,
            roundStats: stats,
            tracers,
            damageFlash,
            thrownKnives: survivingKnives,
          });
          callbacks?.onRoundOver?.('murderer', reason, stats);
          return;
        }
      }

      if (nextTime <= 0) {
        const nextState = get();
        const stats = computeStats(nextState);
        const reason = 'Time expired — Innocents survived Floor 24.';
        set({
          roundTimeLeft: 0,
          phase: 'round_over',
          phaseTimer: 3.0,
          roundWinner: 'innocents',
          roundReason: reason,
          roundStats: stats,
          tracers,
          damageFlash,
          thrownKnives: survivingKnives,
        });
        if (isHost) callbacks?.onRoundOver?.('innocents', reason, stats);
        return;
      }

      set({
        roundTimeLeft: nextTime,
        weaponsUnlockIn: nextUnlock,
        itemsUnlocked: unlocked,
        tracers,
        damageFlash,
        thrownKnives: survivingKnives,
      });
      return;
    }

    if (tracers.length !== s.tracers.length || damageFlash !== s.damageFlash) {
      set({ tracers, damageFlash, thrownKnives: survivingKnives });
    }
  },

  updateBots: (dt, callbacks) => {
    const s = get();
    if (s.phase !== 'playing' && s.phase !== 'disco_lobby') return;
    if (s.onlineConnected && s.hostId !== s.playerId) return;

    const hasBotLineOfSight = callbacks?.hasLineOfSight ?? (() => true);
    const isBotStepBlocked = callbacks?.isStepBlocked ?? (() => false);

    const now = performance.now();
    let changed = false;
    const ops = s.operatives.map((op) => ({ ...op }));
    const pendingShots: Array<{ from: [number, number, number]; to: [number, number, number] }> = [];
    const pendingKills: Array<{ targetId: string; killerName: string; method: 'knife' | 'gun' }> = [];
    let pendingGunPicker: { id: string; name: string } | null = null;

    // Locate the active Murderer once for Sheriff & Innocent LOS/flee decisions
    const murdererOp = ops.find((o) => o.alive && o.role === 'murderer') || null;
    const murdererIsLocal = s.playerAlive && s.playerRole === 'murderer';
    const mPos: [number, number, number] | null = murdererIsLocal
      ? s.playerPos
      : murdererOp
      ? murdererOp.position
      : null;
    const mArmed = murdererIsLocal
      ? s.itemsUnlocked && s.weaponEquipped && s.activeSlot === 'weapon'
      : Boolean(murdererOp?.weaponEquipped);
    const mCrouching = murdererIsLocal ? s.playerCrouching : Boolean(murdererOp?.crouching);
    const mMovingFast = murdererIsLocal
      ? true
      : Boolean(murdererOp && murdererOp.speed > 2.2);

    const droppedGunActive = s.phase === 'playing' && s.droppedGun.active;
    const gunPos = s.droppedGun.position;
    const gunWp = droppedGunActive ? findNearestWaypoint(gunPos[0], gunPos[2]) : -1;

    for (const bot of ops) {
      if (!bot.isBot || !bot.alive) continue;
      changed = true;

      if (bot.swingAnim && bot.swingAnim > 0) bot.swingAnim = Math.max(0, bot.swingAnim - dt * 4.5);
      if (bot.attackCooldown && bot.attackCooldown > 0) bot.attackCooldown = Math.max(0, bot.attackCooldown - dt);
      if (bot.pauseTimer && bot.pauseTimer > 0) bot.pauseTimer = Math.max(0, bot.pauseTimer - dt);

      const curWp = bot.targetWaypoint !== undefined && WAYPOINTS[bot.targetWaypoint]
        ? bot.targetWaypoint
        : findNearestWaypoint(bot.position[0], bot.position[2]);
      bot.targetWaypoint = curWp;

      const wpPos = WAYPOINTS[curWp].pos;
      let tx = wpPos[0];
      let tz = wpPos[2];
      let moveSpeed = bot.role === 'murderer' && s.phase === 'playing' ? 3.25 : 2.6;
      let directSteering = false; // true only when moving directly toward a LOS target!

      if (s.phase === 'playing' && s.itemsUnlocked) {
        // ============================================================
        // 1. SMART STEALTHY MURDERER BOT (BFS around walls, LOS stab!)
        // ============================================================
        if (bot.role === 'murderer') {
          let bestDist = 999;
          let victimPos: [number, number, number] | null = null;
          let victimId: string | null = null;
          let victimHasLos = false;

          const checkVictim = (id: string, pos: [number, number, number]) => {
            const d = Math.hypot(pos[0] - bot.position[0], pos[2] - bot.position[2]);
            const los = d < 9.5 && hasBotLineOfSight(bot.position[0], bot.position[2], pos[0], pos[2]);
            // Strongly prefer visible victims over ones behind walls!
            const score = los ? d * 0.55 : d;
            const curScore = victimHasLos ? bestDist * 0.55 : bestDist;
            if (score < curScore) {
              bestDist = d;
              victimPos = pos;
              victimId = id;
              victimHasLos = los;
            }
          };

          if (s.playerAlive && s.playerRole !== 'murderer') {
            checkVictim('__LOCAL__', s.playerPos);
          }
          for (const other of ops) {
            if (!other.alive || other.id === bot.id) continue;
            checkVictim(other.id, other.position);
          }

          // Stealth: keep knife holstered until victim is in DIRECT line-of-sight & close!
          bot.weaponEquipped = victimHasLos && bestDist < 5.0 && (bot.attackCooldown ?? 0) <= 1.2;

          if (victimPos && (bot.attackCooldown ?? 0) <= 0) {
            bot.pauseTimer = 0;
            if (victimHasLos && bestDist < 7.5) {
              tx = victimPos[0];
              tz = victimPos[2];
              moveSpeed = 3.85;
              directSteering = true;

              if (bestDist < 1.42 && victimId) {
                bot.swingAnim = 1.0;
                bot.attackCooldown = 5.5;
                soundEngine.playKnifeSlash();
                pendingKills.push({ targetId: victimId, killerName: bot.name, method: 'knife' });
              }
            } else {
              // Victim is behind walls -> route cleanly through open doorways via BFS!
              const goalWp = findNearestWaypoint(victimPos[0], victimPos[2]);
              const nearBotWp = findNearestWaypoint(bot.position[0], bot.position[2]);
              const nextWp = findNextWaypointBFS(nearBotWp, goalWp);
              bot.targetWaypoint = nextWp;
              tx = WAYPOINTS[nextWp].pos[0];
              tz = WAYPOINTS[nextWp].pos[2];
              moveSpeed = 3.35;
            }
          }
        }

        // ============================================================
        // 2. FAIR, TACTICAL SHERIFF BOT (Strict LOS, Aim Windup, Realistic Accuracy!)
        // ============================================================
        else if (bot.role === 'sheriff') {
          let seesMurderer = false;
          let dm = 999;

          if (mPos) {
            dm = Math.hypot(mPos[0] - bot.position[0], mPos[2] - bot.position[2]);
            const los = dm < 14.5 && hasBotLineOfSight(bot.position[0], bot.position[2], mPos[0], mPos[2]);
            if (los && mArmed) {
              bot.knownMurdererUntil = now + 5000; // Remembers seeing the knife for 5s!
            }
            const knowsTarget = mArmed || (bot.knownMurdererUntil ?? 0) > now;
            seesMurderer = los && knowsTarget;
          }

          if (seesMurderer && mPos) {
            bot.pauseTimer = 0;
            bot.weaponEquipped = true;
            // Smoothly aim toward the Murderer!
            const aimYaw = Math.atan2(mPos[0] - bot.position[0], mPos[2] - bot.position[2]);
            let dYaw = aimYaw - bot.yaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            bot.yaw += dYaw * Math.min(1, dt * 10);

            // Realistic human reaction & aim windup (1.15s first sight!) — NEVER instant frame-1 aimbot!
            bot.aimTimer = (bot.aimTimer ?? 0) + dt;

            // Keep tactical distance: backpedal slightly if Murderer rushes close (< 4.2m)
            if (dm < 4.2) {
              const awayX = (bot.position[0] - mPos[0]) / Math.max(dm, 0.1);
              const awayZ = (bot.position[2] - mPos[2]) / Math.max(dm, 0.1);
              if (!isBotStepBlocked(bot.position[0], bot.position[2], awayX, awayZ, 0.85)) {
                tx = bot.position[0] + awayX * 2.0;
                tz = bot.position[2] + awayZ * 2.0;
                moveSpeed = 2.6;
                directSteering = true;
              } else {
                tx = bot.position[0];
                tz = bot.position[2];
                moveSpeed = 0;
              }
            } else {
              // Hold steady stance while aiming
              tx = bot.position[0];
              tz = bot.position[2];
              moveSpeed = 0;
            }

            const requiredAim = (bot.shotsFired ?? 0) === 0 ? 1.15 : 0.72;
            if (bot.aimTimer >= requiredAim && (bot.attackCooldown ?? 0) <= 0 && dm < 12.5) {
              const shotNum = bot.shotsFired ?? 0;
              bot.shotsFired = shotNum + 1;
              bot.aimTimer = 0;
              bot.attackCooldown = 2.8 + Math.random() * 1.1;
              soundEngine.playGunshot();

              // Fair accuracy ramp: 1st shot is low-accuracy warning/panic shot (10-25%), improves on follow-ups!
              let hitChance = shotNum === 0 ? 0.14 : shotNum === 1 ? 0.30 : 0.44;
              if (mCrouching) hitChance *= 0.55;
              if (dm > 8.5) hitChance *= 0.65;
              if (!mMovingFast) hitChance *= 1.4;

              const isHit = Math.random() < hitChance;
              const fromPt: [number, number, number] = [bot.position[0], 1.45, bot.position[2]];
              // On miss, visibly deflect bullet tracer past target shoulder so misses feel genuine!
              const missOff = isHit ? 0 : (Math.random() < 0.5 ? 1 : -1) * (0.48 + Math.random() * 0.42);
              const perpX = Math.cos(bot.yaw) * missOff;
              const perpZ = -Math.sin(bot.yaw) * missOff;
              const toPt: [number, number, number] = [
                mPos[0] + perpX,
                (mCrouching ? 0.95 : 1.32) + (isHit ? 0 : (Math.random() - 0.5) * 0.35),
                mPos[2] + perpZ,
              ];
              pendingShots.push({ from: fromPt, to: toPt });

              if (isHit) {
                if (murdererIsLocal) {
                  pendingKills.push({ targetId: '__LOCAL__', killerName: `${bot.name} (Sheriff)`, method: 'gun' });
                } else if (murdererOp) {
                  pendingKills.push({ targetId: murdererOp.id, killerName: `${bot.name} (Sheriff)`, method: 'gun' });
                }
              }
            }
          } else {
            // Lost sight -> decay aim windup cleanly and patrol via BFS toward last sighting if known
            bot.aimTimer = Math.max(0, (bot.aimTimer ?? 0) - dt * 1.5);
            bot.weaponEquipped = (bot.knownMurdererUntil ?? 0) > now;
            if (mPos && (bot.knownMurdererUntil ?? 0) > now) {
              const goalWp = findNearestWaypoint(mPos[0], mPos[2]);
              const nearBotWp = findNearestWaypoint(bot.position[0], bot.position[2]);
              const nextWp = findNextWaypointBFS(nearBotWp, goalWp);
              bot.targetWaypoint = nextWp;
              tx = WAYPOINTS[nextWp].pos[0];
              tz = WAYPOINTS[nextWp].pos[2];
              moveSpeed = 3.2;
            }
          }
        }

        // ============================================================
        // 3. SMART INNOCENT BOTS (Pick up Dropped Gun via BFS + Flee armed Murderer!)
        // ============================================================
        else if (bot.role === 'innocent') {
          bot.weaponEquipped = false;
          const distToGun = droppedGunActive
            ? Math.hypot(gunPos[0] - bot.position[0], gunPos[2] - bot.position[2])
            : 999;

          // Priority A: Flee immediately if an armed Murderer is right in front of them in LOS!
          const distToMurderer = mPos ? Math.hypot(mPos[0] - bot.position[0], mPos[2] - bot.position[2]) : 999;
          const dangerInSight =
            mPos !== null &&
            mArmed &&
            distToMurderer < 8.0 &&
            hasBotLineOfSight(bot.position[0], bot.position[2], mPos[0], mPos[2]);

          if (dangerInSight && mPos) {
            bot.pauseTimer = 0;
            // Pick safest waypoint farthest from the Murderer & sprint there via BFS!
            let safestWp = 0;
            let maxD = -1;
            for (let i = 0; i < WAYPOINTS.length; i++) {
              const d = Math.hypot(WAYPOINTS[i].pos[0] - mPos[0], WAYPOINTS[i].pos[2] - mPos[2]);
              if (d > maxD) {
                maxD = d;
                safestWp = i;
              }
            }
            const nearBotWp = findNearestWaypoint(bot.position[0], bot.position[2]);
            const nextWp = findNextWaypointBFS(nearBotWp, safestWp);
            bot.targetWaypoint = nextWp;
            tx = WAYPOINTS[nextWp].pos[0];
            tz = WAYPOINTS[nextWp].pos[2];
            moveSpeed = 4.05;
          }
          // Priority B: Route cleanly through doorways via BFS to pick up the Dropped Sheriff Gun!!
          else if (droppedGunActive && !pendingGunPicker && distToGun < 18.0) {
            bot.pauseTimer = 0;
            if (distToGun < 1.25) {
              pendingGunPicker = { id: bot.id, name: bot.name };
              bot.role = 'sheriff';
              bot.shotsFired = 0;
              bot.aimTimer = 0;
              bot.attackCooldown = 1.4;
            } else if (distToGun < 5.5 && hasBotLineOfSight(bot.position[0], bot.position[2], gunPos[0], gunPos[2])) {
              tx = gunPos[0];
              tz = gunPos[2];
              moveSpeed = 3.75;
              directSteering = true;
            } else {
              const nearBotWp = findNearestWaypoint(bot.position[0], bot.position[2]);
              const nextWp = findNextWaypointBFS(nearBotWp, gunWp);
              bot.targetWaypoint = nextWp;
              tx = WAYPOINTS[nextWp].pos[0];
              tz = WAYPOINTS[nextWp].pos[2];
              moveSpeed = 3.65;
            }
          }
        }
      } else {
        bot.weaponEquipped = false;
      }

      // Casual natural idle pause at waypoints when not in combat/fleeing
      if ((bot.pauseTimer ?? 0) > 0 && !directSteering && moveSpeed > 0) {
        bot.speed = 0;
        continue;
      }

      const dx = tx - bot.position[0];
      const dz = tz - bot.position[2];
      const dist = Math.hypot(dx, dz);

      if (dist < 0.42 || moveSpeed <= 0.01) {
        if (!directSteering && moveSpeed > 0.01) {
          const wpNode = WAYPOINTS[curWp];
          const nbs = wpNode.neighbors;
          bot.targetWaypoint = nbs[Math.floor(Math.random() * nbs.length)];
          // Natural human pause 25% of the time in open rooms
          if (Math.random() < 0.28 && s.phase === 'playing' && !droppedGunActive) {
            bot.pauseTimer = 0.9 + Math.random() * 1.8;
          }
        }
        bot.speed = 0;
      } else {
        const ndx = dx / dist;
        const ndz = dz / dist;

        // Hard Wall-Collision Guard: NEVER let a bot walk into a wall, pillar, or desk!
        if (directSteering && isBotStepBlocked(bot.position[0], bot.position[2], ndx, ndz, 0.52)) {
          const safeWp = findNearestWaypoint(bot.position[0], bot.position[2]);
          bot.targetWaypoint = safeWp;
          bot.speed = 0;
        } else {
          const step = Math.min(dist, moveSpeed * dt);
          bot.position = [
            bot.position[0] + ndx * step,
            0.0,
            bot.position[2] + ndz * step,
          ];
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - bot.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          bot.yaw += diff * Math.min(1, dt * 8.5);
          bot.speed = moveSpeed;
        }
      }
    }

    // 1. Commit updated bot positions FIRST (NEVER overwrites kills or gun pickup below!)
    if (changed) set({ operatives: ops });

    // 2. Sync Dropped Sheriff Gun pickup by an Innocent bot across ALL clients!
    if (pendingGunPicker) {
      get().pickupDroppedGun(pendingGunPicker.id, pendingGunPicker.name);
      callbacks?.onBotGunPickup?.(pendingGunPicker.id, pendingGunPicker.name);
    }

    // 3. Broadcast bot shots so ALL human players hear & see Bot Sheriff gunfire!
    for (const sh of pendingShots) {
      get().addTracer(sh.from, sh.to);
      callbacks?.onBotShot?.(sh.from, sh.to);
    }

    // 4. Apply & broadcast bot kills AFTER movement commit!
    for (const kill of pendingKills) {
      if (get().phase !== 'playing') break;
      if (kill.targetId === '__LOCAL__') {
        const myId = get().playerId;
        get().eliminateLocalPlayer(kill.killerName, callbacks?.onRoundOver);
        callbacks?.onBotElimination?.(myId, kill.killerName, kill.method);
      } else {
        get().eliminateTarget(kill.targetId, kill.killerName, kill.method, {
          onRoundOver: callbacks?.onRoundOver,
        });
        callbacks?.onBotElimination?.(kill.targetId, kill.killerName, kill.method);
      }
    }
  },
}));

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __HENZI_DEV__?: typeof useGameStore }).__HENZI_DEV__ = useGameStore;
}
