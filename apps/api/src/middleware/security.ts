import type { RequestHandler } from 'express';
import { HttpError } from '../http.js';

export function apiSecurity(origins: Set<string>): RequestHandler {
  return (req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    const origin = req.get('Origin');
    res.vary('Origin');
    if (origin && origins.has(origin)) res.set('Access-Control-Allow-Origin', origin);
    if (req.method !== 'OPTIONS') return next();
    if (!origin || !origins.has(origin)) return next(new HttpError(403, 'Origin unavailable.'));
    res.set({
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
    }).sendStatus(204);
  };
}

export function rateLimit(limit: number, period = 60_000): RequestHandler {
  const entries = new Map<string, { count: number; until: number }>();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now(), ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (now >= nextSweep) {
      for (const [address, bucket] of entries) if (bucket.until <= now) entries.delete(address);
      nextSweep = now + period;
    }
    let entry = entries.get(ip);
    if (!entry || entry.until <= now) {
      if (!entry && entries.size >= 10_000) return next(new HttpError(503, 'Request capacity reached. Try again shortly.'));
      entry = { count: 0, until: now + period };
      entries.set(ip, entry);
    }
    if (++entry.count > limit) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.until - now) / 1000))));
      return next(new HttpError(429, 'Too many requests. Wait before trying again.'));
    }
    next();
  };
}
