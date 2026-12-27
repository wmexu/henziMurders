import { create } from 'zustand';
import {
  BulletTracer,
  CameraMode,
  CoinItem,
  DroppedGun,
  GraphicsQuality,
  KillFeedItem,
  Operative,
  Role,
  RoundPhase,
  ThrownKnife,
} from './types';
import { BOT_NAMES, COIN_SPAWNS, SPAWN_POINTS, SUIT_ACCENTS, WAYPOINTS } from './mapData';
import { soundEngine } from './sound';

export interface LobbyMember {
  id: string;
  name: string;
  accent: string;
  joinedAt: number;
}

export interface SyncedRoundPayload {
  roles: Record<string, Role>;
  spawns: Record<string, [number, number, number]>;
  fillBots: boolean;
  bots: Operative[];
}

interface GameStore {
  phase: RoundPhase;
  playerId: string;
  playerJoinedAt: number;
  playerName: string;
  playerAccent: string;
  playerRole: Role;
  preferredRole: Role | 'random';
  fillWithBots: boolean;
  playerAlive: boolean;
  playerPos: [number, number, number];
  playerYaw: number;
  playerPitch: number;
  weaponEquipped: boolean;
  coinsCollected: number;
  totalScore: number;
  roundTimeLeft: number;
  roundWinner: 'innocents' | 'murderer' | null;
  roundReason: string;
  attackCooldownUntil: number;
  throwCooldownUntil: number;
  damageFlash: number;
  pointerLocked: boolean;
  cameraMode: CameraMode;
  graphicsQuality: GraphicsQuality;

  // Realtime Multiplayer State
  roomCode: string;
  onlineConnected: boolean;
  onlineCount: number;
  pingMs: number | null;
  lobbyMembers: LobbyMember[];
  hostId: string;

  operatives: Operative[];
  coins: CoinItem[];
  droppedGun: DroppedGun;
  thrownKnives: ThrownKnife[];
  tracers: BulletTracer[];
  killFeed: KillFeedItem[];

  // Actions
  setPlayerName: (name: string) => void;
  setPreferredRole: (r: Role | 'random') => void;
  toggleFillWithBots: () => void;
  setRoomCode: (code: string) => void;
  setOnlineStatus: (connected: boolean, count: number) => void;
  setPingMs: (ms: number | null) => void;
  setLobbyMembers: (members: LobbyMember[]) => void;
  setPointerLocked: (locked: boolean) => void;
  toggleCameraMode: () => void;
  toggleGraphicsQuality: () => void;
  toggleWeaponEquipped: () => void;
  setPlayerTransform: (pos: [number, number, number], yaw: number, pitch: number) => void;
  buildRoundPayload: () => SyncedRoundPayload;
  applySyncedRoundStart: (payload: SyncedRoundPayload) => void;
  startRound: () => SyncedRoundPayload;
  returnToMenu: () => void;
  tickRound: (dt: number) => void;
  collectCoin: (coinId: string, remote?: boolean) => void;
  pickupDroppedGun: (pickerId?: string, pickerName?: string) => void;
  eliminateTarget: (targetId: string, killerName: string, method: 'knife' | 'gun' | 'thrown_knife') => void;
  eliminateLocalPlayer: (killerName: string) => void;
  addTracer: (from: [number, number, number], to: [number, number, number]) => void;
  spawnThrownKnife: (pos: [number, number, number], dir: [number, number, number], ownerId?: string) => void;
  setAttackCooldown: (ms: number) => void;
  setThrowCooldown: (ms: number) => void;
  pushKillFeed: (text: string, accent?: KillFeedItem['accent']) => void;
  upsertRemoteOperative: (op: Partial<Operative> & { id: string }) => void;
  removeRemoteOperative: (id: string) => void;
  updateBots: (dt: number) => void;
}

const randomId = () => `op_${Math.random().toString(36).slice(2, 9)}`;
const initialId = randomId();
const initialJoinedAt = Date.now();
const initialAccent = SUIT_ACCENTS[Math.floor(Math.random() * SUIT_ACCENTS.length)];

