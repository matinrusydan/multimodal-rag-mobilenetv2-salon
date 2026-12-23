'use client';

import { useEffect, useState } from 'react';

import { Switch } from '@/components/ui/switch';
import { adminRequest } from '@/lib/admin-api';

type TestingMode = { enabled: boolean; until: string | null };

const PATH = 'settings/testing-mode';

/** Opens /api/testing for the Testing role. Saved right away, not with the page's save button. */
export function TestingModePanel() {
  const [mode, setMode] = useState<TestingMode | null>(null);
  const [error, setError] = useState('');

  const request = async (init?: RequestInit) => {
    setError('');
    try {
      setMode(await adminRequest<TestingMode>(PATH, init));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once when the panel mounts
  useEffect(() => {
    void request();
  }, []);

  return (
    <div>
      <h2 className="admin-panel__section-title">Mode testing</h2>
      <p>
        Membuka endpoint <code>/api/testing</code> khusus untuk role Testing. Mati sendiri setelah
        pengujian selesai atau paling lama 30 menit.
      </p>
      {mode ? (
        <Switch
          checked={mode.enabled}
          onCheckedChange={(enabled) =>
            void request({ method: 'PUT', body: JSON.stringify({ enabled }) })
          }
          onLabel={
            mode.until
              ? `Aktif sampai ${new Date(mode.until).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
              : 'Aktif'
          }
          offLabel="Nonaktif"
        />
      ) : null}
      {error ? <p className="text-red-500 text-sm font-semibold">{error}</p> : null}
    </div>
  );
}
