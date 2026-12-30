import { writeProjectFile } from './workspace.ts';
import type {
  CloudflarePagesProject,
  CloudflarePermissionCheck,
  CloudflareSecretAvailability,
  CloudflareStatusInfo,
  CloudflareWorkerScript,
} from '../src/types/ide.ts';

const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';
const PAGES_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/;
const ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i;
// Guardrail: prevent accidental server-side resource creation on the retired account.
const DEPRECATED_SERVER_ACCOUNT_IDS = new Set(['919695d25fca114430536ee4ef617ff0']);

export function isDeprecatedAccountId(accountId: string): boolean {
  return DEPRECATED_SERVER_ACCOUNT_IDS.has(String(accountId || '').trim().toLowerCase());
}

export interface CloudflareCredentials {
  token: string;
  accountId: string;
  source: 'user_vault' | 'server_env';
  linkedAt?: string;
}

/**
 * Returns boolean presence only — NEVER exposes secret values or lengths to the frontend.
 */
export function getCloudflareSecretAvailability(): CloudflareSecretAvailability {
  return {
    apiTokenConfigured: (process.env.CLOUDFLARE_API_TOKEN || '').trim().length > 0,
    accountIdConfigured: (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim().length > 0,
    vaultKeyConfigured: (process.env.CLOUDFLARE_VAULT_KEY || '').trim().length >= 16,
  };
}

export function getServerEnvCredentials(): CloudflareCredentials | null {
  const token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (!token || !accountId) return null;
  return { token, accountId, source: 'server_env' };
}

export function validatePagesProjectName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase();
  if (!PAGES_NAME_RE.test(cleaned)) {
    throw new Error(
      'Cloudflare project name must be 1–58 lowercase letters, numbers, or hyphens (cannot start or end with a hyphen).'
    );
  }
  return cleaned;
}

export function maskAccountId(accountId: string): string {
  if (accountId.length <= 8) return '****';
  return `${accountId.slice(0, 4)}…${accountId.slice(-4)}`;
}

