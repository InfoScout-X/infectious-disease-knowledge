import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src', 'admin');
const clientPath = path.join(srcDir, 'knowledgeClient.ts');
const source = readFileSync(clientPath, 'utf8');

const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;
const runtimeSource = strip(source, clientPath);

// Stub the shared transport so wrapper tests can verify delegation without
// re-implementing auth/error behaviour. The real apiClient stays untouched.
const apiStub = dataUrl([
  'export class AdminApiError extends Error {',
  '  constructor(status, envelope) { super(envelope.message); this.status = status; this.code = envelope.code; }',
  '}',
  'export const __calls = [];',
  'export async function adminFetch(input, init, fetchImpl) {',
  '  __calls.push({ input, init, fetchImpl });',
  '  return { stubbed: true, input };',
  '}',
].join('\n'));

const clientRuntime = runtimeSource.replace("from './apiClient'", `from '${apiStub}'`);
const api = await import(dataUrl(clientRuntime));
const stub = await import(apiStub);

const ARTICLES = '/admin/knowledge/articles';
const ID = '0193f6b0-1111-7222-8333-444455556666';
const content = () => ({ schemaVersion: 1, sections: [], timeline: [] });
const detail = (extra = {}) => ({
  articleId: ID,
  version: 3,
  state: 'DRAFT',
  title: '旧标题',
  summary: '旧摘要',
  content: content(),
  changeNote: '初始',
  lockVersion: 7,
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

// ---- Static discipline ----------------------------------------------------

test('knowledgeClient.ts has a single type-only contracts import and no logging/credentials', () => {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
  const imports = [...code.matchAll(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)];
  const contracts = imports.filter((m) => m[2] === '@liubing/contracts');
  assert.equal(contracts.length, 1, 'exactly one @liubing/contracts import');
  assert.match(contracts[0][1], /^type\s*\{/, 'contracts import must be type-only');
  assert.deepEqual([...contracts[0][1].matchAll(/\bcomponents\b/g)].map((m) => m[0]), ['components']);
  assert.doesNotMatch(code, /declare\s+module\s+['"]@liubing\/contracts['"]/, 'no module augmentation');
  // The only two imports: type-only contracts, and the shared local transport.
  assert.equal(imports.length, 2, 'only contracts and apiClient are imported');
  assert.equal(imports[1][2], './apiClient', 'reuses the shared adminFetch/AdminApiError module');
  assert.match(imports[1][1], /\badminFetch\b/);
  assert.match(imports[1][1], /\bAdminApiError\b/);
  assert.doesNotMatch(runtimeSource, /from\s+['"]@liubing\/contracts['"]/, 'no runtime contracts import');
  assert.doesNotMatch(code, /\bconsole\.(log|info|debug|warn|error)\b|\b(logger|debugger)\b/);
  assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
  // All seven aliases are derived from the generated contract schemas.
  for (const name of [
    'ArticleContent', 'AdminKnowledgeArticleListResponse', 'AdminKnowledgeVersionDetail',
    'AdminUpdateDraftRequest', 'AdminKnowledgeTransitionRequest', 'AdminKnowledgeTransitionResponse',
    'AdminCreateArticleRequest',
  ]) {
    assert.match(source, new RegExp(`components\\['schemas'\\]\\['${name}'\\]`), `${name} from schemas`);
  }
});

// ---- Path builders: success ----------------------------------------------

test('articleListPath emits only supplied filters with exact, ordered query strings', () => {
  assert.equal(api.articleListPath(), ARTICLES);
  assert.equal(api.articleListPath('DENGUE'), `${ARTICLES}?diseaseCode=DENGUE`);
  assert.equal(api.articleListPath('DENGUE', 'IN_REVIEW', 'cur', 20),
    `${ARTICLES}?diseaseCode=DENGUE&state=IN_REVIEW&cursor=cur&limit=20`);
  assert.equal(api.articleListPath(undefined, 'PUBLISHED', undefined, 50),
    `${ARTICLES}?state=PUBLISHED&limit=50`);
  assert.equal(api.articleListPath('COVID_19', undefined, undefined, 1),
    `${ARTICLES}?diseaseCode=COVID_19&limit=1`);
  for (const state of ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN']) {
    assert.equal(api.articleListPath(undefined, state), `${ARTICLES}?state=${state}`);
  }
  // Only undefined/null mean "not supplied"; an empty cursor is also omitted.
  assert.equal(api.articleListPath(undefined, undefined, '', undefined), ARTICLES);
  assert.equal(api.articleListPath(undefined, undefined, null, null), ARTICLES);
});

test('createArticlePath/versionPath/versionTransitionPath build exact resource paths', () => {
  assert.equal(api.createArticlePath(), ARTICLES);
  assert.equal(api.versionPath(ID, 3), `${ARTICLES}/${ID}/versions/3`);
  assert.equal(api.versionPath('a/b c', 1), `${ARTICLES}/a%2Fb%20c/versions/1`);
  assert.equal(api.versionTransitionPath(ID, 4), `${ARTICLES}/${ID}/versions/4/transitions`);
});

// ---- Path builders: failures ---------------------------------------------

test('articleListPath rejects illegal diseaseCode/state/limit', () => {
  for (const code of ['', 'dengue', 'DENGUE!', 'A'.repeat(65), 'DE NGUE', 123, {}]) {
    assertThrows(() => api.articleListPath(code), /疾病编码/);
  }
  for (const state of ['', 'ARCHIVED', 'draft', 'UNKNOWN', 42]) {
    assertThrows(() => api.articleListPath(undefined, state), /状态/);
  }
  for (const limit of [0, 51, -1, 1.5, '10', {}, NaN]) {
    assertThrows(() => api.articleListPath(undefined, undefined, undefined, limit), /分页大小/);
  }
  assertThrows(() => api.articleListPath(undefined, undefined, 99), /游标/);
});

test('versionPath/versionTransitionPath reject bad entryId and version', () => {
  for (const bad of [null, undefined, '', '   ', 42, {}]) {
    assertThrows(() => api.versionPath(bad, 1), /条目 ID/);
    assertThrows(() => api.versionTransitionPath(bad, 1), /条目 ID/);
  }
  for (const bad of [0, -1, 1.5, '3', null, NaN]) {
    assertThrows(() => api.versionPath(ID, bad), /版本号/);
    assertThrows(() => api.versionTransitionPath(ID, bad), /版本号/);
  }
});

// ---- Body builders: success ----------------------------------------------

test('buildCreateArticleBody returns the validated diseaseCode', () => {
  assert.deepEqual(api.buildCreateArticleBody('DENGUE'), { diseaseCode: 'DENGUE' });
  assert.deepEqual(api.buildCreateArticleBody('COVID_19'), { diseaseCode: 'COVID_19' });
  assertThrows(() => api.buildCreateArticleBody('bad code'), /疾病编码/);
});

test('buildUpdateDraftPayload trims text and takes lockVersion from the detail', () => {
  const c = content();
  const payload = api.buildUpdateDraftPayload(detail({ lockVersion: 7 }), {
    title: '  新标题  ', summary: '  新摘要  ', content: c, changeNote: '  补充说明  ',
  });
  assert.deepEqual(payload, {
    title: '新标题', summary: '新摘要', content: c, changeNote: '补充说明', lockVersion: 7,
  });
  // Boundary lengths are accepted.
  assert.equal(api.buildUpdateDraftPayload(detail(), {
    title: '标'.repeat(120), summary: '摘'.repeat(300), content: c, changeNote: '备'.repeat(300),
  }).title.length, 120);
  // Empty optional text is allowed (within 0..max).
  assert.deepEqual(api.buildUpdateDraftPayload(detail(), {
    title: '标题', summary: '', content: c, changeNote: '',
  }), { title: '标题', summary: '', content: c, changeNote: '', lockVersion: 7 });
});

test('buildUpdateDraftPayload rejects invalid text, content, detail and lockVersion', () => {
  const c = content();
  const input = (extra = {}) => ({ title: '标题', summary: '摘要', content: c, changeNote: '说明', ...extra });
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ title: '' })), /标题/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ title: '标'.repeat(121) })), /标题/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ summary: '摘'.repeat(301) })), /摘要/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ changeNote: '备'.repeat(301) })), /变更说明/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ content: null })), /知识内容/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ content: { schemaVersion: 2, sections: [], timeline: [] } })), /知识内容/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ content: { schemaVersion: 1, timeline: [] } })), /知识内容/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), input({ content: { schemaVersion: 1, sections: [] } })), /知识内容/);
  assertThrows(() => api.buildUpdateDraftPayload(detail({ lockVersion: -1 }), input()), /锁版本/);
  assertThrows(() => api.buildUpdateDraftPayload(detail({ lockVersion: 1.5 }), input()), /锁版本/);
  assertThrows(() => api.buildUpdateDraftPayload(null, input()), /版本详情/);
  assertThrows(() => api.buildUpdateDraftPayload(detail(), null), /草稿内容/);
});

