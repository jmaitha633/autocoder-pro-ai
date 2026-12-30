import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerWorkRoutes } from '../server/workRoutes.ts';
import { assertSafeUid } from '../server/workStore.ts';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jk-work-auth-test-'));
const legacyPath = path.join(tempDir, 'work_income.json');
const legacyPayload = JSON.stringify(
  {
    currency: 'USD',
    ledger: [
      {
        id: 'legacy-1',
        date: '2026-01-01',
        category: 'freelance',
        type: 'income',
        status: 'received',
        description: 'CONFIDENTIAL_LEGACY_RECORD',
        amount: 999,
        currency: 'USD',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  },
  null,
  2
);
fs.writeFileSync(legacyPath, legacyPayload, { encoding: 'utf8', mode: 0o600 });
const legacyHashBefore = crypto.createHash('sha256').update(fs.readFileSync(legacyPath)).digest('hex');

const TOKENS = {
  'token-user-a': { uid: 'user_a_001', email: 'a@example.com', emailVerified: true },
  'token-user-b': { uid: 'user_b_002', email: 'b@example.com', emailVerified: true },
};

const app = express();
app.use(express.json({ limit: '2mb' }));
registerWorkRoutes(app, {
  baseDataDir: tempDir,
  verifyUser: async (req) => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    const tok = auth.slice(7).trim();
    return TOKENS[tok] || null;
  },
  runCoach: async ({ action, level }) => `Stub coach response for ${action} (${level})`,
});

const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  await test('unauthenticated requests are rejected with 401 across all /api/work/* routes', async () => {
    const endpoints = [
      ['GET', '/api/work/state'],
      ['PUT', '/api/work/state', { currency: 'EUR' }],
      ['POST', '/api/work/coach', { action: 'exercise', level: 'beginner', prompt: 'hi' }],
      ['GET', '/api/work/workbooks'],
      ['POST', '/api/work/workbooks', { name: 'X', sheets: [{ id: 's1', name: 'S1', rows: [['1']] }] }],
      ['GET', '/api/work/workbooks/wb-1'],
      ['PUT', '/api/work/workbooks/wb-1', { name: 'X', sheets: [{ id: 's1', name: 'S1', rows: [['1']] }] }],
      ['DELETE', '/api/work/workbooks/wb-1'],
    ];
    for (const [method, url, body] of endpoints) {
      const res = await fetch(baseUrl + url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, 401, `${method} ${url} should return 401 when unauthenticated`);
    }
  });

  await test('invalid bearer token is rejected with 401', async () => {
    const res = await fetch(`${baseUrl}/api/work/state`, {
      headers: { Authorization: 'Bearer not-a-valid-token' },
    });
    assert.equal(res.status, 401);
  });

  await test('forged UID in query, header, or body is rejected with 403', async () => {
    const r1 = await fetch(`${baseUrl}/api/work/state?uid=user_a_001`, {
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(r1.status, 403);

    const r2 = await fetch(`${baseUrl}/api/work/state`, {
      headers: { Authorization: 'Bearer token-user-b', 'x-user-id': 'user_a_001' },
    });
    assert.equal(r2.status, 403);

    const r3 = await fetch(`${baseUrl}/api/work/state`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: 'user_a_001', currency: 'GBP' }),
    });
    assert.equal(r3.status, 403);
  });

  await test('User A can write/read own state and User B cannot read or modify User A records', async () => {
    const saveA = await fetch(`${baseUrl}/api/work/state`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'KES',
        clients: [
          {
            id: 'cli-secret-a',
            name: 'USER_A_PRIVATE_CLIENT',
            company: 'A Corp',
            email: 'private@a.example',
            phone: '',
            status: 'active',
            notes: '',
            createdAt: '2026-12-30T00:00:00.000Z',
          },
        ],
      }),
    });
    assert.equal(saveA.status, 200);

    const getA = await (await fetch(`${baseUrl}/api/work/state`, {
      headers: { Authorization: 'Bearer token-user-a' },
    })).json();
    assert.equal(getA.state.currency, 'KES');
    assert.equal(getA.state.clients.length, 1);
    assert.equal(getA.state.clients[0].name, 'USER_A_PRIVATE_CLIENT');

    const getB = await (await fetch(`${baseUrl}/api/work/state`, {
      headers: { Authorization: 'Bearer token-user-b' },
    })).json();
    assert.equal(getB.state.currency, 'USD');
    assert.equal(getB.state.clients.length, 0);
    assert.ok(!JSON.stringify(getB).includes('USER_A_PRIVATE_CLIENT'));
    assert.ok(!JSON.stringify(getB).includes('CONFIDENTIAL_LEGACY_RECORD'));
  });

  await test('User A workbooks are completely isolated from User B', async () => {
    const createRes = await fetch(`${baseUrl}/api/work/workbooks`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'User A Private Budget',
        sheets: [{ id: 's1', name: 'Main', rows: [['Item', 'Cost'], ['Hosting', '120']] }],
      }),
    });
    assert.equal(createRes.status, 201);
    const { workbook } = await createRes.json();

    const readByB = await fetch(`${baseUrl}/api/work/workbooks/${workbook.id}`, {
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(readByB.status, 404);

    const updateByB = await fetch(`${baseUrl}/api/work/workbooks/${workbook.id}`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token-user-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Hacked',
        sheets: [{ id: 's1', name: 'Main', rows: [['bad']] }],
      }),
    });
    assert.equal(updateByB.status, 404);

    const delByB = await fetch(`${baseUrl}/api/work/workbooks/${workbook.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(delByB.status, 404);

    // User A still has untouched workbook
    const readByA = await fetch(`${baseUrl}/api/work/workbooks/${workbook.id}`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(readByA.status, 200);
    const bodyA = await readByA.json();
    assert.equal(bodyA.workbook.name, 'User A Private Budget');
  });

  await test('path traversal attempts on UID and workbook IDs are blocked', async () => {
    for (const badUid of ['../etc/passwd', '..\\secret', 'user/other', '']) {
      assert.throws(() => assertSafeUid(badUid));
    }
    const badWb = await fetch(`${baseUrl}/api/work/workbooks/..%2Fsecret`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.ok(badWb.status === 400 || badWb.status === 404);
  });

  await test('legacy work_income.json remains untouched and never exposed to any user', async () => {
    const legacyHashAfter = crypto.createHash('sha256').update(fs.readFileSync(legacyPath)).digest('hex');
    assert.equal(legacyHashAfter, legacyHashBefore);

    const resA = await (await fetch(`${baseUrl}/api/work/state`, {
      headers: { Authorization: 'Bearer token-user-a' },
    })).json();
    assert.equal(resA.legacy.exists, true);
    assert.equal(resA.legacy.hasRecords, true);
    assert.equal(resA.legacy.requiresManualAssignment, true);
    assert.ok(!JSON.stringify(resA).includes('CONFIDENTIAL_LEGACY_RECORD'));
  });
} finally {
  server.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}

console.log(`\n${passed} Work API Auth & Isolation test(s) completed.`);
