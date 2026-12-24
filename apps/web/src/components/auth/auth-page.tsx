'use client';

import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

import { AuthForm, type AuthMode } from '@/components/auth/auth-form';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { useAuth } from '@/lib/use-auth';

const IMAGE_SRC = '/images/auth/auth-illustration.webp';

const MORPH_TRANSITION = { type: 'spring' as const, stiffness: 200, damping: 26, mass: 0.7 };

export function AuthPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoggedIn, isReady } = useAuth();

  const mode: AuthMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const redirect = searchParams.get('redirect') ?? undefined;

  useEffect(() => {
    if (isReady && isLoggedIn) {
      router.replace(redirect || '/reservation/history');
    }
  }, [isLoggedIn, isReady, redirect, router]);

  if (!isReady || isLoggedIn) {
    return <LoadingSpinner label="Memeriksa status login..." />;
  }

  return (
    <div className="auth-figma-page">
      <div className="auth-figma-flow">
        <div className="auth-figma-back-wrap">
          <Link href="/" className="auth-figma-back-link">
            <ArrowLeft size={16} />
            Kembali ke Beranda
          </Link>
        </div>

        {/* One card for both modes: swapping whole panels in and out left the form invisible on
            phones, where the hidden illustration never finished its exit animation. */}
        <div className="auth-figma-grid" data-mode={mode}>
          <motion.div
            className="auth-figma-panel"
            layout="position"
            layoutDependency={mode}
            transition={MORPH_TRANSITION}
          >
            <AuthForm key={mode} mode={mode} redirect={redirect} />
          </motion.div>
          <motion.div
            className="auth-figma-visual"
            layout="position"
            layoutDependency={mode}
            transition={MORPH_TRANSITION}
          >
            <img
              src={IMAGE_SRC}
              alt="Beauty workspace illustration"
              loading="eager"
              decoding="sync"
              className="auth-figma-visual-image"
            />
          </motion.div>
        </div>
      </div>
    </div>
  );
}
