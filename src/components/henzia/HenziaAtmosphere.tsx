import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import { henziaRefs } from '../../game/henziaRefs';
import { TimeOfDay, useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';

// 3 minutes Day + 3 minutes Sunset + 3 minutes Night = 9 minute continuous smooth cycle!
const PHASE_SEC = 180;
const CYCLE_TOTAL_SEC = PHASE_SEC * 3;
const TRANSITION_SEC = 42; // Smooth 42-second crossfade at the end of every 3-minute phase!

export interface AtmoPreset {
  hdri: string;
  envIntensity: number;
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  sunDiscColor: string;
  sunDiscMult: number;
  sunDiscOpacity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  skySunGlow: string;
  cloudLight: string;
  cloudShadow: string;
  cloudCover: number;
  nightWeight: number;
}

export const ATMOSPHERE_PRESETS: Record<TimeOfDay, AtmoPreset> = {
  // 0:00 - 3:00 — Crisp Florida Afternoon Daylight (GTA VI Golden Daylight)
  afternoon: {
    hdri: '/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
    envIntensity: 0.82,
    sunDir: [-0.48, 0.44, -0.76],
    sunColor: '#fff0d4',
    sunIntensity: 3.85,
    sunDiscColor: '#fff4dc',
    sunDiscMult: 2.8,
    sunDiscOpacity: 0.92,
    hemiSky: '#7fb3e8',
    hemiGround: '#4a4338',
    hemiIntensity: 0.54,
    fogColor: '#c7d5e2',
    fogNear: 580,
    fogFar: 4200,
    skyZenith: '#1b4986',
    skyMid: '#5c8ec6',
    skyHorizon: '#e2d7c8',
    skySunGlow: '#ffe5bd',
    cloudLight: '#fcf8f2',
    cloudShadow: '#7b8fa8',
    cloudCover: 0.62,
    nightWeight: 0,
  },
  // 3:00 - 6:00 — Restored Signature Vice Sunset (rich coral-amber horizon, deep indigo zenith, blazing low golden sun!)
  sunset: {
    hdri: '/hdri/venice_sunset_1k.hdr',
    envIntensity: 1.28,
    sunDir: [-0.15, 0.18, -0.97],
    sunColor: '#ffa858',
    sunIntensity: 4.3,
    sunDiscColor: '#ffc978',
    sunDiscMult: 4.2,
    sunDiscOpacity: 1.0,
    hemiSky: '#ff9675',
    hemiGround: '#322b42',
    hemiIntensity: 0.74,
    fogColor: '#de8c6e',
    fogNear: 380,
    fogFar: 3000,
    skyZenith: '#142a5c',
    skyMid: '#4c4678',
    skyHorizon: '#e8795b',
    skySunGlow: '#ffcb7a',
    cloudLight: '#ffc88a',
    cloudShadow: '#5a4562',
    cloudCover: 0.48,
    nightWeight: 0,
  },
  // 6:00 - 9:00 — Restored Signature Midnight Vice Night (deep cobalt starry sky, cool moonlight, glowing headlights!)
  night: {
    hdri: '/hdri/shanghai_bund_1k.hdr',
    envIntensity: 0.85,
    sunDir: [-0.35, 0.42, -0.84],
    sunColor: '#7ca2e8',
    sunIntensity: 0.65,
    sunDiscColor: '#cad8ff',
    sunDiscMult: 1.4,
    sunDiscOpacity: 0.30,
    hemiSky: '#24345c',
    hemiGround: '#14141d',
    hemiIntensity: 0.42,
    fogColor: '#0e1424',
    fogNear: 230,
    fogFar: 1950,
    skyZenith: '#050814',
    skyMid: '#0b142a',
    skyHorizon: '#16213e',
    skySunGlow: '#3c548a',
    cloudLight: '#243252',
    cloudShadow: '#0b1120',
    cloudCover: 0.24,
    nightWeight: 1,
  },
};

const PHASE_ORDER: TimeOfDay[] = ['afternoon', 'sunset', 'night'];

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunGlow;
  uniform vec3 uCloudLight;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunDir;
  uniform float uCloudCover;
  uniform float uNight;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * noise2D(p);
      p = rot * p * 2.08 + vec2(3.1, 1.7);
      amp *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    vec3 upper = mix(uMid, uZenith, smoothstep(0.14, 0.78, elev));
    vec3 col = mix(uHorizon, upper, smoothstep(0.0, 0.34, elev));

    vec3 sDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sDir), 0.0);
    float mieWide = pow(sunDot, 4.5) * mix(0.36, 0.14, uNight);
    float mieTight = pow(sunDot, 38.0) * mix(0.62, 0.18, uNight);
    float sunCore = smoothstep(0.9976, 0.9994, sunDot) * mix(2.1, 0.65, uNight);
    col += uSunGlow * (mieWide + mieTight + sunCore);

    if (dir.y > 0.025 && uCloudCover > 0.01) {
      vec2 cuv = (dir.xz / (dir.y + 0.24)) * 1.45 + vec2(uTime * 0.0022, uTime * 0.0009);
      float baseN = fbmClouds(cuv);
      float detailN = fbmClouds(cuv * 2.6 + vec2(4.2, -1.8));
      float dens = smoothstep(0.47, 0.80, baseN * 0.78 + detailN * 0.28);

      vec2 sunStep = sDir.xz * 0.14;
      float sunSample = fbmClouds(cuv + sunStep);
      float litFactor = clamp(0.55 + (baseN - sunSample) * 2.4 + pow(sunDot, 3.0) * 0.45, 0.0, 1.0);
      vec3 cCol = mix(uCloudShadow, uCloudLight, litFactor);
      cCol = mix(uHorizon * 1.04, cCol, smoothstep(0.03, 0.26, dir.y));

      float horizonFade = smoothstep(0.025, 0.18, dir.y) * (1.0 - smoothstep(0.68, 0.96, dir.y));
      col = mix(col, cCol, dens * horizonFade * uCloudCover);
    }

    // Crisp pinpoint night sky stars fading in smoothly as dusk turns to night!
    if (uNight > 0.05 && dir.y > 0.08) {
      vec3 scaled = dir * 320.0;
      vec3 cell = floor(scaled);
      vec3 f = fract(scaled) - 0.5;
      float s = hash31(cell);
      if (s > 0.992) {
        float starDot = 1.0 - smoothstep(0.05, 0.28, length(f));
        float twinkle = 0.65 + 0.35 * fract(s * 97.3);
        col += vec3(0.86, 0.92, 1.0) * starDot * twinkle * smoothstep(0.08, 0.32, dir.y) * 1.45 * uNight;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function HenziaAtmosphere({ onSunReady }: { onSunReady: (mesh: THREE.Mesh | null) => void }) {
  const timeOfDay = useHenziaStore((s) => s.timeOfDay);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const preset = ATMOSPHERE_PRESETS[timeOfDay];

  const skyRef = useRef<THREE.Mesh>(null);
  const sunMeshRef = useRef<THREE.Mesh>(null);
  const sunMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const { scene } = useThree();

  // Reusable scratch objects (zero GC allocations at 60 FPS!)
  const tmp = useMemo(
    () => ({
      vA: new THREE.Vector3(),
      vB: new THREE.Vector3(),
      sunDir: new THREE.Vector3(...preset.sunDir).normalize(),
      cA: new THREE.Color(),
      cB: new THREE.Color(),
      fogCol: new THREE.Color(preset.fogColor),
      sunCol: new THREE.Color(preset.sunColor),
      discCol: new THREE.Color(preset.sunDiscColor),
      hemiSky: new THREE.Color(preset.hemiSky),
      hemiGnd: new THREE.Color(preset.hemiGround),
    }),
    []
  );

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color(preset.skyZenith) },
          uMid: { value: new THREE.Color(preset.skyMid) },
          uHorizon: { value: new THREE.Color(preset.skyHorizon) },
          uSunGlow: { value: new THREE.Color(preset.skySunGlow) },
          uCloudLight: { value: new THREE.Color(preset.cloudLight) },
          uCloudShadow: { value: new THREE.Color(preset.cloudShadow) },
          uSunDir: { value: new THREE.Vector3(...preset.sunDir).normalize() },
          uCloudCover: { value: preset.cloudCover },
          uNight: { value: preset.nightWeight },
          uTime: { value: 0 },
        },
      }),
    []
  );

  useEffect(() => {
    const fog = new THREE.Fog(preset.fogColor, preset.fogNear, preset.fogFar);
    scene.fog = fog;
    scene.background = new THREE.Color(preset.fogColor);
  }, [scene]);

  useEffect(() => {
    henziaRefs.sunMesh = sunMeshRef.current;
    onSunReady(sunMeshRef.current);
    return () => {
      henziaRefs.sunMesh = null;
      onSunReady(null);
    };
  }, [onSunReady]);

  const shadowMapSize = graphicsQuality === 'ultra' ? 2048 : 1024;
  const shadowExtent = 76;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    skyMat.uniforms.uTime.value += dt;

    // Advance 9-minute Day (3m) -> Sunset (3m) -> Night (3m) clock continuously (paused only in Escape menu)
    if (!useGameStore.getState().escapeMenuOpen) {
      henziaRefs.cycleClockSec = (henziaRefs.cycleClockSec + dt) % CYCLE_TOTAL_SEC;
    }

    const clock = henziaRefs.cycleClockSec;
    const phaseIdx = Math.floor(clock / PHASE_SEC) % 3;
    const nextIdx = (phaseIdx + 1) % 3;
    const localSec = clock - phaseIdx * PHASE_SEC;
    const blend = smooth01((localSec - (PHASE_SEC - TRANSITION_SEC)) / TRANSITION_SEC);

    const activePhase = PHASE_ORDER[phaseIdx];
    const pA = ATMOSPHERE_PRESETS[activePhase];
    const pB = ATMOSPHERE_PRESETS[PHASE_ORDER[nextIdx]];

    // Keep Zustand timeOfDay & HDRI synchronized when crossing each 3-minute boundary
    if (useHenziaStore.getState().timeOfDay !== activePhase) {
      useHenziaStore.getState().syncTimeOfDayPhase(activePhase);
    }

    const lerpColor = (out: THREE.Color, hexA: string, hexB: string) => {
      tmp.cA.set(hexA);
      tmp.cB.set(hexB);
      return out.copy(tmp.cA).lerp(tmp.cB, blend);
    };

    // Smoothly interpolate sun arc, sky dome, cumulus clouds, fog, directional sun & hemisphere bounce!
    tmp.vA.set(...pA.sunDir).normalize();
    tmp.vB.set(...pB.sunDir).normalize();
    tmp.sunDir.copy(tmp.vA).lerp(tmp.vB, blend).normalize();

    lerpColor(skyMat.uniforms.uZenith.value, pA.skyZenith, pB.skyZenith);
    lerpColor(skyMat.uniforms.uMid.value, pA.skyMid, pB.skyMid);
    lerpColor(skyMat.uniforms.uHorizon.value, pA.skyHorizon, pB.skyHorizon);
    lerpColor(skyMat.uniforms.uSunGlow.value, pA.skySunGlow, pB.skySunGlow);
    lerpColor(skyMat.uniforms.uCloudLight.value, pA.cloudLight, pB.cloudLight);
    lerpColor(skyMat.uniforms.uCloudShadow.value, pA.cloudShadow, pB.cloudShadow);
    skyMat.uniforms.uSunDir.value.copy(tmp.sunDir);
    skyMat.uniforms.uCloudCover.value = THREE.MathUtils.lerp(pA.cloudCover, pB.cloudCover, blend);
    const nightWeight = THREE.MathUtils.lerp(pA.nightWeight, pB.nightWeight, blend);
    skyMat.uniforms.uNight.value = nightWeight;

    lerpColor(tmp.fogCol, pA.fogColor, pB.fogColor);
    const fogNear = THREE.MathUtils.lerp(pA.fogNear, pB.fogNear, blend);
    const fogFar = THREE.MathUtils.lerp(pA.fogFar, pB.fogFar, blend);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(tmp.fogCol);
      scene.fog.near = fogNear;
      scene.fog.far = fogFar;
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(tmp.fogCol);
    }

    lerpColor(tmp.sunCol, pA.sunColor, pB.sunColor);
    lerpColor(tmp.discCol, pA.sunDiscColor, pB.sunDiscColor);
    lerpColor(tmp.hemiSky, pA.hemiSky, pB.hemiSky);
    lerpColor(tmp.hemiGnd, pA.hemiGround, pB.hemiGround);

    const sunInt = THREE.MathUtils.lerp(pA.sunIntensity, pB.sunIntensity, blend);
    const hemiInt = THREE.MathUtils.lerp(pA.hemiIntensity, pB.hemiIntensity, blend);
    const discMult = THREE.MathUtils.lerp(pA.sunDiscMult, pB.sunDiscMult, blend);
    const discOp = THREE.MathUtils.lerp(pA.sunDiscOpacity, pB.sunDiscOpacity, blend);

    if (sunMatRef.current) {
      sunMatRef.current.color.copy(tmp.discCol).multiplyScalar(discMult);
      sunMatRef.current.opacity = discOp;
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(tmp.hemiSky);
      hemiLightRef.current.groundColor.copy(tmp.hemiGnd);
      hemiLightRef.current.intensity = hemiInt;
    }

    // Publish live interpolated atmosphere to Ocean & Headlights (zero React re-renders!)
    henziaRefs.liveAtmo.sunDir.copy(tmp.sunDir);
    henziaRefs.liveAtmo.sunColor.copy(tmp.sunCol);
    henziaRefs.liveAtmo.skyHorizon.copy(skyMat.uniforms.uHorizon.value);
    henziaRefs.liveAtmo.skyZenith.copy(skyMat.uniforms.uZenith.value);
    henziaRefs.liveAtmo.fogColor.copy(tmp.fogCol);
    henziaRefs.liveAtmo.fogNear = fogNear;
    henziaRefs.liveAtmo.fogFar = fogFar;
    henziaRefs.liveAtmo.nightWeight = nightWeight;

    const f = henziaRefs.focusPos;
    if (skyRef.current) {
      skyRef.current.position.set(f.x, 0, f.z);
    }
    if (sunMeshRef.current) {
      sunMeshRef.current.position.set(
        f.x + tmp.sunDir.x * 1650,
        tmp.sunDir.y * 1650,
        f.z + tmp.sunDir.z * 1650
      );
    }
    if (dirLightRef.current) {
      dirLightRef.current.color.copy(tmp.sunCol);
      dirLightRef.current.intensity = sunInt;
      const texel = (shadowExtent * 2) / shadowMapSize;
      const sx = Math.round(f.x / texel) * texel;
      const sz = Math.round(f.z / texel) * texel;
      dirLightRef.current.position.set(
        sx + tmp.sunDir.x * 240,
        Math.max(30, f.y + tmp.sunDir.y * 240),
        sz + tmp.sunDir.z * 240
      );
      dirLightRef.current.target.position.set(sx, f.y, sz);
      dirLightRef.current.target.updateMatrixWorld();
    }
  });

  return (
    <>
      <Suspense fallback={null}>
        <Environment files={preset.hdri} environmentIntensity={preset.envIntensity} />
      </Suspense>

      <mesh ref={skyRef} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[4800, 32, 20]} />
        <primitive object={skyMat} attach="material" />
      </mesh>

      <mesh ref={sunMeshRef} frustumCulled={false} renderOrder={-5}>
        <sphereGeometry args={[38, 24, 24]} />
        <meshBasicMaterial
          ref={sunMatRef}
          color={preset.sunDiscColor}
          toneMapped={false}
          fog={false}
          depthWrite={false}
          transparent
          opacity={preset.sunDiscOpacity}
        />
      </mesh>

      <directionalLight
        ref={dirLightRef}
        castShadow
        color={preset.sunColor}
        intensity={preset.sunIntensity}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.00035}
        shadow-normalBias={0.032}
        shadow-camera-near={15}
        shadow-camera-far={580}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
      />

      <hemisphereLight ref={hemiLightRef} args={[preset.hemiSky, preset.hemiGround, preset.hemiIntensity]} />
    </>
  );
}
