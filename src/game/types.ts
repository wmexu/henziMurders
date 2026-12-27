export type Role = 'innocent' | 'sheriff' | 'murderer';
export type RoundPhase = 'menu' | 'role_reveal' | 'playing' | 'round_over';
export type CameraMode = 'fps' | 'tps';
export type GraphicsQuality = 'ultra' | 'balanced';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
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
  suitAccent: string;
  targetWaypoint?: number;
  attackCooldown?: number;
  swingAnim?: number;
  deathTime?: number;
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

export interface KillFeedItem {
  id: string;
  text: string;
  accent: 'red' | 'blue' | 'gold' | 'neutral';
  timestamp: number;
}
