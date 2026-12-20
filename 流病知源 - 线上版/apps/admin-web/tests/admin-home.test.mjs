import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const viewPath = path.join(srcDir, 'views', 'AdminHomeView.vue');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const view = readFileSync(viewPath, 'utf8');

let moduleNonce = 0;
const dataUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${moduleNonce++}`;

// --- Load the real route table so link targets are checked against registered
// routes (not just raw strings). ------------------------------------------------
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const routerSource = readFileSync(routerPath, 'utf8').replace(STRING_OR_COMMENT, (m, s) => s ?? ' ');
const registeredPaths = [...routerSource.matchAll(/\bpath\s*:\s*(['"])(.*?)\1/g)].map((m) => m[2]);

// --- Load the real apiClient module (type-stripped) so queuePath is the actual
// delivered helper, not a reimplementation. ------------------------------------
const apiRuntime = stripTypeScriptTypes(readFileSync(apiPath, 'utf8'), {
  mode: 'transform',
  sourceUrl: apiPath,
});
const api = await import(dataUrl(apiRuntime));

// --- Extract the setup logic, substitute a minimal Vue/runtime shim, and
// exercise the actual loadQueue body with a mocked adminFetch. -----------------
function setupRuntime(adminFetchImpl, replaceCalls) {
  const raw = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  let runtime = stripTypeScriptTypes(raw, { mode: 'transform', sourceUrl: viewPath });
  runtime = runtime
    .replace(/^import .*$/gm, '')
    .replace(/const router = useRouter\(\);/, 'const router = globalThis.__harness.router;')
    .replace(/const (queueItems|queueCount|hasMore|queueError) = ref\(([^;]*)\);/g,
      (_, name, init) => `const ${name} = globalThis.__harness.makeRef(${init});`);
  const exports = `
export { loadQueue, queueItems, queueCount, hasMore, queueError };
`;
  const shim = `
