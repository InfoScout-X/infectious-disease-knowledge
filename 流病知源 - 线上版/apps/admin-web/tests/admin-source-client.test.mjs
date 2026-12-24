import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src', 'admin');
const clientPath = path.join(srcDir, 'sourceClient.ts');
const apiPath = path.join(srcDir, 'apiClient.ts');
const source = readFileSync(clientPath, 'utf8');
const apiSource = readFileSync(apiPath, 'utf8');

const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;
const runtimeSource = strip(source, clientPath);

// Load the real shared transport so wrapper tests exercise the actual
// adminFetch/AdminApiError behaviour (no second transport is introduced).
const apiUrl = dataUrl(strip(apiSource, apiPath));
const transport = await import(apiUrl);
const clientRuntime = runtimeSource.replace("from './apiClient'", `from '${apiUrl}'`);
const api = await import(dataUrl(clientRuntime));

const PATH = '/admin/sources/src-1/runs';
const KEY = 'abcdefghijklmnop'; // 16 chars, exact lower bound
const RUN = {
  runId: '0193f6b0-1111-7222-8333-444455556666',
  sourceCode: 'NHC_DEMO',
  status: 'RUNNING',
};

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function errorBody(code, message = '失败') {
  return {
    code,
    message,
    details: [],
    requestId: 'req-123',
    retryable: false,
  };
}

function assertThrows(fn, fragment) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof Error);
    if (fragment) assert.match(error.message, fragment);
    return true;
  });
}

// ---- Static discipline ----------------------------------------------------

test('sourceClient.ts reuses adminFetch with one type-only contracts import and no logging/credentials', () => {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
  const imports = [...code.matchAll(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)];
  const contracts = imports.filter((m) => m[2] === '@liubing/contracts');
  assert.equal(contracts.length, 1, 'exactly one @liubing/contracts import');
  assert.match(contracts[0][1], /^type\s*\{/, 'contracts import must be type-only');
  assert.deepEqual([...contracts[0][1].matchAll(/\bcomponents\b/g)].map((m) => m[0]), ['components']);
  assert.doesNotMatch(code, /declare\s+module\s+['"]@liubing\/contracts['"]/, 'no module augmentation');
  assert.equal(imports.length, 2, 'only contracts and apiClient are imported');
  assert.equal(imports[1][2], './apiClient', 'reuses the shared adminFetch/AdminApiError module');
  assert.match(imports[1][1], /\badminFetch\b/);
  assert.match(imports[1][1], /\bAdminApiError\b/);
  assert.doesNotMatch(runtimeSource, /from\s+['"]@liubing\/contracts['"]/, 'no runtime contracts import');
  assert.match(source, /components\['schemas'\]\['SourceRunResponse'\]/, 'type derived from generated schema');
  assert.match(source, /adminFetch<SourceRunResponse>/, 'transport reuses adminFetch');
  // No second transport: no direct fetch invocation, headers or manual error wrapping.
  assert.doesNotMatch(code, /\bfetch\s*\(/, 'must not call fetch directly');
  assert.doesNotMatch(code, /new\s+Headers\b|globalThis\.fetch/, 'must not build its own transport');
  assert.doesNotMatch(code, /class\s+AdminApiError/, 'must not redefine AdminApiError');
  assert.doesNotMatch(code, /\bconsole\.(log|info|debug|warn|error)\b|\b(logger|debugger)\b/);
  assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
});

// ---- Path builder ---------------------------------------------------------

test('sourceRunPath encodes the source id and builds the exact runs path', () => {
  assert.equal(api.sourceRunPath('src-1'), PATH);
  assert.equal(api.sourceRunPath('a/b c'), '/admin/sources/a%2Fb%20c/runs');
  assert.equal(api.sourceRunPath('src_1.x'), '/admin/sources/src_1.x/runs');
  // 64 chars is the contract upper bound and is accepted verbatim.
  assert.equal(api.sourceRunPath('s'.repeat(64)), `/admin/sources/${'s'.repeat(64)}/runs`);
});

test('sourceRunPath rejects blank, non-string and overlong source ids', () => {
  for (const bad of ['', '   ', 's'.repeat(65), null, undefined, 42, {}, []]) {
    assertThrows(() => api.sourceRunPath(bad), /来源 ID/);
  }
});

// ---- Idempotency key ------------------------------------------------------

test('normalizeIdempotencyKey accepts 16..64 char keys, trims whitespace and allows _ -', () => {
  assert.equal(api.normalizeIdempotencyKey(KEY), KEY);
  assert.equal(api.normalizeIdempotencyKey('a'.repeat(64)), 'a'.repeat(64));
  assert.equal(api.normalizeIdempotencyKey('Az09_-Az09_-Az09'), 'Az09_-Az09_-Az09');
  assert.equal(api.normalizeIdempotencyKey(`  ${KEY}  `), KEY);
  assert.equal(api.normalizeIdempotencyKey(`\t${'k'.repeat(64)}\n`), 'k'.repeat(64));
});

test('normalizeIdempotencyKey rejects invalid length, characters and non-strings', () => {
  for (const bad of [
    '',
    '   ',
    'a'.repeat(15),
    'a'.repeat(65),
    `${KEY} ` + 'x',
    `${KEY}!`,
    `${KEY}.`,
    `${KEY}/`,
    `${KEY} 中`,
    `${KEY.slice(0, 8)} ${KEY.slice(8)}`,
    null,
    undefined,
    42,
    {},
  ]) {
    assertThrows(() => api.normalizeIdempotencyKey(bad), /幂等键/);
  }
});

// ---- Pure status classifiers and labels -----------------------------------

test('source run error classifiers match exact status/code pairs', () => {
  assert.equal(api.isSourceNotFound(404, 'SOURCE_NOT_FOUND'), true);
  assert.equal(api.isSourceNotFound(409, 'SOURCE_NOT_FOUND'), false);
  assert.equal(api.isSourceNotFound(404, 'ARTICLE_NOT_FOUND'), false);
  assert.equal(api.isSourceLocked(409, 'SOURCE_LOCKED'), true);
  assert.equal(api.isSourceLocked(409, 'IDEMPOTENCY_KEY_REUSED'), false);
  assert.equal(api.isSourceLocked(404, 'SOURCE_LOCKED'), false);
  assert.equal(api.isKeyReused(409, 'IDEMPOTENCY_KEY_REUSED'), true);
  assert.equal(api.isKeyReused(409, 'SOURCE_LOCKED'), false);
  assert.equal(api.isKeyReused(404, 'IDEMPOTENCY_KEY_REUSED'), false);

  assert.equal(api.isAuthError(401), true);
  assert.equal(api.isAuthError(403), false);
  assert.equal(api.isForbidden(403), true);
  assert.equal(api.isForbidden(401), false);
  assert.equal(api.isBadRequest(400), true);
  assert.equal(api.isBadRequest(409), false);
});

test('runStatusLabel maps every ingestion run status and degrades safely', () => {
  assert.equal(api.runStatusLabel('RUNNING'), '运行中');
  assert.equal(api.runStatusLabel('SUCCESS'), '成功');
  assert.equal(api.runStatusLabel('PARTIAL_FAILED'), '部分失败');
  assert.equal(api.runStatusLabel('FAILED'), '失败');
  assert.equal(api.runStatusLabel('UNKNOWN'), '未知状态');
});

// ---- Transport wrapper: success paths -------------------------------------

test('triggerSourceRun POSTs path with Idempotency-Key header and no body, returning 202 verbatim', async () => {
  const calls = [];
  const fetchImpl = async (input, init) => {
    calls.push({ input, init });
    return response(202, RUN);
  };
  const result = await api.triggerSourceRun('src-1', KEY, fetchImpl);
  assert.deepEqual(result, RUN);
  assert.equal(calls.length, 1, 'single request through adminFetch');
  assert.equal(calls[0].input, PATH);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, undefined, 'request has no body');
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('Idempotency-Key'), KEY);
  assert.equal(headers.get('Content-Type'), null, 'no body means no content type');
});

test('triggerSourceRun passes 200 terminal replay through verbatim with trimmed key', async () => {
  const replay = { ...RUN, status: 'SUCCESS' };
  const calls = [];
  const fetchImpl = async (input, init) => {
    calls.push({ input, init });
    return response(200, replay);
  };
  const result = await api.triggerSourceRun('src-1', `  ${KEY}  `, fetchImpl);
  assert.deepEqual(result, replay);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input, PATH);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, undefined);
  assert.equal(new Headers(calls[0].init.headers).get('Idempotency-Key'), KEY);
});

test('triggerSourceRun rejects invalid inputs before issuing any request', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return response(202, RUN);
  };
  await assert.rejects(() => api.triggerSourceRun('', KEY, fetchImpl), /来源 ID/);
  await assert.rejects(() => api.triggerSourceRun('s'.repeat(65), KEY, fetchImpl), /来源 ID/);
  await assert.rejects(() => api.triggerSourceRun('src-1', 'short', fetchImpl), /幂等键/);
  await assert.rejects(() => api.triggerSourceRun('src-1', `${KEY}!`, fetchImpl), /幂等键/);
  assert.equal(calls, 0, 'validation happens before transport');
});