test('buildTransitionPayload builds all four action payloads with normalized notes', () => {
  assert.deepEqual(api.buildTransitionPayload({ action: 'SUBMIT_REVIEW', lockVersion: 0 }),
    { action: 'SUBMIT_REVIEW', lockVersion: 0, note: null });
  assert.deepEqual(api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: 4, note: '  引用已复核  ' }),
    { action: 'PUBLISH', lockVersion: 4, note: '引用已复核' });
  assert.deepEqual(api.buildTransitionPayload({ action: 'REQUEST_CHANGES', lockVersion: 2, note: '  请补充出处  ' }),
    { action: 'REQUEST_CHANGES', lockVersion: 2, note: '请补充出处' });
  assert.deepEqual(api.buildTransitionPayload({ action: 'WITHDRAW', lockVersion: 9, note: '  内容有误  ' }),
    { action: 'WITHDRAW', lockVersion: 9, note: '内容有误' });
  // 300-codepoint note is the upper bound.
  assert.equal(api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: 1, note: '说'.repeat(300) }).note.length, 300);
});

test('buildTransitionPayload rejects missing/overlong note, unknown action and bad lockVersion', () => {
  for (const action of ['REQUEST_CHANGES', 'WITHDRAW']) {
    assertThrows(() => api.buildTransitionPayload({ action, lockVersion: 1 }), /必须填写说明/);
    assertThrows(() => api.buildTransitionPayload({ action, lockVersion: 1, note: '  ' }), /必须填写说明/);
  }
  assertThrows(() => api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: 1, note: '说'.repeat(301) }), /300/);
  assertThrows(() => api.buildTransitionPayload({ action: 'DELETE', lockVersion: 1 }), /未知/);
  assertThrows(() => api.buildTransitionPayload({ action: 'publish', lockVersion: 1 }), /未知/);
  assertThrows(() => api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: -1 }), /锁版本/);
  assertThrows(() => api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: 1.5 }), /锁版本/);
  assertThrows(() => api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: '1' }), /锁版本/);
  assertThrows(() => api.buildTransitionPayload({ action: 'PUBLISH', lockVersion: 1, note: 42 }), /说明/);
  assertThrows(() => api.buildTransitionPayload(null), /迁移输入/);
});

