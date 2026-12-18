import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiPath = path.join(appDir, 'src', 'admin', 'apiClient.ts');
const source = readFileSync(apiPath, 'utf8');
const runtimeSource = stripTypeScriptTypes(source, { mode: 'transform', sourceUrl: apiPath });
// Load the type-stripped source as a standalone module: no relative imports and
// no installed dependencies are needed, so a data URL is sufficient.
const api = await import(`data:text/javascript;base64,${Buffer.from(runtimeSource).toString('base64')}`);

// Minimal in-memory Storage stand-in; credentials are never logged by the module.
function memoryStore() {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

async function withStorage(store, fn) {
  const previous = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'sessionStorage', { value: store, configurable: true });
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete globalThis.sessionStorage;
    else Object.defineProperty(globalThis, 'sessionStorage', { value: previous, configurable: true });
  }
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function errorBody(code, message = '失败') {
  return {
    code,
    message,
    details: [{ field: 'password', reason: 'INVALID' }],
    requestId: 'req-123',
    retryable: false,
  };
}

test('apiClient.ts only imports contract types and never logs credentials', () => {
  const commentsStripped = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
  const importStatements = [...commentsStripped.matchAll(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)];
  assert.equal(importStatements.length, 1, 'exactly one import statement is allowed');
  const [, clause, specifier] = importStatements[0];
  assert.equal(specifier, '@liubing/contracts');
  assert.match(clause, /^type\s*\{/);
  // The only real export used from the package is `components`; the admin types
  // are derived locally from components['schemas'], never fabricated as
  // top-level package exports via module augmentation.
  assert.deepEqual(
    [...clause.matchAll(/\bcomponents\b/g)].map((m) => m[0]),
    ['components'],
  );
  assert.doesNotMatch(source, /declare\s+module\s+['"]@liubing\/contracts['"]/);
  assert.match(source, /export type \{[\s\S]*?\};/);
  for (const name of ['AdminLoginRequest', 'AdminLoginResponse', 'AdminDynamicQueueResponse', 'AdminDynamicTransitionRequest', 'AdminDynamicTransitionResponse', 'Error']) {
    assert.match(source, new RegExp(`\\b${name}\\b`));
  }
  assert.doesNotMatch(runtimeSource, /^\s*import\s/m, 'runtime code has no runtime imports');
  assert.doesNotMatch(commentsStripped, /\bconsole\.(log|info|debug|warn|error)\b|\b(logger|debugger)\b/);
  assert.doesNotMatch(commentsStripped, /password\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
});

test('adminLogin consumes form credentials, injects Bearer, and stores a 30-minute expiry', async () => {
  const store = memoryStore();
  const now = Date.now();
  const calls = [];
  const fetchImpl = async (input, init) => {
    calls.push({ input, init });
    return response(200, {
      adminAccessToken: 'runtime-token',
      tokenType: 'Bearer',
      expiresIn: 1800,
      admin: { id: 'id', username: 'u', role: 'ADMIN' },
    });
  };
  // Credentials are supplied at runtime (e.g. from the login form); the test
  // generates an ephemeral value so no fixed password exists in source.
  const credentials = { username: 'user', password: randomUUID() };
  await withStorage(store, async () => {
    const result = await api.adminLogin(credentials, fetchImpl, now);
    assert.equal(result.adminAccessToken, 'runtime-token');
    assert.equal(calls[0].input, '/admin/auth/sessions');
    assert.equal(calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].init.body), credentials);
    assert.equal(store.data.get('adminAccessToken'), 'runtime-token');
    assert.equal(store.data.get('adminAccessTokenExpiresAt'), String(now + 30 * 60 * 1000));
    const storedToken = api.readAdminAccessToken(now + 1);
    assert.equal(storedToken, 'runtime-token');
    assert.equal(api.authHeader(storedToken)['Authorization'], 'Bearer runtime-token');
    const expiry = store.data.get('adminAccessTokenExpiresAt');
    assert.equal(api.isTokenValid('runtime-token', expiry, now + 1), true);
    assert.equal(api.isTokenValid('runtime-token', expiry, now + 30 * 60 * 1000), false);
  });
});

test('adminFetch failure envelope maps code/message/details/requestId/retryable for 400/401/423/429', async () => {
  for (const [status, code] of [
    [400, 'VALIDATION_ERROR'],
    [401, 'INVALID_CREDENTIALS'],
    [423, 'ADMIN_LOCKED'],
    [429, 'RATE_LIMITED'],
  ]) {
    const store = memoryStore();
    store.data.set('adminAccessToken', 'stale-token');
    store.data.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
    const body = errorBody(code);
    await withStorage(store, async () => {
      await assert.rejects(
        () => api.adminFetch('/admin/dynamics/review-queue', {}, async () => response(status, body)),
        (error) => {
          assert.ok(error instanceof api.AdminApiError);
          assert.equal(error.status, status);
          assert.equal(error.code, code);
          assert.equal(error.message, '失败');
          assert.deepEqual(error.details, body.details);
          assert.equal(error.requestId, 'req-123');
          assert.equal(error.retryable, false);
          assert.deepEqual(api.normalizeError(error), body);
          return true;
        },
      );
      if (status === 401 || status === 423) {
        assert.equal(store.data.has('adminAccessToken'), false, `${status} must clear the token`);
      } else {
        assert.equal(store.data.get('adminAccessToken'), 'stale-token', `${status} must keep the token`);
      }
    });
  }
});

test('pure helpers normalize inputs and build safe paths', () => {
  assert.deepEqual(api.normalizeError(null), {
    code: 'INTERNAL_ERROR', message: '服务开小差了，请稍后再试', details: [], requestId: '', retryable: false,
  });
  assert.deepEqual(api.normalizeError(new Error('boom')), {
    code: 'INTERNAL_ERROR', message: 'boom', details: [], requestId: '', retryable: false,
  });
  const now = Date.now();
  assert.deepEqual(api.authHeader(null), {});
  assert.deepEqual(api.authHeader('  '), {});
  assert.deepEqual(api.authHeader('token'), { Authorization: 'Bearer token' });
  // isTokenValid is pure: validity depends only on its arguments, never on storage.
  assert.equal(api.isTokenValid('', now + 60000, now), false);
  assert.equal(api.isTokenValid('  ', now + 60000, now), false);
  assert.equal(api.isTokenValid('nonblank', now + 60000, now), true);
  // A nonblank token with no explicit future expiry must never be accepted,
  // even when a future expiry exists in storage (the helper is storage-free).
  assert.equal(api.isTokenValid('nonblank', null, now), false);
  assert.equal(api.isTokenValid('nonblank', undefined, now), false);
  assert.equal(api.isTokenValid('token', now + 60000, now), true);
  assert.equal(api.isTokenValid('token', now - 1, now), false);
  assert.equal(api.isTokenValid('token', 'not-a-number', now), false);
  assert.equal(api.isTokenValid('token', null, now), false);
  assert.equal(api.queuePath(), '/admin/dynamics/review-queue');
  assert.equal(api.queuePath('FAILED', 'cur', 20), '/admin/dynamics/review-queue?status=FAILED&cursor=cur&limit=20');
  assert.equal(api.queuePath('PENDING_REVIEW', null, 0), '/admin/dynamics/review-queue?status=PENDING_REVIEW');
  assert.equal(api.transitionPath('id with/slash'), '/admin/dynamics/id%20with%2Fslash/transitions');
});

test('read/clear token are safe when storage is unavailable or expired', async () => {
  const store = memoryStore();
  const now = Date.now();
  store.data.set('adminAccessToken', 'expired');
  store.data.set('adminAccessTokenExpiresAt', String(now - 1));
  await withStorage(store, () => {
    assert.equal(api.readAdminAccessToken(now), null);
    assert.equal(store.data.size, 0, 'expired token is removed');
  });
  await withStorage(undefined, () => {
    assert.equal(api.readAdminAccessToken(now), null);
    // Pure helper ignores storage state entirely and stays deterministic.
    assert.equal(api.isTokenValid('token', now + 60000, now), true);
    assert.doesNotThrow(() => api.clearAdminAccessToken());
  });
});

test('module loads without relative dependencies', () => {
  assert.ok(runtimeSource.includes('export async function adminFetch'));
  assert.ok(runtimeSource.includes('export class AdminApiError'));
  assert.equal(typeof api.adminFetch, 'function');
});
