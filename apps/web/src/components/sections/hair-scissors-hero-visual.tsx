'use client';

import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
  useGLTF,
} from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import Image from 'next/image';
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box3, type Group, type Mesh, type MeshStandardMaterial, Vector3 } from 'three';

const MODEL_PATH = '/models/barbers-scissors.glb';
const IDLE_FRAME_INTERVAL_MS = 16;
const SCROLL_RESUME_DELAY_MS = 180;

useGLTF.preload(MODEL_PATH);

function configureScissorsMaterial(material: MeshStandardMaterial): MeshStandardMaterial {
  const nextMaterial = material.clone();
  if ('metalness' in nextMaterial && 'roughness' in nextMaterial) {
    nextMaterial.metalness = 0.92;
    nextMaterial.roughness = 0.18;
    if ('color' in nextMaterial) {
      nextMaterial.color.set('#e4e4e7');
    }
  }
  return nextMaterial;
}

function BarbersScissorsModel({ onReady }: { onReady?: () => void }) {
  const modelRef = useRef<Group>(null);
  const elapsedRef = useRef(0);
  const gltf = useGLTF(MODEL_PATH);
  const invalidate = useThree((state) => state.invalidate);

  const { scene, clonedMaterials } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const createdMaterials: MeshStandardMaterial[] = [];

    cloned.traverse((child) => {
      const mesh = child as Mesh;
      if (mesh.isMesh && mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((mat) => {
            const configured = configureScissorsMaterial(mat as MeshStandardMaterial);
            createdMaterials.push(configured);
            return configured;
          });
        } else {
          const configured = configureScissorsMaterial(mesh.material as MeshStandardMaterial);
          mesh.material = configured;
          createdMaterials.push(configured);
        }
      }
    });

    // Reset scale and position to base values before calculating bounding box
    cloned.scale.set(1, 1, 1);
    cloned.position.set(0, 0, 0);
    cloned.updateMatrixWorld(true);

    // Center pivot point and normalize scale synchronously before first render
    const box = new Box3().setFromObject(cloned);
    const center = new Vector3();
    box.getCenter(center);

    const size = new Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    const scaleFactor = maxDim > 0 ? 2.18 / maxDim : 1;

    cloned.scale.set(scaleFactor, scaleFactor, scaleFactor);
    cloned.position.set(-center.x * scaleFactor, -center.y * scaleFactor, -center.z * scaleFactor);

    return { scene: cloned, clonedMaterials: createdMaterials };
  }, [gltf.scene]);

  useEffect(() => {
    invalidate();
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      invalidate();
      raf2 = window.requestAnimationFrame(() => {
        onReady?.();
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      for (const material of clonedMaterials) {
        material.dispose();
      }
    };
  }, [clonedMaterials, invalidate, onReady]);

  useFrame((_, delta) => {
    if (!modelRef.current) {
      return;
    }

    const step = Math.min(delta, 0.05);
    elapsedRef.current += step;
    modelRef.current.rotation.y += step * 0.22;
    modelRef.current.position.y = 0.15 + Math.sin(elapsedRef.current * 1.3) * 0.08;
  });

  return (
    <group ref={modelRef} rotation={[0.2, -0.6, -0.1]} position={[0, 0.15, 0]}>
      <primitive object={scene} />
    </group>
  );
}