async function cfRequest<T>(
  path: string,
  token: string,
  init?: RequestInit
): Promise<{ success: boolean; result: T; errors?: Array<{ message?: string }> }> {
  const url = `${CLOUDFLARE_API_BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  let data: { success?: boolean; result?: T; errors?: Array<{ message?: string }> } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    throw new Error(`Cloudflare API returned an unexpected response (${res.status}).`);
  }

  if (!res.ok || data.success === false) {
    const errMsg = data.errors?.[0]?.message || `Cloudflare API error (${res.status}).`;
    throw new Error(errMsg);
  }

  return {
    success: true,
    result: data.result as T,
    errors: data.errors,
  };
}

interface RawCfAccount {
  id?: string;
  name?: string;
}

interface RawCfPagesProject {
  name?: string;
  subdomain?: string;
  production_branch?: string;
  created_on?: string;
  latest_deployment?: {
    latest_stage?: {
      status?: string;
    };
  };
}

interface RawCfWorkerScript {
  id?: string;
  created_on?: string;
  modified_on?: string;
  usage_model?: string;
}

interface RawCfWorkersSubdomain {
  subdomain?: string;
}

export interface CloudflareVerificationResult {
  valid: boolean;
  tokenActive: boolean;
  accountIdMasked: string;
  accountName?: string;
  workersSubdomain?: string;
  deprecatedAccountBlocked?: boolean;
  lastVerifiedAt?: string;
  permissions: {
    accountRead: CloudflarePermissionCheck;
    pages: CloudflarePermissionCheck;
    workers: CloudflarePermissionCheck;
  };
  message: string;
}

/**
 * Verifies real Cloudflare API token validity, account access, Pages permissions,
 * and Workers permissions (strictly read-only). Never mocks or simulates results.
 */
export async function verifyCloudflareCredentials(
  rawToken: string,
  rawAccountId: string
): Promise<CloudflareVerificationResult> {
  const token = String(rawToken || '').trim();
  const accountId = String(rawAccountId || '').trim();
  const accountIdMasked = maskAccountId(accountId);

  const emptyPerms = (reason: string) => ({
    accountRead: { allowed: false, access: 'none' as const, writeVerified: false, message: reason },
    pages: { allowed: false, access: 'none' as const, writeVerified: false, message: reason },
    workers: { allowed: false, access: 'none' as const, writeVerified: false, message: reason },
  });

  if (!ACCOUNT_ID_RE.test(accountId)) {
    return {
      valid: false,
      tokenActive: false,
      accountIdMasked,
      permissions: emptyPerms('Fix Account ID format first.'),
      message: 'Cloudflare Account ID format looks invalid. Expected a 16–64 character hexadecimal ID.',
    };
  }
  if (!token) {
    return {
      valid: false,
      tokenActive: false,
      accountIdMasked,
      permissions: emptyPerms('API token is missing.'),
      message: 'Cloudflare API token is required.',
    };
  }

  // 1. Verify API token status
  let tokenActive = false;
  try {
    await cfRequest<{ status?: string }>('/user/tokens/verify', token, { method: 'GET' });
    tokenActive = true;
  } catch (err) {
    const msg = (err as Error).message;
    return {
      valid: false,
      tokenActive: false,
      accountIdMasked,
      permissions: emptyPerms('Token verification failed.'),
      message: `Token verification failed: ${msg}`,
    };
  }

  // 2. Check account read access (non-destructive)
  let accountName: string | undefined;
  let accountRead: CloudflarePermissionCheck;
  try {
    const accRes = await cfRequest<RawCfAccount>(
      `/accounts/${encodeURIComponent(accountId)}`,
      token,
      { method: 'GET' }
    );
    accountName = accRes.result?.name ? String(accRes.result.name) : undefined;
    accountRead = {
      allowed: true,
      access: 'read',
      writeVerified: false,
      message: accountName ? `Account read verified (${accountName}).` : 'Account read access verified.',
    };
  } catch (err) {
    accountRead = {
      allowed: false,
      access: 'none',
      writeVerified: false,
      message: (err as Error).message || 'Missing Account Settings: Read permission.',
    };
  }

  // 3. Check Cloudflare Pages read access (does NOT perform write/deploy tests)
  let pages: CloudflarePermissionCheck;
  try {
    const pagesRes = await cfRequest<RawCfPagesProject[]>(
      `/accounts/${encodeURIComponent(accountId)}/pages/projects?per_page=1`,
      token,
      { method: 'GET' }
    );
    const count = Array.isArray(pagesRes.result) ? pagesRes.result.length : 0;
    pages = {
      allowed: true,
      access: 'read',
      writeVerified: false,
      message:
        count > 0
          ? 'Pages read access verified (write/deploy untested).'
          : 'Pages read access verified — no projects yet (write/deploy untested).',
    };
  } catch (err) {
    pages = {
      allowed: false,
      access: 'none',
      writeVerified: false,
      message: (err as Error).message || 'Missing Account · Cloudflare Pages permission.',
    };
  }

  // 4. Check Cloudflare Workers read access + subdomain (strictly read-only)
  let workersSubdomain: string | undefined;
  let workers: CloudflarePermissionCheck;
  try {
    const workersRes = await cfRequest<RawCfWorkerScript[]>(
      `/accounts/${encodeURIComponent(accountId)}/workers/scripts`,
      token,
      { method: 'GET' }
    );
    const count = Array.isArray(workersRes.result) ? workersRes.result.length : 0;
    workers = {
      allowed: true,
      access: 'read',
      writeVerified: false,
      message: `Workers read access verified — ${count} script${count === 1 ? '' : 's'} (write/deploy untested).`,
    };
    try {
      const subRes = await cfRequest<RawCfWorkersSubdomain>(
        `/accounts/${encodeURIComponent(accountId)}/workers/subdomain`,
        token,
        { method: 'GET' }
      );
      if (subRes.result?.subdomain) {
        workersSubdomain = `${String(subRes.result.subdomain)}.workers.dev`;
      }
    } catch {
      // Subdomain may not be configured yet or token lacks subdomain read scope
    }
  } catch (err) {
    workers = {
      allowed: false,
      access: 'none',
      writeVerified: false,
      message: (err as Error).message || 'Missing Account · Workers Scripts permission.',
    };
  }

  const deprecatedAccountBlocked = isDeprecatedAccountId(accountId);
  const anyDeploymentAccess = pages.allowed || workers.allowed;
  const lastVerifiedAt = anyDeploymentAccess ? new Date().toISOString() : undefined;

  let message: string;
  if (deprecatedAccountBlocked) {
    message =
      'Warning: This matches the retired Cloudflare account ID. Server-side resource creation is blocked; update CLOUDFLARE_ACCOUNT_ID to the official account.';
  } else if (pages.allowed && workers.allowed) {
    message = 'Verified live Cloudflare token and read access for Pages and Workers (write/deploy permissions not yet tested).';
  } else if (pages.allowed) {
    message = 'Verified Cloudflare token and Pages read access (Workers permission not granted; write/deploy untested).';
  } else if (workers.allowed) {
    message = 'Verified Cloudflare token and Workers read access (Pages permission not granted; write/deploy untested).';
  } else {
    message =
      'Token is active, but could not access Pages or Workers for this Account ID. Check token scopes (Cloudflare Pages / Workers Scripts).';
  }

  return {
    valid: anyDeploymentAccess,
    tokenActive,
    accountIdMasked,
    accountName,
    workersSubdomain,
    deprecatedAccountBlocked,
    lastVerifiedAt,
    permissions: {
      accountRead,
      pages,
      workers,
    },
    message,
  };
}

export async function getCloudflareStatus(
  overrideCreds?: CloudflareCredentials | null,
  vaultConfigured = false
): Promise<CloudflareStatusInfo> {
  const secretAvailability = getCloudflareSecretAvailability();
  const creds = overrideCreds ?? getServerEnvCredentials();

  if (!creds) {
    const missing: string[] = [];
    if (!secretAvailability.apiTokenConfigured) missing.push('CLOUDFLARE_API_TOKEN');
    if (!secretAvailability.accountIdConfigured) missing.push('CLOUDFLARE_ACCOUNT_ID');
    if (!secretAvailability.vaultKeyConfigured) missing.push('CLOUDFLARE_VAULT_KEY');

    return {
      configured: false,
      tokenValid: false,
      source: 'none',
      vaultConfigured,
      secretAvailability,
      message: vaultConfigured
        ? 'Sign in with Google and connect your personal Cloudflare account, or configure shared server secrets.'
        : `Missing backend secret${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. Configure in AI Studio Secrets.`,
    };
  }

  const check = await verifyCloudflareCredentials(creds.token, creds.accountId);
  return {
    configured: true,
    tokenValid: check.valid && !check.deprecatedAccountBlocked,
    accountIdMasked: check.accountIdMasked,
    accountName: check.accountName,
    workersSubdomain: check.workersSubdomain,
    deprecatedAccountBlocked: check.deprecatedAccountBlocked,
    source: creds.source,
    vaultConfigured,
    linkedAt: creds.linkedAt,
    lastVerifiedAt: check.lastVerifiedAt,
    secretAvailability,
    permissions: check.permissions,
    message: check.deprecatedAccountBlocked
      ? check.message
      : check.valid
      ? creds.source === 'user_vault'
        ? `Personal Cloudflare account read access verified${check.accountName ? ` (${check.accountName})` : ''}.`
        : `Shared server Cloudflare read access verified${check.accountName ? ` (${check.accountName})` : ''}.`
      : check.message,
  };
}

export async function listCloudflarePagesProjects(
  overrideCreds?: CloudflareCredentials | null
): Promise<CloudflarePagesProject[]> {
  const creds = overrideCreds ?? getServerEnvCredentials();
  if (!creds) {
    throw new Error('No Cloudflare account is connected yet.');
  }
  if (!ACCOUNT_ID_RE.test(creds.accountId)) {
    throw new Error('Invalid Cloudflare Account ID format.');
  }

  const res = await cfRequest<RawCfPagesProject[]>(
    `/accounts/${encodeURIComponent(creds.accountId)}/pages/projects`,
    creds.token,
    { method: 'GET' }
  );

  const items = Array.isArray(res.result) ? res.result : [];
  return items.map((p) => {
    const sub = String(p.subdomain || `${p.name || 'site'}.pages.dev`);
    return {
      name: String(p.name || ''),
      subdomain: sub,
      url: sub.startsWith('https://') ? sub : `https://${sub}`,
      productionBranch: String(p.production_branch || 'main'),
      createdOn: String(p.created_on || ''),
      latestStatus: String(p.latest_deployment?.latest_stage?.status || 'none'),
    };
  });
}

