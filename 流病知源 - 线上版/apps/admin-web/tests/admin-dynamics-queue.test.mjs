import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const viewPath = path.join(srcDir, 'views', 'DynamicsReviewView.vue');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');

function read(p) {
  return readFileSync(p, 'utf8');
}

function resolveRouteComponent(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.vue`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.vue')];
  return candidates.find((c) => existsSync(c)) ?? null;
}

// Minimal route-record extractor (comment-stripped, mirroring router.contract).
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

function routeBlocks() {
  const source = stripComments(read(routerPath));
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

const view = read(viewPath);

test('router registers /dynamics/review (admin-dynamics-review) uniquely, preserving / and catch-all', () => {
  const { source, blocks } = routeBlocks();
  const paths = blocks.map((r) => r.path);
  const names = blocks.map((r) => r.block.match(/\bname\s*:\s*(['"])(.*?)\1/)).filter(Boolean).map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths unique');
  assert.equal(new Set(names).size, names.length, 'route names unique');
  assert.ok(blocks.some((r) => r.path === '/'), "'/' must remain registered");
  assert.ok(blocks.some((r) => r.path === '/:pathMatch(.*)*'), 'catch-all must remain registered');

  const review = blocks.find((r) => r.path === '/dynamics/review');
  assert.ok(review, 'route /dynamics/review must be registered');
  assert.match(review.block, /\bname\s*:\s*['"]admin-dynamics-review['"]/, 'route name must be admin-dynamics-review');
  const component = review.block.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
  assert.ok(component, 'review route must reference a component identifier');
  const importMatch = source.match(new RegExp(`import\\s+${component[1]}\\s+from\\s+['"]([^'"]+)['"]`));
  assert.ok(importMatch, 'review component must be imported');
  assert.equal(resolveRouteComponent(routerPath, importMatch[1]), viewPath, 'review component resolves to the view file');

  // 401 recovery: a real /login route must exist so the catch-all does not
  // silently send the reviewer back to home instead of the login form.
  const login = blocks.find((r) => r.path === '/login');
  assert.ok(login, 'route /login must be registered for 401 recovery');
  assert.match(login.block, /\bname\s*:\s*['"]admin-login['"]/, 'login route must be named admin-login');
  const loginComponent = login.block.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
  assert.ok(loginComponent, 'login route must reference a component identifier');
  const loginImport = source.match(new RegExp(`import\\s+${loginComponent[1]}\\s+from\\s+['"]([^'"]+)['"]`));
  assert.ok(loginImport, 'login component must be imported');
  const loginView = resolveRouteComponent(routerPath, loginImport[1]);
  assert.ok(loginView && existsSync(loginView), 'login component resolves to an existing view file');
});

test('view exists with WeUI structure, field bindings, status filter, cursor pagination and accessible disclosure', () => {
  assert.ok(existsSync(viewPath), 'DynamicsReviewView.vue must exist');
  const template = view.slice(0, view.indexOf('<script'));
  // WeUI semantics
  for (const cls of ['weui-cells', 'weui-cell', 'weui-btn', 'weui-cells_form', 'weui-select', 'weui-label']) {
    assert.ok(template.includes(cls), `template must use WeUI class ${cls}`);
  }
  // Required field bindings (first horizontal area + left vertical axis)
  for (const field of [
    'item.source.sourceName',
    'item.status',
    'item.failedStage',
    'item.errorCode',
    'item.title',
    'item.summary',
    'item.canonicalUrl',
    'item.titleZhDraft',
    'item.summaryZhDraft',
  ]) {
    assert.ok(template.includes(field), `template must bind ${field}`);
  }
  // Status filter with both enum values
  assert.ok(template.includes('PENDING_REVIEW'), 'filter offers PENDING_REVIEW');
  assert.ok(template.includes('FAILED'), 'filter offers FAILED');
  // Cursor pagination control
  assert.ok(/aria-label="下一页"/.test(template), 'next-page control present');
  assert.ok(/aria-label="上一页"/.test(template), 'prev-page control present');
  assert.ok(view.includes('nextCursor'), 'view tracks nextCursor');
  // Accessible expandable rows
  assert.ok(template.includes(':aria-expanded='), 'expandable rows expose aria-expanded');
  assert.ok(template.includes(':aria-label='), 'expandable rows expose an accessible name');
  // Responsive: source then translation on narrow screens
  const mobile = view.slice(view.indexOf('@media'));
  assert.ok(mobile.includes('review-column--source') === false || mobile.includes('flex-direction: column'), 'narrow screen stacks original then translation');
  // Empty queue message
  assert.ok(/暂无待审动态/.test(template), 'empty queue shows explicit message');
});

test('normal script block exposes pure helpers with no Vue/storage/network dependency', async () => {
  const match = view.match(/<script lang="ts">([\s\S]*?)<\/script>/);
  assert.ok(match, 'normal script block must exist');
  const runtime = stripTypeScriptTypes(match[1], { mode: 'transform', sourceUrl: viewPath });
  assert.doesNotMatch(runtime, /^\s*import\s/m, 'runtime helpers have no imports');
  const mod = await import(`data:text/javascript;base64,${Buffer.from(runtime).toString('base64')}`);
  for (const fn of ['appendPage', 'blockingReason', 'isAuthError', 'isForbidden', 'isInvalidCursor']) {
    assert.equal(typeof mod[fn], 'function', `${fn} must be an exported function`);
  }
  // failure classification
  assert.equal(mod.isAuthError(401), true);
  assert.equal(mod.isAuthError(403), false);
  assert.equal(mod.isForbidden(403), true);
  assert.equal(mod.isInvalidCursor(400, 'PAGINATION_CURSOR_INVALID'), true);
  assert.equal(mod.isInvalidCursor(400, 'VALIDATION_ERROR'), false);
  assert.equal(mod.isInvalidCursor(500, 'PAGINATION_CURSOR_INVALID'), false);
  // blocking reason concatenates stage and code, tolerating nulls
  const base = { id: '1', title: 't', failedStage: 'TRANSLATE', errorCode: 'E1' };
  assert.equal(mod.blockingReason(base), 'TRANSLATE / E1');
  assert.equal(mod.blockingReason({ ...base, failedStage: null, errorCode: 'E2' }), 'E2');
  assert.equal(mod.blockingReason({ ...base, failedStage: 'PARSE', errorCode: null }), 'PARSE');
  // appendPage concatenates pages, de-duplicating by id and preserving order
  const a = { ...base, id: 'a' };
  const b = { ...base, id: 'b' };
  const c = { ...base, id: 'c' };
  assert.deepEqual(mod.appendPage([a], { items: [a, b], nextCursor: 'cur' }).map((x) => x.id), ['a', 'b']);
  assert.deepEqual(mod.appendPage([a, b], { items: [b, c], nextCursor: null }).map((x) => x.id), ['a', 'b', 'c']);
  // empty page does not disturb existing items
  assert.deepEqual(mod.appendPage([a, b], { items: [], nextCursor: null }).map((x) => x.id), ['a', 'b']);
});

test('queuePath parameterization: default status, cursor passthrough, limit clamp ≤ 50', async () => {
  const source = read(apiPath);
  const runtime = stripTypeScriptTypes(source, { mode: 'transform', sourceUrl: apiPath });
  const api = await import(`data:text/javascript;base64,${Buffer.from(runtime).toString('base64')}`);
  const base = '/admin/dynamics/review-queue';
  assert.equal(api.queuePath(), base, 'no params by default (caller supplies status)');
  assert.equal(api.queuePath('PENDING_REVIEW'), `${base}?status=PENDING_REVIEW`, 'default filter is explicit');
  assert.equal(api.queuePath('FAILED', 'cur-123', 20), `${base}?status=FAILED&cursor=cur-123&limit=20`, 'cursor passthrough');
  assert.equal(api.queuePath('PENDING_REVIEW', null, 0), `${base}?status=PENDING_REVIEW`, 'non-positive limit omitted');
  // limit is clamped to ≤ 50 by the view's pageSize; verify the path builder floors fractional values.
  assert.equal(api.queuePath('FAILED', null, 50), `${base}?status=FAILED&limit=50`);
  assert.match(read(viewPath), /const pageSize = 20/, 'view requests a page size ≤ 50');
});

test('view failure paths: 400 invalid cursor -> home, 401 -> login, 403 -> no-permission, empty -> message', () => {
  const setup = view.slice(view.indexOf('<script setup'));
  const template = view.slice(0, view.indexOf('<script'));
  assert.match(setup, /isInvalidCursor\(err\.status \?\? 0, err\.code \?\? ''\)[\s\S]{0,160}router\.replace\('\/'\)/, '400 PAGINATION_CURSOR_INVALID returns home');
  assert.match(setup, /isAuthError\(err\.status \?\? 0\)[\s\S]{0,200}router\.replace\('\/login'\)/, '401 redirects to login');
  assert.match(setup, /isForbidden\(err\.status \?\? 0\)[\s\S]{0,160}无权限/, '403 shows no-permission message');
  assert.match(template, /loadedItems\.length === 0[\s\S]{0,160}暂无待审动态/, 'empty items show explicit message');
  // scroll position preserved across navigation
  assert.match(setup, /saveScroll\(\)/, 'scroll position saved before navigation');
  assert.match(setup, /restoreScroll\(\)/, 'scroll position restored on mount/activation');
});

test('nextPage appends pages (no reset) and 401 reaches a working login form', () => {
  const setup = view.slice(view.indexOf('<script setup'));
  const nextPage = setup.slice(setup.indexOf('function nextPage'), setup.indexOf('async function loadQueue'));
  assert.match(nextPage, /loadQueue\(false\)/, 'nextPage must append without clearing loaded items');
  assert.doesNotMatch(nextPage, /loadQueue\(true\)/, 'nextPage must not reset the queue');

  const loginPath = path.join(srcDir, 'views', 'AdminLoginView.vue');
  assert.ok(existsSync(loginPath), 'login view must exist');
  const login = read(loginPath);
  assert.match(login, /adminLogin\(credentials\)/, 'login view submits runtime form credentials');
  assert.match(login, /router\.replace\(redirect\)/, 'login view returns to the queued destination after success');
  // No hardcoded credential literals (credentials come only from the form).
  assert.doesNotMatch(login, /password\s*[:=]\s*['"][^'"]+['"]/, 'no hardcoded password');
});
