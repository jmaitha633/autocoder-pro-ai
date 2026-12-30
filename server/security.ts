import crypto from 'node:crypto';
import net from 'node:net';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { Express, Request, Response, RequestHandler } from 'express';
import type { VerifiedUser } from './auth.ts';
import type { ProjectSummary } from '../src/types/ide.ts';

export type RouteAccessLevel = 'public' | 'authenticated' | 'admin';

export interface RouteSecurityEntry {
  method: string;
  path: string;
  access: RouteAccessLevel;
  notes: string;
}

/**
 * Authoritative security classification for every Express API route in JKcode AI.
 */
export const ROUTE_SECURITY_MANIFEST: RouteSecurityEntry[] = [
  // Public read-only routes (no private data, no secrets, no mutations)
  { method: 'GET', path: '/api/config', access: 'public', notes: 'Static model/language/capability metadata only' },
  { method: 'GET', path: '/api/health', access: 'public', notes: 'Minimal status publicly; full diagnostics for verified admin only' },

  // Project listing & creation (authenticated; list scoped to ownerUid, legacy unassigned visible to admin only)
  { method: 'GET', path: '/api/projects', access: 'authenticated', notes: 'Returns caller-owned projects (+ legacy unassigned for admin)' },
  { method: 'POST', path: '/api/projects', access: 'authenticated', notes: 'Stamps ownerUid from verified Firebase token' },

  // Project-scoped routes (authenticated + strict ownership check)
  { method: 'PATCH', path: '/api/projects/:id', access: 'authenticated', notes: 'Owner or admin (for legacy unassigned)' },
  { method: 'POST', path: '/api/projects/:id/duplicate', access: 'authenticated', notes: 'Owner or admin; copy stamped with caller ownerUid' },
  { method: 'DELETE', path: '/api/projects/:id', access: 'authenticated', notes: 'Owner or admin (for legacy unassigned)' },
  { method: 'GET', path: '/api/projects/:id/readiness', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/restart', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/preview-token', access: 'authenticated', notes: 'Issues 15-min HMAC preview token bound to projectId + uid' },
  { method: 'GET', path: '/api/preview/:id', access: 'authenticated', notes: 'Requires valid Bearer token + ownership OR valid signed preview token bound to :id' },
  { method: 'POST', path: '/api/projects/:id/cloudflare/link', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/cloudflare/config', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/tree', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/file', access: 'authenticated', notes: 'Owner or admin + path/symlink confinement' },
  { method: 'PUT', path: '/api/projects/:id/file', access: 'authenticated', notes: 'Owner or admin + size/path/symlink validation' },
  { method: 'POST', path: '/api/projects/:id/folder', access: 'authenticated', notes: 'Owner or admin + path confinement' },
  { method: 'POST', path: '/api/projects/:id/rename', access: 'authenticated', notes: 'Owner or admin + path confinement' },
  { method: 'DELETE', path: '/api/projects/:id/entry', access: 'authenticated', notes: 'Owner or admin + path confinement' },
  { method: 'GET', path: '/api/projects/:id/search', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/export', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/file/download', access: 'authenticated', notes: 'Owner or admin + safe filename header' },
  { method: 'POST', path: '/api/projects/:id/sync-companion', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/backups', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/backups/:backupId/restore', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/audit', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/security', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/check', access: 'authenticated', notes: 'Owner or admin + command allowlist' },
  { method: 'GET', path: '/api/projects/:id/git', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/git/init', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/git/commit', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/git/remote', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/snapshot', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'GET', path: '/api/projects/:id/session', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/changes/:changeId/decision', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/agent/run', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },
  { method: 'POST', path: '/api/projects/:id/agent/repair', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },
  { method: 'POST', path: '/api/projects/:id/chat/stream', access: 'authenticated', notes: 'Owner or admin + AI rate limit + SSE connection guard' },
  { method: 'GET', path: '/api/projects/:id/learn/state', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'PUT', path: '/api/projects/:id/learn/state', access: 'authenticated', notes: 'Owner or admin' },
  { method: 'POST', path: '/api/projects/:id/learn/plan', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },
  { method: 'POST', path: '/api/projects/:id/learn/stream-file', access: 'authenticated', notes: 'Owner or admin + AI rate limit + SSE connection guard' },
  { method: 'POST', path: '/api/projects/:id/learn/explain', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },
  { method: 'POST', path: '/api/projects/:id/learn/quiz', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },
  { method: 'POST', path: '/api/projects/:id/learn/summary', access: 'authenticated', notes: 'Owner or admin + AI rate limit' },

  // Companion & Desktop/Sublime Bridge
  { method: 'GET', path: '/api/companion/files', access: 'authenticated', notes: 'Verified user session required' },
  { method: 'GET', path: '/api/companion/export', access: 'authenticated', notes: 'Verified user session required' },
  { method: 'POST', path: '/api/bridge/sublime', access: 'authenticated', notes: 'Verified user session + AI rate limit required' },

  // Cloudflare Integration
  { method: 'GET', path: '/api/cloudflare/status', access: 'authenticated', notes: 'User vault if linked; shared server env visible to verified admin only' },
  { method: 'PUT', path: '/api/cloudflare/account', access: 'authenticated', notes: 'Verified email required; encrypted per-user vault' },
  { method: 'POST', path: '/api/cloudflare/account/verify', access: 'authenticated', notes: 'Verified email required' },
  { method: 'DELETE', path: '/api/cloudflare/account', access: 'authenticated', notes: 'Verified email required' },
  { method: 'GET', path: '/api/cloudflare/pages', access: 'authenticated', notes: 'User vault, or verified admin for shared server env' },
  { method: 'GET', path: '/api/cloudflare/workers', access: 'authenticated', notes: 'User vault, or verified admin for shared server env' },
  { method: 'POST', path: '/api/cloudflare/pages', access: 'admin', notes: 'Verified user with personal vault, OR verified admin for shared server account' },

  // Work & Income Centre (strict per-user isolated storage)
  { method: 'GET', path: '/api/work/state', access: 'authenticated', notes: 'Per-UID isolated JSON store + forged-UID rejection' },
  { method: 'PUT', path: '/api/work/state', access: 'authenticated', notes: 'Per-UID isolated JSON store + forged-UID rejection' },
  { method: 'POST', path: '/api/work/coach', access: 'authenticated', notes: 'Per-UID + AI rate limit' },
  { method: 'GET', path: '/api/work/workbooks', access: 'authenticated', notes: 'Per-UID isolated workbooks' },
  { method: 'POST', path: '/api/work/workbooks', access: 'authenticated', notes: 'Per-UID isolated workbooks' },
  { method: 'GET', path: '/api/work/workbooks/:workbookId', access: 'authenticated', notes: 'Per-UID isolated workbooks' },
  { method: 'PUT', path: '/api/work/workbooks/:workbookId', access: 'authenticated', notes: 'Per-UID + optimistic concurrency (409)' },
  { method: 'DELETE', path: '/api/work/workbooks/:workbookId', access: 'authenticated', notes: 'Per-UID isolated workbooks' },
];

const EMAIL_PATTERN = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;

function isValidEmailAddress(email: string): boolean {
  if (!email || email.length > 254 || /[\x00-\x1f\x7f]/.test(email)) return false;
  return EMAIL_PATTERN.test(email);
}

/**
 * Parses ADMIN_EMAILS with zero hardcoded fallback.
 * When unset or empty, administrator access is completely disabled.
 */
export function parseAdminEmails(rawEnv: string | undefined = process.env.ADMIN_EMAILS): {
  emails: Set<string>;
  warnings: string[];
} {
  const warnings: string[] = [];
  const emails = new Set<string>();

  if (rawEnv === undefined || rawEnv.trim() === '') {
    warnings.push(
      '[security] ADMIN_EMAILS is not set or empty; administrator access is disabled (legacy unassigned projects, shared Cloudflare resources, and full health diagnostics are restricted).'
    );
    return { emails, warnings };
  }

  for (const rawEntry of rawEnv.split(',')) {
    const candidate = rawEntry.trim().toLowerCase();
    if (!candidate) continue;
    if (!isValidEmailAddress(candidate)) {
      warnings.push(
        `[security] Ignored malformed email entry in ADMIN_EMAILS: "${candidate.slice(0, 64)}". Expected valid email addresses separated by commas.`
      );
      continue;
    }
    emails.add(candidate);
  }

  if (emails.size === 0) {
    warnings.push(
      '[security] ADMIN_EMAILS contained no valid email addresses; administrator access is disabled.'
    );
  }

  return { emails, warnings };
}

export function getAdminEmails(): Set<string> {
  return parseAdminEmails(process.env.ADMIN_EMAILS).emails;
}

export function isAdminUser(user: VerifiedUser | null | undefined, adminEmailsOverride?: Set<string>): boolean {
  if (!user || !user.uid || !user.emailVerified || !user.email) return false;
  const allowed = adminEmailsOverride ?? getAdminEmails();
  if (allowed.size === 0) return false;
  return allowed.has(user.email.trim().toLowerCase());
}

/**
 * Project access rule:
 * - Owned projects (`ownerUid` set): strictly that exact user UID only.
 * - Pre-hardening legacy projects (`ownerUid` unset): verified admin users only.
 */
export function canAccessProject(
  project: ProjectSummary | undefined,
  user: VerifiedUser | null | undefined,
  adminEmailsOverride?: Set<string>
): boolean {
  if (!project || !user || !user.uid) return false;
  if (project.ownerUid) {
    return project.ownerUid === user.uid;
  }
  return isAdminUser(user, adminEmailsOverride);
}

// Runtime HMAC signing secret for short-lived iframe preview tokens.
// Uses process.env.PREVIEW_TOKEN_SECRET when set, otherwise an in-memory CSPRNG key.
const EPHEMERAL_PREVIEW_SECRET = crypto.randomBytes(32).toString('hex');
const PREVIEW_TOKEN_TTL_SEC = 15 * 60;

function getPreviewSigningKey(): string {
  const envSecret = (process.env.PREVIEW_TOKEN_SECRET || '').trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_PREVIEW_SECRET;
}

export function createPreviewToken(
  projectId: string,
  uid: string,
  ttlSec = PREVIEW_TOKEN_TTL_SEC
): { token: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + Math.max(10, Math.min(3600, ttlSec));
  const payload = Buffer.from(JSON.stringify({ pid: projectId, uid, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getPreviewSigningKey()).update(payload).digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyPreviewToken(
  rawToken: string,
  expectedProjectId: string
): { valid: boolean; reason?: 'format' | 'signature' | 'expired' | 'project_mismatch'; uid?: string } {
  const parts = String(rawToken || '').trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'format' };
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', getPreviewSigningKey()).update(payloadB64).digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { valid: false, reason: 'format' };
  }
  if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
    return { valid: false, reason: 'signature' };
  }

  let parsed: { pid?: unknown; uid?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as typeof parsed;
  } catch {
    return { valid: false, reason: 'format' };
  }
  if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'expired' };
  }
  if (typeof parsed.pid !== 'string' || parsed.pid !== expectedProjectId) {
    return { valid: false, reason: 'project_mismatch' };
  }
  if (typeof parsed.uid !== 'string' || !parsed.uid) {
    return { valid: false, reason: 'format' };
  }
  return { valid: true, uid: parsed.uid };
}

