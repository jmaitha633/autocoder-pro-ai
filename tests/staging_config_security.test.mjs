import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jkcode-staging-cfg-'));
const tmpData = path.join(tmpRoot, 'data');
const tmpWorkspaces = path.join(tmpRoot, 'workspaces');
const tmpWorkData = path.join(tmpRoot, 'work-data');
fs.mkdirSync(tmpData, { recursive: true });
fs.mkdirSync(tmpWorkspaces, { recursive: true });
fs.mkdirSync(tmpWorkData, { recursive: true });

process.env.JKCODE_DATA_DIR = tmpData;
process.env.JKCODE_WORKSPACES_DIR = tmpWorkspaces;

// Seed legacy unassigned project (no ownerUid)
const legacyDir = path.join(tmpWorkspaces, 'legacy-check');
fs.mkdirSync(legacyDir, { recursive: true });
fs.writeFileSync(path.join(legacyDir, 'index.html'), '<!doctype html><html><body>Legacy</body></html>', 'utf8');
fs.writeFileSync(
  path.join(tmpData, 'projects.json'),
  JSON.stringify(
    [
      {
        id: 'legacy-check',
        name: 'Legacy Check',
        description: 'Unassigned legacy project',
        stack: 'HTML / CSS / JS',
        defaultLanguage: 'html',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        previewable: true,
        entryFile: 'index.html',
        fileCount: 1,
      },
    ],
    null,
    2
  ),
  'utf8'
);

const {
  isAdminUser,
  parseAdminEmails,
  parseAllowedOrigins,
  parseTrustProxy,
  validateSecurityConfig,
} = await import('../server/security.ts');
const { createHardenedApp } = await import('../server/createApp.ts');

const USERS = {
  'owner-verified': { uid: 'uid-owner', email: 'jmaitha633@gmail.com', emailVerified: true },
  'admin-verified': { uid: 'uid-admin', email: 'ops@example.com', emailVerified: true },
  'admin-unverified': { uid: 'uid-unver', email: 'ops@example.com', emailVerified: false },
  'admin-nouid': { uid: '', email: 'ops@example.com', emailVerified: true },
};

const verifyUser = async (req) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return USERS[auth.slice(7).trim()] || null;
};