const initialRoom = () => {
  if (typeof window !== 'undefined') {
    const p = new URLSearchParams(window.location.search).get('room');
    if (p) return p.toUpperCase().slice(0, 12);
  }
  return 'FLOOR24';
};

export const useGameStore = create<GameStore>((set, get) => ({
  phase: 'menu',
  playerId: initialId,
  playerJoinedAt: initialJoinedAt,
  playerName: 'Agent Max',
  playerAccent: initialAccent,
  playerRole: 'innocent',
  preferredRole: 'random',
  fillWithBots: true,
  playerAlive: true,
  playerPos: [0.2, 0.0, 3.5],
  playerYaw: Math.PI,
  playerPitch: 0,
  weaponEquipped: false,
  coinsCollected: 0,
  totalScore: 0,
  roundTimeLeft: 180,
  roundWinner: null,
  roundReason: '',
  attackCooldownUntil: 0,
  throwCooldownUntil: 0,
  damageFlash: 0,
  pointerLocked: false,
  cameraMode: 'fps',
  graphicsQuality: 'ultra',

  roomCode: initialRoom(),
  onlineConnected: false,
  onlineCount: 1,
  pingMs: null,
  lobbyMembers: [{ id: initialId, name: 'Agent Max', accent: initialAccent, joinedAt: initialJoinedAt }],
  hostId: initialId,

  operatives: [],
  coins: COIN_SPAWNS.map((pos, idx) => ({ id: `coin_${idx}`, position: pos, collected: false })),
  droppedGun: { position: [0, 0.3, 0], active: false },
  thrownKnives: [],
  tracers: [],
  killFeed: [],

  setPlayerName: (name) => set({ playerName: name.slice(0, 18) || 'Operative' }),
  setPreferredRole: (preferredRole) => set({ preferredRole }),
  toggleFillWithBots: () => set((s) => ({ fillWithBots: !s.fillWithBots })),
  setRoomCode: (roomCode) => set({ roomCode: roomCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || 'FLOOR24' }),
  setOnlineStatus: (onlineConnected, onlineCount) => set({ onlineConnected, onlineCount }),
  setPingMs: (pingMs) => set({ pingMs }),
  setLobbyMembers: (members) => {
    const sorted = [...members].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
    const hostId = sorted[0]?.id || get().playerId;
    set({ lobbyMembers: sorted, hostId, onlineCount: Math.max(1, sorted.length) });
  },
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  toggleCameraMode: () => set((s) => ({ cameraMode: s.cameraMode === 'fps' ? 'tps' : 'fps' })),
  toggleGraphicsQuality: () => set((s) => ({ graphicsQuality: s.graphicsQuality === 'ultra' ? 'balanced' : 'ultra' })),
  toggleWeaponEquipped: () =>
    set((s) => {
      if (s.playerRole === 'innocent' || !s.playerAlive) return s;
      return { weaponEquipped: !s.weaponEquipped };
    }),
  setPlayerTransform: (playerPos, playerYaw, playerPitch) => set({ playerPos, playerYaw, playerPitch }),

  pushKillFeed: (text, accent = 'neutral') =>
    set((s) => ({
      killFeed: [
        { id: randomId(), text, accent, timestamp: performance.now() },
        ...s.killFeed.slice(0, 4),
      ],
    })),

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

  buildRoundPayload: () => {
    const state = get();
    const humans = state.lobbyMembers.length > 0
      ? state.lobbyMembers
      : [{ id: state.playerId, name: state.playerName, accent: state.playerAccent, joinedAt: state.playerJoinedAt }];

    const humanIds = humans.map((h) => h.id);
    const totalHumans = humanIds.length;
    const botsCount = state.fillWithBots ? Math.max(0, 6 - totalHumans) : totalHumans < 2 ? 3 : 0;

    // Assign roles across all real humans + bots (1 Murderer, 1 Sheriff, rest Innocents)
    const roles: Record<string, Role> = {};
    const spawns: Record<string, [number, number, number]> = {};
    const shuffledSpawns = [...SPAWN_POINTS].sort(() => Math.random() - 0.5);

    // If solo with preferredRole chosen, honor it; in multiplayer, randomize fairly (unless host explicitly picked)
    const allIds = [...humanIds];
    const botIds: string[] = [];
    for (let i = 0; i < botsCount; i++) {
      const bid = `bot_${i}`;
      botIds.push(bid);
      allIds.push(bid);
    }

    const pool = [...allIds].sort(() => Math.random() - 0.5);
    let murdererId: string;
    let sheriffId: string;

    if (totalHumans === 1 && state.preferredRole === 'murderer') {
      murdererId = state.playerId;
      sheriffId = pool.find((id) => id !== murdererId) || botIds[0] || state.playerId;
    } else if (totalHumans === 1 && state.preferredRole === 'sheriff') {
      sheriffId = state.playerId;
      murdererId = pool.find((id) => id !== sheriffId) || botIds[0] || state.playerId;
    } else if (totalHumans === 1 && state.preferredRole === 'innocent') {
      const nonMe = pool.filter((id) => id !== state.playerId);
      murdererId = nonMe[0] || state.playerId;
      sheriffId = nonMe[1] || nonMe[0] || state.playerId;
    } else {
      // Fair random roles prioritizing human players for Murderer & Sheriff when >= 2 humans are online!
      const humanPool = [...humanIds].sort(() => Math.random() - 0.5);
      murdererId = humanPool[0];
      sheriffId = humanPool[1] || botIds[0] || humanPool[0];
    }

    allIds.forEach((id, idx) => {
      roles[id] = id === murdererId ? 'murderer' : id === sheriffId ? 'sheriff' : 'innocent';
      spawns[id] = shuffledSpawns[idx % shuffledSpawns.length];
    });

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
        suitAccent: SUIT_ACCENTS[(i + 1) % SUIT_ACCENTS.length],
        targetWaypoint: bestWp,
        attackCooldown: 4.5 + Math.random() * 4,
        swingAnim: 0,
      };
    });

    return { roles, spawns, fillBots: state.fillWithBots, bots };
  },

  applySyncedRoundStart: (payload) => {
    const state = get();
    const myRole: Role = payload.roles[state.playerId] || 'innocent';
    const mySpawn = payload.spawns[state.playerId] || SPAWN_POINTS[0];

    // Build live remote human operatives from Presence + synced spawns/roles
    const remotes: Operative[] = state.lobbyMembers
      .filter((m) => m.id !== state.playerId)
      .map((m) => {
        const sp = payload.spawns[m.id] || SPAWN_POINTS[1];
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
          suitAccent: m.accent,
        };
      });

    soundEngine.playRoleReveal(myRole);

    set({
      phase: 'role_reveal',
      playerRole: myRole,
      playerAlive: true,
      playerPos: [mySpawn[0], 0.0, mySpawn[2]],
      playerYaw: Math.atan2(-mySpawn[0], -mySpawn[2]),
      playerPitch: 0,
      weaponEquipped: myRole !== 'innocent',
      coinsCollected: 0,
      roundTimeLeft: 180,
      roundWinner: null,
      roundReason: '',
      damageFlash: 0,
      operatives: [...remotes, ...payload.bots],
      coins: COIN_SPAWNS.map((pos, idx) => ({ id: `coin_${idx}`, position: pos, collected: false })),
      droppedGun: { position: [0, 0.3, 0], active: false },
      thrownKnives: [],
      tracers: [],
      killFeed: [
        {
          id: randomId(),
          text: `Floor 24 Match Started — ${remotes.length + 1} Players${payload.bots.length ? ` + ${payload.bots.length} Bots` : ''}`,
          accent: 'gold',
          timestamp: performance.now(),
        },
      ],
    });

    setTimeout(() => {
      if (get().phase === 'role_reveal') {
        set({ phase: 'playing' });
      }
    }, 2600);
  },

  startRound: () => {
    const payload = get().buildRoundPayload();
    get().applySyncedRoundStart(payload);
    return payload;
  },

  returnToMenu: () => set({ phase: 'menu', pointerLocked: false }),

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

  pickupDroppedGun: (pickerId, pickerName) => {
    const s = get();
    if (!s.droppedGun.active) return;
    const isLocal = !pickerId || pickerId === s.playerId;

    if (isLocal) {
      if (!s.playerAlive || s.playerRole !== 'innocent') return;
      soundEngine.playRoleReveal('sheriff');
      set({
        playerRole: 'sheriff',
        weaponEquipped: true,
        droppedGun: { ...s.droppedGun, active: false },
      });
      get().pushKillFeed(`${s.playerName} recovered the Sheriff's Service Pistol!`, 'blue');
    } else {
      set({
        droppedGun: { ...s.droppedGun, active: false },
        operatives: s.operatives.map((o) =>
          o.id === pickerId ? { ...o, role: 'sheriff', weaponEquipped: true } : o
        ),
      });
      get().pushKillFeed(`${pickerName || 'An operative'} recovered the Sheriff's Service Pistol!`, 'blue');
    }
  },

  eliminateTarget: (targetId, killerName, method) => {
    const s = get();
    const target = s.operatives.find((o) => o.id === targetId);
    if (!target || !target.alive) return;

    soundEngine.playElimination();
    let newDroppedGun = s.droppedGun;
    if (target.role === 'sheriff') {
      newDroppedGun = {
        position: [target.position[0], 0.35, target.position[2]],
        active: true,
      };
    }

    const updatedOps = s.operatives.map((o) =>
      o.id === targetId ? { ...o, alive: false, speed: 0, deathTime: performance.now() } : o
    );

    const isSelfShotInnocent = killerName === s.playerName && s.playerRole === 'sheriff' && target.role === 'innocent';

    set({
      operatives: updatedOps,
      droppedGun: newDroppedGun,
      totalScore: killerName === s.playerName && !isSelfShotInnocent ? s.totalScore + 100 : s.totalScore,
    });

    if (target.role === 'murderer') {
      get().pushKillFeed(`${killerName} eliminated the Murderer (${target.name})!`, 'blue');
      set({
        phase: 'round_over',
        roundWinner: 'innocents',
        roundReason: `${killerName} neutralized the Murderer on Floor 24.`,
      });
      return;
    }

    if (isSelfShotInnocent) {
      get().pushKillFeed(`Wrong target! ${s.playerName} shot an Innocent (${target.name}) and lost the badge!`, 'red');
      set({
        playerAlive: false,
        droppedGun: { position: [s.playerPos[0], 0.35, s.playerPos[2]], active: true },
        damageFlash: 1.0,
      });
      return;
    }

    const verb = method === 'gun' ? 'shot' : method === 'thrown_knife' ? 'threw a knife at' : 'eliminated';
    get().pushKillFeed(
      target.role === 'sheriff'
        ? `The Sheriff (${target.name}) was ${verb}! Pistol dropped!`
        : `${target.name} was ${verb}.`,
      target.role === 'sheriff' ? 'gold' : 'red'
    );

    const aliveNonMurderers =
      updatedOps.filter((o) => o.alive && o.role !== 'murderer').length +
      (get().playerAlive && s.playerRole !== 'murderer' ? 1 : 0);

    if (aliveNonMurderers === 0) {
      set({
        phase: 'round_over',
        roundWinner: 'murderer',
        roundReason: 'Every witness on Floor 24 has been silenced.',
      });
    }
  },

  eliminateLocalPlayer: (killerName) => {
    const s = get();
    if (!s.playerAlive || s.phase !== 'playing') return;
    soundEngine.playElimination();

    let newDroppedGun = s.droppedGun;
    if (s.playerRole === 'sheriff') {
      newDroppedGun = { position: [s.playerPos[0], 0.35, s.playerPos[2]], active: true };
    }

    set({
      playerAlive: false,
      damageFlash: 1.0,
      droppedGun: newDroppedGun,
    });

    get().pushKillFeed(`${s.playerName} was eliminated by ${killerName}!`, 'red');

    if (s.playerRole === 'murderer') {
      set({
        phase: 'round_over',
        roundWinner: 'innocents',
        roundReason: `${killerName} took down the Murderer!`,
      });
    } else {
      const aliveNonMurderers = s.operatives.filter((o) => o.alive && o.role !== 'murderer').length;
      if (aliveNonMurderers === 0) {
        set({
          phase: 'round_over',
          roundWinner: 'murderer',
          roundReason: 'The Murderer wiped out Floor 24.',
        });
      } else if (s.onlineCount <= 1) {
        setTimeout(() => {
          const cur = get();
          if (cur.phase === 'playing' && !cur.playerAlive) {
            set({
              phase: 'round_over',
              roundWinner: 'murderer',
              roundReason: `You were eliminated by ${killerName} on Floor 24.`,
            });
          }
        }, 2800);
      }
    }
  },

  upsertRemoteOperative: (op) =>
    set((s) => {
      const idx = s.operatives.findIndex((o) => o.id === op.id);
      if (idx === -1) {
        return {
          operatives: [
            ...s.operatives,
            {
              id: op.id,
              name: op.name || 'Operative',
              role: op.role || 'innocent',
              isBot: false,
              alive: op.alive ?? true,
              position: op.position || [0, 0, 3.5],
              yaw: op.yaw || 0,
              speed: op.speed || 0,
              weaponEquipped: op.weaponEquipped ?? false,
              suitAccent: op.suitAccent || '#38bdf8',
            },
          ],
        };
      }
      const next = [...s.operatives];
      next[idx] = { ...next[idx], ...op };
      return { operatives: next };
    }),

  removeRemoteOperative: (id) =>
    set((s) => ({ operatives: s.operatives.filter((o) => o.id !== id) })),

  tickRound: (dt) => {
    const s = get();
    const now = performance.now();

    const tracers = s.tracers.filter((t) => now - t.createdAt < 180);
    const damageFlash = Math.max(0, s.damageFlash - dt * 1.8);

    const survivingKnives: ThrownKnife[] = [];
    for (const k of s.thrownKnives) {
      if (now - k.createdAt > 2400) continue;
      const nx = k.position[0] + k.velocity[0] * dt;
      const ny = k.position[1] + k.velocity[1] * dt - 0.8 * dt;
      const nz = k.position[2] + k.velocity[2] * dt;
      if (nx < -12.8 || nx > 12.8 || nz < -8.8 || nz > 8.8 || ny < 0.05 || ny > 3.2) continue;

      let hit = false;
      if (k.ownerId === s.playerId) {
        for (const op of s.operatives) {
          if (!op.alive || op.id === k.ownerId) continue;
          const d = Math.hypot(op.position[0] - nx, op.position[2] - nz);
          if (d < 0.72 && Math.abs(ny - 1.05) < 0.9) {
            get().eliminateTarget(op.id, s.playerName, 'thrown_knife');
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        survivingKnives.push({ ...k, position: [nx, ny, nz] });
      }
    }

    if (s.phase !== 'playing') {
      if (tracers.length !== s.tracers.length || damageFlash !== s.damageFlash) {
        set({ tracers, damageFlash, thrownKnives: survivingKnives });
      }
      return;
    }

    const nextTime = Math.max(0, s.roundTimeLeft - dt);
    if (nextTime <= 0) {
      set({
        roundTimeLeft: 0,
        phase: 'round_over',
        roundWinner: 'innocents',
        roundReason: 'Time expired — Security lockdown arrived and Innocents survived!',
        tracers,
        damageFlash,
        thrownKnives: survivingKnives,
      });
      return;
    }

    set({ roundTimeLeft: nextTime, tracers, damageFlash, thrownKnives: survivingKnives });
  },

  updateBots: (dt) => {
    const s = get();
    if (s.phase !== 'playing') return;
    // Only the Room Host simulates bots (prevents bot desync in multiplayer!)
    if (s.onlineConnected && s.hostId !== s.playerId) return;

    let changed = false;
    const ops = s.operatives.map((op) => ({ ...op }));

    for (const bot of ops) {
      if (!bot.isBot || !bot.alive) continue;
      changed = true;

      if (bot.swingAnim && bot.swingAnim > 0) {
        bot.swingAnim = Math.max(0, bot.swingAnim - dt * 3.5);
      }
      if (bot.attackCooldown && bot.attackCooldown > 0) {
        bot.attackCooldown = Math.max(0, bot.attackCooldown - dt);
      }

      const wpIdx = bot.targetWaypoint ?? 0;
      const wp = WAYPOINTS[wpIdx] || WAYPOINTS[0];
      let tx = wp.pos[0];
      let tz = wp.pos[2];
      let moveSpeed = bot.role === 'murderer' ? 3.25 : 2.55;

      if (bot.role === 'murderer') {
        let closestDist = 999;
        let victimPos: [number, number, number] | null = null;
        let victimId: string | null = null;

        if (s.playerAlive && s.playerRole !== 'murderer') {
          const dp = Math.hypot(s.playerPos[0] - bot.position[0], s.playerPos[2] - bot.position[2]);
          if (dp < closestDist) {
            closestDist = dp;
            victimPos = s.playerPos;
            victimId = '__LOCAL__';
          }
        }
        for (const other of ops) {
          if (!other.alive || other.id === bot.id) continue;
          const d = Math.hypot(other.position[0] - bot.position[0], other.position[2] - bot.position[2]);
          if (d < closestDist) {
            closestDist = d;
            victimPos = other.position;
            victimId = other.id;
          }
        }

        bot.weaponEquipped = closestDist < 5.5;
        if (victimPos && closestDist < 4.5 && (bot.attackCooldown ?? 0) <= 0) {
          tx = victimPos[0];
          tz = victimPos[2];
          moveSpeed = 3.7;
          if (closestDist < 1.35) {
            bot.swingAnim = 1.0;
            bot.attackCooldown = 6.5;
            soundEngine.playKnifeSlash();
            if (victimId === '__LOCAL__') {
              get().eliminateLocalPlayer(bot.name);
            } else if (victimId) {
              get().eliminateTarget(victimId, bot.name, 'knife');
            }
          }
        }
      }

      if (bot.role === 'sheriff') {
        const murdererOp = ops.find((o) => o.alive && o.role === 'murderer');
        const murdererIsPlayer = s.playerAlive && s.playerRole === 'murderer';
        let mPos: [number, number, number] | null = null;
        let mArmed = false;
        let mIsLocal = false;

        if (murdererIsPlayer) {
          mPos = s.playerPos;
          mArmed = s.weaponEquipped;
          mIsLocal = true;
        } else if (murdererOp) {
          mPos = murdererOp.position;
          mArmed = murdererOp.weaponEquipped;
        }

        if (mPos) {
          const dm = Math.hypot(mPos[0] - bot.position[0], mPos[2] - bot.position[2]);
          bot.weaponEquipped = mArmed && dm < 10.5;
          if (mArmed && dm < 8.5 && (bot.attackCooldown ?? 0) <= 0) {
            bot.yaw = Math.atan2(mPos[0] - bot.position[0], mPos[2] - bot.position[2]);
            bot.attackCooldown = 4.2;
            soundEngine.playGunshot();
            get().addTracer([bot.position[0], 1.45, bot.position[2]], [mPos[0], 1.35, mPos[2]]);
            if (Math.random() < 0.48) {
              if (mIsLocal) {
                get().eliminateLocalPlayer(`${bot.name} (Sheriff)`);
              } else if (murdererOp) {
                get().eliminateTarget(murdererOp.id, `${bot.name} (Sheriff)`, 'gun');
              }
            }
          }
        }
      }

      const dx = tx - bot.position[0];
      const dz = tz - bot.position[2];
      const dist = Math.hypot(dx, dz);

      if (dist < 0.45) {
        const neighbors = wp.neighbors;
        bot.targetWaypoint = neighbors[Math.floor(Math.random() * neighbors.length)];
        bot.speed = 0.2;
      } else {
        const step = Math.min(dist, moveSpeed * dt);
        bot.position = [
          bot.position[0] + (dx / dist) * step,
          0.0,
          bot.position[2] + (dz / dist) * step,
        ];
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * Math.min(1, dt * 8);
        bot.speed = moveSpeed;
      }
    }

    if (changed) {
      set({ operatives: ops });
    }
  },
}));