const TRUST_PROXY_NAMED_SUBNETS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const MAX_TRUST_PROXY_HOPS = 10;

function isCloudRunOrProduction(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
}

function isValidIpOrCidr(token: string): boolean {
  const slashIdx = token.indexOf('/');
  if (slashIdx === -1) {
    return net.isIP(token) !== 0;
  }
  const addr = token.slice(0, slashIdx);
  const prefixRaw = token.slice(slashIdx + 1);
  if (!/^\d+$/.test(prefixRaw)) return false;
  const prefix = Number(prefixRaw);
  const version = net.isIP(addr);
  if (version === 4) return prefix >= 0 && prefix <= 32;
  if (version === 6) return prefix >= 0 && prefix <= 128;
  return false;
}

/**
 * Parses TRUST_PROXY safely for Google Cloud Run (default 1 hop) and direct local dev (default false).
 * Rejects malformed or unbounded values with clear warnings and safe fallbacks.
 */
export function parseTrustProxy(
  rawEnv: string | undefined = process.env.TRUST_PROXY,
  isProxiedDefault = isCloudRunOrProduction()
): { value: boolean | number | string; warnings: string[] } {
  const warnings: string[] = [];
  const defaultValue: boolean | number = isProxiedDefault ? 1 : false;
  const raw = (rawEnv || '').trim().toLowerCase();

  if (!raw) {
    return { value: defaultValue, warnings };
  }
  if (raw === 'false' || raw === '0') {
    return { value: false, warnings };
  }
  if (raw === 'true') {
    warnings.push(
      '[security] TRUST_PROXY="true" is too permissive; normalized to 1 hop (single reverse proxy). Set an explicit hop count (e.g. 1) or proxy IP/CIDR list.'
    );
    return { value: 1, warnings };
  }
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (!Number.isSafeInteger(hops) || hops > MAX_TRUST_PROXY_HOPS) {
      warnings.push(
        `[security] TRUST_PROXY="${raw}" exceeds safe hop limit (0-${MAX_TRUST_PROXY_HOPS}); falling back to ${String(defaultValue)}.`
      );
      return { value: defaultValue, warnings };
    }
    return { value: hops, warnings };
  }

  // Comma-separated named subnets / IP addresses / CIDR ranges
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (
    parts.length > 0 &&
    parts.every((part) => TRUST_PROXY_NAMED_SUBNETS.has(part) || isValidIpOrCidr(part))
  ) {
    return { value: parts.join(', '), warnings };
  }

  warnings.push(
    `[security] Invalid TRUST_PROXY value "${raw.slice(0, 64)}". Accepted values: false, 0, integer 1-${MAX_TRUST_PROXY_HOPS}, loopback, linklocal, uniquelocal, or comma-separated IP/CIDR entries. Falling back to ${String(defaultValue)}.`
  );
  return { value: defaultValue, warnings };
}

