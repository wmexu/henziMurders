import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { LobbyMember, SyncedRoundPayload, useGameStore } from './store';
import { ACCESSORY_CYCLE, Operative, Role, RoundStatRow, ServerConfig } from './types';
import { soundEngine } from './sound';
import { registerChatBroadcaster, useChatStore } from './chatStore';

/**
 * Pure WebSocket Supabase Realtime Multiplayer Engine:
 * 1. Global Public Server Directory (`henzi_directory` Presence — live public servers!)
 * 2. Per-Room 20Hz Quantized Broadcast + Presence (`henzi:<CODE>`)
 * 3. Pure WebSocket ACK RTT Ping (`henzi_ping:<ID>`, 0 CORS, 0 Postgres writes!)
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_KEY &&
    !SUPABASE_URL.includes('YOUR_PROJECT_REF') &&
    !SUPABASE_KEY.includes('YOUR_SUPABASE')
);

let client: SupabaseClient | null = null;
let directoryChannel: RealtimeChannel | null = null;
let directorySubscribed = false;
let pendingAdvertisedServer: ServerConfig | null = null;
const liveBroadcastServers = new Map<string, { cfg: ServerConfig; seenAt: number }>();
let hostDirectoryHeartbeat: number | null = null;
let activeChannel: RealtimeChannel | null = null;
let pingChannel: RealtimeChannel | null = null;
let activeRoomName: string | null = null;
let broadcastTimer: number | null = null;
let pingTimer: number | null = null;

const q2 = (n: number) => Math.round(n * 100) / 100;

function getClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
      realtime: {
        params: { eventsPerSecond: 30 },
        worker: true,
      },
    });
  }
  return client;
}

function publishMergedDirectory() {
  const map = new Map<string, ServerConfig>();
  const now = Date.now();

  // 1. Collect all servers currently tracked in Realtime Presence
  if (directoryChannel) {
    const raw = directoryChannel.presenceState<ServerConfig>();
    for (const k of Object.keys(raw)) {
      const entry = raw[k]?.[0];
      if (entry && entry.code && entry.isPublic) {
        map.set(entry.code, entry);
      }
    }
  }

  // 2. Merge fresh Broadcast announcements (catches new servers instantly even before Presence sync!)
  for (const [code, item] of liveBroadcastServers.entries()) {
    if (now - item.seenAt > 12000) {
      liveBroadcastServers.delete(code);
      continue;
    }
    if (item.cfg.isPublic) {
      const existing = map.get(code);
      if (!existing || item.cfg.playerCount >= existing.playerCount) {
        map.set(code, item.cfg);
      }
    }
  }

  useGameStore.getState().setPublicServers(Array.from(map.values()));
}

/** Subscribe to global public server directory on Home / Servers screens (auto-updates live!) */
export function connectServerDirectory() {
  const sb = getClient();
  if (!sb) return;
  if (directoryChannel) {
    publishMergedDirectory();
    return;
  }

  const dir = sb.channel('henzi_directory', {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: useGameStore.getState().playerId },
    },
  });

  dir.on('presence', { event: 'sync' }, publishMergedDirectory);
  dir.on('presence', { event: 'join' }, publishMergedDirectory);
  dir.on('presence', { event: 'leave' }, publishMergedDirectory);

  // Instant server discovery via Broadcast ping/announce
  dir.on('broadcast', { event: 'dir_ping' }, () => {
    if (pendingAdvertisedServer && pendingAdvertisedServer.isPublic) {
      dir.send({ type: 'broadcast', event: 'dir_srv', payload: pendingAdvertisedServer });
    }
  });

  dir.on('broadcast', { event: 'dir_srv' }, ({ payload }) => {
    const cfg = payload as ServerConfig | undefined;
    if (cfg && cfg.code && cfg.isPublic) {
      liveBroadcastServers.set(cfg.code, { cfg, seenAt: Date.now() });
      publishMergedDirectory();
    }
  });

  dir.on('broadcast', { event: 'dir_bye' }, ({ payload }) => {
    if (payload?.code) {
      liveBroadcastServers.delete(payload.code);
      publishMergedDirectory();
    }
  });

  dir.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      directorySubscribed = true;
      if (pendingAdvertisedServer && pendingAdvertisedServer.isPublic) {
        try {
          await dir.track(pendingAdvertisedServer);
          dir.send({ type: 'broadcast', event: 'dir_srv', payload: pendingAdvertisedServer });
        } catch {
          // ignore transient state
        }
      }
      // Immediately ask all live public hosts to announce themselves!
      dir.send({ type: 'broadcast', event: 'dir_ping', payload: {} });
      publishMergedDirectory();
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
      directorySubscribed = false;
    }
  });

  directoryChannel = dir;
}

