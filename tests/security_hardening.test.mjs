import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const WORKSPACE_ROOT = process.cwd();
const LEGACY_WORK_JSON_SHA = 'fb25ab7a885a3c8b8519ded210846ccd842bf5165b57375f49c11a07fb17adb7';
const STAGE1_ZIP_SHA = '080a806e11f186056a9973b65320f14a0c5f4ac49a913b217d1e8df0c3ff6c06';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// Create isolated temp directories BEFORE importing workspace/app modules
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jkcode-sec-test-'));
const tmpData = path.join(tmpRoot, 'data');
const tmpWorkspaces = path.join(tmpRoot, 'workspaces');
const tmpWorkData = path.join(tmpRoot, 'work-data');
fs.mkdirSync(tmpData, { recursive: true });
fs.mkdirSync(tmpWorkspaces, { recursive: true });
fs.mkdirSync(tmpWorkData, { recursive: true });

process.env.JKCODE_DATA_DIR = tmpData;
process.env.JKCODE_WORKSPACES_DIR = tmpWorkspaces;

// Seed a legacy unassigned project (no ownerUid) to verify admin-only gating
const legacyDir = path.join(tmpWorkspaces, 'legacy-shared-proj');
fs.mkdirSync(legacyDir, { recursive: true });
fs.writeFileSync(
  path.join(legacyDir, 'index.html'),
  '<!doctype html><html><body><h1>Legacy</h1></body></html>',
  'utf8'
);
fs.writeFileSync(
  path.join(tmpData, 'projects.json'),
  JSON.stringify(
    [
      {
        id: 'legacy-shared-proj',
        name: 'Legacy Shared Project',
        description: 'Pre-hardening unassigned project',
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

// Dynamic import AFTER setting env overrides
const { createHardenedApp } = await import('../server/createApp.ts');
const { createPreviewToken, ROUTE_SECURITY_MANIFEST } = await import('../server/security.ts');
const { resolveSafeProjectPath } = await import('../server/workspace.ts');

const USERS = {
  'token-alice': { uid: 'uid-alice', email: 'alice@example.com', emailVerified: true },
  'token-bob': { uid: 'uid-bob', email: 'bob@example.com', emailVerified: true },
  'token-unverified-admin': { uid: 'uid-spoof', email: 'admin@example.com', emailVerified: false },
  'token-admin': { uid: 'uid-admin', email: 'admin@example.com', emailVerified: true },
};

const verifyUser = async (req) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  return USERS[tok] || null;
};

let cfCreateCalls = 0;
let bridgeCalls = 0;
let releaseFirstSse = null;

function buildApp(overrides = {}) {
  return createHardenedApp({
    verifyUser,
    adminEmails: new Set(['admin@example.com']),
    allowedOrigins: ['https://allowed.example.test'],
    workBaseDataDir: tmpWorkData,
    createPagesProjectFn: async (name, branch) => {
      cfCreateCalls += 1;
      return { name, production_branch: branch, subdomain: `${name}.pages.dev` };
    },
    runSublimeBridgeFn: async (input) => {
      bridgeCalls += 1;
      return { action: input.action, output: 'ok', explanation: 'mocked' };
    },
    runChatStreamFn: async function* () {
      yield { text: 'hello ', modelUsed: 'mock-model' };
      if (releaseFirstSse) {
        await new Promise((resolve) => {
          releaseFirstSse(resolve);
        });
      }
      yield { text: 'world', modelUsed: 'mock-model' };
    },
    ...overrides,
  });
}

async function startServer(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function reqJson(baseUrl, method, urlPath, { token, body, headers = {}, rawBody } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (!h['Content-Type']) h['Content-Type'] = 'application/json';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    h['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: h, body: payload });
  let json = null;
  let text = '';
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    json = await res.json();
  } else {
    text = await res.text();
  }
  return { status: res.status, headers: res.headers, json, text };
}

const results = [];
async function test(name, fn) {
  await fn();
  results.push(name);
  console.log(`PASS: ${name}`);
}

const mainApp = buildApp({ sseOptions: { maxPerUser: 1, maxTotal: 10, timeoutMs: 15_000 } });
const { server: mainServer, baseUrl } = await startServer(mainApp);

const rlApp = buildApp({
  rateLimitOverrides: { windowMs: 60_000, aiEndpointsMax: 2, authSensitiveMax: 2, mutationsMax: 50, generalApiMax: 200 },
});
const { server: rlServer, baseUrl: rlBaseUrl } = await startServer(rlApp);

try {
  await test('Route security manifest classifies every core endpoint group', () => {
    const byKey = new Map(ROUTE_SECURITY_MANIFEST.map((e) => [`${e.method} ${e.path}`, e.access]));
    assert.equal(byKey.get('GET /api/config'), 'public');
    assert.equal(byKey.get('GET /api/health'), 'public');
    assert.equal(byKey.get('GET /api/projects'), 'authenticated');
    assert.equal(byKey.get('POST /api/bridge/sublime'), 'authenticated');
    assert.equal(byKey.get('GET /api/companion/files'), 'authenticated');
    assert.equal(byKey.get('POST /api/cloudflare/pages'), 'admin');
    assert.equal(byKey.get('GET /api/work/state'), 'authenticated');
  });

  await test('Public /api/config returns 200 without secrets and /api/health is tiered', async () => {
    const cfg = await reqJson(baseUrl, 'GET', '/api/config');
    assert.equal(cfg.status, 200);
    assert.ok(cfg.json && typeof cfg.json === 'object');
    assert.equal('cloudflareSecrets' in cfg.json, false);

    const anonHealth = await reqJson(baseUrl, 'GET', '/api/health');
    assert.equal(anonHealth.status, 200);
    assert.equal(anonHealth.json.status, 'ok');
    assert.equal(anonHealth.json.firebaseProjectId, undefined);
    assert.equal(anonHealth.json.cloudflareSecrets, undefined);
    assert.equal(anonHealth.json.projectCount, undefined);

    const userHealth = await reqJson(baseUrl, 'GET', '/api/health', { token: 'token-alice' });
    assert.equal(userHealth.status, 200);
    assert.equal(typeof userHealth.json.aiConfigured, 'boolean');
    assert.equal(userHealth.json.firebaseProjectId, undefined);
    assert.equal(userHealth.json.cloudflareSecrets, undefined);
    assert.equal(userHealth.json.projectCount, undefined);

    const adminHealth = await reqJson(baseUrl, 'GET', '/api/health', { token: 'token-admin' });
    assert.equal(adminHealth.status, 200);
    assert.ok(adminHealth.json.cloudflareSecrets);
    assert.equal(typeof adminHealth.json.projectCount, 'number');
  });

  await test('Security headers are set via Helmet and X-Powered-By is removed', async () => {
    const res = await reqJson(baseUrl, 'GET', '/api/health');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.ok((res.headers.get('content-security-policy') || '').includes("default-src 'self'"));
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  await test('CORS enforces explicit allowlist and rejects disallowed cross-origin /api calls', async () => {
    const blocked = await reqJson(baseUrl, 'GET', '/api/config', {
      headers: { Origin: 'https://evil.example.org' },
    });
    assert.equal(blocked.status, 403);
    assert.notEqual(blocked.headers.get('access-control-allow-origin'), '*');

    const allowed = await reqJson(baseUrl, 'GET', '/api/config', {
      headers: { Origin: 'https://allowed.example.test' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://allowed.example.test');
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  });

  await test('Unauthenticated requests receive 401 on all protected route families', async () => {
    const probes = [
      ['GET', '/api/projects'],
      ['POST', '/api/projects'],
      ['GET', '/api/projects/legacy-shared-proj/tree'],
      ['GET', '/api/projects/legacy-shared-proj/file?path=index.html'],
      ['PUT', '/api/projects/legacy-shared-proj/file'],
      ['DELETE', '/api/projects/legacy-shared-proj/entry?path=index.html'],
      ['GET', '/api/projects/legacy-shared-proj/export'],
      ['GET', '/api/projects/legacy-shared-proj/file/download?path=index.html'],
      ['GET', '/api/projects/legacy-shared-proj/git'],
      ['POST', '/api/projects/legacy-shared-proj/check'],
      ['POST', '/api/projects/legacy-shared-proj/agent/run'],
      ['POST', '/api/projects/legacy-shared-proj/agent/repair'],
      ['POST', '/api/projects/legacy-shared-proj/chat/stream'],
      ['GET', '/api/projects/legacy-shared-proj/learn/state'],
      ['POST', '/api/projects/legacy-shared-proj/learn/stream-file'],
      ['POST', '/api/projects/legacy-shared-proj/preview-token'],
      ['GET', '/api/preview/legacy-shared-proj'],
      ['GET', '/api/companion/files'],
      ['GET', '/api/companion/export'],
      ['POST', '/api/bridge/sublime'],
      ['GET', '/api/cloudflare/status'],
      ['GET', '/api/cloudflare/pages'],
      ['GET', '/api/cloudflare/workers'],
      ['POST', '/api/cloudflare/pages'],
      ['PUT', '/api/cloudflare/account'],
      ['POST', '/api/cloudflare/account/verify'],
      ['DELETE', '/api/cloudflare/account'],
      ['GET', '/api/work/state'],
      ['PUT', '/api/work/state'],
      ['POST', '/api/work/coach'],
      ['GET', '/api/work/workbooks'],
      ['POST', '/api/work/workbooks'],
      ['GET', '/api/work/workbooks/wb-1'],
      ['PUT', '/api/work/workbooks/wb-1'],
      ['DELETE', '/api/work/workbooks/wb-1'],
    ];
    for (const [method, p] of probes) {
      const r = await reqJson(baseUrl, method, p, {
        body: method === 'POST' || method === 'PUT' ? {} : undefined,
      });
      assert.equal(r.status, 401, `Expected 401 for unauthenticated ${method} ${p}, got ${r.status}`);
    }
  });

  // Create Alice's project
  let aliceProjectId = '';
  await test('User A creates project and User B is completely isolated (403 on all project routes)', async () => {
    const createRes = await reqJson(baseUrl, 'POST', '/api/projects', {
      token: 'token-alice',
      body: { name: 'Alice Secret App', template: 'web' },
    });
    assert.equal(createRes.status, 201);
    aliceProjectId = createRes.json.project.id;
    assert.equal(createRes.json.project.ownerUid, 'uid-alice');

    const writeRes = await reqJson(baseUrl, 'PUT', `/api/projects/${aliceProjectId}/file`, {
      token: 'token-alice',
      body: { path: 'secret.txt', content: 'alice-only-payload' },
    });
    assert.equal(writeRes.status, 200);

    const bobList = await reqJson(baseUrl, 'GET', '/api/projects', { token: 'token-bob' });
    assert.equal(bobList.status, 200);
    assert.equal(
      bobList.json.projects.some((p) => p.id === aliceProjectId),
      false,
      'User B must not see User A project in list'
    );

    const bobProbes = [
      ['GET', `/api/projects/${aliceProjectId}/tree`],
      ['GET', `/api/projects/${aliceProjectId}/file?path=secret.txt`],
      ['PUT', `/api/projects/${aliceProjectId}/file`, { path: 'secret.txt', content: 'hacked' }],
      ['DELETE', `/api/projects/${aliceProjectId}/entry?path=secret.txt`],
      ['GET', `/api/projects/${aliceProjectId}/export`],
      ['POST', `/api/projects/${aliceProjectId}/preview-token`, {}],
      ['GET', `/api/preview/${aliceProjectId}`],
      ['POST', `/api/projects/${aliceProjectId}/check`, { check: 'syntax' }],
      ['POST', `/api/projects/${aliceProjectId}/agent/run`, { prompt: 'hi' }],
      ['POST', `/api/projects/${aliceProjectId}/chat/stream`, { prompt: 'hi' }],
      ['GET', `/api/projects/${aliceProjectId}/learn/state`],
      ['DELETE', `/api/projects/${aliceProjectId}`],
    ];
    for (const [m, p, b] of bobProbes) {
      const r = await reqJson(baseUrl, m, p, { token: 'token-bob', body: b });
      assert.equal(r.status, 403, `Expected 403 for User B on ${m} ${p}, got ${r.status}`);
    }

    // Confirm Alice's file remained intact
    const readBack = await reqJson(baseUrl, 'GET', `/api/projects/${aliceProjectId}/file?path=secret.txt`, {
      token: 'token-alice',
    });
    assert.equal(readBack.status, 200);
    assert.equal(readBack.json.content, 'alice-only-payload');
  });

  await test('Legacy unassigned projects require verified admin email', async () => {
    const bobList = await reqJson(baseUrl, 'GET', '/api/projects', { token: 'token-bob' });
    assert.equal(bobList.json.projects.some((p) => p.id === 'legacy-shared-proj'), false);

    const bobTree = await reqJson(baseUrl, 'GET', '/api/projects/legacy-shared-proj/tree', {
      token: 'token-bob',
    });
    assert.equal(bobTree.status, 403);

    const unverifiedAdmin = await reqJson(baseUrl, 'GET', '/api/projects/legacy-shared-proj/tree', {
      token: 'token-unverified-admin',
    });
    assert.equal(unverifiedAdmin.status, 403);

    const verifiedAdmin = await reqJson(baseUrl, 'GET', '/api/projects/legacy-shared-proj/tree', {
      token: 'token-admin',
    });
    assert.equal(verifiedAdmin.status, 200);
  });

  await test('POST /api/cloudflare/pages blocks non-admin without personal vault and allows verified admin', async () => {
    const anon = await reqJson(baseUrl, 'POST', '/api/cloudflare/pages', { body: { name: 'demo-site' } });
    assert.equal(anon.status, 401);

    const bob = await reqJson(baseUrl, 'POST', '/api/cloudflare/pages', {
      token: 'token-bob',
      body: { name: 'demo-site' },
    });
    assert.equal(bob.status, 403);
    assert.equal(cfCreateCalls, 0);

    const admin = await reqJson(baseUrl, 'POST', '/api/cloudflare/pages', {
      token: 'token-admin',
      body: { name: 'demo-site', productionBranch: 'main' },
    });
    assert.equal(admin.status, 201);
    assert.equal(cfCreateCalls, 1);
    assert.equal(admin.json.project.name, 'demo-site');
  });

  await test('Companion files and Sublime bridge require auth and succeed when authenticated', async () => {
    const filesRes = await reqJson(baseUrl, 'GET', '/api/companion/files', { token: 'token-alice' });
    assert.equal(filesRes.status, 200);
    assert.ok(Array.isArray(filesRes.json.files));

    const bridgeRes = await reqJson(baseUrl, 'POST', '/api/bridge/sublime', {
      token: 'token-alice',
      body: { action: 'explain', code: 'const x = 1;' },
    });
    assert.equal(bridgeRes.status, 200);
    assert.equal(bridgeCalls, 1);
  });

  await test('Signed preview tokens are project-bound, tamper-evident, and expiry-checked', async () => {
    const tokRes = await reqJson(baseUrl, 'POST', `/api/projects/${aliceProjectId}/preview-token`, {
      token: 'token-alice',
    });
    assert.equal(tokRes.status, 200);
    const validTok = tokRes.json.token;

    // Works on matching project
    const okPreview = await reqJson(
      baseUrl,
      'GET',
      `/api/preview/${aliceProjectId}?token=${encodeURIComponent(validTok)}`
    );
    assert.equal(okPreview.status, 200);

    // Rejected on different project
    const mismatchPreview = await reqJson(
      baseUrl,
      'GET',
      `/api/preview/legacy-shared-proj?token=${encodeURIComponent(validTok)}`
    );
    assert.equal(mismatchPreview.status, 403);

    // Tampered token rejected
    const tampered = `${validTok.slice(0, -1)}${validTok.endsWith('a') ? 'b' : 'a'}`;
    const tamperedPreview = await reqJson(
      baseUrl,
      'GET',
      `/api/preview/${aliceProjectId}?token=${encodeURIComponent(tampered)}`
    );
    assert.equal(tamperedPreview.status, 401);

    // Expired token rejected
    const keyPayload = Buffer.from(
      JSON.stringify({ pid: aliceProjectId, uid: 'uid-alice', exp: Math.floor(Date.now() / 1000) - 60 }),
      'utf8'
    ).toString('base64url');
    const fakeExpired = `${keyPayload}.${validTok.split('.')[1]}`;
    const expiredPreview = await reqJson(
      baseUrl,
      'GET',
      `/api/preview/${aliceProjectId}?token=${encodeURIComponent(fakeExpired)}`
    );
    assert.equal(expiredPreview.status, 401);

    // Sanity check helper creates verifiable token
    const helperTok = createPreviewToken(aliceProjectId, 'uid-alice', 60);
    assert.ok(helperTok.token.includes('.'));
  });

  await test('Path traversal, null bytes, .git access, symlink escape, and malformed JSON are blocked', async () => {
    for (const badPath of ['../outside.txt', '../../etc/passwd', '.git/config', 'foo\u0000bar.txt']) {
      const r = await reqJson(
        baseUrl,
        'GET',
        `/api/projects/${aliceProjectId}/file?path=${encodeURIComponent(badPath)}`,
        { token: 'token-alice' }
      );
      assert.equal(r.status, 400, `Expected 400 for bad path ${JSON.stringify(badPath)}, got ${r.status}`);
    }

    // Symlink pointing outside project directory must be blocked by resolveSafeProjectPath
    const outsideFile = path.join(tmpRoot, 'outside-secret.txt');
    fs.writeFileSync(outsideFile, 'top-secret', 'utf8');
    const symlinkPath = path.join(tmpWorkspaces, aliceProjectId, 'escape-link.txt');
    fs.symlinkSync(outsideFile, symlinkPath);
    assert.throws(() => resolveSafeProjectPath(aliceProjectId, 'escape-link.txt'));
    const symHttp = await reqJson(
      baseUrl,
      'GET',
      `/api/projects/${aliceProjectId}/file?path=escape-link.txt`,
      { token: 'token-alice' }
    );
    assert.equal(symHttp.status, 400);

    // Malformed JSON returns 400 without stack trace
    const badJson = await reqJson(baseUrl, 'POST', '/api/projects', {
      token: 'token-alice',
      rawBody: '{not valid json',
    });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.error, 'Malformed JSON request body.');
  });

  await test('Rate limiting returns 429 JSON when AI or auth-sensitive limits are exceeded', async () => {
    const r1 = await reqJson(rlBaseUrl, 'POST', '/api/bridge/sublime', {
      token: 'token-alice',
      body: { action: 'explain', code: '1' },
    });
    const r2 = await reqJson(rlBaseUrl, 'POST', '/api/bridge/sublime', {
      token: 'token-alice',
      body: { action: 'explain', code: '2' },
    });
    const r3 = await reqJson(rlBaseUrl, 'POST', '/api/bridge/sublime', {
      token: 'token-alice',
      body: { action: 'explain', code: '3' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.ok(r3.json.error);
  });

  await test('SSE enforces per-user concurrent stream cap and releases slot on completion', async () => {
    let unblock;
    releaseFirstSse = (resolve) => {
      unblock = resolve;
    };

    const controller = new AbortController();
    const firstPromise = fetch(`${baseUrl}/api/projects/${aliceProjectId}/chat/stream`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'stream 1' }),
      signal: controller.signal,
    });

    // Wait briefly for first SSE stream to acquire slot and emit first chunk
    const firstRes = await firstPromise;
    assert.equal(firstRes.status, 200);
    const reader = firstRes.body.getReader();
    await reader.read();

    // Second concurrent stream for same user must be rejected with 429
    const secondRes = await reqJson(baseUrl, 'POST', `/api/projects/${aliceProjectId}/chat/stream`, {
      token: 'token-alice',
      body: { prompt: 'stream 2' },
    });
    assert.equal(secondRes.status, 429);

    // Finish first stream and verify slot is released
    releaseFirstSse = null;
    if (unblock) unblock();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    const thirdRes = await fetch(`${baseUrl}/api/projects/${aliceProjectId}/chat/stream`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'stream 3 after release' }),
    });
    assert.equal(thirdRes.status, 200);
    await thirdRes.text();
  });

  await test('Preserved legacy data/work_income.json and Stage 1 export ZIP remain unchanged', () => {
    const workPath = path.join(WORKSPACE_ROOT, 'data', 'work_income.json');
    const zipPath = path.join(WORKSPACE_ROOT, 'jk-autocoder-pro-ai-stage1-source-export-20261230.zip');
    assert.equal(sha256File(workPath), LEGACY_WORK_JSON_SHA);
    assert.equal(sha256File(zipPath), STAGE1_ZIP_SHA);
  });

  console.log(`\nALL ${results.length} SECURITY HARDENING TESTS PASSED.`);
} finally {
  mainServer.close();
  rlServer.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
