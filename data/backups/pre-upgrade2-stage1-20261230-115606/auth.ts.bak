import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;
let cachedProjectId: string | null = null;

function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
  if (!raw.projectId || raw.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json.');
  }
  cachedProjectId = raw.projectId;
  return cachedProjectId;
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const res = await fetch(CERTS_URL, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Unable to fetch authentication certificates (${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const match = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = match ? Math.max(60, Math.min(3600, Number(match[1]))) : 600;
  certCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

/**
 * Cryptographically verifies a Firebase ID token against Google's public x509 certs.
 * Needs zero Admin IAM permissions and works safely on Google-hosted projects.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  const parts = String(idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }
  const [headerB64, payloadB64, sigB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid || typeof header.kid !== 'string') {
    throw new Error('Unsupported authentication token algorithm or key.');
  }

  const certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Refresh once in case Google rotated keys
    certCache = null;
    const freshCerts = await getGooglePublicCerts();
    certPem = freshCerts[header.kid];
  }
  if (!certPem) {
    throw new Error('Authentication token signing key could not be verified.');
  }

  const signedContent = `${headerB64}.${payloadB64}`;
  const sigNorm = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigBuf = Buffer.from(sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4), 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signedContent);
  verifier.end();
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Authentication token signature verification failed.');
  }

  const payload = decodeBase64UrlJson<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadB64);

  const projectId = getFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) {
    throw new Error('Authentication token subject is invalid.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Your sign-in session has expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) {
    throw new Error('Authentication token issued-at time is invalid.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 120) {
    throw new Error('Authentication token auth time is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function verifyBearerUser(req: Request): Promise<VerifiedUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  try {
    return await verifyFirebaseIdToken(token);
  } catch {
    return null;
  }
}

export async function requireVerifiedUser(req: Request): Promise<VerifiedUser> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new Error('Please sign in with Google to manage your personal Cloudflare account.');
  }
  const user = await verifyFirebaseIdToken(token);
  if (!user.emailVerified) {
    throw new Error('A verified Google account email is required to link Cloudflare credentials.');
  }
  return user;
}
