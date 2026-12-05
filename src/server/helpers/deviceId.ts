import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { hashAntiAbuseSignal } from './antiAbuse.ts';
import { isHttpsRequest, parseCookies } from './sessions.ts';

/**
 * Server-issued device identifier: a random value in a long-lived HttpOnly cookie. Unlike the
 * browser-computed fingerprint, the client cannot choose it (only discard it), so it is a useful
 * anti-abuse signal that is not an IP address. Only a keyed hash is ever stored.
 */
export const DEVICE_COOKIE = 'satly_device';
const DEVICE_COOKIE_MAX_AGE_SEC = 400 * 24 * 60 * 60;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function readDeviceId(req: Request): string | null {
  const raw = String(parseCookies(req.headers.cookie)[DEVICE_COOKIE] || '').trim();
  return DEVICE_ID_PATTERN.test(raw) ? raw : null;
}

/** Returns this browser's device id, issuing one (Set-Cookie) when it has none. */
export function ensureDeviceId(req: Request, res: Response): string {
  const existing = readDeviceId(req);
  if (existing) return existing;
  const fresh = crypto.randomBytes(24).toString('base64url');
  const parts = [
    `${DEVICE_COOKIE}=${fresh}`,
    'Path=/',
    `Max-Age=${DEVICE_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
  return fresh;
}

export function hashDeviceId(rawDeviceId: string | null | undefined): string | null {
  return hashAntiAbuseSignal('device_id', rawDeviceId ?? null);
}