/**
 * Configures Express trust proxy strictly for the actual hosting arrangement.
 * Defaults to 1 hop on Google Cloud Run / production and false in direct local dev.
 */
export function configureTrustProxy(
  app: Express,
  opts?: { rawEnv?: string; isProxiedDefault?: boolean; warn?: (msg: string) => void }
): { value: boolean | number | string; warnings: string[] } {
  const parsed = parseTrustProxy(opts?.rawEnv, opts?.isProxiedDefault);
  app.set('trust proxy', parsed.value);
  const emit = opts?.warn ?? console.warn;
  for (const w of parsed.warnings) emit(w);
  return parsed;
}

export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://apis.google.com', 'https://www.gstatic.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com', 'https://*.googleusercontent.com'],
        connectSrc: [
          "'self'",
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'https://identitytoolkit.googleapis.com',
          'https://securetoken.googleapis.com',
          'https://firestore.googleapis.com',
        ],
        frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
        // Allow AI Studio preview container iframe hosting while blocking arbitrary clickjacking
        frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app', 'https://*.ai.studio'],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xContentTypeOptions: true,
    hidePoweredBy: true,
  });
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

const HOST_HEADER_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i;

function isValidHostHeader(raw: string): boolean {
  if (!raw || raw.length > 255) return false;
  const match = HOST_HEADER_PATTERN.exec(raw);
  if (!match) return false;
  if (match[1]) {
    const port = Number(match[1]);
    if (port < 1 || port > 65535) return false;
  }
  return true;
}

