'use client';

import { RegisterRequestSchema } from '@rag-salon/shared-types';
import { AnimatePresence, motion } from 'framer-motion';
import { AtSign, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type React from 'react';
import { useState } from 'react';

import { notifyAuthChange } from '@/lib/use-auth';

export type AuthMode = 'login' | 'register';

const CONTENT: Record<AuthMode, { title: string; subtitle: string; submitLabel: string }> = {
  login: {
    title: 'Login',
    subtitle: 'Masuk untuk melanjutkan perawatan terbaik Anda.',
    submitLabel: 'LOGIN',
  },
  register: {
    title: 'Daftar',
    subtitle: 'Daftar sekarang untuk menikmati layanan perawatan terbaik kami!',
    submitLabel: 'DAFTAR',
  },
};

type AuthFormProps = {
  mode: AuthMode;
  redirect?: string;
};

type LoginId = 'email' | 'username';

const LOGIN_OPTIONS: { id: LoginId; label: string }[] = [
  { id: 'email', label: 'Email' },
  { id: 'username', label: 'Username' },
];

const fieldMotion = {
  initial: { opacity: 0, y: -8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.22 },
};

export function AuthForm({ mode, redirect }: AuthFormProps) {
  const router = useRouter();
  const isRegister = mode === 'register';
  const content = CONTENT[mode];

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [loginWith, setLoginWith] = useState<LoginId>('email');
  const [data, setData] = useState({
    email: '',
    name: '',
    username: '',
    password: '',
    confirmPassword: '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isRegister && data.password !== data.confirmPassword) {
      setError('Password dan konfirmasi password harus cocok.');
      return;
    }
    const invalid = isRegister ? RegisterRequestSchema.safeParse(data).error : undefined;
    if (invalid) {
      setError(`${invalid.issues[0].message}.`);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = isRegister
        ? {
            name: data.name,
            username: data.username,
            email: data.email,
            password: data.password,
          }
        : { [loginWith]: data[loginWith], password: data.password };

      const res = await fetch(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          detail?: string;
          title?: string;
        } | null;
        setError(body?.detail ?? body?.title ?? 'Gagal memproses. Silakan coba lagi.');
        return;
      }

      notifyAuthChange();
      router.push(redirect || '/reservation/history');
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="auth-figma-heading" key={`heading-${mode}`}>
        <h1>{content.title}</h1>
        <p>{content.subtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="auth-figma-form">
        {isRegister ? null : (
          <fieldset className="auth-login-with">
            <legend>Masuk dengan</legend>
            {LOGIN_OPTIONS.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="loginWith"
                  checked={loginWith === id}
                  onChange={() => {
                    setLoginWith(id);
                    setError('');
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <AnimatePresence initial={false} mode="popLayout">
          {isRegister ? (
            <>
              <motion.div key="name" className="auth-figma-field" {...fieldMotion}>
                <div className="auth-figma-field-icon">
                  <User size={20} />
                </div>
                <input
                  type="text"
                  name="name"
                  value={data.name}
                  onChange={handleChange}
                  placeholder="Masukkan nama lengkap"
                  autoComplete="name"
                  className="auth-figma-input"
                  required
                />
              </motion.div>
              <motion.div key="username" className="auth-figma-field" {...fieldMotion}>
                <div className="auth-figma-field-icon">
                  <AtSign size={20} />
                </div>
                <input
                  type="text"
                  name="username"
                  value={data.username}
                  onChange={handleChange}
                  placeholder="Masukkan username anda"
                  autoComplete="username"
                  minLength={3}
                  maxLength={30}
                  className="auth-figma-input"
                  required
                />
              </motion.div>
              <motion.div key="email" className="auth-figma-field" {...fieldMotion}>
                <div className="auth-figma-field-icon">
                  <Mail size={20} />
                </div>
                <input
                  type="email"
                  name="email"
                  value={data.email}
                  onChange={handleChange}
                  placeholder="Masukkan email anda"
                  className="auth-figma-input"
                  required
                />
              </motion.div>
            </>
          ) : (
            <motion.div key="login-id" className="auth-figma-field" {...fieldMotion}>
              <div className="auth-figma-field-icon">
                {loginWith === 'email' ? <Mail size={20} /> : <AtSign size={20} />}
              </div>
              <input
                key={loginWith}
                type={loginWith === 'email' ? 'email' : 'text'}
                name={loginWith}
                value={data[loginWith]}
                onChange={handleChange}
                placeholder={`Masukkan ${loginWith} anda`}
                aria-label={loginWith === 'email' ? 'Email' : 'Username'}
                autoComplete={loginWith}
                autoCapitalize="none"
                className="auth-figma-input"
                required
              />
            </motion.div>
          )}

          <motion.div key="password" className="auth-figma-field" {...fieldMotion}>
            <div className="auth-figma-field-icon">
              <Lock size={20} />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              value={data.password}
              onChange={handleChange}
              placeholder="Masukkan kata sandi anda"
              className="auth-figma-input auth-figma-input--with-toggle"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="auth-figma-password-toggle"
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </motion.div>

          {isRegister ? (
            <motion.div key="confirmPassword" className="auth-figma-field" {...fieldMotion}>
              <div className="auth-figma-field-icon">
                <Lock size={20} />
              </div>
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={data.confirmPassword}
                onChange={handleChange}
                placeholder="Konfirmasi kata sandi anda"
                className="auth-figma-input auth-figma-input--with-toggle"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((current) => !current)}
                className="auth-figma-password-toggle"
              >
                {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {error && <p className="text-red-500 text-sm font-semibold mt-1">{error}</p>}

        <button type="submit" className="auth-figma-submit" disabled={isSubmitting}>
          {isSubmitting ? 'MEMPROSES...' : content.submitLabel}
        </button>
      </form>

      <div className="auth-figma-switch">
        {isRegister ? (
          <p>
            Sudah Punya Akun? <Link href="/auth">Masuk</Link>
          </p>
        ) : (
          <p>
            Belum Punya Akun? <Link href="/auth?mode=register">Daftar</Link>
          </p>
        )}
      </div>
    </>
  );
}
