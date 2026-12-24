import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const viewPath = path.join(srcDir, 'views', 'KnowledgeArticlesView.vue');
const clientPath = path.join(srcDir, 'admin', 'knowledgeClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

const view = read(viewPath);
const router = read(routerPath);
const client = read(clientPath);

// Comments are stripped so commented-out code cannot satisfy static assertions.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

function resolveLocalImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.vue`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.vue')];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

function routeBlocks() {
  const source = stripComments(router);
  const blocks = [];
  for (const match of source.matchAll(/\bpath\s*:\s*(['"])(.*?)\1/g)) {
    const start = source.lastIndexOf('{', match.index);
    if (start < 0) continue;
    let depth = 0;
    let end = -1;
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') { depth -= 1; if (depth === 0) { end = i; break; } }
    }
    if (end > start) blocks.push({ path: match[2], block: source.slice(start, end + 1) });
  }
  return { source, blocks };
}

const EXAMPLE_ID = '0193f6b0-1111-7222-8333-444455556666';
const summary = (extra = {}) => ({
  id: 'rec-1',
  articleId: EXAMPLE_ID,
  diseaseCode: 'DENGUE',
  version: 3,
  state: 'IN_REVIEW',
  title: '登革热科普',
  lockVersion: 7,
  updatedAt: '2026-12-17T10:35:00.000Z',
  ...extra,
});

// ---- Route registration ---------------------------------------------------

test('router registers /knowledge (admin-knowledge) uniquely, preserving existing routes', () => {
  const { source, blocks } = routeBlocks();
  const paths = blocks.map((r) => r.path);
  const names = blocks.map((r) => r.block.match(/\bname\s*:\s*(['"])(.*?)\1/)).filter(Boolean).map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths must be unique');
  assert.equal(new Set(names).size, names.length, 'route names must be unique');

  for (const p of ['/', '/dynamics/review', '/login', '/:pathMatch(.*)*']) {
    assert.ok(blocks.some((r) => r.path === p), `route '${p}' must remain registered`);
  }
  const home = blocks.find((r) => r.path === '/');
  assert.match(home.block, /\bname\s*:\s*['"]admin-home['"]/);
  const review = blocks.find((r) => r.path === '/dynamics/review');
  assert.match(review.block, /\bname\s*:\s*['"]admin-dynamics-review['"]/);
  const login = blocks.find((r) => r.path === '/login');
  assert.match(login.block, /\bname\s*:\s*['"]admin-login['"]/);
  const catchAll = blocks.find((r) => r.path === '/:pathMatch(.*)*');
  assert.match(catchAll.block, /\bredirect\s*:\s*['"]\/['"]/);

  const knowledge = blocks.find((r) => r.path === '/knowledge');
  assert.ok(knowledge, 'route /knowledge must be registered');
  assert.match(knowledge.block, /\bname\s*:\s*['"]admin-knowledge['"]/, 'route name must be admin-knowledge');
  const component = knowledge.block.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
  assert.ok(component, 'knowledge route must reference a component identifier');
  const importMatch = source.match(new RegExp(`import\\s+${component[1]}\\s+from\\s+['"]([^'"]+)['"]`));
  assert.ok(importMatch, 'knowledge component must be imported');
  assert.equal(resolveLocalImport(routerPath, importMatch[1]), viewPath, 'knowledge component resolves to the view file');
});

// ---- View structure / WeUI / field bindings --------------------------------

test('view exists with WeUI classes, public-metadata bindings, filters, pagination and accessible disclosure', () => {
  assert.ok(existsSync(viewPath), 'KnowledgeArticlesView.vue must exist');
  const template = view.slice(0, view.indexOf('<script'));
  for (const cls of ['weui-cells', 'weui-cell', 'weui-btn', 'weui-cells_form', 'weui-select', 'weui-label', 'weui-input']) {
    assert.ok(template.includes(cls), `template must use WeUI class ${cls}`);
  }
  // First horizontal area: filters include IN_REVIEW, cursor pagination and error bars.
  assert.ok(template.includes('diseaseCode'), 'diseaseCode filter present');
  assert.ok(template.includes('IN_REVIEW'), 'state filter offers IN_REVIEW (待审)');
  assert.ok(/aria-label="下一页"/.test(template), 'next-page control present');
  assert.ok(/aria-label="上一页"/.test(template), 'prev-page control present');
  assert.ok(/role="alert"/.test(template), 'blocking/error bar present');
  assert.ok(view.includes('nextCursor'), 'view tracks nextCursor');
  // Every required field is bound in the template.
  for (const field of [
    'item.articleId', 'item.version', 'item.state', 'item.title',
    'item.lockVersion', 'item.updatedAt',
  ]) {
    assert.ok(template.includes(field), `template must bind ${field}`);
  }
  // Accessible expandable rows with aria-expanded / aria-controls.
  assert.ok(template.includes(':aria-expanded='), 'expandable rows expose aria-expanded');
  assert.ok(template.includes(':aria-controls='), 'expandable rows expose aria-controls');
  assert.ok(template.includes(':aria-label='), 'expandable rows expose an accessible name');
  // Empty-list message.
  assert.ok(/暂无文章版本/.test(template), 'empty list shows explicit message');
  // Only public metadata is rendered: no summary/content/changeNote from detail.
  assert.doesNotMatch(template, /item\.(summary|content|changeNote|publishedVersion)/, 'no non-public detail fields rendered');
});

// ---- Pure helpers ----------------------------------------------------------

const helperRuntime = strip(view.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1], viewPath);
const helpers = await import(dataUrl(helperRuntime));

test('normal script block exposes pure helpers with no Vue/storage/network dependency', () => {
  assert.doesNotMatch(helperRuntime, /^\s*import\s/m, 'runtime helpers have no runtime imports');
  for (const fn of [
    'isAuthError', 'isForbidden', 'isInvalidCursor', 'normalizeLimit',
    'normalizeFilter', 'normalizeState', 'appendPage', 'publicMetadata',
  ]) {
    assert.equal(typeof helpers[fn], 'function', `${fn} must be an exported function`);
  }
  assert.equal(helpers.DEFAULT_LIMIT, 20);
  assert.equal(helpers.MAX_LIMIT, 50);
});

test('failure classification helpers handle exact statuses and codes', () => {
  assert.equal(helpers.isAuthError(401), true);
  assert.equal(helpers.isAuthError(403), false);
  assert.equal(helpers.isForbidden(403), true);
  assert.equal(helpers.isForbidden(401), false);
  assert.equal(helpers.isInvalidCursor(400, 'PAGINATION_CURSOR_INVALID'), true);
  assert.equal(helpers.isInvalidCursor(400, 'VALIDATION_ERROR'), false);
  assert.equal(helpers.isInvalidCursor(401, 'PAGINATION_CURSOR_INVALID'), false);
});

test('normalizeLimit clamps to 1..50 with default 20', () => {
  assert.equal(helpers.normalizeLimit(undefined), 20);
  assert.equal(helpers.normalizeLimit(null), 20);
  assert.equal(helpers.normalizeLimit('20'), 20);
  assert.equal(helpers.normalizeLimit(0), 20);
  assert.equal(helpers.normalizeLimit(-5), 20);
  assert.equal(helpers.normalizeLimit(1), 1);
  assert.equal(helpers.normalizeLimit(20), 20);
  assert.equal(helpers.normalizeLimit(50), 50);
  assert.equal(helpers.normalizeLimit(51), 50);
  assert.equal(helpers.normalizeLimit(1.9), 1);
  assert.equal(helpers.normalizeLimit(Number.NaN), 20);
  assert.equal(helpers.normalizeLimit(Infinity), 20);
});

test('normalizeFilter / normalizeState handle blank, empty, boundary and invalid inputs', () => {
  assert.equal(helpers.normalizeFilter('  DENGUE  '), 'DENGUE');
  assert.equal(helpers.normalizeFilter(''), '');
  assert.equal(helpers.normalizeFilter('   '), '');
  assert.equal(helpers.normalizeFilter(null), '');
  assert.equal(helpers.normalizeFilter(123), '');
  assert.equal(helpers.normalizeState(''), '');
  assert.equal(helpers.normalizeState(null), '');
  assert.equal(helpers.normalizeState(undefined), '');
  for (const s of ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN']) {
    assert.equal(helpers.normalizeState(s), s);
  }
  for (const bad of ['ARCHIVED', 'draft', 'UNKNOWN', 42, {}]) {
    assert.throws(() => helpers.normalizeState(bad), /状态/);
  }
});

test('appendPage concatenates pages, de-duplicates by id, preserves order and does not mutate', () => {
  const a = summary({ id: 'a' });
  const b = summary({ id: 'b' });
  const c = summary({ id: 'c' });
  const first = [a];
  const appended = helpers.appendPage(first, { items: [a, b], nextCursor: 'cur' });
  assert.deepEqual(appended.map((x) => x.id), ['a', 'b']);
  assert.deepEqual(first.map((x) => x.id), ['a'], 'input array not mutated');
  assert.deepEqual(helpers.appendPage(appended, { items: [b, c], nextCursor: null }).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(helpers.appendPage(appended, { items: [], nextCursor: null }).map((x) => x.id), ['a', 'b']);
});

test('publicMetadata copies only the seven public fields', () => {
  const withSecrets = summary({ summary: '非公开摘要', content: { sections: [] }, changeNote: '内部说明' });
  const projected = helpers.publicMetadata(withSecrets);
  assert.deepEqual(Object.keys(projected).sort(), [
    'articleId', 'diseaseCode', 'id', 'lockVersion', 'state', 'title', 'updatedAt', 'version',
  ].sort());
  assert.deepEqual(projected, summary());
  assert.equal(projected.summary, undefined);
  assert.equal(projected.content, undefined);
  assert.equal(projected.changeNote, undefined);
});

// ---- Real client behaviour under mock fetch --------------------------------

// Stub only the shared transport; the real client path builders and wrappers run.
const apiStub = dataUrl([
  'export class AdminApiError extends Error {',
  '  constructor(status, envelope) { super(envelope.message); this.status = status; this.code = envelope.code || ""; }',
  '}',
  'export const __calls = [];',
  'export async function adminFetch(input, init, fetchImpl) {',
  '  __calls.push({ input, init, fetchImpl });',
  '  const response = await (fetchImpl || globalThis.fetch)(input, init);',
  '  if (!response.ok) {',
  '    let envelope = {};',
  '    try { envelope = await response.json(); } catch {}',
  '    throw new AdminApiError(response.status, envelope);',
  '  }',
  '  return response.json();',
  '}',
].join('\n'));
const clientRuntime = strip(client, clientPath).replace("from './apiClient'", `from '${apiStub}'`);
const api = await import(dataUrl(clientRuntime));
const stub = await import(apiStub);

const mockResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

async function loadWith(mockFetch) {
  stub.__calls.length = 0;
  const page = await api.listKnowledgeArticles({ diseaseCode: 'DENGUE', state: 'IN_REVIEW', limit: 20 }, mockFetch);
  return { page, url: stub.__calls[0].input };
}

test('mock fetch 200: list loads public metadata through articleListPath', async () => {
  const items = [summary(), summary({ id: 'rec-2', version: 4, state: 'DRAFT' })];
  const { page, url } = await loadWith(async () => mockResponse(200, { items, nextCursor: 'cur-2' }));
  assert.equal(url, '/admin/knowledge/articles?diseaseCode=DENGUE&state=IN_REVIEW&limit=20');
  assert.deepEqual(page.items.map((x) => x.id), ['rec-1', 'rec-2']);
  const projected = page.items.map(helpers.publicMetadata);
  assert.ok(projected.every((x) => x.title && x.updatedAt && typeof x.lockVersion === 'number'));
});

test('mock fetch 400 PAGINATION_CURSOR_INVALID: classified as invalid cursor', async () => {
  await assert.rejects(
    loadWith(async () => mockResponse(400, { code: 'PAGINATION_CURSOR_INVALID', message: '游标无效' })),
    (error) => helpers.isInvalidCursor(error.status, error.code),
  );
});

test('mock fetch 401: classified as auth error, 403 as forbidden', async () => {
  await assert.rejects(
    loadWith(async () => mockResponse(401, { code: 'UNAUTHORIZED', message: '未登录' })),
    (error) => helpers.isAuthError(error.status),
  );
  await assert.rejects(
    loadWith(async () => mockResponse(403, { code: 'FORBIDDEN', message: '无权限' })),
    (error) => helpers.isForbidden(error.status),
  );
});

test('mock fetch empty list: explicit empty message is rendered by the template', async () => {
  const { page } = await loadWith(async () => mockResponse(200, { items: [], nextCursor: null }));
  assert.deepEqual(page.items, []);
  assert.equal(page.nextCursor, null);
  assert.match(view.slice(0, view.indexOf('<script')), /loadedItems\.length === 0[\s\S]{0,160}暂无文章版本/);
});

// ---- Setup-script behaviour ------------------------------------------------

const setup = view.slice(view.indexOf('<script setup'));

test('pagination appends pages (no reset), with prev/next cursor navigation', () => {
  const nextPage = setup.slice(setup.indexOf('function nextPage'), setup.indexOf('async function loadList'));
  assert.match(nextPage, /loadList\(false\)/, 'nextPage must append without clearing loaded items');
  assert.doesNotMatch(nextPage, /loadList\(true\)/, 'nextPage must not reset the list');
  assert.match(setup, /cursors\[pageIndex\.value \+ 1\] = nextCursor\.value/, 'next cursor recorded');
  assert.match(setup, /cursor\.value = cursors\[pageIndex\.value\] \?\? null/, 'prev cursor restored');
  assert.match(setup, /const pageSize = normalizeLimit\(DEFAULT_LIMIT\)/, 'default page size ≤ 50');
});

test('failure paths: 400 invalid cursor -> home, 401 -> login, 403 -> no-permission message', () => {
  assert.match(setup, /isInvalidCursor\(err\.status \?\? 0, err\.code \?\? ''\)[\s\S]{0,160}router\.replace\('\/'\)/, '400 PAGINATION_CURSOR_INVALID returns home');
  assert.match(setup, /isAuthError\(err\.status \?\? 0\)[\s\S]{0,200}router\.replace\('\/login'\)/, '401 redirects to login');
  assert.match(setup, /isForbidden\(err\.status \?\? 0\)[\s\S]{0,160}无权限/, '403 shows no-permission message');
});

test('view consumes articleListPath and adminFetch wrappers only; scroll is restored', () => {
  assert.match(setup, /listKnowledgeArticles\(\{/, 'view uses the step-1 list wrapper');
  assert.match(client, /export function articleListPath\(/, 'client exposes articleListPath');
  assert.match(client, /adminFetch<AdminKnowledgeArticleListResponse>/, 'client reuses adminFetch');
  assert.doesNotMatch(view, /localStorage/, 'no cross-user cache of non-public drafts');
  assert.match(setup, /saveScroll\(\)/, 'scroll position saved before navigation');
  assert.match(setup, /restoreScroll\(\)/, 'scroll position restored on mount/activation');
});

test('no hardcoded credentials or logging in source', () => {
  assert.doesNotMatch(view, /console\.(log|info|debug|warn|error)|\b(logger|debugger)\b/);
  assert.doesNotMatch(view, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
});
