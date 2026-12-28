import * as THREE from 'three';
import { EffectComposer, Bloom, GodRays, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, KernelSize, ToneMappingMode } from 'postprocessing';
import { useHenziaStore } from '../../game/henziaStore';
import { useGameStore } from '../../game/store';

interface HenziaPostFXProps {
  sunMesh: THREE.Mesh | null;
}

export function HenziaPostFX({ sunMesh }: HenziaPostFXProps) {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const timeOfDay = useHenziaStore((s) => s.timeOfDay);

  const isUltra = graphicsQuality === 'ultra';
  const showGodRays = Boolean(sunMesh && timeOfDay !== 'night' && isUltra);

  return (
    <EffectComposer multisampling={isUltra ? 4 : 0} enableNormalPass={isUltra}>
      {isUltra ? (
        <N8AO
          halfRes
          aoRadius={1.45}
          intensity={2.35}
          distanceFalloff={0.95}
          color="#0a0a0c"
        />
      ) : (
        <></>
      )}
      {showGodRays && sunMesh ? (
        <GodRays
          sun={sunMesh}
          blendFunction={BlendFunction.SCREEN}
          samples={36}
          density={0.94}
          decay={0.93}
          weight={timeOfDay === 'sunset' ? 0.26 : 0.14}
          exposure={timeOfDay === 'sunset' ? 0.34 : 0.22}
          clampMax={0.9}
          kernelSize={KernelSize.SMALL}
          blur
        />
      ) : (
        <></>
      )}
      <Bloom
        mipmapBlur
        luminanceThreshold={timeOfDay === 'night' ? 1.18 : 1.38}
        intensity={timeOfDay === 'night' ? 0.56 : 0.22}
        radius={0.48}
      />
      <Vignette eskil={false} offset={0.32} darkness={0.28} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
