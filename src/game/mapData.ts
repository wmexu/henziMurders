/**
 * Exact Three.js Y-up coordinate mapping for our Blender Floor 24 Office!
 * Blender (x, y, z) -> Three.js (x, z, -y)
 * Bounds: X in [-13, +13], Y (height) in [0, 3.3], Z in [-9, +9]
 */

export interface RoomZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  accent: string;
}

export const ROOM_ZONES: RoomZone[] = [
  { id: 'reception',  label: 'RECEPTION LOBBY',   minX: -4.5,  maxX:  4.5,  minZ:  2.0, maxZ:  9.0, accent: '#f59e0b' },
  { id: 'atrium',     label: 'ATRIUM GALLERY',    minX: -4.5,  maxX:  4.5,  minZ: -2.5, maxZ:  2.0, accent: '#e2e8f0' },
  { id: 'bullpen',    label: 'OPEN-PLAN BULLPEN', minX: -13.0, maxX: -4.5,  minZ: -2.5, maxZ:  9.0, accent: '#38bdf8' },
  { id: 'conference', label: 'CONFERENCE ROOM',   minX: -13.0, maxX: -3.5,  minZ: -9.0, maxZ: -2.5, accent: '#60a5fa' },
  { id: 'archive',    label: 'NORTH ARCHIVE',     minX: -3.5,  maxX:  3.5,  minZ: -9.0, maxZ: -2.5, accent: '#94a3b8' },
  { id: 'ceo',        label: 'CEO SUITE',         minX:  3.5,  maxX: 13.0,  minZ: -9.0, maxZ: -2.5, accent: '#fbbf24' },
  { id: 'break',      label: 'BREAK ROOM CAFÉ',   minX:  4.5,  maxX: 13.0,  minZ: -2.5, maxZ:  3.0, accent: '#34d399' },
  { id: 'server',     label: 'SERVER VAULT',      minX:  4.5,  maxX: 13.0,  minZ:  3.0, maxZ:  9.0, accent: '#22d3ee' },
];

export function getRoomNameAt(x: number, z: number): RoomZone {
  for (const r of ROOM_ZONES) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r;
    }
  }
  return ROOM_ZONES[1];
}

// Safe, unobstructed spawn locations across all 7 rooms (verified against all furniture & colliders!)
export const SPAWN_POINTS: [number, number, number][] = [
  [ 0.2,  0.0,  3.5],   // Reception North center (facing HENZI CORP!)
  [-6.2,  0.0,  4.0],   // Open Bullpen East aisle
  [-11.2, 0.0, -3.7],   // Conference Room South-West clear floor
  [ 7.5,  0.0, -4.0],   // CEO Suite South clear floor
  [ 6.2,  0.0,  0.8],   // Break Room West entrance
  [ 6.6,  0.0,  5.2],   // Server Room West aisle
  [ 0.0,  0.0, -0.5],   // Atrium Gallery center
  [-11.5, 0.0,  4.2],   // Bullpen West aisle
];

// 12 Coin spawn positions across all 7 rooms (floating cleanly at Y = 0.95m)
export const COIN_SPAWNS: [number, number, number][] = [
  [-0.8,  0.95,  7.4],  // Reception near elevators
  [ 3.4,  0.95,  3.4],  // Reception East corner
  [-6.2,  0.95,  7.6],  // Bullpen South aisle
  [-11.4, 0.95,  3.8],  // Bullpen West window aisle
  [-6.2,  0.95, -0.6],  // Bullpen North-East
  [-11.6, 0.95, -7.2],  // Conference panoramic corner
  [-5.2,  0.95, -4.0],  // Conference East door
  [ 0.0,  0.95, -3.7],  // North Gallery
  [ 0.0,  0.95, -7.3],  // Archive center
  [ 7.4,  0.95, -7.8],  // CEO Suite North window
  [ 8.4,  0.95,  1.6],  // Break Room South
  [ 9.9,  0.95,  5.8],  // Server Vault center aisle between racks!
];

// Interconnected Floor 24 navigation graph for smart AI bot movement through real doorways!
export interface Waypoint {
  pos: [number, number, number];
  neighbors: number[];
}

