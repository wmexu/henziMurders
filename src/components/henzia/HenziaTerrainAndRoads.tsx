import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader } from '@react-three/fiber';
import {
  BASE_CITY_Y,
  CONNECTOR_SEGMENTS,
  DOWNTOWN_X_AVS,
  DOWNTOWN_Z_STS,
  getBridgeElevation,
  HighwaySegment,
  INTERSTATE_SEGMENTS,
  ISLAND_SEGMENTS,
  sampleWorldGround,
} from '../../game/henziaWorld';
import { henziaRefs } from '../../game/henziaRefs';

function configureRepeat(tex: THREE.Texture, rx: number, ry: number, isColor: boolean) {
  const t = tex.clone();
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 16;
  t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Deterministic PRNG for repeatable photoreal road weathering */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates 100x Photorealistic Weathered Florida Asphalt Road Textures (GTA VI Ref #2, #3, #4, #5!):
 * - Warm sun-baked weathered grey-charcoal Florida asphalt (ZERO mirror-blue reflections!)
 * - Darker freshly repaved rectangular utility patches with tar seam borders (Ref #3)
 * - Organic tar-sealed asphalt cracks & subtle darkened wheel-track tire wear
 * - Cast-iron round storm manhole covers embedded in lanes (Ref #3 & #4)
 * - Sun-faded American double-yellow centerlines, dashed white lane dividers, solid shoulders & painted white turn arrows!
 */
function createAsphaltRoadTextures(isHighway: boolean): { colorMap: THREE.CanvasTexture; roughMap: THREE.CanvasTexture } {
  const W = 1024;
  const H = 1024;
  const rng = makeRng(isHighway ? 9012 : 4055);

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // 1. Authentic sun-baked warm Florida weathered asphalt tone (Ref #2, #3, #4 — rich dark charcoal-taupe, zero white glare!)
  ctx.fillStyle = isHighway ? '#2c2a28' : '#322f2c';
  ctx.fillRect(0, 0, W, H);

  // Subtle broad sun-faded mineral variation clouds across pavement
  for (let i = 0; i < 65; i++) {
    const px = rng() * W;
    const py = rng() * H;
    const r = 45 + rng() * 140;
    const light = rng() > 0.5;
    const g = ctx.createRadialGradient(px, py, 4, px, py, r);
    g.addColorStop(0, light ? 'rgba(92,86,78,0.16)' : 'rgba(26,24,22,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  // 2. Darker freshly-repaved rectangular utility patches & asphalt seams (GTA VI Ref #3 exact detail!)
  const patchCount = isHighway ? 5 : 9;
  for (let i = 0; i < patchCount; i++) {
    const pw = 68 + rng() * 165;
    const ph = 85 + rng() * 210;
    const px = 62 + rng() * (W - 124 - pw);
    const py = rng() * (H - ph);
    ctx.fillStyle = 'rgba(32,31,29,0.52)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(18,17,16,0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);
  }

  // 3. Subtle oil-darkened longitudinal tire tracks along wheel paths
  const tireLanes = isHighway ? [0.18, 0.36, 0.64, 0.82] : [0.21, 0.37, 0.63, 0.79];
  for (const lx of tireLanes) {
    const grad = ctx.createLinearGradient((lx - 0.065) * W, 0, (lx + 0.065) * W, 0);
    grad.addColorStop(0, 'rgba(18,17,16,0)');
    grad.addColorStop(0.5, 'rgba(18,17,16,0.28)');
    grad.addColorStop(1, 'rgba(18,17,16,0)');
    ctx.fillStyle = grad;
    ctx.fillRect((lx - 0.065) * W, 0, 0.13 * W, H);
  }

  // 4. Organic dark tar-sealed road cracks branching across the asphalt
  ctx.strokeStyle = 'rgba(20,19,18,0.68)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 24; i++) {
    let cx = 56 + rng() * (W - 112);
    let cy = rng() * H;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (rng() - 0.5) * 44;
      cy += (rng() - 0.5) * 44;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // 5. Coarse mineral asphalt aggregate speckle grain (photoreal micro-surface!)
  for (let i = 0; i < 42000; i++) {
    const px = rng() * W;
    const py = rng() * H;
    const v = rng() > 0.52 ? 84 + rng() * 34 : 26 + rng() * 22;
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 4},0.34)`;
    ctx.fillRect(px, py, 2, 2);
  }

  // 6. Round cast-iron storm sewer manhole covers on city avenues (Ref #3 & #4!)
  if (!isHighway) {
    for (const [mx, my] of [
      [W * 0.24, H * 0.28],
      [W * 0.76, H * 0.74],
    ]) {
      ctx.fillStyle = '#252422';
      ctx.beginPath();
      ctx.arc(mx, my, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#524f49';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#383633';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 7. Weathered concrete curb gutter aprons + street grime at road edges
  ctx.fillStyle = '#8b857b';
  ctx.fillRect(0, 0, 28, H);
  ctx.fillRect(W - 28, 0, 28, H);
  // Subtle gutter dirt shadow next to curb
  const gl = ctx.createLinearGradient(28, 0, 62, 0);
  gl.addColorStop(0, 'rgba(30,28,24,0.45)');
  gl.addColorStop(1, 'rgba(30,28,24,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(28, 0, 34, H);
  const gr = ctx.createLinearGradient(W - 62, 0, W - 28, 0);
  gr.addColorStop(0, 'rgba(30,28,24,0)');
  gr.addColorStop(1, 'rgba(30,28,24,0.45)');
  ctx.fillStyle = gr;
  ctx.fillRect(W - 62, 0, 34, H);

  // 8. Authentic slightly sun-faded American thermoplastic road markings
  ctx.fillStyle = '#d6d2c8';
  ctx.fillRect(46, 0, 11, H);
  ctx.fillRect(W - 57, 0, 11, H);

  // Double-yellow center divider lines (warm weathered highway amber-yellow!)
  ctx.fillStyle = '#d8a229';
  ctx.fillRect(W * 0.5 - 15, 0, 10, H);
  ctx.fillRect(W * 0.5 + 5, 0, 10, H);

  // White dashed lane dividers
  ctx.fillStyle = '#dad7ce';
  const dashCount = 4;
  const step = H / dashCount;
  for (let i = 0; i < dashCount; i++) {
    const y0 = i * step + 34;
    const dh = step * 0.40;
    ctx.fillRect(W * 0.27 - 4, y0, 8, dh);
    ctx.fillRect(W * 0.73 - 4, y0, 8, dh);
  }

  // Crisp weathered white painted lane directional arrows on city avenues (Ref #3!)
  if (!isHighway) {
    ctx.fillStyle = 'rgba(218, 214, 205, 0.78)';
    // Right-hand northbound straight arrow (x ~ 0.62)
    const drawUpArrow = (ax: number, ay: number, dir: number) => {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(1, dir);
      ctx.fillRect(-7, -36, 14, 62);
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(-24, -30);
      ctx.lineTo(24, -30);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawUpArrow(W * 0.62, H * 0.42, 1);
    drawUpArrow(W * 0.84, H * 0.42, 1);
    drawUpArrow(W * 0.38, H * 0.58, -1);
    drawUpArrow(W * 0.16, H * 0.58, -1);
  }

  // Subtle gritty tire scuff marks over paint so markings look driven-on, never CGI sticker!
  for (let i = 0; i < 5500; i++) {
    const px = rng() * W;
    const py = rng() * H;
    ctx.fillStyle = 'rgba(48,45,42,0.22)';
    ctx.fillRect(px, py, 3, 2);
  }

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 16;
  colorMap.colorSpace = THREE.SRGBColorSpace;

  // 9. Realistic Dry Sun-Baked Florida Asphalt Roughness (0.82..0.96 — matte sunlit road, ZERO white glare!)
  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 512;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#e8e8e8'; // ~0.91 matte rough asphalt base
  rctx.fillRect(0, 0, 512, 512);

  // Slightly smoother polished tire tracks (~0.78 roughness)
  for (const lx of tireLanes) {
    const grad = rctx.createLinearGradient((lx - 0.065) * 512, 0, (lx + 0.065) * 512, 0);
    grad.addColorStop(0, 'rgba(200,200,200,0)');
    grad.addColorStop(0.5, 'rgba(195,195,195,0.55)');
    grad.addColorStop(1, 'rgba(200,200,200,0)');
    rctx.fillStyle = grad;
    rctx.fillRect((lx - 0.065) * 512, 0, 0.13 * 512, 512);
  }
  for (let i = 0; i < 24; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const rad = 24 + rng() * 54;
    const g = rctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, 'rgba(202,202,202,0.40)');
    g.addColorStop(1, 'rgba(202,202,202,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(px, py, rad, 0, Math.PI * 2);
    rctx.fill();
  }

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = THREE.RepeatWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 16;
  roughMap.colorSpace = THREE.NoColorSpace;

  return { colorMap, roughMap };
}

/** Weathered intersection asphalt texture with patches, manholes & curved tire skid arcs (Ref #3 & #4!) */
function createIntersectionPadTexture(): THREE.CanvasTexture {
  const S = 512;
  const rng = makeRng(7711);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b3834';
  ctx.fillRect(0, 0, S, S);

  // Repaved asphalt patches
  for (let i = 0; i < 6; i++) {
    const pw = 54 + rng() * 95;
    const ph = 54 + rng() * 95;
    const px = 24 + rng() * (S - 48 - pw);
    const py = 24 + rng() * (S - 48 - ph);
    ctx.fillStyle = 'rgba(32,30,28,0.45)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(18,17,16,0.58)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
  }
  // Curved turning tire arcs across intersection
  ctx.strokeStyle = 'rgba(22,20,18,0.22)';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.62, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(S, S, S * 0.62, Math.PI, Math.PI * 1.5);
  ctx.stroke();

  // Grain
  for (let i = 0; i < 16000; i++) {
    const v = rng() > 0.5 ? 82 + rng() * 30 : 28 + rng() * 20;
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 4},0.32)`;
    ctx.fillRect(rng() * S, rng() * S, 2, 2);
  }
  // Two cast-iron manhole covers in intersection center-offset
  for (const [mx, my] of [
    [S * 0.38, S * 0.64],
    [S * 0.68, S * 0.34],
  ]) {
    ctx.fillStyle = '#242321';
    ctx.beginPath();
    ctx.arc(mx, my, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#56524b';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Paved roadside commercial parking lot asphalt with crisp white stall lines (GTA VI Ref #3!) */
function createParkingLotTexture(): THREE.CanvasTexture {
  const S = 512;
  const rng = makeRng(3319);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#33312e';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) {
    const v = rng() > 0.5 ? 72 + rng() * 26 : 24 + rng() * 16;
    ctx.fillStyle = `rgba(${v},${v - 1},${v - 2},0.3)`;
    ctx.fillRect(rng() * S, rng() * S, 2, 2);
  }
  // Oil stain drips centered in parking bays
  for (let bay = 0; bay < 6; bay++) {
    const bx = 42 + bay * 84;
    const g = ctx.createRadialGradient(bx, 120, 4, bx, 120, 32);
    g.addColorStop(0, 'rgba(14,13,12,0.52)');
    g.addColorStop(1, 'rgba(14,13,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(bx - 34, 86, 68, 68);
  }
  // Crisp slightly worn white stall dividing lines + top curb stop line
  ctx.fillStyle = 'rgba(222,218,210,0.85)';
  ctx.fillRect(0, 18, S, 8);
  ctx.fillRect(0, S - 26, S, 8);
  for (let x = 0; x <= S; x += 85) {
    ctx.fillRect(x, 18, 7, 178);
    ctx.fillRect(x, S - 196, 7, 178);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic weathered American concrete sidewalk expansion-joint slabs for Downtown plazas & blocks */
function createConcreteSidewalkTexture(): THREE.CanvasTexture {
  const S = 512;
  const rng = makeRng(5521);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9b968c';
  ctx.fillRect(0, 0, S, S);
  const step = 128;
  for (let y = 0; y < S; y += step) {
    for (let x = 0; x < S; x += step) {
      const v = Math.floor((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${152 + v},${147 + v},${138 + v})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }
  for (let i = 0; i < 16000; i++) {
    const v = rng() > 0.5 ? 175 + rng() * 28 : 112 + rng() * 24;
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.25)`;
    ctx.fillRect(rng() * S, rng() * S, 2, 2);
  }
  ctx.strokeStyle = 'rgba(58,55,50,0.68)';
  ctx.lineWidth = 3;
  for (let p = 0; p <= S; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 270);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function distToSegSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/**
 * Builds a smooth sculpted Terrain mesh with REAL Biome Blend Weights (Golden Beach Sand <-> Soft Florida Grass <-> Coastal Rock)
 * that sits 100% FLUSH with roads, sidewalks, boardwalks & gas stations (ZERO floating gaps or sunken trenches!).
 */
function buildTerrainGeo(centerX: number, centerZ: number, span: number, segs: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(span, span, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const sandWeights = new Float32Array(pos.count);
  const cSand = new THREE.Color('#d8c6a6');
  const cGrass = new THREE.Color('#445c30');
  const cDeepGrass = new THREE.Color('#354a24');
  const cRock = new THREE.Color('#6b6358');
  const cTmp = new THREE.Color();

  const smoothstep01 = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;

    // 1. Keep shipping channel seabed smoothly underwater beneath Bay Bridge (ends cleanly at beach & Starfish Island abutments!)
    if (wx >= 175 && wx <= 575 && Math.abs(wz) <= 22) {
      pos.setY(i, -2.4);
      sandWeights[i] = 1.0;
      colors[i * 3] = cSand.r; colors[i * 3 + 1] = cSand.g; colors[i * 3 + 2] = cSand.b;
      continue;
    }

    const g = sampleWorldGround(wx, wz);
    let y = g.y;

    // 2. Recess ONLY vertices strictly underneath paved urban aprons / asphalt lanes (by minimal -0.18m so shoulders stay 100% FLUSH!)
    const strictlyInsideDowntownSlab = wx >= -488 && wx <= 134 && Math.abs(wz) <= 912;
    const strictlyUnderOceanDrive = wx >= 103 && wx <= 139 && Math.abs(wz) <= 2400;
    const strictlyUnderGasApron =
      (wx >= 66 && wx <= 116 && wz >= -986 && wz <= -944) ||
      (wx >= -552 && wx <= -490 && wz >= 98 && wz <= 142);

    if (strictlyInsideDowntownSlab || strictlyUnderOceanDrive || strictlyUnderGasApron) {
      y = BASE_CITY_Y - 0.18;
    } else if (g.surface === 'road' || g.surface === 'highway') {
      y = g.y - 0.16;
    } else {
      // Narrow shoulder guard (only within exact road asphalt half-width + 2m so terrain tris never clip asphalt, yet verges sit FLUSH!)
      let underRoadEdge = false;
      for (let s = 0; s < INTERSTATE_SEGMENTS.length; s++) {
        const seg = INTERSTATE_SEGMENTS[s];
        const r = seg.width * 0.5 + 3.0;
        if (distToSegSq(wx, wz, seg.ax, seg.az, seg.bx, seg.bz) < r * r) {
          underRoadEdge = true;
          break;
        }
      }
      if (!underRoadEdge) {
        for (let s = 0; s < CONNECTOR_SEGMENTS.length; s++) {
          const seg = CONNECTOR_SEGMENTS[s];
          if (seg.kind !== 'bridge') {
            const r = seg.width * 0.5 + 2.5;
            if (distToSegSq(wx, wz, seg.ax, seg.az, seg.bx, seg.bz) < r * r) {
              underRoadEdge = true;
              break;
            }
          }
        }
      }
      if (underRoadEdge) y -= 0.14;
    }

    pos.setY(i, y);

    // 3. Smooth organic Sand <-> Grass <-> Rock biome weights (ZERO harsh stripes or green sushi-leaf sand!)
    const coastWave = Math.sin(wz * 0.011) * 9.0 + Math.cos(wz * 0.029) * 4.5;
    let sandW = 0.0;
    if (wx > 110) {
      // Vice Beach: smooth 24m natural transition from soft coastal park grass -> pure silky Miami golden beach sand!
      sandW = smoothstep01(122 + coastWave * 0.4, 146 + coastWave * 0.4, wx);
      // Starfish Island interior transitions softly from golden perimeter beach sand -> lush tropical island lawn!
      const ix = (wx - 785) / 215;
      const iz = wz / 285;
      const ir = Math.hypot(ix, iz);
      if (ir < 1.05) {
        sandW = smoothstep01(0.58, 0.90, ir);
      }
    } else if (Math.abs(wz) > 910 && wx > -60) {
      // Gentle coastal sand-dune transition along North & South coastal boulevard outside Downtown!
      sandW = smoothstep01(25 + coastWave, 108 + coastWave, wx) * 0.85;
    }
    sandWeights[i] = sandW;

    // Vertex tint (kept clean near white on sand so beach_sand_color.jpg shines naturally, soft natural tonal depth on hills!)
    const nMix = (Math.sin(wx * 0.012) * Math.cos(wz * 0.011) + 1) * 0.5;
    const rockMix = smoothstep01(24, 58, g.y);
    cTmp.copy(cGrass).lerp(cDeepGrass, nMix * 0.45).lerp(cRock, rockMix);
    cTmp.lerp(cSand, sandW);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSandMix', new THREE.BufferAttribute(sandWeights, 1));
  geo.computeVertexNormals();
  return geo;
}

/** Builds continuous subdivided 3D road ribbons conforming cleanly to sampleWorldGround! */
function buildRoadRibbonGeometry(segments: HighwaySegment[], yOffset = 0.04): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  for (const seg of segments) {
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const hw = seg.width * 0.5;
    const stepLen = seg.kind === 'bridge' ? 3 : 24;
    const steps = Math.max(2, Math.ceil(len / stepLen));

    for (let i = 0; i <= steps; i++) {
      const dist = (i / steps) * len;
      const cx = seg.ax + ux * dist;
      const cz = seg.az + uz * dist;
      const y =
        seg.kind === 'bridge'
          ? getBridgeElevation(cx) + yOffset
          : sampleWorldGround(cx, cz).y + yOffset;

      positions.push(cx - nx * hw, y, cz - nz * hw);
      positions.push(cx + nx * hw, y, cz + nz * hw);
      normals.push(0, 1, 0, 0, 1, 0);
      const vCoord = dist / 24;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < steps) {
        const a = vBase + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    vBase += (steps + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds GTA VI Ref #3 & #4 urban intersections:
 * - UV-mapped weathered intersection asphalt pads
 * - White pedestrian zebra crosswalks + crisp STOP bars set back from crosswalks
 * - Iconic Yellow Diagonal-Hatched Median Gore Islands approaching avenues (Ref #4 & #5!)
 * - Real 3D extruded concrete curbs bordering every Downtown block & Ocean Drive promenade!
 * - Terracotta-rose Miami Beach brick-paver sidewalk strips bordering avenues (Ref #4!)
 */
function buildUrbanStreetDetailsGeo() {
  const padPos: number[] = [];
  const padUv: number[] = [];
  const padIdx: number[] = [];
  let pv = 0;

  const strPos: number[] = [];
  const strIdx: number[] = [];
  let sv = 0;

  const yelPos: number[] = [];
  const yelIdx: number[] = [];
  let yv = 0;

  const curbPos: number[] = [];
  const curbIdx: number[] = [];
  let cv = 0;

  const paverPos: number[] = [];
  const paverUv: number[] = [];
  const paverIdx: number[] = [];
  let pavV = 0;

  const plazaPos: number[] = [];
  const plazaUv: number[] = [];
  const plazaIdx: number[] = [];
  let plzV = 0;

  const pushQuad = (arrPos: number[], arrIdx: number[], base: number, x0: number, x1: number, z0: number, z1: number, y: number) => {
    arrPos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    arrIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    return base + 4;
  };

  const pushUvQuad = (
    arrPos: number[],
    arrUv: number[],
    arrIdx: number[],
    base: number,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    uvScale = 1
  ) => {
    arrPos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    const u1 = (x1 - x0) / uvScale;
    const v1 = (z1 - z0) / uvScale;
    arrUv.push(0, 0, u1, 0, u1, v1, 0, v1);
    arrIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    return base + 4;
  };

  const pushRotatedStrip = (
    arrPos: number[],
    arrIdx: number[],
    base: number,
    cx: number,
    cz: number,
    len: number,
    thick: number,
    angle: number,
    y: number
  ) => {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const hl = len * 0.5;
    const ht = thick * 0.5;
    const pts: Array<[number, number]> = [
      [-hl, -ht],
      [hl, -ht],
      [hl, ht],
      [-hl, ht],
    ];
    for (const [lx, lz] of pts) {
      arrPos.push(cx + lx * ca - lz * sa, y, cz + lx * sa + lz * ca);
    }
    arrIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    return base + 4;
  };

  const pushBox = (x0: number, x1: number, z0: number, z1: number, yBot: number, yTop: number) => {
    // Top + 4 vertical faces for real 3D raised concrete curbs!
    const b = cv;
    curbPos.push(
      // Top (+Y)
      x0, yTop, z0, x1, yTop, z0, x1, yTop, z1, x0, yTop, z1,
      // South (+Z)
      x0, yBot, z1, x1, yBot, z1, x1, yTop, z1, x0, yTop, z1,
      // North (-Z)
      x1, yBot, z0, x0, yBot, z0, x0, yTop, z0, x1, yTop, z0,
      // East (+X)
      x1, yBot, z1, x1, yBot, z0, x1, yTop, z0, x1, yTop, z1,
      // West (-X)
      x0, yBot, z0, x0, yBot, z1, x0, yTop, z1, x0, yTop, z0
    );
    for (let f = 0; f < 5; f++) {
      const o = b + f * 4;
      curbIdx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
    cv += 20;
  };

  // 1. Intersections: Weathered pads sitting FLUSH at exact road height BASE_CITY_Y + 0.04 (ZERO overlapping roads underneath!)
  //    Crosswalks, STOP bars & yellow hatched gore strips use polygonOffset so they NEVER shimmer or Z-fight!
  for (const ax of DOWNTOWN_X_AVS) {
    const hwX = ax === 120 ? 10.2 : 8.5;
    for (const sz of DOWNTOWN_Z_STS) {
      const hwZ = 8.5;
      pv = pushUvQuad(padPos, padUv, padIdx, pv, ax - hwX, ax + hwX, sz - hwZ, sz + hwZ, BASE_CITY_Y + 0.04, hwX * 2);

      // Zebra crosswalks + thick white STOP bars ahead of each crosswalk (GTA VI Ref #4!)
      for (let k = -3; k <= 3; k++) {
        sv = pushQuad(strPos, strIdx, sv, ax + k * 2.1 - 0.44, ax + k * 2.1 + 0.44, sz - hwZ - 3.6, sz - hwZ - 0.6, BASE_CITY_Y + 0.068);
        sv = pushQuad(strPos, strIdx, sv, ax + k * 2.1 - 0.44, ax + k * 2.1 + 0.44, sz + hwZ + 0.6, sz + hwZ + 3.6, BASE_CITY_Y + 0.068);
        sv = pushQuad(strPos, strIdx, sv, ax - hwX - 3.6, ax - hwX - 0.6, sz + k * 2.1 - 0.44, sz + k * 2.1 + 0.44, BASE_CITY_Y + 0.068);
        if (ax < 120) {
          sv = pushQuad(strPos, strIdx, sv, ax + hwX + 0.6, ax + hwX + 3.6, sz + k * 2.1 - 0.44, sz + k * 2.1 + 0.44, BASE_CITY_Y + 0.068);
        }
      }
      // Crisp white STOP bars across incoming lanes (Ref #4!)
      sv = pushQuad(strPos, strIdx, sv, ax + 1.2, ax + hwX - 0.8, sz + hwZ + 4.4, sz + hwZ + 5.05, BASE_CITY_Y + 0.068);
      sv = pushQuad(strPos, strIdx, sv, ax - hwX + 0.8, ax - 1.2, sz - hwZ - 5.05, sz - hwZ - 4.4, BASE_CITY_Y + 0.068);
      sv = pushQuad(strPos, strIdx, sv, ax - hwX - 5.05, ax - hwX - 4.4, sz + 1.2, sz + hwZ - 0.8, BASE_CITY_Y + 0.068);

      // Yellow diagonal hatched gore median strips along Ocean Drive & major avenues (GTA VI Ref #4 & #5!)
      for (const dir of [-1, 1]) {
        const mz0 = sz + dir * (hwZ + 6.5);
        const mz1 = sz + dir * (hwZ + 26.5);
        const zMin = Math.min(mz0, mz1);
        const zMax = Math.max(mz0, mz1);
        yv = pushQuad(yelPos, yelIdx, yv, ax - 1.35, ax - 1.05, zMin, zMax, BASE_CITY_Y + 0.070);
        yv = pushQuad(yelPos, yelIdx, yv, ax + 1.05, ax + 1.35, zMin, zMax, BASE_CITY_Y + 0.070);
        yv = pushQuad(yelPos, yelIdx, yv, ax - 1.35, ax + 1.35, mz0 - 0.15, mz0 + 0.15, BASE_CITY_Y + 0.070);
        for (let d = 2.4; d < 19.0; d += 3.0) {
          const cz = zMin + d;
          yv = pushRotatedStrip(yelPos, yelIdx, yv, ax, cz, 2.7, 0.34, 0.56, BASE_CITY_Y + 0.070);
        }
      }
    }
  }

  // 2. Real 3D Raised Concrete Curbs + Miami Terracotta-Rose Paver Sidewalk Strips bordering EVERY Downtown block!
  const blockXSpans: Array<[number, number]> = [
    [-431, -329],
    [-311, -209],
    [-191, -89],
    [-71, 31],
    [49, 109.5],
  ];
  const curbH = BASE_CITY_Y + 0.21;
  const curbBot = BASE_CITY_Y - 0.02;

  for (let zi = 0; zi < DOWNTOWN_Z_STS.length - 1; zi++) {
    const z0 = DOWNTOWN_Z_STS[zi] + 9.0;
    const z1 = DOWNTOWN_Z_STS[zi + 1] - 9.0;
    for (const [x0, x1] of blockXSpans) {
      // 4 raised concrete curb rails framing each city block (0.45m wide x 0.21m step!)
      pushBox(x0, x0 + 0.48, z0, z1, curbBot, curbH);
      pushBox(x1 - 0.48, x1, z0, z1, curbBot, curbH);
      pushBox(x0, x1, z0, z0 + 0.48, curbBot, curbH);
      pushBox(x0, x1, z1 - 0.48, z1, curbBot, curbH);

      // Warm Miami Beach terracotta-rose brick-paver sidewalk strips wrapping the perimeter of each block (Ref #4!)
      const pw = 3.8;
      pavV = pushUvQuad(paverPos, paverUv, paverIdx, pavV, x0 + 0.48, x0 + 0.48 + pw, z0 + 0.48, z1 - 0.48, BASE_CITY_Y + 0.145, 5.5);
      pavV = pushUvQuad(paverPos, paverUv, paverIdx, pavV, x1 - 0.48 - pw, x1 - 0.48, z0 + 0.48, z1 - 0.48, BASE_CITY_Y + 0.145, 5.5);
      pavV = pushUvQuad(paverPos, paverUv, paverIdx, pavV, x0 + 0.48 + pw, x1 - 0.48 - pw, z0 + 0.48, z0 + 0.48 + pw, BASE_CITY_Y + 0.145, 5.5);
      pavV = pushUvQuad(paverPos, paverUv, paverIdx, pavV, x0 + 0.48 + pw, x1 - 0.48 - pw, z1 - 0.48 - pw, z1 - 0.48, BASE_CITY_Y + 0.145, 5.5);

      // Flush raised concrete interior block plaza at exact sidewalk height BASE_CITY_Y + 0.142 (ZERO sunken buildings or floating curbs!)
      plzV = pushUvQuad(plazaPos, plazaUv, plazaIdx, plzV, x0 + 0.48 + pw, x1 - 0.48 - pw, z0 + 0.48 + pw, z1 - 0.48 - pw, BASE_CITY_Y + 0.142, 10.0);
    }
  }
  // Ocean Drive East Beachfront Raised Concrete Curb (road edge x = 130.2) + Beachfront Retaining Lip (x = 140.8) extending into flush sand!
  pushBox(130.1, 130.62, -2395, -18, curbBot, curbH);
  pushBox(130.1, 130.62, 18, 2395, curbBot, curbH);
  pushBox(140.6, 141.12, -2395, -18, BASE_CITY_Y - 0.42, curbH);
  pushBox(140.6, 141.12, 18, 2395, BASE_CITY_Y - 0.42, curbH);

  // Full-Length 4.8km West Ocean Drive Pedestrian Sidewalk Curbs North & South of Downtown (with clean driveway opening for North Gas Station at z=-978..-952!)
  pushBox(109.45, 109.95, -2395, -978, curbBot, curbH);
  pushBox(109.45, 109.95, -952, -910, curbBot, curbH);
  pushBox(109.45, 109.95, 910, 2395, curbBot, curbH);
  // Outer pedestrian sidewalk garden border curb (clean architectural transition between sidewalk & coastal grass/sand!)
  pushBox(101.4, 101.9, -2395, -988, BASE_CITY_Y - 0.36, curbH);
  pushBox(101.4, 101.9, -942, -910, BASE_CITY_Y - 0.36, curbH);
  pushBox(101.4, 101.9, 910, 2395, BASE_CITY_Y - 0.36, curbH);

  // North Ocean Drive Gas Station Forecourt Perimeter Pedestrian Curbs (x = 64..102, z = -988..-942)
  pushBox(63.6, 109.8, -988.4, -987.8, BASE_CITY_Y - 0.36, curbH);
  pushBox(63.6, 109.8, -942.2, -941.6, BASE_CITY_Y - 0.36, curbH);
  pushBox(63.6, 64.2, -988.4, -941.6, BASE_CITY_Y - 0.36, curbH);

  // West Downtown Connector Pedestrian Sidewalk Curbs (z = -540, 0, +540 from x = -546 to -449)
  for (const cz of [-540, 0, 540]) {
    pushBox(-546, -449, cz - 9.1, cz - 8.6, curbBot, curbH);
    pushBox(-546, -449, cz + 8.6, cz + 9.1, curbBot, curbH);
    pushBox(-546, -449, cz - 14.4, cz - 13.9, BASE_CITY_Y - 0.36, curbH);
    pushBox(-546, -449, cz + 13.9, cz + 14.4, BASE_CITY_Y - 0.36, curbH);
  }

  // Downtown Outer Perimeter Concrete Retaining Skirt (eliminates any thin floating concrete slab edge!)
  pushBox(-495, 102, -920.4, -919.7, BASE_CITY_Y - 0.45, BASE_CITY_Y + 0.16);
  pushBox(-495, 102, 919.7, 920.4, BASE_CITY_Y - 0.45, BASE_CITY_Y + 0.16);
  pushBox(-495.4, -494.7, -920, 920, BASE_CITY_Y - 0.45, BASE_CITY_Y + 0.16);

  const padsGeo = new THREE.BufferGeometry();
  padsGeo.setAttribute('position', new THREE.Float32BufferAttribute(padPos, 3));
  padsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(padUv, 2));
  padsGeo.setIndex(padIdx);
  padsGeo.computeVertexNormals();

  const stripesGeo = new THREE.BufferGeometry();
  stripesGeo.setAttribute('position', new THREE.Float32BufferAttribute(strPos, 3));
  stripesGeo.setIndex(strIdx);
  stripesGeo.computeVertexNormals();

  const yellowGoreGeo = new THREE.BufferGeometry();
  yellowGoreGeo.setAttribute('position', new THREE.Float32BufferAttribute(yelPos, 3));
  yellowGoreGeo.setIndex(yelIdx);
  yellowGoreGeo.computeVertexNormals();

  const curbsGeo = new THREE.BufferGeometry();
  curbsGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
  curbsGeo.setIndex(curbIdx);
  curbsGeo.computeVertexNormals();

  const paversGeo = new THREE.BufferGeometry();
  paversGeo.setAttribute('position', new THREE.Float32BufferAttribute(paverPos, 3));
  paversGeo.setAttribute('uv', new THREE.Float32BufferAttribute(paverUv, 2));
  paversGeo.setIndex(paverIdx);
  paversGeo.computeVertexNormals();

  const plazasGeo = new THREE.BufferGeometry();
  plazasGeo.setAttribute('position', new THREE.Float32BufferAttribute(plazaPos, 3));
  plazasGeo.setAttribute('uv', new THREE.Float32BufferAttribute(plazaUv, 2));
  plazasGeo.setIndex(plazaIdx);
  plazasGeo.computeVertexNormals();

  return { padsGeo, stripesGeo, yellowGoreGeo, curbsGeo, paversGeo, plazasGeo };
}

/** Builds solid arched concrete bridge deck underside & side safety parapets over Henzia Bay */
function buildBayBridgeStructureGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  const xStart = 158;
  const xEnd = 618;
  const steps = 128;
  const halfW = 10.6;
  const wallH = 1.25;
  const deckThickness = 1.8;

  for (const side of [-1, 1]) {
    const zIn = side * (halfW - 0.55);
    const zOut = side * (halfW + 0.35);
    for (let i = 0; i <= steps; i++) {
      const x = xStart + (i / steps) * (xEnd - xStart);
      const y = getBridgeElevation(x);
      positions.push(x, y - deckThickness, zOut);
      positions.push(x, y + wallH, zOut);
      positions.push(x, y + wallH, zIn);
      positions.push(x, y, zIn);
      if (i < steps) {
        const b0 = vBase + i * 4;
        const b1 = b0 + 4;
        indices.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        indices.push(b0 + 1, b1 + 1, b0 + 2, b0 + 2, b1 + 1, b1 + 2);
        indices.push(b0 + 2, b1 + 2, b0 + 3, b0 + 3, b1 + 2, b1 + 3);
      }
    }
    vBase += (steps + 1) * 4;
  }

  for (let i = 0; i <= steps; i++) {
    const x = xStart + (i / steps) * (xEnd - xStart);
    const y = getBridgeElevation(x) - deckThickness;
    positions.push(x, y, -halfW);
    positions.push(x, y, halfW);
    if (i < steps) {
      const b0 = vBase + i * 2;
      indices.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function HenziaTerrainAndRoads() {
  const [
    asphaltNor,
    sidewalkNor,
    sidewalkRgh,
    paverCol,
    paverNor,
    paverRgh,
    curbCol,
    curbNor,
    beachSandCol,
    beachSandNor,
    floridaGrassCol,
  ] = useLoader(THREE.TextureLoader, [
    '/textures/henzia/asphalt_weathered_normal.jpg',
    '/textures/henzia/sidewalk_normal.jpg',
    '/textures/henzia/sidewalk_rough.jpg',
    '/textures/henzia/paver_color.jpg',
    '/textures/henzia/paver_normal.jpg',
    '/textures/henzia/paver_rough.jpg',
    '/textures/henzia/concrete_curb_color.jpg',
    '/textures/henzia/concrete_curb_normal.jpg',
    '/textures/henzia/beach_sand_color.jpg',
    '/textures/henzia/beach_sand_normal.jpg',
    '/textures/henzia/florida_grass_color.jpg',
  ]);

  const mats = useMemo(() => {
    const cityTex = createAsphaltRoadTextures(false);
    const hwyTex = createAsphaltRoadTextures(true);
    const interTex = createIntersectionPadTexture();
    const lotTex = createParkingLotTexture();
    const slabSidewalkTex = createConcreteSidewalkTexture();

    // Realistic sun-baked matte Florida asphalt — ZERO mirror glare, deep crisp palm/car shadows!
    const cityRoadMat = new THREE.MeshStandardMaterial({
      map: cityTex.colorMap,
      normalMap: configureRepeat(asphaltNor, 2.5, 2.5, false),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: cityTex.roughMap,
      roughness: 0.92,
      metalness: 0.01,
      envMapIntensity: 0.26,
      side: THREE.DoubleSide,
    });

    const hwyRoadMat = new THREE.MeshStandardMaterial({
      map: hwyTex.colorMap,
      normalMap: configureRepeat(asphaltNor, 2.5, 2.5, false),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: hwyTex.roughMap,
      roughness: 0.90,
      metalness: 0.01,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });

    const intersectionPadMat = new THREE.MeshStandardMaterial({
      map: interTex,
      normalMap: configureRepeat(asphaltNor, 2, 2, false),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.01,
      envMapIntensity: 0.26,
      side: THREE.DoubleSide,
    });

    const crosswalkMat = new THREE.MeshStandardMaterial({
      color: '#dddad0',
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });

    const yellowGoreMat = new THREE.MeshStandardMaterial({
      color: '#d8a229',
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    });

    const curbMat = new THREE.MeshStandardMaterial({
      map: configureRepeat(curbCol, 1, 1, true),
      normalMap: configureRepeat(curbNor, 1, 1, false),
      roughness: 0.88,
      metalness: 0.02,
      color: '#b4afa6',
      envMapIntensity: 0.42,
    });

    // Warm Miami Beach terracotta-rose brick pavers (GTA VI Ref #4!)
    const paverMat = new THREE.MeshStandardMaterial({
      map: configureRepeat(paverCol, 1, 1, true),
      normalMap: configureRepeat(paverNor, 1, 1, false),
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: configureRepeat(paverRgh, 1, 1, false),
      roughness: 0.84,
      metalness: 0.02,
      color: '#b98b7e',
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    });

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: slabSidewalkTex,
      normalMap: configureRepeat(sidewalkNor, 140, 220, false),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: configureRepeat(sidewalkRgh, 140, 220, false),
      roughness: 0.90,
      metalness: 0.01,
      color: '#aaa59c',
      envMapIntensity: 0.32,
    });

    const boardwalkMat = new THREE.MeshStandardMaterial({
      map: configureRepeat(paverCol, 3.5, 420, true),
      normalMap: configureRepeat(paverNor, 3.5, 420, false),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.82,
      metalness: 0.02,
      color: '#b89484',
      envMapIntensity: 0.45,
    });

    const parkingLotMat = new THREE.MeshStandardMaterial({
      map: lotTex,
      normalMap: configureRepeat(asphaltNor, 3, 3, false),
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });

    const bridgeConcreteMat = new THREE.MeshStandardMaterial({
      map: configureRepeat(curbCol, 16, 4, true),
      normalMap: configureRepeat(curbNor, 16, 4, false),
      roughness: 0.80,
      metalness: 0.03,
      color: '#cbc6bc',
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    });

    // REAL DUAL-BIOME SEAMLESS TERRAIN MATERIAL:
    // Silky golden Miami Beach sand (`beach_sand_color.jpg`) smoothly blending into soft natural Florida park grass (`florida_grass_color.jpg`)!
    // ZERO crunchy sushi-leaf grass blades on the beach, ZERO headlight sparkle blowout!
    const sandTex = configureRepeat(beachSandCol, 1, 1, true);
    const grassTex = configureRepeat(floridaGrassCol, 1, 1, true);
    const sandNor = configureRepeat(beachSandNor, 140, 140, false);

    const terrainMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: sandNor,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.08,
    });
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSandTex = { value: sandTex };
      shader.uniforms.uGrassTex = { value: grassTex };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aSandMix;
          varying float vSandMix;
          varying vec2 vWorldXZ;
          varying float vWorldY;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 henziaWp = modelMatrix * vec4(transformed, 1.0);
          vWorldXZ = henziaWp.xz;
          vWorldY = henziaWp.y;
          vSandMix = aSandMix;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uSandTex;
          uniform sampler2D uGrassTex;
          varying float vSandMix;
          varying vec2 vWorldXZ;
          varying float vWorldY;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 sandUv = vWorldXZ * 0.072;
          vec2 grassUv = vWorldXZ * 0.058;
          vec3 sCol = texture2D(uSandTex, sandUv).rgb;
          vec3 gCol = texture2D(uGrassTex, grassUv).rgb;
          // Subtle macro beach dampness near ocean waterline (x ~ 195..225) & warm rock blend high on mountains!
          float wetShore = smoothstep(1.08, 0.78, vWorldY) * vSandMix;
          sCol *= mix(1.0, 0.76, wetShore);
          float macroVar = 0.94 + 0.12 * sin(vWorldXZ.x * 0.018) * cos(vWorldXZ.y * 0.016);
          float rockW = smoothstep(26.0, 56.0, vWorldY);
          vec3 landCol = mix(gCol * macroVar, vec3(0.38, 0.35, 0.31) * macroVar, rockW);
          // Smooth organic micro-dithered blend between real beach sand & soft Florida grass!
          float sNoise = sin(vWorldXZ.x * 0.09 + vWorldXZ.y * 0.07) * 0.08;
          float blendSand = clamp(vSandMix + sNoise * (1.0 - abs(vSandMix * 2.0 - 1.0)), 0.0, 1.0);
          diffuseColor.rgb *= mix(landCol, sCol, blendSand);`
        );
    };
    terrainMat.customProgramCacheKey = () => 'henzia_dual_biome_sand_grass_v1';

    const farTerrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.08,
    });

    const blockPlazaTex = createConcreteSidewalkTexture();
    blockPlazaTex.repeat.set(1, 1);
    const blockPlazaMat = new THREE.MeshStandardMaterial({
      map: blockPlazaTex,
      normalMap: configureRepeat(sidewalkNor, 1, 1, false),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
      metalness: 0.01,
      color: '#aca79d',
      envMapIntensity: 0.26,
    });

    // Dedicated continuous concrete pedestrian sidewalk material for Ocean Drive North/South & Gas Station walkways
    const coastalSidewalkTex = createConcreteSidewalkTexture();
    coastalSidewalkTex.repeat.set(1.5, 420);
    const coastalSidewalkMat = new THREE.MeshStandardMaterial({
      map: coastalSidewalkTex,
      normalMap: configureRepeat(sidewalkNor, 2, 420, false),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.90,
      metalness: 0.01,
      color: '#b0aba1',
      envMapIntensity: 0.30,
    });

    const connectorWalkTex = createConcreteSidewalkTexture();
    connectorWalkTex.repeat.set(16, 1.2);
    const connectorWalkMat = new THREE.MeshStandardMaterial({
      map: connectorWalkTex,
      normalMap: configureRepeat(sidewalkNor, 16, 1.2, false),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.90,
      metalness: 0.01,
      color: '#b0aba1',
      envMapIntensity: 0.30,
    });

    return {
      cityRoadMat,
      hwyRoadMat,
      intersectionPadMat,
      crosswalkMat,
      yellowGoreMat,
      curbMat,
      paverMat,
      sidewalkMat,
      blockPlazaMat,
      coastalSidewalkMat,
      connectorWalkMat,
      boardwalkMat,
      parkingLotMat,
      bridgeConcreteMat,
      terrainMat,
      farTerrainMat,
    };
  }, [asphaltNor, sidewalkNor, sidewalkRgh, paverCol, paverNor, paverRgh, curbCol, curbNor, beachSandCol, beachSandNor, floridaGrassCol]);

  const {
    cityRoadsGeo,
    highwayGeo,
    padsGeo,
    stripesGeo,
    yellowGoreGeo,
    curbsGeo,
    paversGeo,
    plazasGeo,
    bridgeStructGeo,
    farWorldGeo,
  } = useMemo(() => {
    // NON-OVERLAPPING Downtown Grid Segments: every road stops cleanly at the intersection pad edge!
    // ZERO overlapping road-on-road polygons anywhere -> ZERO Z-fighting or shimmering!
    const dtSegments: HighwaySegment[] = [];
    for (const ax of DOWNTOWN_X_AVS) {
      const roadW = ax === 120 ? 20.4 : 17.0;
      for (let zi = 0; zi < DOWNTOWN_Z_STS.length - 1; zi++) {
        const zStart = DOWNTOWN_Z_STS[zi] + 8.5;
        const zEnd = DOWNTOWN_Z_STS[zi + 1] - 8.5;
        dtSegments.push({ ax, az: zStart, bx: ax, bz: zEnd, width: roadW, kind: 'avenue' });
      }
    }
    for (const sz of DOWNTOWN_Z_STS) {
      for (let xi = 0; xi < DOWNTOWN_X_AVS.length - 1; xi++) {
        const hwA = DOWNTOWN_X_AVS[xi] === 120 ? 10.2 : 8.5;
        const hwB = DOWNTOWN_X_AVS[xi + 1] === 120 ? 10.2 : 8.5;
        const xStart = DOWNTOWN_X_AVS[xi] + hwA;
        const xEnd = DOWNTOWN_X_AVS[xi + 1] - hwB;
        dtSegments.push({ ax: xStart, az: sz, bx: xEnd, bz: sz, width: 17.0, kind: 'avenue' });
      }
    }
    const nonBridgeConnectors = CONNECTOR_SEGMENTS.filter((s) => s.kind !== 'bridge');
    const bridgeSegs = CONNECTOR_SEGMENTS.filter((s) => s.kind === 'bridge');

    const cityGeo = buildRoadRibbonGeometry(
      [...dtSegments, ...nonBridgeConnectors.filter((s) => s.kind === 'avenue'), ...ISLAND_SEGMENTS],
      0.04
    );
    const hwyGeo = buildRoadRibbonGeometry(
      [...INTERSTATE_SEGMENTS, ...nonBridgeConnectors.filter((s) => s.kind === 'highway'), ...bridgeSegs],
      0.068
    );
    const urbanDetails = buildUrbanStreetDetailsGeo();
    const bStruct = buildBayBridgeStructureGeometry();
    const farGeo = buildTerrainGeo(0, 0, 20000, 140);
    // Keep coarse far-terrain shell well below high-res near-terrain & highway ribbons so coarse triangles NEVER poke through roads!
    farGeo.translate(0, -3.5, 0);

    return {
      cityRoadsGeo: cityGeo,
      highwayGeo: hwyGeo,
      ...urbanDetails,
      bridgeStructGeo: bStruct,
      farWorldGeo: farGeo,
    };
  }, []);

  const [terrainCenter, setTerrainCenter] = useState<[number, number]>([0, 0]);
  const lastSnapRef = useRef<[number, number]>([0, 0]);

  useFrame(() => {
    const snap = 400;
    const sx = Math.round(henziaRefs.focusPos.x / snap) * snap;
    const sz = Math.round(henziaRefs.focusPos.z / snap) * snap;
    if (sx !== lastSnapRef.current[0] || sz !== lastSnapRef.current[1]) {
      lastSnapRef.current = [sx, sz];
      setTerrainCenter([sx, sz]);
    }
  });

  const nearTerrainGeo = useMemo(() => buildTerrainGeo(terrainCenter[0], terrainCenter[1], 1800, 144), [terrainCenter]);

  useEffect(() => {
    return () => {
      nearTerrainGeo.dispose();
    };
  }, [nearTerrainGeo]);

  // Flagship striped commercial parking lots flanking Ocean Drive & Downtown plazas (Ref #3!)
  const parkingLots: Array<[number, number, number, number]> = [
    [95, 76, 20, 26],
    [95, -104, 20, 26],
    [95, 256, 20, 26],
    [-44, 88, 24, 26],
    [-44, -92, 24, 26],
    [-164, 88, 24, 26],
  ];

  return (
    <group>
      {/* Massive 20km x 20km outer Vinewood Hills & Coastal Ridge shell */}
      <mesh geometry={farWorldGeo} material={mats.farTerrainMat} receiveShadow />

      {/* High-detail PBR subtropical grass/sand near-terrain (recessed cleanly below roads!) */}
      <mesh
        position={[terrainCenter[0], 0, terrainCenter[1]]}
        geometry={nearTerrainGeo}
        material={mats.terrainMat}
        receiveShadow
      />

      {/* Downtown Henzia weathered concrete sub-apron + flush raised block interior plazas */}
      <mesh position={[-193, BASE_CITY_Y - 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.sidewalkMat} receiveShadow>
        <planeGeometry args={[604, 1840]} />
      </mesh>
      <mesh geometry={plazasGeo} material={mats.blockPlazaMat} receiveShadow />

      {/* North & South Ocean Drive West Pedestrian Sidewalks (split cleanly around Downtown cross-streets & Gas Station driveway!) */}
      <mesh position={[105.6, BASE_CITY_Y + 0.142, -1694]} rotation={[-Math.PI / 2, 0, 0]} material={mats.coastalSidewalkMat} receiveShadow>
        <planeGeometry args={[8.1, 1412]} />
      </mesh>
      <mesh position={[105.6, BASE_CITY_Y + 0.142, -925.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.connectorWalkMat} receiveShadow>
        <planeGeometry args={[8.1, 33]} />
      </mesh>
      <mesh position={[105.6, BASE_CITY_Y + 0.142, 1654.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.coastalSidewalkMat} receiveShadow>
        <planeGeometry args={[8.1, 1491]} />
      </mesh>

      {/* Flagship North Ocean Drive Gas Station — REAL Paved Asphalt Driveway + Concrete Forecourt + Pedestrian Perimeter Walkways! */}
      <mesh position={[87, BASE_CITY_Y + 0.055, -965]} rotation={[-Math.PI / 2, 0, 0]} material={mats.intersectionPadMat} receiveShadow>
        <planeGeometry args={[46, 46]} />
      </mesh>
      <mesh position={[108, BASE_CITY_Y + 0.06, -965]} rotation={[-Math.PI / 2, 0, 0]} material={mats.intersectionPadMat} receiveShadow>
        <planeGeometry args={[12, 26]} />
      </mesh>
      <mesh position={[87, BASE_CITY_Y + 0.144, -990.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.connectorWalkMat} receiveShadow>
        <planeGeometry args={[48, 5]} />
      </mesh>
      <mesh position={[87, BASE_CITY_Y + 0.144, -939.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.connectorWalkMat} receiveShadow>
        <planeGeometry args={[48, 5]} />
      </mesh>

      {/* Flagship West Downtown Gas Station Paved Forecourt & Driveway connecting cleanly to I-95! */}
      <mesh position={[-520, BASE_CITY_Y + 0.055, 120]} rotation={[-Math.PI / 2, 0, 0]} material={mats.intersectionPadMat} receiveShadow>
        <planeGeometry args={[56, 44]} />
      </mesh>

      {/* Paved Pedestrian Sidewalks bordering ALL 3 West Downtown Connector Streets (z = -540, 0, +540)! */}
      {[-540, 0, 540].map((cz) => (
        <group key={cz}>
          <mesh position={[-497.5, BASE_CITY_Y + 0.142, cz - 11.4]} rotation={[-Math.PI / 2, 0, 0]} material={mats.connectorWalkMat} receiveShadow>
            <planeGeometry args={[98, 5.4]} />
          </mesh>
          <mesh position={[-497.5, BASE_CITY_Y + 0.142, cz + 11.4]} rotation={[-Math.PI / 2, 0, 0]} material={mats.connectorWalkMat} receiveShadow>
            <planeGeometry args={[98, 5.4]} />
          </mesh>
        </group>
      ))}

      {/* Warm Miami Beach Terracotta-Rose Paver Sidewalk Borders wrapping every city block (Ref #4!) */}
      <mesh geometry={paversGeo} material={mats.paverMat} receiveShadow />

      {/* Ocean Drive Beachfront Terracotta-Paver Promenade Boardwalk (split cleanly around Bay Bridge z = -11..+11!) */}
      <mesh position={[135.7, BASE_CITY_Y + 0.145, -1205.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.boardwalkMat} receiveShadow>
        <planeGeometry args={[10.2, 2389]} />
      </mesh>
      <mesh position={[135.7, BASE_CITY_Y + 0.145, 1205.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.boardwalkMat} receiveShadow>
        <planeGeometry args={[10.2, 2389]} />
      </mesh>

      {/* Striped Roadside Commercial Parking Lots (Ref #3!) */}
      {parkingLots.map(([lx, lz, lw, ld], idx) => (
        <mesh key={idx} position={[lx, BASE_CITY_Y + 0.158, lz]} rotation={[-Math.PI / 2, 0, 0]} material={mats.parkingLotMat} receiveShadow>
          <planeGeometry args={[lw, ld]} />
        </mesh>
      ))}

      {/* Real 3D Extruded Concrete Street Curbs (0.21m raised step casting crisp shadows!) */}
      <mesh geometry={curbsGeo} material={mats.curbMat} castShadow receiveShadow />

      {/* Sun-Baked Weathered Florida Asphalt City Avenues & Ocean Drive */}
      <mesh geometry={cityRoadsGeo} material={mats.cityRoadMat} receiveShadow />

      {/* Textured Intersection Asphalt Pads, Crosswalks + STOP Bars & Yellow Diagonal Gore Medians! */}
      <mesh geometry={padsGeo} material={mats.intersectionPadMat} receiveShadow />
      <mesh geometry={stripesGeo} material={mats.crosswalkMat} receiveShadow />
      <mesh geometry={yellowGoreGeo} material={mats.yellowGoreMat} receiveShadow />

      {/* 20km Interstate 95 Expressway & Bay Bridge Paved Asphalt Deck */}
      <mesh geometry={highwayGeo} material={mats.hwyRoadMat} receiveShadow />

      {/* Henzia Bay Arched Concrete Bridge Structure & Parapet Walls */}
      <mesh geometry={bridgeStructGeo} material={mats.bridgeConcreteMat} castShadow receiveShadow />
    </group>
  );
}
