export type AppScreen = 'home' | 'servers' | 'in_server';
export type GameId = 'murder_mystery' | 'henzia';
export type Role = 'innocent' | 'sheriff' | 'murderer';
export type RoundPhase =
  | 'waiting_host'
  | 'disco_lobby'
  | 'blackout'
  | 'role_reveal'
  | 'playing'
  | 'round_over';
export type CameraMode = 'fps' | 'tps';
export type GraphicsQuality = 'ultra' | 'balanced';
export type ActiveSlot = 'none' | 'weapon' | 'extinguisher';
export type AccessoryType =
  | 'fedora'
  | 'glasses_black'
  | 'glasses_pink'
  | 'scarf_yellow'
  | 'scarf_blue'
  | 'none';

/**
 * Exact 6-player cyclic accessory roster:
 * 1st: Fedora · 2nd: Glassy Black Shades · 3rd: Glassy Pink Shades ·
 * 4th: Yellow Scarf · 5th: Blue Scarf · 6th: None (repeats 7..12)
 */
export const ACCESSORY_CYCLE: readonly AccessoryType[] = [
  'fedora',
  'glasses_black',
  'glasses_pink',
  'scarf_yellow',
  'scarf_blue',
  'none',
] as const;

export interface ServerConfig {
  code: string;
  name: string;
  gameId?: GameId;
  isPublic: boolean;
  maxPlayers: number;
  fillWithBots: boolean;
  roundDuration: number;
  hostName: string;
  playerCount: number;
}

export interface Operative {
  id: string;
  name: string;
  role: Role;
  isBot: boolean;
  alive: boolean;
  position: [number, number, number];
  yaw: number;
  speed: number;
  weaponEquipped: boolean;
  holdingExtinguisher?: boolean;
  sprayingExtinguisher?: boolean;
  crouching?: boolean;
  grounded?: boolean;
  velY?: number;
  accessory?: AccessoryType;
  suitAccent: string;
  targetWaypoint?: number;
  attackCooldown?: number;
  aimTimer?: number;
  shotsFired?: number;
  pauseTimer?: number;
  knownMurdererUntil?: number;
  swingAnim?: number;
  deathTime?: number;
  survivedSec?: number;
}

export interface CoinItem {
  id: string;
  position: [number, number, number];
  collected: boolean;
}

export interface DroppedGun {
  position: [number, number, number];
  active: boolean;
}

export interface ThrownKnife {
  id: string;
  ownerId: string;
  position: [number, number, number];
  velocity: [number, number, number];
  createdAt: number;
}

export interface BulletTracer {
  id: string;
  from: [number, number, number];
  to: [number, number, number];
  createdAt: number;
}

export interface RoundStatRow {
  id: string;
  name: string;
  role: Role;
  alive: boolean;
  survivedSec: number;
}

export interface FireSpot {
  id: string;
  position: [number, number, number];
  spawnDelay: number; // 0.0s .. 4.5s (10 dense fires ignite progressively over 5s!)
  ignited: boolean;
  health: number;     // 5.0 -> 0.0 (5 full seconds of extinguisher spray to extinguish!)
  maxHealth: number;
  extinguished: boolean;
}
