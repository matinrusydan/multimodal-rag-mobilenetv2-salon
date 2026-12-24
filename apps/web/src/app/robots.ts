import type { MetadataRoute } from 'next';

import { absoluteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        // Pages that carry noindex stay crawlable: a blocked page never shows Google its noindex.
        // The two public endpoints fill the footer and opening hours in the browser.
        allow: ['/', '/api/services', '/api/settings/public'],
        disallow: ['/account', '/admin', '/api'],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
