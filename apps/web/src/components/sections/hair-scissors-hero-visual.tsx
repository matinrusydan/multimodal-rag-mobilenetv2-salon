'use client';

import {
  ContactShadows,
  Environment,
  Float,
  Lightformer,
  OrbitControls,
  useGLTF,
} from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import Image from 'next/image';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box3, type Group, type Mesh, type MeshStandardMaterial, Vector3 } from 'three';

const MODEL_PATH = '/models/barbers-scissors.glb';

function BarbersScissorsModel({ onReady }: { onReady?: () => void }) {
  const modelRef = useRef<Group>(null);
  const gltf = useGLTF(MODEL_PATH);
  const scene = useMemo(() => gltf.scene.clone(), [gltf.scene]);

  useEffect(() => {
    scene.traverse((child) => {
      const mesh = child as Mesh;

      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of materials) {
            const material = mat as MeshStandardMaterial;
            if ('metalness' in material && 'roughness' in material) {
              material.metalness = 0.92;
              material.roughness = 0.18;
              if ('color' in material) {
                material.color.set('#e4e4e7');
              }
            }
          }
        }
      }
    });

    // Reset scale and position to base values before calculating bounding box
    scene.scale.set(1, 1, 1);
    scene.position.set(0, 0, 0);

    // Center pivot point and normalize scale
    const box = new Box3().setFromObject(scene);
    const center = new Vector3();
    box.getCenter(center);

    const size = new Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    const scaleFactor = maxDim > 0 ? 2.18 / maxDim : 1;

    scene.scale.set(scaleFactor, scaleFactor, scaleFactor);
    scene.position.set(-center.x * scaleFactor, -center.y * scaleFactor, -center.z * scaleFactor);

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        onReady?.();
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [onReady, scene]);

  useFrame((_, delta) => {
    if (!modelRef.current) {
      return;
    }

    modelRef.current.rotation.y += delta * 0.22;
  });

  return (
    <Float floatIntensity={1.1} rotationIntensity={0.4} speed={1.3}>
      <group ref={modelRef} rotation={[0.2, -0.6, -0.1]} position={[0, 0.15, 0]}>
        <primitive object={scene} />
      </group>
    </Float>
  );
}

function SceneContent({ onModelReady }: { onModelReady: () => void }) {
  return (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight castShadow intensity={2.8} position={[3, 5, 5]} />
      <spotLight angle={0.4} intensity={1.8} penumbra={0.7} position={[-4, 5, 3]} />
      <Suspense fallback={null}>
        <BarbersScissorsModel onReady={onModelReady} />
        <Environment resolution={256}>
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
        <ContactShadows blur={2.0} far={3.5} opacity={0.28} position={[0, -1.18, 0]} scale={3.6} />
      </Suspense>
      <OrbitControls
        autoRotate={false}
        enablePan={false}
        enableZoom={false}
        maxPolarAngle={Math.PI / 1.85}
        minPolarAngle={Math.PI / 3.4}
        target={[0, 0.05, 0]}
      />
    </>
  );
}

export function HairScissorsHeroVisual() {
  const [webGLSupported, setWebGLSupported] = useState<boolean | null>(null);
  const [modelReady, setModelReady] = useState(false);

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
      className="w-full h-[400px] sm:h-[450px] md:h-[500px] relative z-30 overflow-visible"
      aria-label="Visual 3D gunting rambut TIEN SALON"
      data-model-ready={modelReady ? 'true' : 'false'}
    >
      <div className="absolute inset-x-0 -top-10 -bottom-20 z-30">
        <Canvas
          camera={{ fov: 35, position: [0, 0, 4.7] }}
          dpr={[1, 1.8]}
          gl={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
          shadows
        >
          <SceneContent onModelReady={handleModelReady} />
        </Canvas>
      </div>
    </div>
  );
}