/**
 * Resolves the authoritative request host (with port when present) strictly from
 * `req.headers.host`. Never trusts `X-Forwarded-Host` for host validation.
 * HTTPS protocol detection continues to flow through Express's `trust proxy`
 * setting via `req.protocol`.
 */
export function getTrustedRequestHost(req: Request): string {
  const rawHeader = req.headers.host;
  if (typeof rawHeader !== 'string') return '';
  const trimmed = rawHeader.trim();
  // Reject empty or comma-injected Host values
  if (!trimmed || trimmed.includes(',')) return '';
  const lower = trimmed.toLowerCase();
  return isValidHostHeader(lower) ? lower : '';
}

function parseSingleOriginEntry(
  raw: string,
  sourceName: string,
  warnings: string[]
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('*')) {
    warnings.push(
      `[security] Wildcard origin "${trimmed.slice(0, 64)}" is not permitted in ${sourceName} and was ignored.`
    );
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    warnings.push(
      `[security] Ignored malformed URL "${trimmed.slice(0, 64)}" in ${sourceName}. Expected exact origin such as https://example.com.`
    );
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    warnings.push(
      `[security] Ignored unsupported protocol "${parsed.protocol}" in ${sourceName}. Only http: and https: origins are allowed.`
    );
    return null;
  }
  if (parsed.username || parsed.password) {
    warnings.push(
      `[security] Ignored origin containing credentials in ${sourceName}.`
    );
    return null;
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    warnings.push(
      `[security] Origin "${trimmed.slice(0, 80)}" in ${sourceName} included a path/query/hash; normalized to "${parsed.origin}".`
    );
  }
  return parsed.origin;
}