export const WAYPOINTS: Waypoint[] = [
  /* 0: Reception Center-North */      { pos: [ 0.0, 0,  3.3], neighbors: [1, 2, 3, 13] },
  /* 1: Reception West Portal */       { pos: [-4.5, 0,  3.8], neighbors: [0, 4] },
  /* 2: Atrium Center */               { pos: [ 0.0, 0,  0.0], neighbors: [0, 5, 10, 11] },
  /* 3: Reception East -> Server */    { pos: [ 3.6, 0,  6.4], neighbors: [0, 13] },
  /* 4: Bullpen East Aisle Mid */      { pos: [-6.1, 0,  3.8], neighbors: [1, 5, 6] },
  /* 5: Bullpen North-East */          { pos: [-6.1, 0, -1.2], neighbors: [2, 4, 7] },
  /* 6: Bullpen West Window Aisle */   { pos: [-11.6, 0, 3.8], neighbors: [4, 7] },
  /* 7: Conference South Doorway */    { pos: [-8.5, 0, -2.5], neighbors: [5, 6, 8] },
  /* 8: Conference Inner South */      { pos: [-6.2, 0, -3.6], neighbors: [7, 9] },
  /* 9: Conference East Door */        { pos: [-3.5, 0, -3.7], neighbors: [8, 10] },
  /* 10: North Gallery Center */       { pos: [ 0.0, 0, -3.7], neighbors: [2, 9, 12, 16] },
  /* 11: Break Room West Portal */     { pos: [ 4.5, 0,  0.4], neighbors: [2, 14, 15] },
  /* 12: CEO West Glass Door */        { pos: [ 3.5, 0, -3.7], neighbors: [10, 17] },
  /* 13: Server Room West Door */      { pos: [ 5.5, 0,  6.4], neighbors: [3, 14, 18] },
  /* 14: Server <-> Break Door */      { pos: [ 6.0, 0,  3.0], neighbors: [11, 13, 15] },
  /* 15: Break Room North -> CEO */    { pos: [ 7.1, 0, -1.5], neighbors: [11, 14, 17] },
  /* 16: Archive Alcove Interior */    { pos: [ 1.6, 0, -6.4], neighbors: [10] },
  /* 17: CEO Suite South-Center */     { pos: [ 7.1, 0, -4.0], neighbors: [12, 15] },
  /* 18: Server Hot Aisle */           { pos: [ 9.9, 0,  5.8], neighbors: [13] },
];

export const BOT_NAMES = [
  'Agent Vance',
  'Director Kael',
  'Elena Ross',
  'Marcus Cole',
  'Sora Takahashi',
];

export const SUIT_ACCENTS = [
  '#dc2626', // Crimson tie
  '#2563eb', // Cobalt blue tie
  '#d97706', // Amber gold tie
  '#059669', // Emerald tie
  '#7c3aed', // Violet tie
  '#0891b2', // Cyan tie
];

// Wall-mounted Fire Alarm Switch (mounted flush onto solid walnut pillar Col_Atrium_W SOUTH face, facing +Z into Atrium above extinguisher!)
export const FIRE_ALARM_POS: [number, number, number] = [-4.50, 1.42, -2.226];

// Real photoscanned Fire Extinguisher stations on Floor 24 (pickable ONLY during active fire!)
export const FIRE_EXTINGUISHER_STATIONS: { id: string; label: string; pos: [number, number, number] }[] = [
  { id: 'ext_atrium',  label: 'Atrium Pillar',   pos: [-4.15, 0.0, -2.21] },
  { id: 'ext_bullpen', label: 'Bullpen West',    pos: [-12.45, 0.0, 4.43] },
  { id: 'ext_server',  label: 'Server Entrance', pos: [ 5.02, 0.0,  4.09] },
];

// 10 dense fire spawn positions strictly on open walkable floor (ZERO overlap with desks, walls, or props!)
export const FIRE_SPAWN_POINTS: [number, number, number][] = [
  [ 0.0,  0.0, -0.4],  // 1. Atrium Gallery center
  [ 1.2,  0.0,  3.4],  // 2. Reception Lobby center
  [-6.1,  0.0,  3.8],  // 3. Bullpen East main walkway
  [-6.1,  0.0, -0.9],  // 4. Bullpen North-East corridor
  [-11.5, 0.0,  3.8],  // 5. Bullpen West window aisle
  [-6.2,  0.0, -3.6],  // 6. Conference Room south walkway
  [ 0.0,  0.0, -3.7],  // 7. North Gallery corridor
  [ 7.1,  0.0, -4.0],  // 8. CEO Suite open carpet
  [ 6.2,  0.0,  0.8],  // 9. Break Room Café open floor
  [ 6.6,  0.0,  5.2],  // 10. Server Room entrance aisle
];
