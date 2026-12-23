'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { CalendarDays, ChevronDown, LayoutDashboard, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';

type AccountMenuProps = {
  name: string;
  email: string;
  isAdmin: boolean;
  onLogout: () => void;
};

export function AccountMenu({ name, email, isAdmin, onLogout }: AccountMenuProps) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="account-menu__trigger">
        <UserRound size={18} aria-hidden="true" />
        Akun
        <ChevronDown size={16} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="account-menu" align="end" sideOffset={8}>
          <DropdownMenu.Label className="account-menu__who">
            <strong>{name}</strong>
            <span>{email}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild className="account-menu__item">
            <Link href="/account">
              <UserRound size={18} aria-hidden="true" />
              Akun saya
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className="account-menu__item">
            <Link href="/reservation/history">
              <CalendarDays size={18} aria-hidden="true" />
              Riwayat reservasi
            </Link>
          </DropdownMenu.Item>
          {isAdmin ? (
            <DropdownMenu.Item asChild className="account-menu__item">
              <Link href="/admin">
                <LayoutDashboard size={18} aria-hidden="true" />
                Dashboard admin
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Separator className="account-menu__line" />
          <DropdownMenu.Item className="account-menu__item" onSelect={onLogout}>
            <LogOut size={18} aria-hidden="true" />
            Keluar
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
