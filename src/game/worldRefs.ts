import * as THREE from 'three';

/**
 * Shared high-frequency non-reactive runtime refs (60fps zero React re-render overhead):
 * 1. Line-of-sight wall/object occlusion meshes for nameplates (no seeing names through walls!)
 * 2. Roblox-style Mobile touch joystick & right-side touch camera look deltas
 */
export const worldRefs = {
  occlusionMeshes: [] as THREE.Object3D[],
  mobileInput: {
    joyX: 0,       // -1..1 (left/right strafe)
    joyY: 0,       // -1..1 (forward/back; +1 = forward!)
    lookDeltaX: 0, // accumulated touch drag X in px
    lookDeltaY: 0, // accumulated touch drag Y in px
    jumpQueued: false,
    sprintActive: false,
    sprayingHeld: false,
    primaryQueued: false,
    secondaryQueued: false,
    tapScreenPos: null as { x: number; y: number } | null,
  },
};