// ---- Transport reuse (delegation, not reimplementation) ------------------

test('async wrappers delegate to the shared adminFetch with correct paths/methods/bodies', async () => {
  assert.equal(api.AdminApiError, stub.AdminApiError, 'AdminApiError is re-exported');
  stub.__calls.length = 0;
  await api.listKnowledgeArticles({ diseaseCode: 'DENGUE', state: 'IN_REVIEW', limit: 10 });
  await api.createArticle('DENGUE');
  await api.getArticleVersion(ID, 2);
  await api.saveArticleDraft(ID, 2, { title: 't', summary: 's', content: content(), changeNote: 'c', lockVersion: 0 });
  await api.transitionArticleVersion(ID, 2, { action: 'PUBLISH', lockVersion: 0, note: null });

  assert.deepEqual(stub.__calls.map((c) => c.input), [
    `${ARTICLES}?diseaseCode=DENGUE&state=IN_REVIEW&limit=10`,
    ARTICLES,
    `${ARTICLES}/${ID}/versions/2`,
    `${ARTICLES}/${ID}/versions/2`,
    `${ARTICLES}/${ID}/versions/2/transitions`,
  ]);
  assert.deepEqual(stub.__calls[1].init, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diseaseCode: 'DENGUE' }),
  });
  assert.deepEqual(stub.__calls[3].init, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 't', summary: 's', content: content(), changeNote: 'c', lockVersion: 0 }),
  });
  assert.deepEqual(stub.__calls[4].init, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'PUBLISH', lockVersion: 0, note: null }),
  });
});
