import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { henziaRefs } from './henziaRefs';
import { CAR_PAINTS, useHenziaStore } from './henziaStore';
import { LobbyMember, useGameStore } from './store';
import { advertisePublicServer } from './supabaseMultiplayer';
import { AccessoryType, ServerConfig } from './types';

/**
 * HENZIA Pure WebSocket Supabase Realtime Multiplayer (ZERO Postgres writes!)
 * Integrated directly into the henziMurders platform:
 * - Shares global Public Server Directory (`henzi_directory`) with gameId: 'henzia'
 * - Syncs LobbyMembers / Host / OnlineCount into shared `useGameStore` for EscapeMenu People tab
 * - 20 Hz quantized vehicle & driver Broadcast (`henzia_world:<ROOM>`)
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isHenziaSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_KEY &&
    !SUPABASE_URL.includes('YOUR_PROJECT_REF') &&
    !SUPABASE_KEY.includes('YOUR_SUPABASE')
);

let sbClient: SupabaseClient | null = null;
let worldChan: RealtimeChannel | null = null;
let pingChan: RealtimeChannel | null = null;
let broadcastTimer: number | null = null;
let pingTimer: number | null = null;
let activeRoom: string | null = null;

const q2 = (n: number) => Math.round(n * 100) / 100;

function getClient(): SupabaseClient | null {
  if (!isHenziaSupabaseConfigured) return null;
  if (!sbClient) {
    sbClient = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
      realtime: { params: { eventsPerSecond: 30 }, worker: true },
    });
  }
  return sbClient;
}

export function connectHenziaRoom(server: ServerConfig) {
  const code = (server.code || 'HENZIA-01').toUpperCase().trim();
  if (worldChan && activeRoom === code) return;
  disconnectHenziaRoom();

  const sb = getClient();
  const gs = useGameStore.getState();
  if (!sb) {
    gs.setOnlineStatus(false, 1);
    return;
  }

  activeRoom = code;
  const ch = sb.channel(`henzia_world:${code}`, {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: gs.playerId },
    },
  });

  const refreshRemoteIds = () => {
    useHenziaStore.getState().setRemotePlayerIds(Array.from(henziaRefs.remoteVehicles.keys()));
  };

  let initialSyncSeen = false;
  let resolveInitialSync: (() => void) | null = null;
  const initialSyncPromise = new Promise<void>((res) => {
    resolveInitialSync = res;
  });

  // Sticky First-Joiner Host election (clock-skew-proof: NEVER transfers on join; ONLY transfers when Host leaves!)
  ch.on('presence', { event: 'sync' }, () => {
    const raw = ch.presenceState<LobbyMember>();
    const members: LobbyMember[] = [];
    for (const key of Object.keys(raw)) {
      const entry = raw[key]?.[0];
      if (entry) {
        members.push({
          id: entry.id || key,
          name: entry.name || 'Driver',
          accent: entry.accent || '#ffffff',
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
    if (members.length > 0) {
      st.setLobbyMembers(members);
      st.setOnlineStatus(true, Math.max(1, members.length));
      useHenziaStore.getState().setOnlineStatus(true, Math.max(1, members.length));
    }

    const updated = useGameStore.getState();
    if (updated.hostLocked && updated.hostId === updated.playerId && members.some((m) => m.id === updated.playerId)) {
      const tenureMs = updated.hostConfirmedAt > 0 ? Math.round(performance.now() - updated.hostConfirmedAt) : 0;
      ch.send({
        type: 'broadcast',
        event: 'host_sync',
        payload: { hostId: updated.playerId, tenureMs },
      });
      if (updated.activeServer.isPublic) {
        void advertisePublicServer({
          ...updated.activeServer,
          gameId: 'henzia',
          hostName: updated.playerName,
          playerCount: Math.max(1, members.length),
        });
      }
    }
  });

  ch.on('broadcast', { event: 'host_sync' }, ({ payload }) => {
    if (typeof payload?.hostId === 'string') {
      const yielded = useGameStore
        .getState()
        .applyAuthoritativeHost(payload.hostId, typeof payload.tenureMs === 'number' ? payload.tenureMs : 0);
      if (yielded) {
        const cur = useGameStore.getState();
        const maxSeq = cur.lobbyMembers.reduce((mx, m) => Math.max(mx, m.joinSeq < 1_000_000 ? m.joinSeq : 1), 1);
        if (cur.playerJoinSeq <= 1 && payload.hostId !== cur.playerId) {
          const nextSeq = maxSeq + 1;
          cur.setPlayerJoinSeq(nextSeq);
          void ch.track({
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

  ch.on('presence', { event: 'leave' }, ({ key }) => {
    if (key && henziaRefs.remoteVehicles.delete(key)) {
      refreshRemoteIds();
    }
  });

  // 20 Hz remote vehicle & on-foot player state sync
  ch.on('broadcast', { event: 'v' }, ({ payload }) => {
    if (!payload || payload.i === useGameStore.getState().playerId) return;
    const prev = henziaRefs.remoteVehicles.get(payload.i);
    const existed = Boolean(prev);
    const mode: 'driving' | 'on_foot' = payload.m === 1 ? 'on_foot' : 'driving';
    const x = Number(payload.x) || 0;
    const y = Number(payload.y) || 1.6;
    const z = Number(payload.z) || 0;
    const yaw = Number(payload.y0) || 0;
    // Separate persistent car transform (falls back cleanly if an older client sends no cx/cy/cz)
    const carX = typeof payload.cx === 'number' ? payload.cx : mode === 'driving' ? x : prev?.carX ?? x;
    const carY = typeof payload.cy === 'number' ? payload.cy : mode === 'driving' ? y : prev?.carY ?? y;
    const carZ = typeof payload.cz === 'number' ? payload.cz : mode === 'driving' ? z : prev?.carZ ?? z;
    const carYaw = typeof payload.cy0 === 'number' ? payload.cy0 : mode === 'driving' ? yaw : prev?.carYaw ?? yaw;

    henziaRefs.remoteVehicles.set(payload.i, {
      id: payload.i,
      name: typeof payload.n === 'string' ? payload.n : 'Driver',
      color: typeof payload.c === 'string' ? payload.c : '#d40d1d',
      suitAccent: typeof payload.sa === 'string' ? payload.sa : '#ef4444',
      accessory: (typeof payload.ac === 'string' ? payload.ac : 'none') as AccessoryType,
      mode,
      x,
      y,
      z,
      yaw,
      carX,
      carY,
      carZ,
      carYaw,
      pitch: Number(payload.p) || 0,
      roll: Number(payload.r) || 0,
      speed: Number(payload.s) || 0,
      steer: Number(payload.st) || 0,
      wheelSpin: Number(payload.w) || 0,
      braking: Boolean(payload.b),
      lights: Boolean(payload.l),
      crouching: Boolean(payload.cr),
      lastSeen: performance.now(),
    });
    if (!existed) refreshRemoteIds();
  });

  // Pure WebSocket RTT Ping
  const pCh = sb.channel(`henzia_ping:${gs.playerId}`, {
    config: { broadcast: { self: false, ack: true } },
  });
  pingChan = pCh;
  pCh.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      const doPing = async () => {
        if (!pingChan) return;
        const t0 = performance.now();
        try {
          const res = await pingChan.send({ type: 'broadcast', event: 'p', payload: {} });
          if (res === 'ok') {
            const ms = Math.max(1, Math.round(performance.now() - t0));
            useGameStore.getState().setPingMs(ms);
            useHenziaStore.getState().setPingMs(ms);
          }
        } catch {
          // ignore transient reconnect
        }
      };
      void doPing();
      pingTimer = window.setInterval(doPing, 4500);
    }
  });

  ch.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      // Wait briefly (max 600ms, typically ~25ms) for initial room presence_state so newcomers always get joinSeq = max + 1!
      await Promise.race([
        initialSyncPromise,
        new Promise<void>((res) => window.setTimeout(res, 600)),
      ]);
      if (worldChan !== ch) return;

      const existingRaw = ch.presenceState<LobbyMember>();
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

      const cur = useGameStore.getState();
      cur.setPlayerJoinSeq(myJoinSeq);
      await ch.track({
        id: cur.playerId,
        name: cur.playerName,
        accent: cur.playerAccent,
        joinedAt: cur.playerJoinedAt,
        joinSeq: myJoinSeq,
      });
      cur.setOnlineStatus(true, Math.max(1, cur.lobbyMembers.length));

      broadcastTimer = window.setInterval(() => {
        const g = useGameStore.getState();
        if (g.screen !== 'in_server' || g.activeServer.gameId !== 'henzia') return;
        const hz = useHenziaStore.getState();
        const paint = CAR_PAINTS.find((p) => p.id === hz.carPaintId) ?? CAR_PAINTS[0];
        const pos = hz.mode === 'driving' ? henziaRefs.carPos : henziaRefs.footPos;
        ch.send({
          type: 'broadcast',
          event: 'v',
          payload: {
            i: g.playerId,
            n: g.playerName,
            c: paint.hex,
            sa: g.playerAccent,
            ac: g.playerAccessory,
            m: hz.mode === 'on_foot' ? 1 : 0,
            x: q2(pos.x),
            y: q2(pos.y),
            z: q2(pos.z),
            y0: q2(hz.mode === 'driving' ? henziaRefs.carYaw : henziaRefs.footYaw),
            cx: q2(henziaRefs.carPos.x),
            cy: q2(henziaRefs.carPos.y),
            cz: q2(henziaRefs.carPos.z),
            cy0: q2(henziaRefs.carYaw),
            p: q2(henziaRefs.carPitch),
            r: q2(henziaRefs.carRoll),
            s: q2(hz.mode === 'driving' ? henziaRefs.speedMs : henziaRefs.footSpeed),
            st: q2(henziaRefs.steerAngle),
            w: q2(henziaRefs.wheelSpin),
            b: henziaRefs.braking ? 1 : 0,
            l: hz.headlightsOn ? 1 : 0,
            cr: g.playerCrouching ? 1 : 0,
          },
        });

        const now = performance.now();
        let pruned = false;
        for (const [rid, rv] of henziaRefs.remoteVehicles.entries()) {
          if (now - rv.lastSeen > 10000) {
            henziaRefs.remoteVehicles.delete(rid);
            pruned = true;
          }
        }
        if (pruned) refreshRemoteIds();
      }, 50);
    }
  });

  worldChan = ch;
}

export function disconnectHenziaRoom() {
  if (broadcastTimer !== null) {
    window.clearInterval(broadcastTimer);
    broadcastTimer = null;
  }
  if (pingTimer !== null) {
    window.clearInterval(pingTimer);
    pingTimer = null;
  }
  if (worldChan) {
    worldChan.unsubscribe();
    worldChan = null;
  }
  if (pingChan) {
    pingChan.unsubscribe();
    pingChan = null;
  }
  activeRoom = null;
  henziaRefs.remoteVehicles.clear();
  useHenziaStore.getState().setRemotePlayerIds([]);
  void advertisePublicServer(null);
}
