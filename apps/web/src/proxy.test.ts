// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { proxy } from './proxy';

describe('proxy canonical redirects & auth guard', () => {
  it('mengalihkan domain cermin vercel.app secara permanen (308) ke tiensalon.my.id', () => {
    const rootReq = new NextRequest('https://tien-salon.vercel.app/', {
      headers: { host: 'tien-salon.vercel.app' },
    });
    const rootRes = proxy(rootReq);
    expect(rootRes.status).toBe(308);
    expect(rootRes.headers.get('location')).toBe('https://tiensalon.my.id/');

    const homeReq = new NextRequest('https://tien-salon.vercel.app/home?utm=ig', {
      headers: { host: 'tien-salon.vercel.app' },
    });
    const homeRes = proxy(homeReq);
    expect(homeRes.status).toBe(308);
    expect(homeRes.headers.get('location')).toBe('https://tiensalon.my.id/?utm=ig');

    const sitemapReq = new NextRequest('https://tien-salon.vercel.app/sitemap.xml', {
      headers: { host: 'tien-salon.vercel.app' },
    });
    const sitemapRes = proxy(sitemapReq);
    expect(sitemapRes.status).toBe(308);
    expect(sitemapRes.headers.get('location')).toBe('https://tiensalon.my.id/sitemap.xml');
  });

  it('mengalihkan /home ke / (308) dan meloloskan / serta /robots.txt di domain utama', () => {
    const homeReq = new NextRequest('https://tiensalon.my.id/home', {
      headers: { host: 'tiensalon.my.id' },
    });
    const homeRes = proxy(homeReq);
    expect(homeRes.status).toBe(308);
    expect(homeRes.headers.get('location')).toBe('https://tiensalon.my.id/');

    const rootReq = new NextRequest('https://tiensalon.my.id/', {
      headers: { host: 'tiensalon.my.id' },
    });
    const rootRes = proxy(rootReq);
    expect(rootRes.headers.get('x-middleware-next')).toBe('1');

    const robotsReq = new NextRequest('https://tiensalon.my.id/robots.txt', {
      headers: { host: 'tiensalon.my.id' },
    });
    const robotsRes = proxy(robotsReq);
    expect(robotsRes.headers.get('x-middleware-next')).toBe('1');
  });

  it('membuka reservasi untuk tamu dan menjaga riwayat reservasi', () => {
    for (const path of ['/reservation', '/reservation/check', '/reservation/summary', '/payment']) {
      const res = proxy(new NextRequest(`https://tiensalon.my.id${path}`));
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
    const history = proxy(new NextRequest('https://tiensalon.my.id/reservation/history'));
    expect(history.status).toBe(307);
    expect(history.headers.get('location')).toBe(
      'https://tiensalon.my.id/auth?redirect=%2Freservation%2Fhistory',
    );
  });

  it('menjaga rute /admin tanpa session cookie tetap diarahkan ke /auth', () => {
    const adminReq = new NextRequest('https://tiensalon.my.id/admin', {
      headers: { host: 'tiensalon.my.id' },
    });
    const adminRes = proxy(adminReq);
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get('location')).toBe('https://tiensalon.my.id/auth?redirect=%2Fadmin');
  });
});
