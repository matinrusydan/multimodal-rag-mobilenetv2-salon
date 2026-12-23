'use client';

import { UpdateProfileRequestSchema } from '@rag-salon/shared-types';
import type React from 'react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { notifyAuthChange } from '@/lib/use-auth';

export type Profile = {
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  createdAt: string;
};

type Draft = Record<'name' | 'username' | 'email' | 'phone' | 'currentPassword', string>;
type Errors = Partial<Record<keyof Draft, string>>;
type AccountProfileProps = { profile: Profile; onSaved: (profile: Profile) => void };

const ORDER: (keyof Draft)[] = ['name', 'username', 'email', 'currentPassword', 'phone'];

const SERVER_ERRORS: Record<string, keyof Draft> = {
  'Username sudah dipakai': 'username',
  'Username tidak bisa diganti': 'username',
  'Email sudah terdaftar': 'email',
  'Password saat ini salah': 'currentPassword',
};

export function AccountProfile({ profile, onSaved }: AccountProfileProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const isNewEmail =
    draft !== null && draft.email.trim().toLowerCase() !== profile.email.toLowerCase();

  const startEdit = () => {
    setMessage('');
    setErrors({});
    setDraft({
      name: profile.name,
      username: profile.username ?? '',
      email: profile.email,
      phone: profile.phone ?? '',
      currentPassword: '',
    });
  };

  const showErrors = (found: Errors) => {
    setErrors(found);
    const first = ORDER.find((field) => found[field]);
    formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setMessage('');
    const parsed = UpdateProfileRequestSchema.safeParse({
      name: draft.name,
      username: profile.username ? undefined : draft.username.trim() || undefined,
      email: draft.email,
      phone: draft.phone.trim() || null,
      currentPassword: isNewEmail ? draft.currentPassword : undefined,
    });
    const found: Errors = {};
    for (const issue of parsed.error?.issues ?? [])
      found[issue.path[0] as keyof Draft] ??= issue.message;
    if (isNewEmail && !draft.currentPassword)
      found.currentPassword = 'Isi password untuk mengganti email.';
    if (!parsed.success || found.currentPassword) {
      showErrors(found);
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: Profile;
        detail?: string;
      } | null;
      const field = SERVER_ERRORS[body?.detail ?? ''];
      if (!res.ok && field) {
        showErrors({ [field]: body?.detail });
        return;
      }
      if (!res.ok || !body?.data) throw new Error('save failed');
      onSaved(body.data);
      setDraft(null);
      setMessage('Data tersimpan.');
      notifyAuthChange();
    } catch {
      setMessage('Data belum tersimpan. Coba lagi sebentar.');
    } finally {
      setIsSaving(false);
    }
  };

  const input = (
    field: keyof Draft,
    label: string,
    attributes: React.InputHTMLAttributes<HTMLInputElement>,
    hint?: string,
  ) => (
    <Field label={label} htmlFor={field} error={errors[field]} hint={hint}>
      <input
        id={field}
        name={field}
        value={draft?.[field] ?? ''}
        onChange={(event) => {
          const { value } = event.target;
          setDraft((current) => (current ? { ...current, [field]: value } : current));
          setErrors((current) => ({ ...current, [field]: undefined }));
        }}
        {...attributes}
        {...(errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${field}-error` } : {})}
      />
    </Field>
  );

  return (
    <section className="account-sheet" aria-labelledby="account-data">
      <div className="account-sheet__top">
        <h2 id="account-data">Data diri</h2>
        {draft ? null : (
          <button type="button" className="account-link" onClick={startEdit}>
            Ubah data
          </button>
        )}
      </div>

      {draft ? (
        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <div className="account-fields">
            {input('name', 'Nama', { autoComplete: 'name' })}
            {input(
              'username',
              'Username',
              { autoComplete: 'username', readOnly: Boolean(profile.username) },
              profile.username
                ? 'Username tidak bisa diganti.'
                : 'Pilih baik-baik, hanya bisa dibuat sekali.',
            )}
            {input('email', 'Email', { type: 'email', autoComplete: 'email' })}
            {isNewEmail
              ? input(
                  'currentPassword',
                  'Password saat ini',
                  { type: 'password', autoComplete: 'current-password' },
                  'Email dipakai untuk masuk, jadi perlu dipastikan ini kamu.',
                )
              : null}
            {input('phone', 'Nomor WhatsApp', { type: 'tel', autoComplete: 'tel' })}
          </div>
          <div className="account-sheet__actions">
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
              Batal
            </Button>
          </div>
        </form>
      ) : (
        <dl className="account-fields">
          {[
            ['Nama', profile.name],
            ['Username', profile.username],
            ['Email', profile.email],
            ['Nomor WhatsApp', profile.phone],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={value ? undefined : 'account-muted'}>{value || 'Belum diisi'}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="account-sheet__message" role="status">
        {message}
      </p>
    </section>
  );
}
