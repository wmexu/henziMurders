import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { HenziaMode, henziaRefs } from './henziaRefs';
import { CAR_PAINTS, TimeOfDay, useHenziaStore } from './henziaStore';
import { LobbyMember, useGameStore } from './store';
import { advertisePublicServer } from './supabaseMultiplayer';
import { registerChatBroadcaster, useChatStore } from './chatStore';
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

const MODE_TO_NUM: Record<HenziaMode, number> = {
  driving: 0,
  on_foot: 1,
  car_passenger: 2,
  heli_pilot: 3,
  heli_passenger: 4,
};

const NUM_TO_MODE: HenziaMode[] = ['driving', 'on_foot', 'car_passenger', 'heli_pilot', 'heli_passenger'];

/** Rebuilds authoritative helicopter seat occupancy (`pilotId`, `seat1Id`, `seat2Id`) from local + all remote players */
export function syncHelicopterOccupants() {
  const localId = useGameStore.getState().playerId;
  const hz = useHenziaStore.getState();
  for (let i = 0; i < henziaRefs.helicopters.length; i++) {
    const h = henziaRefs.helicopters[i];
    h.pilotId = null;
    h.seat1Id = null;
    h.seat2Id = null;
  }
  const assign = (pid: string, mode: HenziaMode, targetId: string | null | undefined, seatIdx: number) => {
    if ((mode !== 'heli_pilot' && mode !== 'heli_passenger') || !targetId) return;
    const h = henziaRefs.helicopters.find((x) => x.id === targetId);
    if (!h) return;
    if (mode === 'heli_pilot' || seatIdx === 0) h.pilotId = pid;
    else if (seatIdx === 1) h.seat1Id = pid;
    else if (seatIdx === 2) h.seat2Id = pid;
  };
  assign(localId, hz.mode, hz.activeRideTargetId, hz.activeSeatIdx);
  for (const rv of henziaRefs.remoteVehicles.values()) {
    assign(rv.id, rv.mode, rv.rideTargetId, rv.rideSeatIdx ?? 0);
  }
}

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

export function broadcastHenziaTimeOfDay(tod: TimeOfDay, clockSec: number) {
  worldChan?.send({
    type: 'broadcast',
    event: 'time_sync',
    payload: { tod, c: q2(clockSec) },
  });
}