export async function listCloudflareWorkers(
  overrideCreds?: CloudflareCredentials | null
): Promise<CloudflareWorkerScript[]> {
  const creds = overrideCreds ?? getServerEnvCredentials();
  if (!creds) {
    throw new Error('No Cloudflare account is connected yet.');
  }
  if (!ACCOUNT_ID_RE.test(creds.accountId)) {
    throw new Error('Invalid Cloudflare Account ID format.');
  }

  const res = await cfRequest<RawCfWorkerScript[]>(
    `/accounts/${encodeURIComponent(creds.accountId)}/workers/scripts`,
    creds.token,
    { method: 'GET' }
  );

  const items = Array.isArray(res.result) ? res.result : [];
  return items.map((w) => ({
    id: String(w.id || ''),
    createdOn: String(w.created_on || ''),
    modifiedOn: String(w.modified_on || ''),
    usageModel: String(w.usage_model || 'standard'),
  }));
}

export async function createCloudflarePagesProject(
  rawName: string,
  productionBranch = 'main',
  overrideCreds?: CloudflareCredentials | null
): Promise<CloudflarePagesProject> {
  const creds = overrideCreds ?? getServerEnvCredentials();
  if (!creds) {
    throw new Error('No Cloudflare account is connected yet.');
  }
  if (!ACCOUNT_ID_RE.test(creds.accountId)) {
    throw new Error('Invalid Cloudflare Account ID format.');
  }
  if (creds.source === 'server_env' && isDeprecatedAccountId(creds.accountId)) {
    throw new Error(
      'Server-side resource creation is blocked on the retired Cloudflare account. Update CLOUDFLARE_ACCOUNT_ID to your official account first.'
    );
  }

  const name = validatePagesProjectName(rawName);
  const branch = /^[a-zA-Z0-9._/-]{1,64}$/.test(productionBranch) ? productionBranch : 'main';

  const res = await cfRequest<RawCfPagesProject>(
    `/accounts/${encodeURIComponent(creds.accountId)}/pages/projects`,
    creds.token,
    {
      method: 'POST',
      body: JSON.stringify({
        name,
        production_branch: branch,
      }),
    }
  );

  const p = res.result || {};
  const sub = String(p.subdomain || `${name}.pages.dev`);
  return {
    name: String(p.name || name),
    subdomain: sub,
    url: sub.startsWith('https://') ? sub : `https://${sub}`,
    productionBranch: String(p.production_branch || branch),
    createdOn: String(p.created_on || new Date().toISOString()),
    latestStatus: String(p.latest_deployment?.latest_stage?.status || 'none'),
  };
}

export function generateCloudflareConfigFiles(
  projectId: string,
  rawPagesName: string
): string[] {
  const pagesName = validatePagesProjectName(rawPagesName);
  const today = new Date().toISOString().slice(0, 10);

  const wranglerToml = `name = "${pagesName}"
compatibility_date = "${today}"
pages_build_output_dir = "."
`;

  const headersFile = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
`;

  const redirectsFile = `# Single-page app fallback
/* /index.html 200
`;

  writeProjectFile(projectId, 'wrangler.toml', wranglerToml, {
    actor: 'user',
    reason: 'Generated Cloudflare Pages config',
    backup: true,
  });
  writeProjectFile(projectId, '_headers', headersFile, {
    actor: 'user',
    reason: 'Generated Cloudflare security headers',
    backup: true,
  });
  writeProjectFile(projectId, '_redirects', redirectsFile, {
    actor: 'user',
    reason: 'Generated Cloudflare SPA redirects',
    backup: true,
  });

  return ['wrangler.toml', '_headers', '_redirects'];
}