export function parseAllowedOrigins(
  extraOrigins: string[] = [],
  opts?: { rawAllowedOrigins?: string; rawAppUrl?: string; includeDevLocalhost?: boolean }
): { origins: Set<string>; warnings: string[] } {
  const warnings: string[] = [];
  const allowed = new Set<string>();
  const rawList = opts?.rawAllowedOrigins !== undefined ? opts.rawAllowedOrigins : process.env.ALLOWED_ORIGINS || '';

  for (const part of rawList.split(',')) {
    const norm = parseSingleOriginEntry(part, 'ALLOWED_ORIGINS', warnings);
    if (norm) allowed.add(norm);
  }

  const rawAppUrl = opts?.rawAppUrl !== undefined ? opts.rawAppUrl : process.env.APP_URL || '';
  if (rawAppUrl.trim() && rawAppUrl.trim() !== 'MY_APP_URL') {
    const appOrigin = parseSingleOriginEntry(rawAppUrl, 'APP_URL', warnings);
    if (appOrigin) allowed.add(appOrigin);
  }

  const allowLocalhost = opts?.includeDevLocalhost ?? !isCloudRunOrProduction();
  if (allowLocalhost) {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
  }

  for (const o of extraOrigins) {
    const norm = parseSingleOriginEntry(o, 'allowedOrigins', warnings);
    if (norm) allowed.add(norm);
  }

  return { origins: allowed, warnings };
}

export function buildAllowedOrigins(extraOrigins: string[] = []): Set<string> {
  return parseAllowedOrigins(extraOrigins).origins;
}

/**
 * Runs startup validation across ADMIN_EMAILS, TRUST_PROXY, ALLOWED_ORIGINS, and APP_URL
 * without printing secret values.
 */
export function validateSecurityConfig(opts?: {
  extraOrigins?: string[];
  warn?: (msg: string) => void;
}): {
  adminEmails: Set<string>;
  allowedOrigins: Set<string>;
  trustProxy: boolean | number | string;
  warnings: string[];
} {
  const admin = parseAdminEmails(process.env.ADMIN_EMAILS);
  const proxy = parseTrustProxy(process.env.TRUST_PROXY);
  const origins = parseAllowedOrigins(opts?.extraOrigins);
  const warnings = [...admin.warnings, ...proxy.warnings, ...origins.warnings];
  const emit = opts?.warn ?? console.warn;
  for (const w of warnings) emit(w);
  return {
    adminEmails: admin.emails,
    allowedOrigins: origins.origins,
    trustProxy: proxy.value,
    warnings,
  };
}

/**
 * Strict allowlist CORS middleware. Never echoes wildcard '*' with credentials.
 * Same-origin requests validate protocol via Express `trust proxy` (`req.protocol`)
 * and host strictly via `req.headers.host`; non-browser requests without an Origin
 * header are permitted cleanly.
 */
export function createCorsMiddleware(
  extraOrigins: string[] = [],
  opts?: { precomputedOrigins?: Set<string>; warn?: (msg: string) => void }
): RequestHandler {
  let allowlist: Set<string>;
  if (opts?.precomputedOrigins) {
    allowlist = opts.precomputedOrigins;
  } else {
    const parsed = parseAllowedOrigins(extraOrigins);
    const emit = opts?.warn ?? console.warn;
    for (const w of parsed.warnings) emit(w);
    allowlist = parsed.origins;
  }

  return (req: Request, res: Response, next) => {
    const originHeader = req.headers.origin;
    if (!originHeader || typeof originHeader !== 'string') {
      next();
      return;
    }

    const origin = normalizeOrigin(originHeader);
    let isSameOrigin = false;
    if (origin) {
      const originUrl = new URL(origin);
      const trustedHost = getTrustedRequestHost(req);
      const trustedProto = `${req.protocol}:`;
      isSameOrigin = Boolean(
        trustedHost &&
          originUrl.host.toLowerCase() === trustedHost &&
          originUrl.protocol === trustedProto
      );
    }

    if (origin && (isSameOrigin || allowlist.has(origin))) {
      cors({
        origin,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
        maxAge: 600,
      })(req, res, next);
      return;
    }

    // Disallowed cross-origin browser call
    if (req.path.startsWith('/api/')) {
      res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
      return;
    }
    next();
  };
}

