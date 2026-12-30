import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_FILE = path.join(DATA_DIR, 'cf_vault.json');
const VAULT_SALT = 'jkcode-ai-cloudflare-vault-v1';
const ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i;
const UID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

interface VaultRecord {
  uid: string;
  accountIdMasked: string;
  encrypted: string; // base64url(iv).base64url(authTag).base64url(ciphertext)
  updatedAt: string;
}

type VaultMap = Record<string, VaultRecord>;

export function isVaultKeyConfigured(): boolean {
  const raw = (process.env.CLOUDFLARE_VAULT_KEY || '').trim();
  return raw.length >= 16;
}

function getDerivedKey(): Buffer {
  const raw = (process.env.CLOUDFLARE_VAULT_KEY || '').trim();
  if (raw.length < 16) {
    throw new Error(
      'CLOUDFLARE_VAULT_KEY is not configured on the server (minimum 16 characters). Add it in AI Studio Secrets before saving personal Cloudflare credentials.'
    );
  }
  return crypto.scryptSync(raw, VAULT_SALT, 32);
}

function maskAccountId(accountId: string): string {
  const trimmed = accountId.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

function assertUid(uid: string): string {
  if (!UID_RE.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  return uid;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readVault(): VaultMap {
  ensureDataDir();
  if (!fs.existsSync(VAULT_FILE)) return {};
  try {
    const raw = fs.readFileSync(VAULT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as VaultMap;
  } catch {
    return {};
  }
}

function writeVault(vault: VaultMap): void {
  ensureDataDir();
  const tmpPath = `${VAULT_FILE}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(vault, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, VAULT_FILE);
}

function encryptSecretPayload(accountId: string, apiToken: string): string {
  const key = getDerivedKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify({ accountId, apiToken });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

function decryptSecretPayload(encoded: string): { accountId: string; apiToken: string } {
  const key = getDerivedKey();
  const parts = encoded.split('.');
  if (parts.length !== 3) {
    throw new Error('Stored credential envelope is invalid.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(dataB64, 'base64url');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(plaintext) as { accountId?: string; apiToken?: string };
  if (!parsed.accountId || !parsed.apiToken) {
    throw new Error('Stored credential payload is incomplete.');
  }
  return { accountId: parsed.accountId, apiToken: parsed.apiToken };
}

export function getUserCloudflareMeta(uid: string): {
  linked: boolean;
  accountIdMasked?: string;
  updatedAt?: string;
} {
  const safeUid = assertUid(uid);
  const vault = readVault();
  const rec = vault[safeUid];
  if (!rec || rec.uid !== safeUid) {
    return { linked: false };
  }
  return {
    linked: true,
    accountIdMasked: rec.accountIdMasked,
    updatedAt: rec.updatedAt,
  };
}

export function saveUserCloudflareCredentials(
  uid: string,
  rawAccountId: string,
  rawApiToken: string
): { accountIdMasked: string; updatedAt: string } {
  const safeUid = assertUid(uid);
  const accountId = String(rawAccountId || '').trim();
  const apiToken = String(rawApiToken || '').trim();

  if (!ACCOUNT_ID_RE.test(accountId)) {
    throw new Error('Invalid Cloudflare Account ID format. Expected a 16–64 character hexadecimal ID.');
  }
  if (apiToken.length < 20 || apiToken.length > 256 || /\s/.test(apiToken)) {
    throw new Error('Invalid Cloudflare API token format.');
  }

  const encrypted = encryptSecretPayload(accountId, apiToken);
  const updatedAt = new Date().toISOString();
  const accountIdMasked = maskAccountId(accountId);

  const vault = readVault();
  vault[safeUid] = {
    uid: safeUid,
    accountIdMasked,
    encrypted,
    updatedAt,
  };
  writeVault(vault);

  return { accountIdMasked, updatedAt };
}

/**
 * Strictly server-side only. Never serialize or return apiToken to any HTTP response.
 */
export function getUserCloudflareCredentials(
  uid: string
): { accountId: string; apiToken: string; accountIdMasked: string; updatedAt: string } | null {
  const safeUid = assertUid(uid);
  const vault = readVault();
  const rec = vault[safeUid];
  if (!rec || rec.uid !== safeUid) return null;
  const decrypted = decryptSecretPayload(rec.encrypted);
  return {
    accountId: decrypted.accountId,
    apiToken: decrypted.apiToken,
    accountIdMasked: rec.accountIdMasked,
    updatedAt: rec.updatedAt,
  };
}

export function deleteUserCloudflareCredentials(uid: string): boolean {
  const safeUid = assertUid(uid);
  const vault = readVault();
  if (!(safeUid in vault)) return false;
  delete vault[safeUid];
  writeVault(vault);
  return true;
}
