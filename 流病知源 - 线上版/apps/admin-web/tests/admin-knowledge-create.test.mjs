import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clientPath = path.join(appDir, 'src', 'admin', 'knowledgeClient.ts');
const source = readFileSync(clientPath, 'utf8');

const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;
const runtimeSource = strip(source, clientPath);

// Stub the shared transport so these wrapper tests verify delegation without
// re-implementing auth/error behaviour; the real apiClient stays untouched.
const apiStub = dataUrl([
  'export class AdminApiError extends Error {',
  '  constructor(status, envelope) {',
  '    super(envelope.message);',
  '    this.name = "AdminApiError";',
  '    this.status = status;',
  '    this.code = envelope.code;',
  '    this.details = envelope.details;',
  '    this.requestId = envelope.requestId;',
  '    this.retryable = envelope.retryable;',
  '  }',
  '}',
  'export const __calls = [];',
  'export let __responder = null;',
  'export function __setResponder(fn) { __responder = fn; }',
  'export async function adminFetch(input, init, fetchImpl) {',
  '  __calls.push({ input, init, fetchImpl });',
  '  if (__responder) return __responder(input, init, fetchImpl);',
  '  return { stubbed: true, input };',
  '}',
].join('\n'));

const clientRuntime = runtimeSource.replace("from './apiClient'", `from '${apiStub}'`);
const api = await import(dataUrl(clientRuntime));
const stub = await import(apiStub);

const ARTICLES = '/admin/knowledge/articles';
const ID = '0193f6b0-1111-7222-8333-444455556666';
const createResponse = (extra = {}) => ({
  articleId: ID,
  diseaseCode: 'DENGUE',
  draftVersion: 1,
  nextVersion: 2,
  ...extra,
});
const versionDetail = (extra = {}) => ({
  articleId: ID,
  version: 2,
  state: 'DRAFT',
  title: '新版本',
  summary: '摘要',
  content: { schemaVersion: 1, sections: [], timeline: [] },
  changeNote: '新建版本',
  lockVersion: 0,
  publishedVersion: null,
  updatedAt: '2026-12-17T10:35:00.000Z',
  ...extra,
});

function assertThrows(fn, fragment) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof Error);
    if (fragment) assert.match(error.message, fragment);
    return true;
  });
}

function errorEnvelope(code, status) {
  return {
    code,
    message: `失败: ${code}`,
    details: [],
    requestId: `req-${status}`,
    retryable: false,
  };
}

function resetStub() {
  stub.__calls.length = 0;
  stub.__setResponder(null);
}

// ---- Static discipline ----------------------------------------------------

