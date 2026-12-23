import type { Metadata } from 'next';

import { AccountPage } from '@/components/auth/account-page';
import { AuthGuard } from '@/components/auth/auth-guard';
import { Section } from '@/components/ui/section';

export const metadata: Metadata = {
  title: 'Akun Saya',
  description: 'Data akunmu di TIEN SALON.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AccountRoute() {
  return (
    <AuthGuard redirectTo="/auth?redirect=/account">
      <Section className="account-section">
        <AccountPage />
      </Section>
    </AuthGuard>
  );
}