/** Trigger an immediate auto-refresh query of all live public servers */
export function requestPublicServersRefresh() {
  if (!directoryChannel) {
    connectServerDirectory();
    return;
  }
  if (directorySubscribed) {
    directoryChannel.send({ type: 'broadcast', event: 'dir_ping', payload: {} });
  }
  publishMergedDirectory();
}

export async function advertisePublicServer(cfg: ServerConfig | null) {
  const prevCode = pendingAdvertisedServer?.code;
  pendingAdvertisedServer = cfg && cfg.isPublic ? cfg : null;

  if (hostDirectoryHeartbeat !== null) {
    window.clearInterval(hostDirectoryHeartbeat);
    hostDirectoryHeartbeat = null;
  }

  if (!directoryChannel) connectServerDirectory();
  if (!directoryChannel) return;

  if (pendingAdvertisedServer) {
    // Heartbeat every 4s while hosting a public server so newly opened clients see us immediately
    hostDirectoryHeartbeat = window.setInterval(() => {
      if (directoryChannel && directorySubscribed && pendingAdvertisedServer) {
        directoryChannel.send({ type: 'broadcast', event: 'dir_srv', payload: pendingAdvertisedServer });
      }
    }, 4000);
  }

  if (!directorySubscribed) return;

  try {
    if (pendingAdvertisedServer) {
      await directoryChannel.track(pendingAdvertisedServer);
      directoryChannel.send({ type: 'broadcast', event: 'dir_srv', payload: pendingAdvertisedServer });
    } else {
      await directoryChannel.untrack();
      if (prevCode) {
        directoryChannel.send({ type: 'broadcast', event: 'dir_bye', payload: { code: prevCode } });
      }
    }
  } catch {
    // ignore transient presence state
  }
}