function HeroFrameScheduler({
  containerRef,
  isInView,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  isInView: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const tabVisibleRef = useRef(true);
  const scrollPauseUntilRef = useRef(0);
  const lastDrawRef = useRef(0);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    let rafId = 0;
    let resumeTimerId: number | null = null;

    const setActiveAttr = (active: boolean) => {
      const nextValue = active ? 'true' : 'false';
      if (node.dataset.canvasActive !== nextValue) {
        node.dataset.canvasActive = nextValue;
      }
    };

    const clearScheduled = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resumeTimerId !== null) {
        window.clearTimeout(resumeTimerId);
        resumeTimerId = null;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!isInView || !tabVisibleRef.current) {
        setActiveAttr(false);
        return;
      }
      if (now < scrollPauseUntilRef.current) {
        setActiveAttr(false);
        const remaining = Math.max(16, Math.ceil(scrollPauseUntilRef.current - now) + 4);
        resumeTimerId = window.setTimeout(scheduleLoop, remaining);
        return;
      }

      setActiveAttr(true);
      if (now - lastDrawRef.current >= IDLE_FRAME_INTERVAL_MS) {
        lastDrawRef.current = now;
        invalidate();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleLoop = () => {
      clearScheduled();
      if (!isInView || !tabVisibleRef.current) {
        setActiveAttr(false);
        return;
      }
      const now = performance.now();
      if (now < scrollPauseUntilRef.current) {
        setActiveAttr(false);
        const remaining = Math.max(16, Math.ceil(scrollPauseUntilRef.current - now) + 4);
        resumeTimerId = window.setTimeout(scheduleLoop, remaining);
        return;
      }
      setActiveAttr(true);
      rafId = window.requestAnimationFrame(tick);
    };

    const onScroll = () => {
      scrollPauseUntilRef.current = performance.now() + SCROLL_RESUME_DELAY_MS;
      setActiveAttr(false);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resumeTimerId !== null) {
        window.clearTimeout(resumeTimerId);
      }
      if (isInView && tabVisibleRef.current) {
        resumeTimerId = window.setTimeout(scheduleLoop, SCROLL_RESUME_DELAY_MS + 4);
      }
    };

    const onVisibilityChange = () => {
      tabVisibleRef.current = document.visibilityState !== 'hidden';
      scheduleLoop();
    };

    tabVisibleRef.current = document.visibilityState !== 'hidden';
    if (isInView && tabVisibleRef.current) {
      invalidate();
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    scheduleLoop();

    return () => {
      clearScheduled();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [containerRef, invalidate, isInView]);

  return (
    <OrbitControls
      autoRotate={false}
      enableDamping={false}
      enablePan={false}
      enableZoom={false}
      maxPolarAngle={Math.PI / 1.85}
      minPolarAngle={Math.PI / 3.4}
      target={[0, 0.05, 0]}
    />
  );
}

function SceneContent({
  containerRef,
  isInView,
  onModelReady,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  isInView: boolean;
  onModelReady: () => void;
}) {
  return (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight intensity={2.8} position={[3, 5, 5]} />
      <spotLight angle={0.4} intensity={1.8} penumbra={0.7} position={[-4, 5, 3]} />
      <Suspense fallback={null}>
        <BarbersScissorsModel onReady={onModelReady} />
        <Environment resolution={128} frames={1}>
          <Lightformer
            form="rect"
            intensity={3.2}
            color="#ffffff"
            position={[0, 5, 2]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[8, 6, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2.4}
            color="#fff5f8"
            position={[-5, 2, 3]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#fdf2f8"
            position={[5, 1, 3]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
          <Lightformer
            form="ring"
            intensity={1.4}
            color="#ffffff"
            position={[0, -3, 3]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[5, 5, 1]}
          />
        </Environment>
        <ContactShadows
          frames={1}
          resolution={256}
          blur={2.0}
          far={3.5}
          opacity={0.28}
          position={[0, -1.18, 0]}
          scale={3.6}
        />
      </Suspense>
      <HeroFrameScheduler containerRef={containerRef} isInView={isInView} />
    </>
  );
}

export function HairScissorsHeroVisual() {
  const [webGLSupported, setWebGLSupported] = useState<boolean | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleModelReady = useCallback(() => {
    setModelReady(true);
  }, []);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const isSupported = !!(
        window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
      );
      setWebGLSupported(isSupported);
    } catch {
      setWebGLSupported(false);
    }
  }, []);

  useEffect(() => {
    if (webGLSupported !== true) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: '0px', threshold: 0.2 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [webGLSupported]);

  if (webGLSupported === null) {
    return (
      <div
        className="w-full h-[400px] sm:h-[450px] md:h-[500px] relative z-30"
        data-model-ready="false"
      />
    );
  }

  if (webGLSupported === false) {
    return (
      <div
        className="w-full h-[400px] sm:h-[450px] md:h-[500px] flex items-center justify-center relative z-30 overflow-hidden bg-gradient-to-tr from-[#faf6f0] to-[#f5ebd6] rounded-[2rem] p-6 border border-white/20 shadow-[0_20px_50px_rgba(136,14,79,0.04)]"
        data-model-ready="fallback"
      >
        <div className="absolute inset-0 bg-white/30 backdrop-blur-sm pointer-events-none" />
        <div className="relative w-[85%] h-[85%] flex items-center justify-center">
          <Image
            src="/images/hero/salon-hero.svg"
            alt="TIEN SALON Haircut"
            fill
            className="object-contain filter drop-shadow-[0_12px_24px_rgba(136,14,79,0.08)]"
            priority
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-[400px] sm:h-[450px] md:h-[500px] relative z-30 overflow-visible"
      aria-label="Visual 3D gunting rambut TIEN SALON"
      data-model-ready={modelReady ? 'true' : 'false'}
      data-canvas-active={isInView ? 'true' : 'false'}
    >
      <div
        className={
          isInView
            ? 'absolute inset-x-0 -top-10 -bottom-20 z-30'
            : 'absolute inset-x-0 -top-10 -bottom-20 z-30 invisible pointer-events-none'
        }
      >
        <Canvas
          camera={{ fov: 35, position: [0, 0, 4.7] }}
          dpr={[1, 1.5]}
          frameloop={isInView ? 'demand' : 'never'}
          gl={{
            preserveDrawingBuffer: true,
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
          }}
        >
          <SceneContent
            containerRef={containerRef}
            isInView={isInView}
            onModelReady={handleModelReady}
          />
        </Canvas>
      </div>
    </div>
  );
}
