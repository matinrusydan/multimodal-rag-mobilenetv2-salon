'use client';

import dynamic from 'next/dynamic';

const HairScissorsHeroVisual = dynamic(
  () => import('./hair-scissors-hero-visual').then((mod) => mod.HairScissorsHeroVisual),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-full h-[400px] sm:h-[450px] md:h-[500px] relative z-30"
        data-model-ready="false"
      />
    ),
  },
);

export function HairScissorsHeroLoader() {
  return <HairScissorsHeroVisual />;
}