export interface RateLimiterSet {
  generalApi: RequestHandler;
  authSensitive: RequestHandler;
  aiEndpoints: RequestHandler;
  mutations: RequestHandler;
}

export interface RateLimiterOverrides {
  generalApiMax?: number;
  authSensitiveMax?: number;
  aiEndpointsMax?: number;
  mutationsMax?: number;
  windowMs?: number;
}

function rateLimitKey(req: Request): string {
  const authUid = (req as Request & { _verifiedUid?: string })._verifiedUid;
  if (authUid) return `uid:${authUid}`;
  return `ip:${ipKeyGenerator(req.ip || 'unknown')}`;
}

export function createRateLimiters(overrides: RateLimiterOverrides = {}): RateLimiterSet {
  const make = (windowMs: number, max: number, message: string): RequestHandler =>
    rateLimit({
      windowMs,
      max,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: rateLimitKey,
      message: { error: message },
      skip: (req) => req.path === '/api/health' && req.method === 'GET',
    });

  return {
    generalApi: make(
      overrides.windowMs ?? 60 * 1000,
      overrides.generalApiMax ?? 300,
      'Too many requests. Please wait a moment and try again.'
    ),
    authSensitive: make(
      overrides.windowMs ?? 15 * 60 * 1000,
      overrides.authSensitiveMax ?? 30,
      'Too many authentication or credential requests. Please try again later.'
    ),
    aiEndpoints: make(
      overrides.windowMs ?? 5 * 60 * 1000,
      overrides.aiEndpointsMax ?? 40,
      'AI request rate limit reached. Please wait briefly before retrying.'
    ),
    mutations: make(
      overrides.windowMs ?? 60 * 1000,
      overrides.mutationsMax ?? 120,
      'Too many write operations. Please slow down and try again.'
    ),
  };
}

export interface SseLease {
  allowed: boolean;
  status?: number;
  error?: string;
  release: () => void;
}

/**
 * Tracks active Server-Sent Events streams per user and globally with automatic timeout cleanup.
 */
export class SseConnectionManager {
  private perUser = new Map<string, number>();
  private total = 0;
  readonly maxPerUser: number;
  readonly maxTotal: number;
  readonly timeoutMs: number;

  constructor(opts?: { maxPerUser?: number; maxTotal?: number; timeoutMs?: number }) {
    this.maxPerUser = opts?.maxPerUser ?? 3;
    this.maxTotal = opts?.maxTotal ?? 50;
    this.timeoutMs = opts?.timeoutMs ?? 3 * 60 * 1000;
  }

  acquire(uid: string, res: Response, onTimeout?: () => void): SseLease {
    const userCount = this.perUser.get(uid) || 0;
    if (this.total >= this.maxTotal) {
      return {
        allowed: false,
        status: 503,
        error: 'Server is currently handling the maximum number of live streams. Please try again shortly.',
        release: () => undefined,
      };
    }
    if (userCount >= this.maxPerUser) {
      return {
        allowed: false,
        status: 429,
        error: `Maximum concurrent live streams (${this.maxPerUser}) reached for your account. Stop an active stream and retry.`,
        release: () => undefined,
      };
    }

    this.total += 1;
    this.perUser.set(uid, userCount + 1);

    let released = false;
    const timer = setTimeout(() => {
      try {
        onTimeout?.();
        if (!res.writableEnded) {
          if (res.headersSent) {
            res.write(`data: ${JSON.stringify({ type: 'error', error: 'Stream timed out safely.' })}\n\n`);
          }
          res.end();
        }
      } finally {
        release();
      }
    }, this.timeoutMs);
    timer.unref?.();

    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      this.total = Math.max(0, this.total - 1);
      const cur = this.perUser.get(uid) || 0;
      if (cur <= 1) this.perUser.delete(uid);
      else this.perUser.set(uid, cur - 1);
    };

    res.once('close', release);
    res.once('finish', release);

    return { allowed: true, release };
  }

  getActiveCounts(): { total: number; users: number } {
    return { total: this.total, users: this.perUser.size };
  }
}

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function sanitizeDownloadFilename(raw: string, fallback = 'download.txt'): string {
  const cleaned = String(raw || '')
    .replace(/[\r\n\0]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120);
  return cleaned || fallback;
}