async function start(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function sendRaw(baseUrl, urlPath, headers = {}) {
  const u = new URL(urlPath, baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: 'GET',
        headers,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const origAdmin = process.env.ADMIN_EMAILS;
const origAllowed = process.env.ALLOWED_ORIGINS;
const origTrust = process.env.TRUST_PROXY;
const origKService = process.env.K_SERVICE;
const origNodeEnv = process.env.NODE_ENV;
const origAppUrl = process.env.APP_URL;

function restoreEnv() {
  for (const [k, v] of [
    ['ADMIN_EMAILS', origAdmin],
    ['ALLOWED_ORIGINS', origAllowed],
    ['TRUST_PROXY', origTrust],
    ['K_SERVICE', origKService],
    ['NODE_ENV', origNodeEnv],
    ['APP_URL', origAppUrl],
  ]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

try {
  await test('Missing or empty ADMIN_EMAILS disables all admin access (no hardcoded fallback)', () => {
    const unset = parseAdminEmails(undefined);
    assert.equal(unset.emails.size, 0);
    assert.ok(unset.warnings.some((w) => w.includes('disabled')));
    assert.equal(isAdminUser(USERS['owner-verified'], unset.emails), false);

    const empty = parseAdminEmails('   ');
    assert.equal(empty.emails.size, 0);
    assert.ok(empty.warnings.some((w) => w.includes('disabled')));
  });

  await test('ADMIN_EMAILS warns on malformed entries and enforces verified UID + email', () => {
    const parsed = parseAdminEmails('not-an-email, @bad, Ops@Example.com , also-bad@domain');
    assert.equal(parsed.emails.size, 1);
    assert.equal(parsed.emails.has('ops@example.com'), true);
    assert.equal(parsed.warnings.length, 3);

    assert.equal(isAdminUser(USERS['admin-verified'], parsed.emails), true);
    assert.equal(isAdminUser(USERS['admin-unverified'], parsed.emails), false);
    assert.equal(isAdminUser(USERS['admin-nouid'], parsed.emails), false);
    assert.equal(isAdminUser(USERS['owner-verified'], parsed.emails), false);
  });

  await test('TRUST_PROXY validates Cloud Run defaults, subnets, CIDRs, and rejects unsafe/malformed values', () => {
    assert.equal(parseTrustProxy(undefined, false).value, false);
    assert.equal(parseTrustProxy(undefined, true).value, 1);
    assert.equal(parseTrustProxy('false', true).value, false);
    assert.equal(parseTrustProxy('0', true).value, false);
    assert.equal(parseTrustProxy('2', false).value, 2);
    assert.equal(parseTrustProxy('loopback', false).value, 'loopback');
    assert.equal(parseTrustProxy('10.0.0.0/8, 127.0.0.1', false).value, '10.0.0.0/8, 127.0.0.1');
    assert.equal(parseTrustProxy('::1', false).value, '::1');
    assert.equal(parseTrustProxy('loopback', false).warnings.length, 0);

    const boolTrue = parseTrustProxy('true', false);
    assert.equal(boolTrue.value, 1);
    assert.equal(boolTrue.warnings.length, 1);

    const tooMany = parseTrustProxy('999', true);
    assert.equal(tooMany.value, 1);
    assert.ok(tooMany.warnings[0].includes('exceeds safe hop limit'));

    const invalid = parseTrustProxy('yes-please', false);
    assert.equal(invalid.value, false);
    assert.ok(invalid.warnings[0].includes('Invalid TRUST_PROXY'));

    const badCidr = parseTrustProxy('10.0.0.0/99', true);
    assert.equal(badCidr.value, 1);
    assert.ok(badCidr.warnings[0].includes('Invalid TRUST_PROXY'));

    // Cloud Run K_SERVICE auto-detection defaults TRUST_PROXY to 1 even if NODE_ENV !== production
    delete process.env.TRUST_PROXY;
    process.env.NODE_ENV = 'staging';
    process.env.K_SERVICE = 'jkcode-ai';
    assert.equal(parseTrustProxy().value, 1);
    restoreEnv();
  });

  await test('ALLOWED_ORIGINS rejects wildcards, credentials, non-http(s), malformed URLs and warns on paths', () => {
    const parsed = parseAllowedOrigins([], {
      rawAllowedOrigins:
        '*, https://*.example.com, ftp://bad.example.com, https://user:pass@bad.example.com, not-a-url, https://app.example.com/sub?x=1, https://clean.example.com',
      rawAppUrl: 'bad-app-url',
      includeDevLocalhost: false,
    });
    assert.equal(parsed.origins.size, 2);
    assert.equal(parsed.origins.has('https://app.example.com'), true);
    assert.equal(parsed.origins.has('https://clean.example.com'), true);
    assert.ok(parsed.warnings.some((w) => w.includes('Wildcard')));
    assert.ok(parsed.warnings.some((w) => w.includes('unsupported protocol')));
    assert.ok(parsed.warnings.some((w) => w.includes('credentials')));
    assert.ok(parsed.warnings.some((w) => w.includes('malformed URL')));
    assert.ok(parsed.warnings.some((w) => w.includes('normalized')));
    assert.ok(parsed.warnings.some((w) => w.includes('APP_URL')));
  });

  await test('Untrusted direct requests cannot spoof X-Forwarded-Host or X-Forwarded-Proto', async () => {
    delete process.env.ADMIN_EMAILS;
    delete process.env.ALLOWED_ORIGINS;
    const warnings = [];
    const app = createHardenedApp({
      verifyUser,
      workBaseDataDir: tmpWorkData,
      trustProxyRaw: 'false',
      securityWarn: (msg) => warnings.push(msg),
    });
    const { server, baseUrl } = await start(app);
    try {
      const spoof = await sendRaw(baseUrl, '/api/config', {
        Origin: 'https://spoof.example.org',
        'X-Forwarded-Host': 'spoof.example.org',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(spoof.status, 403);
      assert.equal(spoof.headers['access-control-allow-origin'], undefined);

      // Even the former hardcoded owner email must be denied admin access when ADMIN_EMAILS is unset
      const ownerLegacy = await sendRaw(baseUrl, '/api/projects/legacy-check/tree', {
        Authorization: 'Bearer owner-verified',
      });
      assert.equal(ownerLegacy.status, 403);

      const ownerHealth = await sendRaw(baseUrl, '/api/health', {
        Authorization: 'Bearer owner-verified',
      });
      assert.equal(ownerHealth.status, 200);
      const healthJson = JSON.parse(ownerHealth.body);
      assert.equal(healthJson.cloudflareSecrets, undefined);
      assert.equal(healthJson.firebaseProjectId, undefined);

      assert.ok(warnings.some((w) => w.includes('ADMIN_EMAILS')));
    } finally {
      server.close();
      restoreEnv();
    }
  });

  await test('Cloud Run 1-hop trust proxy enforces Host-only validation, ignores X-Forwarded-Host, and checks HTTPS protocol match', async () => {
    process.env.ADMIN_EMAILS = 'ops@example.com';
    delete process.env.ALLOWED_ORIGINS;
    const app = createHardenedApp({
      verifyUser,
      workBaseDataDir: tmpWorkData,
      trustProxyRaw: '1',
      securityWarn: () => undefined,
    });
    const { server, baseUrl } = await start(app);
    try {
      const directHost = new URL(baseUrl).host;

      // 1. Legitimate direct same-origin request
      const sameOrigin = await sendRaw(baseUrl, '/api/config', {
        Host: directHost,
        Origin: `http://${directHost}`,
      });
      assert.equal(sameOrigin.status, 200);
      assert.equal(sameOrigin.headers['access-control-allow-origin'], `http://${directHost}`);
      assert.equal(sameOrigin.headers['access-control-allow-credentials'], 'true');

      // 2. Legitimate HTTPS request through configured 1-hop proxy (matching Host + X-Forwarded-Proto)
      const validProxied = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'https://staging.example.com',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(validProxied.status, 200);
      assert.equal(validProxied.headers['access-control-allow-origin'], 'https://staging.example.com');
      assert.equal(validProxied.headers['access-control-allow-credentials'], 'true');

      // 3. Forged single-value X-Forwarded-Host MUST be rejected even when trust proxy = 1
      const forgedSingleXfh = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'https://spoof.example.org',
        'X-Forwarded-Host': 'spoof.example.org',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(forgedSingleXfh.status, 403);
      assert.equal(forgedSingleXfh.headers['access-control-allow-origin'], undefined);

      // 4. Forged X-Forwarded-Host must NOT break a legitimate Origin matching Host
      const legitHostWithNoiseXfh = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'https://staging.example.com',
        'X-Forwarded-Host': 'noise.example.org',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(legitHostWithNoiseXfh.status, 200);
      assert.equal(legitHostWithNoiseXfh.headers['access-control-allow-origin'], 'https://staging.example.com');

      // 5. Comma-injected X-Forwarded-Host MUST be rejected
      const commaInjected = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'https://evil.example.org',
        'X-Forwarded-Host': 'evil.example.org, staging.example.com',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(commaInjected.status, 403);
      assert.equal(commaInjected.headers['access-control-allow-origin'], undefined);

      // 6. HTTP origin against HTTPS proxied request MUST be rejected
      const httpToHttpsMismatch = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'http://staging.example.com',
        'X-Forwarded-Proto': 'https',
      });
      assert.equal(httpToHttpsMismatch.status, 403);

      // 7. HTTPS origin against HTTP proxied request MUST be rejected
      const httpsToHttpMismatch = await sendRaw(baseUrl, '/api/config', {
        Host: 'staging.example.com',
        Origin: 'https://staging.example.com',
        'X-Forwarded-Proto': 'http',
      });
      assert.equal(httpsToHttpMismatch.status, 403);

      // Explicit ADMIN_EMAILS grants access only to verified matching Firebase user
      const adminLegacy = await sendRaw(baseUrl, '/api/projects/legacy-check/tree', {
        Authorization: 'Bearer admin-verified',
      });
      assert.equal(adminLegacy.status, 200);

      const unverifiedLegacy = await sendRaw(baseUrl, '/api/projects/legacy-check/tree', {
        Authorization: 'Bearer admin-unverified',
      });
      assert.equal(unverifiedLegacy.status, 403);
    } finally {
      server.close();
      restoreEnv();
    }
  });

  await test('Startup validation warnings never leak secrets', () => {
    process.env.CLOUDFLARE_API_TOKEN = 'super-secret-cf-token-value';
    process.env.CLOUDFLARE_VAULT_KEY = 'super-secret-vault-key-value';
    process.env.GEMINI_API_KEY = 'super-secret-gemini-key-value';
    process.env.ADMIN_EMAILS = '';
    process.env.TRUST_PROXY = 'invalid-proxy';
    process.env.ALLOWED_ORIGINS = '*';

    const msgs = [];
    validateSecurityConfig({ warn: (m) => msgs.push(m) });
    const joined = msgs.join('\n');
    assert.ok(msgs.length >= 3);
    assert.equal(joined.includes('super-secret-cf-token-value'), false);
    assert.equal(joined.includes('super-secret-vault-key-value'), false);
    assert.equal(joined.includes('super-secret-gemini-key-value'), false);
    restoreEnv();
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_VAULT_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  await test('Preserved data/work_income.json and Stage 1 export ZIP checksums match', () => {
    const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    assert.equal(
      sha(path.join(process.cwd(), 'data', 'work_income.json')),
      'fb25ab7a885a3c8b8519ded210846ccd842bf5165b57375f49c11a07fb17adb7'
    );
    assert.equal(
      sha(path.join(process.cwd(), 'jk-autocoder-pro-ai-stage1-source-export-20261230.zip')),
      '080a806e11f186056a9973b65320f14a0c5f4ac49a913b217d1e8df0c3ff6c06'
    );
  });

  console.log(`\nALL ${passed} STAGING CONFIG & PROXY TRUST SECURITY TESTS PASSED.`);
} finally {
  restoreEnv();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