// ---- Transport wrapper: failure paths -------------------------------------

test('triggerSourceRun throws AdminApiError for 400/401/403/404/409 contract errors', async () => {
  const cases = [
    [400, 'VALIDATION_ERROR', (e) => api.isBadRequest(e.status)],
    [401, 'UNAUTHENTICATED', (e) => api.isAuthError(e.status)],
    [403, 'FORBIDDEN', (e) => api.isForbidden(e.status)],
    [404, 'SOURCE_NOT_FOUND', (e) => api.isSourceNotFound(e.status, e.code)],
    [409, 'SOURCE_LOCKED', (e) => api.isSourceLocked(e.status, e.code)],
    [409, 'IDEMPOTENCY_KEY_REUSED', (e) => api.isKeyReused(e.status, e.code)],
  ];
  for (const [status, code, classify] of cases) {
    const body = errorBody(code);
    const fetchImpl = async () => response(status, body);
    await assert.rejects(
      () => api.triggerSourceRun('src-1', KEY, fetchImpl),
      (error) => {
        assert.ok(error instanceof api.AdminApiError, `${status} throws AdminApiError`);
        assert.ok(error instanceof transport.AdminApiError, 'same AdminApiError class as shared transport');
        assert.equal(error.name, 'AdminApiError');
        assert.equal(error.status, status);
        assert.equal(error.code, code);
        assert.equal(error.message, body.message);
        assert.equal(classify(error), true, `${status} ${code} is classified`);
        return true;
      },
    );
  }
  assert.equal(api.AdminApiError, transport.AdminApiError, 'AdminApiError is re-exported');
});