const onMounted = () => {};
const adminFetch = globalThis.__harness.adminFetch;
const queuePath = globalThis.__harness.queuePath;
const RouterLink = {};
const useRouter = () => globalThis.__harness.router;
`;
  globalThis.__harness = {
    adminFetch: adminFetchImpl,
    queuePath: api.queuePath,
    makeRef: (init) => ({ value: init }),
    router: { replace: async (p) => { replaceCalls.push(p); } },
  };
  return import(dataUrl(shim + runtime + exports));
}

function mockPage(items, nextCursor = null) {
  return { items, nextCursor };
}

const queueItem = (id) => ({
  id,
  version: 1,
  title: 't',
  summary: 's',
  titleZhDraft: null,
  summaryZhDraft: null,
  translationStatus: 'NEEDS_TRANSLATION',
  eventType: 'OUTBREAK_ALERT',
  eventDate: null,
  lang: 'en',
  canonicalUrl: 'https://example.test/x',
  source: { sourceCode: 'SRC', sourceName: 'Src', trustLevel: 1 },
  disease: null,
  regions: [],
  classificationConfidence: null,
  eventLevel: 'UNKNOWN',
  status: 'PENDING_REVIEW',
  failedStage: null,
  errorCode: null,
  fetchedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
});

function apiError(status, code, message) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

test('首页 onMounted 复用 adminFetch + queuePath 拉取真实队列', () => {
  const setup = view.slice(view.indexOf('<script setup'));
  assert.match(setup, /onMounted\(/, 'onMounted must trigger the queue fetch');
  assert.match(setup, /adminFetch<QueueResponse>\(queuePath\('PENDING_REVIEW', null, 20\)\)/,
    'fetch uses delivered adminFetch with queuePath(PENDING_REVIEW, null, 20)');
  assert.doesNotMatch(setup, /function adminFetch|const adminFetch\s*=|fetch\s*\(/,
    'no adminFetch/transport reimplementation in the view');
});

test('RouterLink 指向已注册路由：/knowledge 进入审核 与 /dynamics/review 待审动态', () => {
  const template = view.slice(0, view.indexOf('<script'));
  const links = [...template.matchAll(/<RouterLink\s+to="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.includes('/knowledge'), '“进入审核” link must target /knowledge');
  assert.ok(links.includes('/dynamics/review'), '“待审动态” link must target /dynamics/review');
  for (const target of links) {
    assert.ok(registeredPaths.includes(target), `RouterLink target ${target} must be a registered route`);
  }
  assert.match(template, /进入审核/, '“进入审核” label present');
  assert.match(template, /待审动态/, '“待审动态” label present');
});

test('mock 200：断言 queuePath 参数、真实计数与“还有更多”标注', async () => {
  const calls = [];
  const replaces = [];
  const mod = await setupRuntime(async (input, init) => {
    calls.push({ input, init });
    return mockPage([queueItem('a'), queueItem('b'), queueItem('c')], 'cursor-2');
  }, replaces);
  await mod.loadQueue();
  assert.equal(calls.length, 1, 'adminFetch called once');
  assert.equal(calls[0].input, api.queuePath('PENDING_REVIEW', null, 20),
    'queuePath built PENDING_REVIEW first page of 20');
  assert.equal(calls[0].input, '/admin/dynamics/review-queue?status=PENDING_REVIEW&limit=20');
  assert.equal(mod.queueCount.value, 3, 'count equals returned items length');
  assert.equal(mod.queueItems.value.length, 3);
  assert.equal(mod.hasMore.value, true, 'nextCursor sets “还有更多”');
  assert.equal(mod.queueError.value, '');
  assert.equal(replaces.length, 0);
});

test('mock 200 空队列：标注“暂无待审”，计数为 0', async () => {
  const mod = await setupRuntime(async () => mockPage([], null), []);
  await mod.loadQueue();
  assert.equal(mod.queueCount.value, 0);
  assert.equal(mod.hasMore.value, false);
  assert.match(view.slice(0, view.indexOf('<script')), /暂无待审/, 'empty queue message present');
});

test('失败分类：401→/login、403→无权限、400 PAGINATION_CURSOR_INVALID→/、其他→错误条，计数不伪造', async () => {
  const cases = [
    {
      status: 401, code: 'INVALID_CREDENTIALS', message: '未登录',
      expectReplace: '/login', expectError: null,
    },
    {
      status: 403, code: 'FORBIDDEN', message: '禁止',
      expectReplace: null, expectError: '无权限',
    },
    {
      status: 400, code: 'PAGINATION_CURSOR_INVALID', message: '游标无效',
      expectReplace: '/', expectError: null,
    },
    {
      status: 500, code: 'INTERNAL_ERROR', message: '服务开小差了',
      expectReplace: null, expectError: '服务开小差了',
    },
  ];
  for (const c of cases) {
    const replaces = [];
    const mod = await setupRuntime(async () => {
      throw apiError(c.status, c.code, c.message);
    }, replaces);
    await mod.loadQueue();
    assert.equal(mod.queueCount.value, 0, `${c.status} must not fabricate a count`);
    assert.equal(mod.queueItems.value.length, 0);
    assert.equal(mod.hasMore.value, false);
    assert.deepEqual(replaces, c.expectReplace ? [c.expectReplace] : [], `${c.status} navigation`);
    if (c.expectError) {
      assert.match(mod.queueError.value, new RegExp(c.expectError), `${c.status} error message`);
    } else {
      assert.equal(mod.queueError.value, '', `${c.status} shows no fabricated error bar`);
    }
  }
});

test('静态断言：无硬编码接口路径、无日志/凭据、失败不伪造计数', () => {
  const setup = view.slice(view.indexOf('<script setup'));
  assert.doesNotMatch(setup, /['"]\/admin\/dynamics\/review-queue/,
    'no hardcoded API path (use queuePath)');
  assert.doesNotMatch(view, /console\.(log|info|debug|warn|error)|\bdebugger\b/,
    'no logging statements');
  assert.doesNotMatch(view, /password\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
  assert.match(setup, /queueCount\.value = 0/,
    'failure path resets count to zero (never fabricates)');
});
