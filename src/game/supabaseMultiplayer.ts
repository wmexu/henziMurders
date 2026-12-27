import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { LobbyMember, SyncedRoundPayload, useGameStore } from './store';
import { soundEngine } from './sound';

/**
 * Ultra-Low-Latency Supabase Realtime Broadcast (20Hz quantized WebSockets, ZERO Postgres writes)
 * + Presence Lobby Roster + Deterministic Host Sync + Live RTT Ping Telemetry.
 * Region: eu-central-1 (Frankfurt)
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
        worker: true, // Prevents browser tab throttling from dropping WS heartbeats!
      },
    });
  }
  return client;
}

export function connectRoom(roomCode: string) {
  const cleanCode = roomCode.toUpperCase().trim() || 'FLOOR24';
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

  // 1. Presence: Live lobby roster + automatic deterministic Host election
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
          joinedAt: entry.joinedAt || Date.now(),
        });
      }
    }
    const st = useGameStore.getState();
    st.setLobbyMembers(members);
    st.setOnlineStatus(true, Math.max(1, members.length));

    // Upsert all remote human operatives so they appear immediately if mid-round
    for (const m of members) {
      if (m.id === st.playerId) continue;
      st.upsertRemoteOperative({
        id: m.id,
        name: m.name,
        suitAccent: m.accent,
        isBot: false,
      });
    }
  });

  channel.on('presence', { event: 'leave' }, ({ key }) => {
    if (key) useGameStore.getState().removeRemoteOperative(key);
  });

  // 2. High-frequency 20Hz quantized movement packets (~65 bytes, zero DB touch!)
  channel.on('broadcast', { event: 'mv' }, ({ payload }) => {
    if (!payload || payload.i === useGameStore.getState().playerId) return;
    useGameStore.getState().upsertRemoteOperative({
      id: payload.i,
      position: payload.p,
      yaw: payload.y,
      speed: payload.s,
      weaponEquipped: Boolean(payload.a),
      alive: Boolean(payload.l),
      isBot: false,
    });
  });

  // 3. Host bot snapshot broadcast (10Hz) so non-hosts see bots smoothly in sync!
  channel.on('broadcast', { event: 'bots' }, ({ payload }) => {
    const st = useGameStore.getState();
    if (!payload?.b || st.hostId === st.playerId) return;
    for (const b of payload.b as Array<{ i: string; p: [number, number, number]; y: number; s: number; a: number; l: number }>) {
      st.upsertRemoteOperative({
        id: b.i,
        position: b.p,
        yaw: b.y,
        speed: b.s,
        weaponEquipped: Boolean(b.a),
        alive: Boolean(b.l),
        isBot: true,
      });
    }
  });

  // 4. Synchronized Match Start from Room Host
  channel.on('broadcast', { event: 'round_start' }, ({ payload }) => {
    if (!payload) return;
    useGameStore.getState().applySyncedRoundStart(payload as SyncedRoundPayload);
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
      s.eliminateLocalPlayer(payload.killerName);
    } else {
      s.eliminateTarget(payload.targetId, payload.killerName, payload.method || 'gun');
    }
  });

  // 6. Pure WebSocket Realtime RTT Ping (ack: true on dedicated lightweight channel — 0 CORS, 0 HTTP!)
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
      const s = useGameStore.getState();
      await channel.track({
        id: s.playerId,
        name: s.playerName,
        accent: s.playerAccent,
        joinedAt: s.playerJoinedAt,
      });
      s.setOnlineStatus(true, Math.max(1, s.lobbyMembers.length));

      // 20 Hz (50ms) Adaptive Delta-Skipped Broadcast Loop!
      let lastX = 0;
      let lastY = 0;
      let lastZ = 0;
      let lastYaw = 0;
      let lastArmed = false;
      let idleTicks = 0;
      let botTick = 0;

      broadcastTimer = window.setInterval(() => {
        const cur = useGameStore.getState();
        if (cur.phase !== 'playing') return;

        const [px, py, pz] = cur.playerPos;
        const dx = px - lastX;
        const dy = py - lastY;
        const dz = pz - lastZ;
        const moved = Math.hypot(dx, dy, dz) > 0.015 || Math.abs(cur.playerYaw - lastYaw) > 0.02 || cur.weaponEquipped !== lastArmed;

        idleTicks++;
        if (moved || idleTicks >= 10) {
          const speed = q2(Math.hypot(dx, dz) * 20);
          lastX = px;
          lastY = py;
          lastZ = pz;
          lastYaw = cur.playerYaw;
          lastArmed = cur.weaponEquipped;
          idleTicks = 0;

          // Compact ~65-byte WebSocket packet (no Postgres writes!)
          channel.send({
            type: 'broadcast',
            event: 'mv',
            payload: {
              i: cur.playerId,
              p: [q2(px), q2(py), q2(pz)],
              y: q2(cur.playerYaw),
              s: speed,
              a: cur.weaponEquipped ? 1 : 0,
              l: cur.playerAlive ? 1 : 0,
            },
          });
        }

        // If Room Host + >1 human online, broadcast bot positions cleanly at 10Hz (every 2nd tick)
        botTick++;
        if (botTick % 2 === 0 && cur.onlineCount > 1 && cur.hostId === cur.playerId) {
          const bots = cur.operatives.filter((o) => o.isBot);
          if (bots.length > 0) {
            channel.send({
              type: 'broadcast',
              event: 'bots',
              payload: {
                b: bots.map((b) => ({
                  i: b.id,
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

export async function updatePresenceName(name: string) {
  if (!activeChannel) return;
  const s = useGameStore.getState();
  await activeChannel.track({
    id: s.playerId,
    name,
    accent: s.playerAccent,
    joinedAt: s.playerJoinedAt,
  });
}

export function broadcastRoundStart(payload: SyncedRoundPayload) {
  activeChannel?.send({ type: 'broadcast', event: 'round_start', payload });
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

export function disconnectRoom() {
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
}
