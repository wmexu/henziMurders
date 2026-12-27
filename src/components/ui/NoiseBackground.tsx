import React, { useEffect, useRef } from 'react';

export const STOCK_NOISE_RAINBOW = [
  'rgb(255, 100, 150)',
  'rgb(100, 150, 255)',
  'rgb(255, 200, 100)',
];

interface NoiseBackgroundProps {
  children?: React.ReactNode;
  gradientColors?: string[];
  noiseIntensity?: number;
  speed?: number;
  animating?: boolean;
  fullWidth?: boolean;
}

/**
 * 1:1 port of Muzec's @aceternity/noise-background rainbow-outline button wrapper.
 * Pure 60fps spring-damped requestAnimationFrame loop (zero runtime overhead).
 * Used strictly for the primary Lobby CTA button.
 */
export function NoiseBackground({
  children,
  gradientColors = STOCK_NOISE_RAINBOW,
  noiseIntensity = 0.22,
  speed = 0.1,
  animating = true,
  fullWidth = true,
}: NoiseBackgroundProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const layer0Ref = useRef<HTMLDivElement>(null);
  const layer1Ref = useRef<HTMLDivElement>(null);
  const layer2Ref = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const c0 = gradientColors[0] || STOCK_NOISE_RAINBOW[0];
    const c1 = gradientColors[1] || STOCK_NOISE_RAINBOW[1];
    const c2 = gradientColors[2] || c0;

    let rect = container.getBoundingClientRect();
    let targetX = rect.width * 0.5;
    let targetY = rect.height * 0.5;
    let curX = targetX;
    let curY = targetY;
    let velX = 0;
    let velY = 0;

    const randomVel = () => {
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.5 + Math.random() * 0.5);
      return { x: Math.cos(angle) * mag, y: Math.sin(angle) * mag };
    };

    let moveVel = randomVel();
    let lastDirChange = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      if (animating && containerRef.current) {
        rect = containerRef.current.getBoundingClientRect();
        const maxX = Math.max(rect.width, 60);
        const maxY = Math.max(rect.height, 40);

        if (now - lastDirChange > 1500 + Math.random() * 1500) {
          moveVel = randomVel();
          lastDirChange = now;
        }

        targetX += moveVel.x * 16;
        targetY += moveVel.y * 16;

        const pad = 16;
        if (targetX < pad || targetX > maxX - pad || targetY < pad || targetY > maxY - pad) {
          moveVel = randomVel();
          lastDirChange = now;
          targetX = Math.max(pad, Math.min(maxX - pad, targetX));
          targetY = Math.max(pad, Math.min(maxY - pad, targetY));
        }

        // Critically damped spring matching stiffness=100, damping=30
        const dt = 0.016;
        const ax = (targetX - curX) * 100 - velX * 22;
        const ay = (targetY - curY) * 100 - velY * 22;
        velX += ax * dt;
        velY += ay * dt;
        curX += velX * dt;
        curY += velY * dt;

        if (layer0Ref.current) {
          layer0Ref.current.style.background = `radial-gradient(circle at ${curX.toFixed(1)}px ${curY.toFixed(1)}px, ${c0} 0%, transparent 55%)`;
        }
        if (layer1Ref.current) {
          layer1Ref.current.style.background = `radial-gradient(circle at ${(curX * 0.7).toFixed(1)}px ${(curY * 0.7).toFixed(1)}px, ${c1} 0%, transparent 55%)`;
        }
        if (layer2Ref.current) {
          layer2Ref.current.style.background = `radial-gradient(circle at ${(curX * 1.2).toFixed(1)}px ${(curY * 1.2).toFixed(1)}px, ${c2} 0%, transparent 55%)`;
        }
        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${(curX * 0.1 - 50).toFixed(1)}px, 0, 0)`;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [gradientColors, speed, animating]);

  return (
    <div
      ref={containerRef}
      className="noise-bg-shell"
      style={{
        width: fullWidth ? '100%' : 'fit-content',
        padding: '5px',
      }}
    >
      <div
        ref={layer0Ref}
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.55,
          background: `radial-gradient(circle at 25% 50%, ${gradientColors[0]} 0%, transparent 55%)`,
          pointerEvents: 'none',
        }}
      />
      <div
        ref={layer1Ref}
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.45,
          background: `radial-gradient(circle at 60% 50%, ${gradientColors[1]} 0%, transparent 55%)`,
          pointerEvents: 'none',
        }}
      />
      <div
        ref={layer2Ref}
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.4,
          background: `radial-gradient(circle at 85% 50%, ${gradientColors[2] || gradientColors[0]} 0%, transparent 55%)`,
          pointerEvents: 'none',
        }}
      />

      {/* Top moving rainbow edge strip */}
      <div
        ref={stripRef}
        style={{
          position: 'absolute',
          left: '-20%',
          right: '-20%',
          top: 0,
          height: '4px',
          borderTopLeftRadius: '9999px',
          borderTopRightRadius: '9999px',
          opacity: 0.85,
          filter: 'blur(3px)',
          background: `linear-gradient(to right, ${gradientColors.join(', ')})`,
          pointerEvents: 'none',
        }}
      />

      {/* Fine noise film-grain texture */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
          opacity: noiseIntensity,
          mixBlendMode: 'overlay',
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          backgroundSize: '140px 140px',
        }}
      />

      <div style={{ position: 'relative', zIndex: 10 }}>{children}</div>
    </div>
  );
}
