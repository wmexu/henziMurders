import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { OCEAN_Y } from '../../game/henziaWorld';
import { henziaRefs } from '../../game/henziaRefs';
import { useHenziaStore } from '../../game/henziaStore';
import { ATMOSPHERE_PRESETS } from './HenziaAtmosphere';

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Subtle rolling ocean swell (keeps shoreline gentle and natural against raised golden Miami beach!)
    wp.y += sin(wp.x * 0.045 + uTime * 1.1) * 0.09 + cos(wp.z * 0.038 - uTime * 0.85) * 0.08;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorldPos;

  // Multi-directional animated capillary & ocean swell wave normal
  vec3 computeWaveNormal(vec2 p, float t) {
    float h0 =
      sin(p.x * 0.14 + t * 1.55) * 0.24 +
      cos(p.y * 0.11 - t * 1.25) * 0.22 +
      sin((p.x * 0.29 + p.y * 0.23) + t * 2.15) * 0.11 +
      cos((p.x * 0.58 - p.y * 0.49) - t * 2.85) * 0.055 +
      sin((p.x * 1.15 + p.y * 0.92) + t * 3.60) * 0.028;

    float eps = 0.22;
    float hx =
      sin((p.x + eps) * 0.14 + t * 1.55) * 0.24 +
      cos(p.y * 0.11 - t * 1.25) * 0.22 +
      sin(((p.x + eps) * 0.29 + p.y * 0.23) + t * 2.15) * 0.11 +
      cos(((p.x + eps) * 0.58 - p.y * 0.49) - t * 2.85) * 0.055 +
      sin(((p.x + eps) * 1.15 + p.y * 0.92) + t * 3.60) * 0.028;

    float hz =
      sin(p.x * 0.14 + t * 1.55) * 0.24 +
      cos((p.y + eps) * 0.11 - t * 1.25) * 0.22 +
      sin((p.x * 0.29 + (p.y + eps) * 0.23) + t * 2.15) * 0.11 +
      cos((p.x * 0.58 - (p.y + eps) * 0.49) - t * 2.85) * 0.055 +
      sin((p.x * 1.15 + (p.y + eps) * 0.92) + t * 3.60) * 0.028;

    return normalize(vec3(h0 - hx, eps * 2.15, h0 - hz));
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 N = computeWaveNormal(vWorldPos.xz, uTime);
    vec3 L = normalize(uSunDir);

    // Fresnel sky reflection
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = pow(1.0 - NdotV, 4.2);
    fresnel = clamp(0.06 + fresnel * 0.92, 0.0, 1.0);

    // Shallow Miami turquoise glow near Vice Beach (x ~ 195..310) & Starfish Island
    float coastDist = abs(vWorldPos.x - 210.0);
    float islandDist = length((vWorldPos.xz - vec2(785.0, 0.0)) / vec2(220.0, 290.0));
    float shallowMask = max(1.0 - smoothstep(10.0, 160.0, coastDist), 1.0 - smoothstep(0.8, 1.45, islandDist));

    vec3 deepCol = vec3(0.015, 0.09, 0.18);
    vec3 shallowCol = vec3(0.03, 0.42, 0.48);
    vec3 waterBase = mix(deepCol, shallowCol, shallowMask * 0.82);

    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.8, 0.0, 1.0));
    vec3 col = mix(waterBase, skyRefl, fresnel);

    // Blazing sunset/noon sun glitter path across rippling waves!
    vec3 H = normalize(L + V);
    float specBroad = pow(max(dot(N, H), 0.0), 48.0) * 0.75;
    float specGlint = pow(max(dot(N, H), 0.0), 340.0) * 4.5;
    col += uSunColor * (specBroad + specGlint);

    // Animated frothy coastal shoreline surf foam right along the raised golden Miami beach waterline!
    float surfBand = 1.0 - smoothstep(0.0, 20.0, abs(vWorldPos.x - 216.0));
    float surfWave = smoothstep(0.55, 0.92, sin(vWorldPos.x * 0.35 - uTime * 2.2 + sin(vWorldPos.z * 0.06) * 2.0));
    col = mix(col, vec3(0.95, 0.97, 1.0), surfBand * surfWave * 0.45);

    // Seamless atmospheric distance fog matching scene Fog
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogFactor);

    gl_FragColor = vec4(col, 0.96);
  }
`;

export function HenziaOcean() {
  const timeOfDay = useHenziaStore((s) => s.timeOfDay);
  const preset = ATMOSPHERE_PRESETS[timeOfDay];
  const meshRef = useRef<THREE.Mesh>(null);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: OCEAN_VERT,
        fragmentShader: OCEAN_FRAG,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(...preset.sunDir).normalize() },
          uSunColor: { value: new THREE.Color(preset.sunColor) },
          uSkyHorizon: { value: new THREE.Color(preset.skyHorizon) },
          uSkyZenith: { value: new THREE.Color(preset.skyZenith) },
          uFogColor: { value: new THREE.Color(preset.fogColor) },
          uFogNear: { value: preset.fogNear },
          uFogFar: { value: preset.fogFar },
        },
      }),
    []
  );

  useEffect(() => {
    mat.uniforms.uSunDir.value.set(...preset.sunDir).normalize();
    mat.uniforms.uSunColor.value.set(preset.sunColor);
    mat.uniforms.uSkyHorizon.value.set(preset.skyHorizon);
    mat.uniforms.uSkyZenith.value.set(preset.skyZenith);
    mat.uniforms.uFogColor.value.set(preset.fogColor);
    mat.uniforms.uFogNear.value = preset.fogNear;
    mat.uniforms.uFogFar.value = preset.fogFar;
  }, [preset, mat]);

  useFrame((_, delta) => {
    mat.uniforms.uTime.value += Math.min(delta, 0.05);
    // Sync smoothly every frame with the live 9-minute Day -> Sunset -> Night transition!
    const la = henziaRefs.liveAtmo;
    mat.uniforms.uSunDir.value.copy(la.sunDir);
    mat.uniforms.uSunColor.value.copy(la.sunColor);
    mat.uniforms.uSkyHorizon.value.copy(la.skyHorizon);
    mat.uniforms.uSkyZenith.value.copy(la.skyZenith);
    mat.uniforms.uFogColor.value.copy(la.fogColor);
    mat.uniforms.uFogNear.value = la.fogNear;
    mat.uniforms.uFogFar.value = la.fogFar;
    if (meshRef.current) {
      // CRITICAL: Lock Atlantic Ocean plane strictly EAST of coastline (west edge = x: 185, center = x: 6185)!
      // Makes it 100% IMPOSSIBLE for ocean water to ever flood Downtown, Ocean Drive, Interstate 95, or inland hills!
      const snap = 100;
      meshRef.current.position.set(
        6185,
        OCEAN_Y,
        Math.round(henziaRefs.focusPos.z / snap) * snap
      );
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[6185, OCEAN_Y, 0]} receiveShadow>
      <planeGeometry args={[12000, 14000, 96, 96]} />
      <primitive object={mat} attach="material" />
    </mesh>
  );
}