test('knowledgeClient.ts keeps two imports, one type-only contracts import, and no runtime shortcuts', () => {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
  const imports = [...code.matchAll(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)];
  assert.equal(imports.length, 2, 'only contracts and apiClient are imported');
  const contracts = imports.filter((m) => m[2] === '@liubing/contracts');
  assert.equal(contracts.length, 1, 'exactly one @liubing/contracts import');
  assert.match(contracts[0][1], /^type\s*\{/, 'contracts import must be type-only');
  assert.equal(imports[1][2], './apiClient');
  assert.match(imports[1][1], /\badminFetch\b/);
  assert.match(imports[1][1], /\bAdminApiError\b/);
  assert.doesNotMatch(runtimeSource, /from\s+['"]@liubing\/contracts['"]/, 'no runtime contracts import');
  assert.doesNotMatch(code, /\bconsole\s*\.|\b(log|info|debug|warn|error)\s*\(/, 'no logging');
  assert.doesNotMatch(code, /(password|secret|token|credential)\s*[:=]\s*['"][^'"]+['"]/i, 'no credential literals');
  // Every literal API path is composed from the single ARTICLES_PATH constant;
  // the wrappers must not hardcode full interface paths.
  assert.doesNotMatch(code.replace(/const ARTICLES_PATH = '\/admin\/knowledge\/articles';/, ''),
    /['"`]\/admin\/knowledge/, 'no hardcoded interface paths');
  assert.match(source, /components\['schemas'\]\['AdminCreateArticleResponse'\]/);
  assert.match(source, /export type \{[\s\S]*\bAdminCreateArticleResponse\b[\s\S]*\}/, 'response type re-exported');
});

// ---- createArticlePath / createVersionPath --------------------------------

test('createVersionPath builds the exact versions path with encoded articleId', () => {
  assert.equal(api.createVersionPath(ID), `${ARTICLES}/${ID}/versions`);
  assert.equal(api.createVersionPath('a/b c?d#e'), `${ARTICLES}/a%2Fb%20c%3Fd%23e/versions`);
  assert.equal(api.createVersionPath('中文ID'), `${ARTICLES}/${encodeURIComponent('中文ID')}/versions`);
});

test('createVersionPath rejects illegal articleId before any request', async () => {
  for (const bad of [null, undefined, '', '   ', 42, {}, [], true]) {
    assertThrows(() => api.createVersionPath(bad), /条目 ID/);
    resetStub();
    await assert.rejects(() => api.createKnowledgeVersion(bad), /条目 ID/);
    assert.equal(stub.__calls.length, 0, 'invalid articleId must not reach adminFetch');
  }
});

// ---- createArticle: POST / body / typed response --------------------------

test('createArticle POSTs the validated body and returns the typed create response', async () => {
  resetStub();
  const expected = createResponse();
  stub.__setResponder(() => expected);
  const result = await api.createArticle('DENGUE');
  assert.deepEqual(result, expected, 'returns the AdminCreateArticleResponse from adminFetch');
  assert.equal(stub.__calls.length, 1);
  const call = stub.__calls[0];
  assert.equal(call.input, ARTICLES);
  assert.deepEqual(call.init, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diseaseCode: 'DENGUE' }),
  });
  assert.equal(call.fetchImpl, undefined, 'fetchImpl is forwarded through adminFetch');
});

test('createArticle forwards a custom fetchImpl and rejects illegal diseaseCode before any request', async () => {
  resetStub();
  const sentinel = () => {};
  await api.createArticle('COVID_19', sentinel);
  assert.equal(stub.__calls[0].fetchImpl, sentinel, 'fetchImpl reaches adminFetch');

  for (const bad of [null, undefined, '', 'dengue', 'DE NGUE', 'A'.repeat(65), 123, {}]) {
    resetStub();
    await assert.rejects(() => api.createArticle(bad), /疾病编码/);
    assert.equal(stub.__calls.length, 0, 'invalid diseaseCode must not reach adminFetch');
  }
});

// ---- createKnowledgeVersion: POST / empty body / typed response -----------

test('createKnowledgeVersion POSTs the versions path with no body and returns the typed detail', async () => {
  resetStub();
  const expected = versionDetail();
  stub.__setResponder(() => expected);
  const result = await api.createKnowledgeVersion(ID);
  assert.deepEqual(result, expected, 'returns AdminKnowledgeVersionDetail from adminFetch');
  assert.equal(stub.__calls.length, 1);
  const call = stub.__calls[0];
  assert.equal(call.input, `${ARTICLES}/${ID}/versions`);
  assert.equal(call.init.method, 'POST');
  assert.ok(!('body' in call.init), 'no body is sent');

  resetStub();
  const sentinel = () => {};
  await api.createKnowledgeVersion(ID, sentinel);
  assert.equal(stub.__calls[0].fetchImpl, sentinel, 'fetchImpl is forwarded through adminFetch');
});

// ---- Errors propagate through the shared AdminApiError --------------------

test('createArticle and createKnowledgeVersion propagate AdminApiError for 400/401/403/409', async () => {
  assert.equal(api.AdminApiError, stub.AdminApiError, 'AdminApiError is re-exported');
  for (const status of [400, 401, 403, 409]) {
    const code = `E_${status}`;
    const envelope = errorEnvelope(code, status);

    resetStub();
    stub.__setResponder(() => { throw new stub.AdminApiError(status, envelope); });
    await assert.rejects(() => api.createArticle('DENGUE'), (err) => {
      assert.ok(err instanceof stub.AdminApiError);
      assert.equal(err.status, status);
      assert.equal(err.code, code);
      assert.equal(err.message, envelope.message);
      return true;
    });
    assert.equal(stub.__calls.length, 1, 'error still routed through adminFetch, not swallowed');

    resetStub();
    stub.__setResponder(() => { throw new stub.AdminApiError(status, envelope); });
    await assert.rejects(() => api.createKnowledgeVersion(ID), (err) => {
      assert.ok(err instanceof stub.AdminApiError);
      assert.equal(err.status, status);
      assert.equal(err.code, code);
      assert.equal(err.message, envelope.message);
      return true;
    });
    assert.equal(stub.__calls.length, 1, 'error still routed through adminFetch, not swallowed');
  }
});
