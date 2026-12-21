import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let mockPathname = '/admin/users';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

vi.mock('@/components/layout/site-header', () => ({
  SiteHeader: () => <header>Header</header>,
}));

vi.mock('@/components/layout/site-footer', () => ({
  SiteFooter: () => <footer>Footer</footer>,
}));

import { AppShell } from './app-shell';

function StatefulSidebarProbe() {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount((c) => c + 1)}>
      sidebar-state:{count}
    </button>
  );
}

afterEach(() => {
  cleanup();
});

describe('AppShell', () => {
  it('mempertahankan state sidebar admin tanpa remount saat berpindah halaman /admin/*', () => {
    mockPathname = '/admin/users';
    const { rerender } = render(
      <AppShell>
        <StatefulSidebarProbe />
      </AppShell>,
    );

    const button = screen.getByRole('button', { name: 'sidebar-state:0' });
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'sidebar-state:1' })).toBeInTheDocument();

    mockPathname = '/admin/services';
    rerender(
      <AppShell>
        <StatefulSidebarProbe />
      </AppShell>,
    );

    expect(screen.getByRole('button', { name: 'sidebar-state:1' })).toBeInTheDocument();
  });

  it('merender rute /connect secara terpisah tanpa SiteHeader maupun SiteFooter', () => {
    mockPathname = '/connect';
    render(
      <AppShell>
        <div>konten-connect</div>
      </AppShell>,
    );

    expect(screen.getByText('konten-connect')).toBeInTheDocument();
    expect(screen.queryByText('Header')).not.toBeInTheDocument();
    expect(screen.queryByText('Footer')).not.toBeInTheDocument();
  });
});