export function connectRoom(serverCfg: ServerConfig) {
  const cleanCode = serverCfg.code.toUpperCase().trim() || 'FLOOR24';
  useChatStore.getState().setActiveRoom(`mm:${cleanCode}`, `${serverCfg.name} (${cleanCode})`);
  if (activeChannel && activeRoomName === cleanCode) return;

  disconnectRoom();
  const sb = getClient();
  const store = useGameStore.getState();

  if (!sb) {
    store.setOnlineStatus(false, 1);
    return;
  }

  activeRoomName = cleanCode;
  const channel = sb.channel(`henzi:${cleanCode}`, {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: store.playerId },
    },
  });

  let initialSyncSeen = false;
  let resolveInitialSync: (() => void) | null = null;
  const initialSyncPromise = new Promise<void>((res) => {
    resolveInitialSync = res;
  });

  // 1. Presence roster + Sticky First-Joiner Host election (NEVER steals Host on join; ONLY transfers on Host leave!)
  channel.on('presence', { event: 'sync' }, () => {
    const raw = channel.presenceState<LobbyMember>();
    const members: LobbyMember[] = [];
    for (const key of Object.keys(raw)) {
      const entry = raw[key]?.[0];
      if (entry) {
        members.push({
          id: entry.id || key,
          name: entry.name || 'Operative',
          accent: entry.accent || '#38bdf8',
          joinedAt: typeof entry.joinedAt === 'number' ? entry.joinedAt : Date.now(),
          joinSeq: typeof entry.joinSeq === 'number' && entry.joinSeq > 0 ? entry.joinSeq : Number.MAX_SAFE_INTEGER,
        });
      }
    }
    if (!initialSyncSeen) {
      initialSyncSeen = true;
      resolveInitialSync?.();
    }
    const st = useGameStore.getState();
    // Only commit lobby roster once there is at least 1 tracked member (prevents premature self-lock before we track!)
    if (members.length > 0) {
      st.setLobbyMembers(members);
      st.setOnlineStatus(true, Math.max(1, members.length));
    }

    // If we are the confirmed Host, broadcast our authoritative host_sync + slotMap so newcomers ALWAYS respect our Host status!
    const updated = useGameStore.getState();
    if (updated.hostLocked && updated.hostId === updated.playerId && members.some((m) => m.id === updated.playerId)) {
      const tenureMs = updated.hostConfirmedAt > 0 ? Math.round(performance.now() - updated.hostConfirmedAt) : 0;
      channel.send({
        type: 'broadcast',
        event: 'host_sync',
        payload: { hostId: updated.playerId, tenureMs },
      });
      channel.send({
        type: 'broadcast',
        event: 'roster',
        payload: { slots: updated.slotMap },
      });
      if (updated.activeServer.isPublic) {
        void advertisePublicServer({
          ...updated.activeServer,
          hostName: updated.playerName,
          playerCount: Math.max(1, members.length),
        });
      }
    }

    for (const m of members) {
      if (m.id === updated.playerId) continue;
      const slot = updated.slotMap[m.id];
      updated.upsertRemoteOperative({
        id: m.id,
        name: m.name,
        suitAccent: m.accent,
        accessory: slot !== undefined ? ACCESSORY_CYCLE[slot % ACCESSORY_CYCLE.length] : undefined,
        isBot: false,
      });
    }
  });

  // Authoritative Host Claim Sync (prevents any late-joiner or clock-skew host takeover!)
  channel.on('broadcast', { event: 'host_sync' }, ({ payload }) => {
    if (typeof payload?.hostId === 'string') {
      const yielded = useGameStore
        .getState()
        .applyAuthoritativeHost(payload.hostId, typeof payload.tenureMs === 'number' ? payload.tenureMs : 0);
      // If we yielded during a simultaneous-join race, bump our presence joinSeq so future joiners see the true order
      if (yielded) {
        const cur = useGameStore.getState();
        const maxSeq = cur.lobbyMembers.reduce((mx, m) => Math.max(mx, m.joinSeq < 1_000_000 ? m.joinSeq : 1), 1);
        if (cur.playerJoinSeq <= 1 && payload.hostId !== cur.playerId) {
          const nextSeq = maxSeq + 1;
          cur.setPlayerJoinSeq(nextSeq);
          void channel.track({
            id: cur.playerId,
            name: cur.playerName,
            accent: cur.playerAccent,
            joinedAt: cur.playerJoinedAt,
            joinSeq: nextSeq,
          });
        }
      }
    }
  });

  // Authoritative Host Roster Slot Sync (guarantees identical Fedora/Glasses/Scarf on EVERY client!)
  channel.on('broadcast', { event: 'roster' }, ({ payload }) => {
    const st = useGameStore.getState();
    if (!payload?.slots || st.hostId === st.playerId) return;
    st.applyAuthoritativeSlots(payload.slots as Record<string, number>);
  });

  channel.on('presence', { event: 'leave' }, ({ key }) => {
    if (key) useGameStore.getState().removeRemoteOperative(key);
  });

  // 2. 20Hz quantized movement packets (carries exact name + accessory index -> 0% skin desync!)
  channel.on('broadcast', { event: 'mv' }, ({ payload }) => {
    if (!payload || payload.i === useGameStore.getState().playerId) return;
    const acc =
      typeof payload.k === 'number'
        ? ACCESSORY_CYCLE[((payload.k % ACCESSORY_CYCLE.length) + ACCESSORY_CYCLE.length) % ACCESSORY_CYCLE.length]
        : undefined;
    useGameStore.getState().upsertRemoteOperative({
      id: payload.i,
      name: typeof payload.n === 'string' ? payload.n : undefined,
      position: payload.p,
      yaw: payload.y,
      speed: payload.s,
      weaponEquipped: Boolean(payload.a),
      holdingExtinguisher: Boolean(payload.x),
      sprayingExtinguisher: Boolean(payload.sp),
      crouching: Boolean(payload.c),
      alive: Boolean(payload.l),
      accessory: acc,
      isBot: false,
    });
  });

  // 3. Host bot snapshot broadcast (10Hz — includes authoritative bot name, role, skin index & tie color!)
  channel.on('broadcast', { event: 'bots' }, ({ payload }) => {
    const st = useGameStore.getState();
    if (!payload?.b || st.hostId === st.playerId) return;
    for (const b of payload.b as Array<{
      i: string;
      n?: string;
      r?: Role;
      k?: number;
      t?: string;
      p: [number, number, number];
      y: number;
      s: number;
      a: number;
      l: number;
    }>) {
      const acc =
        typeof b.k === 'number'
          ? ACCESSORY_CYCLE[((b.k % ACCESSORY_CYCLE.length) + ACCESSORY_CYCLE.length) % ACCESSORY_CYCLE.length]
          : undefined;
      st.upsertRemoteOperative({
        id: b.i,
        name: b.n,
        role: b.r,
        accessory: acc,
        suitAccent: b.t,
        position: b.p,
        yaw: b.y,
        speed: b.s,
        weaponEquipped: Boolean(b.a),
        alive: Boolean(b.l),
        isBot: true,
      });
    }
  });

  // 4. Synchronized MM2 Phase Transitions (Disco -> Blackout -> Round Start -> Round Over)
  channel.on('broadcast', { event: 'disco_start' }, ({ payload }) => {
    const bots = Array.isArray(payload?.bots) ? (payload.bots as Operative[]) : undefined;
    useGameStore.getState().startDiscoLobby(bots);
  });

  channel.on('broadcast', { event: 'blackout_start' }, () => {
    useGameStore.getState().triggerBlackout();
  });

  channel.on('broadcast', { event: 'round_start' }, ({ payload }) => {
    if (!payload) return;
    useGameStore.getState().applySyncedRoundStart(payload as SyncedRoundPayload);
  });

  channel.on('broadcast', { event: 'round_over' }, ({ payload }) => {
    if (!payload) return;
    useGameStore
      .getState()
      .applySyncedRoundOver(
        payload.winner === 'murderer' ? 'murderer' : 'innocents',
        typeof payload.reason === 'string' ? payload.reason : 'Round complete.',
        Array.isArray(payload.stats) ? (payload.stats as RoundStatRow[]) : []
      );
  });

  // Anti-stuck phase failsafe heartbeat: if a Guest ever missed disco_start after round_over, auto-recover immediately!
  channel.on('broadcast', { event: 'phase_sync' }, ({ payload }) => {
    const st = useGameStore.getState();
    if (!payload || st.hostId === st.playerId) return;
    if (st.phase === 'round_over' && st.phaseTimer <= 0.1) {
      if (payload.ph === 'disco_lobby') {
        st.startDiscoLobby(Array.isArray(payload.bots) ? (payload.bots as Operative[]) : undefined);
      } else if (payload.ph === 'blackout') {
        st.triggerBlackout();
      }
    }
  });

  // 5. Real-time Combat & World Events
  channel.on('broadcast', { event: 'shoot' }, ({ payload }) => {
    if (!payload) return;
    soundEngine.playGunshot();
    useGameStore.getState().addTracer(payload.from, payload.to);
  });

  channel.on('broadcast', { event: 'knife_throw' }, ({ payload }) => {
    if (!payload) return;
    soundEngine.playKnifeSlash();
    useGameStore.getState().spawnThrownKnife(payload.pos, payload.dir, payload.ownerId);
  });

  channel.on('broadcast', { event: 'coin' }, ({ payload }) => {
    if (!payload?.coinId) return;
    useGameStore.getState().collectCoin(payload.coinId, true);
  });

  channel.on('broadcast', { event: 'gun_pickup' }, ({ payload }) => {
    if (!payload) return;
    useGameStore.getState().pickupDroppedGun(payload.pickerId, payload.pickerName);
  });

  channel.on('broadcast', { event: 'elim' }, ({ payload }) => {
    if (!payload) return;
    const s = useGameStore.getState();
    if (payload.targetId === s.playerId) {
      s.eliminateLocalPlayer(payload.killerName, broadcastRoundOver);
    } else {
      s.eliminateTarget(payload.targetId, payload.killerName, payload.method || 'gun', {
        onRoundOver: broadcastRoundOver,
      });
    }
  });

  // Synced Office Fire Emergency across ALL connected players!
  channel.on('broadcast', { event: 'fire_alarm' }, () => {
    useGameStore.getState().triggerFireAlarm(true);
  });

  channel.on('broadcast', { event: 'fire_dmg' }, ({ payload }) => {
    if (!payload?.fireId) return;
    useGameStore.getState().syncFireState(payload.fireId, payload.health, Boolean(payload.extinguished));
  });

  // Live Roblox-style multiplayer text chat sync (0ms WebSocket broadcast!)
  channel.on('broadcast', { event: 'chat' }, ({ payload }) => {
    if (!payload || typeof payload.text !== 'string') return;
    useChatStore
      .getState()
      .addMessage(
        typeof payload.sender === 'string' ? payload.sender : 'Player',
        payload.text,
        typeof payload.color === 'string' ? payload.color : '#ffffff',
        false
      );
  });

  registerChatBroadcaster((sender, text, color) => {
    activeChannel?.send({
      type: 'broadcast',
      event: 'chat',
      payload: { sender, text, color },
    });
  });

  // 6. Pure WebSocket RTT Ping (0 CORS, 0 HTTP)
  const pChan = sb.channel(`henzi_ping:${store.playerId}`, {
    config: { broadcast: { self: false, ack: true } },
  });
  pingChannel = pChan;
  pChan.subscribe((st) => {
    if (st === 'SUBSCRIBED') {
      const runWsPing = async () => {
        if (!pingChannel) return;
        const t0 = performance.now();
        try {
          const res = await pingChannel.send({ type: 'broadcast', event: 'p', payload: {} });
          if (res === 'ok') {
            useGameStore.getState().setPingMs(Math.max(1, Math.round(performance.now() - t0)));
          }
        } catch {
          // ignore transient reconnect
        }
      };
      void runWsPing();
      pingTimer = window.setInterval(runWsPing, 4000);
    }
  });

  channel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      // Wait briefly (max 600ms, typically ~25ms) for initial room presence_state so we assign monotonic joinSeq = max + 1!
      await Promise.race([
        initialSyncPromise,
        new Promise<void>((res) => window.setTimeout(res, 600)),
      ]);
      if (activeChannel !== channel) return;

      const existingRaw = channel.presenceState<LobbyMember>();
      let maxSeq = 0;
      for (const k of Object.keys(existingRaw)) {
        const e = existingRaw[k]?.[0];
        if (e && typeof e.joinSeq === 'number' && e.joinSeq < 1_000_000) {
          if (e.joinSeq > maxSeq) maxSeq = e.joinSeq;
        } else if (e) {
          maxSeq = Math.max(maxSeq, 1);
        }
      }
      const myJoinSeq = maxSeq + 1;

      const s = useGameStore.getState();
      s.setPlayerJoinSeq(myJoinSeq);
      await channel.track({
        id: s.playerId,
        name: s.playerName,
        accent: s.playerAccent,
        joinedAt: s.playerJoinedAt,
        joinSeq: myJoinSeq,
      });
      s.setOnlineStatus(true, Math.max(1, s.lobbyMembers.length));

      let lastX = 0;
      let lastY = 0;
      let lastZ = 0;
      let lastYaw = 0;
      let lastArmed = false;
      let lastExt = false;
      let lastSpray = false;
      let lastCrouch = false;
      let idleTicks = 0;
      let botTick = 0;

      broadcastTimer = window.setInterval(() => {
        const cur = useGameStore.getState();
        if (cur.screen !== 'in_server') return;

        const [px, py, pz] = cur.playerPos;
        const dx = px - lastX;
        const dy = py - lastY;
        const dz = pz - lastZ;
        const holdingExt = cur.activeSlot === 'extinguisher';
        const moved =
          Math.hypot(dx, dy, dz) > 0.015 ||
          Math.abs(cur.playerYaw - lastYaw) > 0.02 ||
          cur.weaponEquipped !== lastArmed ||
          holdingExt !== lastExt ||
          cur.isSprayingExtinguisher !== lastSpray ||
          cur.playerCrouching !== lastCrouch;

        idleTicks++;
        if (moved || idleTicks >= 10) {
          const speed = cur.escapeMenuOpen ? 0 : q2(Math.hypot(dx, dz) * 20);
          lastX = px;
          lastY = py;
          lastZ = pz;
          lastYaw = cur.playerYaw;
          lastArmed = cur.weaponEquipped;
          lastExt = holdingExt;
          lastSpray = cur.isSprayingExtinguisher;
          lastCrouch = cur.playerCrouching;
          idleTicks = 0;

          const accIdx = Math.max(0, ACCESSORY_CYCLE.indexOf(cur.playerAccessory));
          channel.send({
            type: 'broadcast',
            event: 'mv',
            payload: {
              i: cur.playerId,
              n: cur.playerName,
              k: accIdx,
              p: [q2(px), q2(py), q2(pz)],
              // Camera forward is -Z at yaw=0 while character_agent.glb faces +Z -> add Math.PI so remote players face where they look!
              y: q2(cur.playerYaw + Math.PI),
              s: speed,
              a: cur.weaponEquipped ? 1 : 0,
              x: holdingExt ? 1 : 0,
              sp: cur.isSprayingExtinguisher ? 1 : 0,
              c: cur.playerCrouching ? 1 : 0,
              l: cur.playerAlive ? 1 : 0,
            },
          });
        }

        botTick++;
        // Host periodically broadcasts authoritative roster slots + anti-stuck phase sync!
        if (botTick % 40 === 0 && cur.onlineCount > 1 && cur.hostId === cur.playerId) {
          channel.send({
            type: 'broadcast',
            event: 'phase_sync',
            payload: {
              ph: cur.phase,
              bots: cur.phase === 'disco_lobby' ? cur.operatives.filter((o) => o.isBot) : undefined,
            },
          });
        }
        if (botTick % 60 === 0 && cur.onlineCount > 1 && cur.hostId === cur.playerId) {
          channel.send({
            type: 'broadcast',
            event: 'roster',
            payload: { slots: cur.slotMap },
          });
        }
        if (botTick % 2 === 0 && cur.onlineCount > 1 && cur.hostId === cur.playerId) {
          const bots = cur.operatives.filter((o) => o.isBot);
          if (bots.length > 0) {
            channel.send({
              type: 'broadcast',
              event: 'bots',
              payload: {
                b: bots.map((b) => ({
                  i: b.id,
                  n: b.name,
                  r: b.role,
                  k: Math.max(0, ACCESSORY_CYCLE.indexOf(b.accessory ?? 'none')),
                  t: b.suitAccent,
                  p: [q2(b.position[0]), q2(b.position[1]), q2(b.position[2])],
                  y: q2(b.yaw),
                  s: q2(b.speed),
                  a: b.weaponEquipped ? 1 : 0,
                  l: b.alive ? 1 : 0,
                })),
              },
            });
          }
        }
      }, 50);
    }
  });

  activeChannel = channel;
}

