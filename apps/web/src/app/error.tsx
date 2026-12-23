'use client';

import { RotateCcw } from 'lucide-react';
import { useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { reloadForNewVersion } from '@/lib/stale-version';

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    reloadForNewVersion(error);
  }, [error]);

  return (
    <main className="site-section">
      <div className="site-container">
        <EmptyState
          icon={<RotateCcw size={28} />}
          title="Terjadi kesalahan tampilan."
          description="Maaf, terjadi gangguan saat memuat halaman. Silakan coba lagi."
        />
        <div className="not-found-actions">
          {/* A full reload: re-rendering alone cannot fetch code that a new release replaced. */}
          <Button onClick={() => window.location.reload()}>Coba Lagi</Button>
          <Button href="/" variant="outline">
            Kembali ke Beranda
          </Button>
        </div>
      </div>
    </main>
  );
}