export function connectHenziaRoom(server: ServerConfig) {
  const code = (server.code || 'HENZIA-01').toUpperCase().trim();
  // Strictly isolate chat history per server code so every server has its own chat!
  useChatStore.getState().setActiveRoom(`hz:${code}`, `${server.name} (${code})`);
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

  ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
    if (!payload || typeof payload.t !== 'string') return;
    useChatStore.getState().addMessage(
      typeof payload.n === 'string' ? payload.n : 'Player',
      payload.t,
      typeof payload.c === 'string' ? payload.c : '#ffffff',
      false
    );
  });

  // Authoritative Host-Only Time of Day / Weather Sync across ALL players on this server!
  ch.on('broadcast', { event: 'time_sync' }, ({ payload }) => {
    const st = useGameStore.getState();
    if (st.hostId === st.playerId) return; // Host is authoritative
    if (!payload || typeof payload.c !== 'number') return;
    henziaRefs.cycleClockSec = payload.c;
    if (payload.tod === 'afternoon' || payload.tod === 'sunset' || payload.tod === 'night') {
      useHenziaStore.getState().syncTimeOfDayPhase(payload.tod);
    }
  });

  // Live Friend-Car Hijack / Drive Sync (lets any player get behind the wheel of an empty friend's Ferrari!)
  ch.on('broadcast', { event: 'car_drive' }, ({ payload }) => {
    if (!payload || typeof payload.o !== 'string' || payload.d === useGameStore.getState().playerId) return;
    const localId = useGameStore.getState().playerId;
    const localHz = useHenziaStore.getState();
    if (payload.o === localId) {
      // Someone else is driving OUR personal Ferrari while we're out of it!
      if (localHz.mode !== 'driving' || localHz.activeRideTargetId !== null) {
        henziaRefs.carPos.set(Number(payload.x) || 0, Number(payload.y) || 1.6, Number(payload.z) || 0);
        henziaRefs.carYaw = Number(payload.y0) || 0;
        henziaRefs.carPitch = Number(payload.p) || 0;
        henziaRefs.carRoll = Number(payload.r) || 0;
        henziaRefs.steerAngle = Number(payload.st) || 0;
        henziaRefs.steeringWheelRad = Number(payload.sw) || 0;
        henziaRefs.wheelSpin = Number(payload.w) || 0;
        henziaRefs.braking = Boolean(payload.b);
        if (typeof payload.dr === 'number') henziaRefs.doorOpen = payload.dr;
      }
    } else {
      const rv = henziaRefs.remoteVehicles.get(payload.o);
      if (rv && rv.mode !== 'driving') {
        rv.carX = Number(payload.x) || rv.carX;
        rv.carY = Number(payload.y) || rv.carY;
        rv.carZ = Number(payload.z) || rv.carZ;
        rv.carYaw = Number(payload.y0) || rv.carYaw;
        rv.pitch = Number(payload.p) || 0;
        rv.roll = Number(payload.r) || 0;
        rv.steer = Number(payload.st) || 0;
        rv.steeringWheelRad = Number(payload.sw) || 0;
        rv.wheelSpin = Number(payload.w) || rv.wheelSpin;
        rv.braking = Boolean(payload.b);
        if (typeof payload.dr === 'number') rv.doorOpen = payload.dr;
      }
    }
  });

  ch.on('presence', { event: 'leave' }, ({ key }) => {
    if (key && henziaRefs.remoteVehicles.delete(key)) {
      syncHelicopterOccupants();
      refreshRemoteIds();
    }
  });

  // 20 Hz remote vehicle, passenger, helicopter & on-foot player state sync
  ch.on('broadcast', { event: 'v' }, ({ payload }) => {
    if (!payload || payload.i === useGameStore.getState().playerId) return;
    const prev = henziaRefs.remoteVehicles.get(payload.i);
    const existed = Boolean(prev);
    const modeIdx = typeof payload.m === 'number' ? payload.m : 0;
    const mode: HenziaMode = NUM_TO_MODE[modeIdx] ?? 'driving';
    const rideTargetId: string | null = typeof payload.rt === 'string' ? payload.rt : null;
    const rideSeatIdx: number = typeof payload.rs === 'number' ? payload.rs : 0;
    const x = Number(payload.x) || 0;
    const y = Number(payload.y) || 1.6;
    const z = Number(payload.z) || 0;
    const yaw = Number(payload.y0) || 0;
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
      rideTargetId,
      rideSeatIdx,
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
      steeringWheelRad: typeof payload.sw === 'number' ? payload.sw : (Number(payload.st) || 0) * 10,
      doorOpen: typeof payload.dr === 'number' ? payload.dr : 0,
      doorOpenR: typeof payload.drR === 'number' ? payload.drR : 0,
      boardingCarId: typeof payload.bc === 'string' ? payload.bc : null,
      boardingCarDoorR: typeof payload.bd === 'number' ? payload.bd : 0,
      wheelSpin: Number(payload.w) || 0,
      braking: Boolean(payload.b),
      lights: Boolean(payload.l),
      crouching: Boolean(payload.cr),
      grounded: payload.gr === undefined ? true : Boolean(payload.gr),
      velY: typeof payload.vy === 'number' ? payload.vy : 0,
      lastSeen: performance.now(),
    });

    // Apply live helicopter telemetry when a remote friend is piloting one of the 4 helicopters!
    if (payload.h && typeof payload.h.id === 'string') {
      const h = henziaRefs.helicopters.find((item) => item.id === payload.h.id);
      const localHz = useHenziaStore.getState();
      const locallyPilotingThis = localHz.mode === 'heli_pilot' && localHz.activeRideTargetId === payload.h.id;
      if (h && !locallyPilotingThis) {
        h.x = Number(payload.h.x) || h.x;
        h.y = Number(payload.h.y) || h.y;
        h.z = Number(payload.h.z) || h.z;
        h.yaw = Number(payload.h.y0) || 0;
        h.pitch = Number(payload.h.p) || 0;
        h.roll = Number(payload.h.r) || 0;
        h.rotorRpm = Number(payload.h.rpm) || 0;
        if (typeof payload.h.dl === 'number') h.doorOpenL = payload.h.dl;
        if (typeof payload.h.dr === 'number') h.doorOpenR = payload.h.dr;
        h.lastNetUpdate = performance.now();
      }
    }
    // Also apply remote passenger helicopter cabin door open/close animation!
    if (payload.hd && typeof payload.hd.id === 'string') {
      const hh = henziaRefs.helicopters.find((item) => item.id === payload.hd.id);
      if (hh) {
        if (typeof payload.hd.dl === 'number') hh.doorOpenL = Math.max(hh.doorOpenL, payload.hd.dl);
        if (typeof payload.hd.dr === 'number') hh.doorOpenR = Math.max(hh.doorOpenR, payload.hd.dr);
      }
    }

    const rideChanged = prev?.mode !== mode || prev?.rideTargetId !== rideTargetId || prev?.rideSeatIdx !== rideSeatIdx;
    if (rideChanged) {
      syncHelicopterOccupants();
    }
    if (!existed || rideChanged) refreshRemoteIds();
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

      let tickCount = 0;
      broadcastTimer = window.setInterval(() => {
        tickCount++;
        const g = useGameStore.getState();
        if (g.screen !== 'in_server' || g.activeServer.gameId !== 'henzia') return;
        const hz = useHenziaStore.getState();
        const paint = CAR_PAINTS.find((p) => p.id === hz.carPaintId) ?? CAR_PAINTS[0];
        const pos = henziaRefs.focusPos;
        const pilotedHeli =
          hz.mode === 'heli_pilot' && hz.activeRideTargetId
            ? henziaRefs.helicopters.find((x) => x.id === hz.activeRideTargetId)
            : null;
        const activeDoorHeli = henziaRefs.helicopters.find((x) => x.doorOpenL > 0.01 || x.doorOpenR > 0.01) || null;
        const drivingFriendId =
          hz.mode === 'driving' && hz.activeRideTargetId?.startsWith('friend:')
            ? hz.activeRideTargetId.slice(7)
            : null;
        if (drivingFriendId) {
          const fr = henziaRefs.remoteVehicles.get(drivingFriendId);
          if (fr) {
            ch.send({
              type: 'broadcast',
              event: 'car_drive',
              payload: {
                o: drivingFriendId,
                d: g.playerId,
                x: q2(fr.carX),
                y: q2(fr.carY),
                z: q2(fr.carZ),
                y0: q2(fr.carYaw),
                p: q2(henziaRefs.carPitch),
                r: q2(henziaRefs.carRoll),
                st: q2(henziaRefs.steerAngle),
                sw: q2(henziaRefs.steeringWheelRad),
                w: q2(fr.wheelSpin),
                b: henziaRefs.braking ? 1 : 0,
                dr: q2(fr.doorOpen ?? 0),
              },
            });
          }
        }
        // Host broadcasts authoritative Time of Day / Sky clock every 2 seconds so all guests stay 100% synced!
        if (tickCount % 40 === 0 && g.hostId === g.playerId) {
          ch.send({
            type: 'broadcast',
            event: 'time_sync',
            payload: { tod: hz.timeOfDay, c: q2(henziaRefs.cycleClockSec) },
          });
        }
        ch.send({
          type: 'broadcast',
          event: 'v',
          payload: {
            i: g.playerId,
            n: g.playerName,
            c: paint.hex,
            sa: g.playerAccent,
            ac: g.playerAccessory,
            m: MODE_TO_NUM[hz.mode] ?? 0,
            rt: hz.activeRideTargetId,
            rs: hz.activeSeatIdx,
            x: q2(pos.x),
            y: q2(pos.y),
            z: q2(pos.z),
            y0: q2(hz.mode === 'on_foot' ? henziaRefs.footYaw : henziaRefs.focusYaw),
            cx: q2(henziaRefs.carPos.x),
            cy: q2(henziaRefs.carPos.y),
            cz: q2(henziaRefs.carPos.z),
            cy0: q2(henziaRefs.carYaw),
            p: q2(henziaRefs.carPitch),
            r: q2(henziaRefs.carRoll),
            s: q2(hz.mode === 'driving' ? henziaRefs.speedMs : henziaRefs.footSpeed),
            st: q2(henziaRefs.steerAngle),
            sw: q2(henziaRefs.steeringWheelRad),
            dr: q2(henziaRefs.doorOpen),
            drR: q2(henziaRefs.doorOpenR),
            bc: henziaRefs.boardingCarId,
            bd: q2(henziaRefs.boardingCarDoorR),
            w: q2(henziaRefs.wheelSpin),
            b: henziaRefs.braking ? 1 : 0,
            l: hz.headlightsOn ? 1 : 0,
            cr: g.playerCrouching ? 1 : 0,
            gr: henziaRefs.footGrounded ? 1 : 0,
            vy: q2(henziaRefs.footVelY),
            h: pilotedHeli
              ? {
                  id: pilotedHeli.id,
                  x: q2(pilotedHeli.x),
                  y: q2(pilotedHeli.y),
                  z: q2(pilotedHeli.z),
                  y0: q2(pilotedHeli.yaw),
                  p: q2(pilotedHeli.pitch),
                  r: q2(pilotedHeli.roll),
                  rpm: q2(pilotedHeli.rotorRpm),
                  dl: q2(pilotedHeli.doorOpenL),
                  dr: q2(pilotedHeli.doorOpenR),
                }
              : undefined,
            hd: activeDoorHeli
              ? { id: activeDoorHeli.id, dl: q2(activeDoorHeli.doorOpenL), dr: q2(activeDoorHeli.doorOpenR) }
              : undefined,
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
        if (pruned) {
          syncHelicopterOccupants();
          refreshRemoteIds();
        }
      }, 50);
    }
  });

  worldChan = ch;
  registerChatBroadcaster((sender, text, color) => {
    void ch.send({ type: 'broadcast', event: 'chat', payload: { n: sender, t: text, c: color } });
  });
}

export function disconnectHenziaRoom() {
  registerChatBroadcaster(null);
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