export function broadcastDiscoStart() {
  const bots = useGameStore.getState().operatives.filter((o) => o.isBot);
  activeChannel?.send({ type: 'broadcast', event: 'disco_start', payload: { bots } });
}

export function broadcastBlackoutStart() {
  activeChannel?.send({ type: 'broadcast', event: 'blackout_start', payload: {} });
}

export function broadcastRoundStart(payload: SyncedRoundPayload) {
  activeChannel?.send({ type: 'broadcast', event: 'round_start', payload });
}

export function broadcastRoundOver(winner: 'innocents' | 'murderer', reason: string, stats: RoundStatRow[]) {
  activeChannel?.send({ type: 'broadcast', event: 'round_over', payload: { winner, reason, stats } });
}

export function broadcastShot(from: [number, number, number], to: [number, number, number]) {
  activeChannel?.send({ type: 'broadcast', event: 'shoot', payload: { from, to } });
}

export function broadcastKnifeThrow(pos: [number, number, number], dir: [number, number, number], ownerId: string) {
  activeChannel?.send({ type: 'broadcast', event: 'knife_throw', payload: { pos, dir, ownerId } });
}

export function broadcastCoinCollect(coinId: string) {
  activeChannel?.send({ type: 'broadcast', event: 'coin', payload: { coinId } });
}

