import { permanentRedirect } from 'next/navigation';

export default function LegacyHomeRedirectPage() {
  permanentRedirect('/');
}
