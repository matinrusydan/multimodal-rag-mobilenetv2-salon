import type { MetadataRoute } from 'next';

import { absoluteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/account', '/admin', '/api', '/auth', '/connect', '/payment', '/reservation'],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