export function broadcastGunPickup(pickerId: string, pickerName: string) {
  activeChannel?.send({ type: 'broadcast', event: 'gun_pickup', payload: { pickerId, pickerName } });
}

export function broadcastElimination(targetId: string, killerName: string, method: string) {
  activeChannel?.send({ type: 'broadcast', event: 'elim', payload: { targetId, killerName, method } });
}

export function broadcastFireAlarm() {
  activeChannel?.send({ type: 'broadcast', event: 'fire_alarm', payload: {} });
}

export function broadcastFireDamage(fireId: string, health: number, extinguished: boolean) {
  activeChannel?.send({ type: 'broadcast', event: 'fire_dmg', payload: { fireId, health, extinguished } });
}

export function disconnectRoom() {
  registerChatBroadcaster(null);
  if (broadcastTimer !== null) {
    window.clearInterval(broadcastTimer);
    broadcastTimer = null;
  }
  if (pingTimer !== null) {
    window.clearInterval(pingTimer);
    pingTimer = null;
  }
  if (activeChannel) {
    activeChannel.unsubscribe();
    activeChannel = null;
  }
  if (pingChannel) {
    pingChannel.unsubscribe();
    pingChannel = null;
  }
  activeRoomName = null;
  void advertisePublicServer(null);
}
