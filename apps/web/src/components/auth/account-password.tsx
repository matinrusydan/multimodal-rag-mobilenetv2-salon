'use client';

import { ChangePasswordRequestSchema } from '@rag-salon/shared-types';
import type React from 'react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';

const FIELDS = [
  { name: 'currentPassword', label: 'Password saat ini', autoComplete: 'current-password' },
  { name: 'newPassword', label: 'Password baru', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Ulangi password baru', autoComplete: 'new-password' },
] as const;

type FieldName = (typeof FIELDS)[number]['name'];
type Errors = Partial<Record<FieldName, string>>;

const EMPTY: Record<FieldName, string> = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

const SERVER_ERRORS: Record<string, FieldName> = {
  'Password saat ini salah': 'currentPassword',
  'Password baru harus berbeda': 'newPassword',
};

export function AccountPassword() {
  const formRef = useRef<HTMLFormElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [isVisible, setIsVisible] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const toggle = (open: boolean) => {
    setIsOpen(open);
    setValues(EMPTY);
    setErrors({});
    setIsVisible(false);
    setMessage('');
  };

  const showErrors = (found: Errors) => {
    setErrors(found);
    const first = FIELDS.find(({ name }) => found[name]);
    formRef.current?.querySelector<HTMLElement>(`[name="${first?.name}"]`)?.focus();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    const parsed = ChangePasswordRequestSchema.safeParse(values);
    const found: Errors = {};
    for (const issue of parsed.error?.issues ?? [])
      found[issue.path[0] as FieldName] ??= issue.message;
    if (values.confirmPassword !== values.newPassword)
      found.confirmPassword = 'Belum sama dengan password baru.';
    if (!parsed.success || found.confirmPassword) {
      showErrors(found);
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { detail?: string } | null;
        const field = SERVER_ERRORS[body?.detail ?? ''];
        if (field) showErrors({ [field]: body?.detail });
        else
          setMessage(
            res.status === 429 && body?.detail
              ? body.detail
              : 'Password belum diganti. Coba lagi sebentar.',
          );
        return;
      }
      toggle(false);
      setMessage('Password sudah diganti. Perangkat lain perlu masuk lagi.');
    } catch {
      setMessage('Password belum diganti. Coba lagi sebentar.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="account-sheet" aria-labelledby="account-password">
      <div className="account-sheet__top">
        <h2 id="account-password">Password</h2>
        {isOpen ? null : (
          <button type="button" className="account-link" onClick={() => toggle(true)}>
            Ganti password
          </button>
        )}
      </div>

      {isOpen ? (
        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <div className="account-fields">
            {FIELDS.map(({ name, label, autoComplete }) => (
              <Field
                key={name}
                label={label}
                htmlFor={`password-${name}`}
                error={errors[name]}
                hint={name === 'newPassword' ? 'Minimal 8 karakter.' : undefined}
              >
                <input
                  id={`password-${name}`}
                  name={name}
                  type={isVisible ? 'text' : 'password'}
                  autoComplete={autoComplete}
                  value={values[name]}
                  onChange={(event) => {
                    const { value } = event.target;
                    setValues((current) => ({ ...current, [name]: value }));
                    setErrors((current) => ({ ...current, [name]: undefined }));
                  }}
                  {...(errors[name]
                    ? { 'aria-invalid': true, 'aria-describedby': `password-${name}-error` }
                    : {})}
                />
              </Field>
            ))}
          </div>
          <label className="account-check">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(event) => setIsVisible(event.target.checked)}
            />
            Tampilkan password
          </label>
          <div className="account-sheet__actions">
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Menyimpan...' : 'Ganti password'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => toggle(false)}>
              Batal
            </Button>
          </div>
        </form>
      ) : null}
      <p className="account-sheet__message" role="status">
        {message}
      </p>
    </section>
  );
}
