'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const IDLE_TIMEOUT_MS = 2500;

function HeroPlaceholder() {
  return (
    <div
      className="w-full h-[400px] sm:h-[450px] md:h-[500px] relative z-30"
      data-model-ready="false"
    />
  );
}

const HairScissorsHeroVisual = dynamic(
  () => import('./hair-scissors-hero-visual').then((mod) => mod.HairScissorsHeroVisual),
  { ssr: false, loading: HeroPlaceholder },
);

/** The 3D scene is heavy on phones, so it starts once the page itself is loaded and idle. */
export function HairScissorsHeroLoader() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let idleId = 0;
    let timerId = 0;
    const start = () => {
      if ('requestIdleCallback' in window) {
        idleId = window.requestIdleCallback(() => setReady(true), { timeout: IDLE_TIMEOUT_MS });
      } else {
        // Safari has no requestIdleCallback.
        timerId = globalThis.setTimeout(() => setReady(true), 300) as unknown as number;
      }
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      if (idleId) window.cancelIdleCallback(idleId);
      if (timerId) globalThis.clearTimeout(timerId);
    };
  }, []);

  return ready ? <HairScissorsHeroVisual /> : <HeroPlaceholder />;
}
