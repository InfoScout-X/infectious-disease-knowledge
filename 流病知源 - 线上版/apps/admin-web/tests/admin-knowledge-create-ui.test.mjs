import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const listViewPath = path.join(srcDir, 'views', 'KnowledgeArticlesView.vue');
const versionViewPath = path.join(srcDir, 'views', 'KnowledgeVersionView.vue');
const clientPath = path.join(srcDir, 'admin', 'knowledgeClient.ts');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

const listView = read(listViewPath);
const versionView = read(versionViewPath);
const clientSource = read(clientPath);
const apiSource = read(apiPath);

// Comments are stripped so commented-out code cannot satisfy static assertions.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

const listTemplate = listView.slice(0, listView.indexOf('<script'));
const versionTemplate = versionView.slice(0, versionView.indexOf('<script'));
const listSetup = listView.slice(listView.indexOf('<script setup'));
const versionSetup = versionView.slice(versionView.indexOf('<script setup'));

const ID = '0193f6b0-1111-7222-8333-444455556666';
const ARTICLES = '/admin/knowledge/articles';

const listHelperRuntime = strip(
  listView.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1],
  listViewPath,
);
const listHelpers = await import(dataUrl(listHelperRuntime));

const versionHelperRuntime = strip(
  versionView.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1],
  versionViewPath,
);
const versionHelpers = await import(dataUrl(versionHelperRuntime));

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function errorEnvelope(status, code, message) {
  const defaults = {
    400: ['VALIDATION_ERROR', '字段校验失败'],
    401: ['UNAUTHORIZED', '登录已过期'],
    403: ['FORBIDDEN', '无权限'],
    404: ['NOT_FOUND', '未找到'],
    409: ['OPTIMISTIC_LOCK_CONFLICT', '版本冲突'],
    500: ['INTERNAL_ERROR', '服务异常'],
  };
  const [defaultCode, defaultMessage] = defaults[status] ?? ['INTERNAL_ERROR', '服务异常'];
  return {
    code: code ?? defaultCode,
    message: message ?? defaultMessage,
    details: [],
    requestId: `req-${status}`,
    retryable: false,
  };
}

const content = () => ({
  schemaVersion: 1,
  sections: [
    {
      key: 'ORIGIN', title: '前世：病原与发现',
      contentMd: '登革热由登革病毒引起。',
      order: 1, citations: [],
    },
  ],
  timeline: [],
});

const detailBody = (extra = {}) => ({
  articleId: ID,
  version: 3,
  state: 'PUBLISHED',
  title: '登革热科普',
  summary: '登革热由登革病毒引起。',
  content: content(),
  changeNote: '初始草稿',
  lockVersion: 9,
  publishedVersion: 3,
  updatedAt: '2026-12-17T10:35:00.000Z',
  ...extra,
});

const newDraftDetail = () => ({
  articleId: ID,
  version: 4,
  state: 'DRAFT',
  title: '',
  summary: '',
  content: { schemaVersion: 1, sections: [], timeline: [] },
  changeNote: '基于线上版新建草稿',
  lockVersion: 0,
  publishedVersion: 3,
  updatedAt: '2026-12-18T00:00:00.000Z',
});

// ---- Static structure: list create entry ----------------------------------

test('列表视图第二横区：新建文章入口具备 WeUI 类、maxlength=64、aria-label、错误条与提交中禁用', () => {
  const marker = listTemplate.indexOf('knowledge-create');
  const start = listTemplate.lastIndexOf('<form', marker);
  const end = listTemplate.indexOf('<!-- 左侧纵轴', marker);
  assert.ok(start > 0 && marker > 0 && end > start, '新建文章表单必须位于第二横区（筛选之后、列表之前）');
  const block = listTemplate.slice(start, end);
  for (const cls of ['weui-cells', 'weui-cells_form', 'weui-cell', 'weui-input', 'weui-btn', 'weui-label']) {
    assert.ok(block.includes(cls), `新建文章表单必须使用 WeUI 类 ${cls}`);
  }
  assert.match(block, /@submit\.prevent="submitCreateArticle"/, '提交必须走 submitCreateArticle');
  assert.match(block, /v-model="createDiseaseCode"/, '输入绑定 createDiseaseCode');
  assert.match(block, /name="diseaseCode"/, '字段名为 diseaseCode');
  assert.match(block, /maxlength="64"/, '疾病编码输入必须 maxlength=64');
  assert.match(block, /aria-label="新建文章疾病编码"/, '输入必须有无障碍名称');
  assert.match(block, /aria-label="新建文章"/, '提交按钮必须有无障碍名称');
  assert.match(block, /新建文章/, '入口文案为新建文章');
  assert.match(block, /:disabled="creating"/, '提交中禁用输入与按钮');
  assert.match(block, /v-if="createError"[\s\S]{0,120}role="alert"/, '创建错误条必须 role=alert');
  assert.match(block, /\{\{\s*createError\s*\}\}/, '错误条绑定 createError');
});

test('列表视图静态纪律：仅调用步骤 1 客户端包装器，无硬编码路径/本地存储/日志/凭据', () => {
  assert.match(
    listSetup,
    /import\s*\{[^}]*\bbuildCreateArticleBody\b[^}]*\}\s*from\s*['"]\.\.\/admin\/knowledgeClient['"]/,
    '必须从步骤 1 客户端导入 buildCreateArticleBody',
  );
  assert.match(
    listSetup,
    /import\s*\{[^}]*\bcreateArticle\b[^}]*\}\s*from\s*['"]\.\.\/admin\/knowledgeClient['"]/,
    '必须从步骤 1 客户端导入 createArticle',
  );
  assert.match(listSetup, /buildCreateArticleBody\(createDiseaseCode\.value\)/, '提交前调用步骤 1 校验');
  assert.match(listSetup, /createArticle\(diseaseCode\)/, '校验后调用步骤 1 createArticle');
  assert.doesNotMatch(listView, /export function buildCreateArticleBody|export function createArticle/, '不得重实现步骤 1 构造器/包装器');
  const code = stripComments(listView);
  assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, '不得直接使用或重实现传输层');
  assert.doesNotMatch(code, /\bfetch\s*\(/, '不得直接调用 fetch');
  assert.doesNotMatch(code, /\/admin\/knowledge\/articles/, '不得硬编码接口路径');
  assert.doesNotMatch(code, /localStorage|indexedDB/, '不得在本地存储缓存草稿或非公开数据');
  assert.doesNotMatch(code, /console\.(log|info|debug|warn|error)|\b(logger|debugger)\b/, '不得记录日志');
  assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, '不得硬编码凭据');
});

// ---- Static structure: version create-draft action -------------------------

test('版本详情视图：终态才显示新建草稿版本动作，带 aria-label、禁用态与错误条，不预勾授权', () => {
  const match = versionTemplate.match(/<button\s+v-if="canCreateNewVersion"[\s\S]*?<\/button>/);
  assert.ok(match, '新建草稿版本按钮必须由 canCreateNewVersion 守卫');
  const button = match[0];
  assert.match(button, /type="button"/, '新建草稿版本必须是普通按钮');
  assert.match(button, /aria-label="新建草稿版本"/, '按钮必须有无障碍名称');
  assert.match(button, /:disabled="creatingVersion"/, '创建中禁用按钮');
  assert.match(button, /@click="createNewVersion"/, '点击调用 createNewVersion');
  assert.match(button, /新建草稿版本/, '按钮文案为新建草稿版本');
  assert.doesNotMatch(button, /checkbox|checked/i, '不得预勾任何授权控件');
  assert.match(versionTemplate, /v-if="versionError"[\s\S]{0,120}role="alert"/, '创建版本错误条必须 role=alert');
  assert.match(versionTemplate, /\{\{\s*versionError\s*\}\}/, '错误条绑定 versionError');
});

test('版本详情视图静态纪律：仅调用步骤 1 客户端包装器，无硬编码路径/本地存储/日志/凭据', () => {
  assert.match(
    versionSetup,
    /import\s*\{[^}]*\bcreateKnowledgeVersion\b[^}]*\}\s*from\s*['"]\.\.\/admin\/knowledgeClient['"]/,
    '必须从步骤 1 客户端导入 createKnowledgeVersion',
  );
  assert.match(versionSetup, /createKnowledgeVersion\(current\.articleId\)/, '调用步骤 1 包装器新建草稿版本');
  assert.match(versionSetup, /isTerminalState\(current\.state\)/, '仅终态允许新建版本');
  assert.match(versionSetup, /createVersionErrorMessage\(/, '失败文案使用分类助手');
  assert.doesNotMatch(versionView, /export function createKnowledgeVersion/, '不得重实现步骤 1 包装器');
  const code = stripComments(versionView);
  assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, '不得直接使用或重实现传输层');
  assert.doesNotMatch(code, /\bfetch\s*\(/, '不得直接调用 fetch');
  assert.doesNotMatch(code, /\/admin\/knowledge\/articles/, '不得硬编码接口路径');
  assert.doesNotMatch(code, /localStorage|indexedDB/, '不得在本地存储缓存草稿');
  assert.doesNotMatch(code, /console\.(log|info|debug|warn|error)|\b(logger|debugger)\b/, '不得记录日志');
  assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, '不得硬编码凭据');
});

// ---- Pure helpers ----------------------------------------------------------

test('列表视图纯函数：409 ARTICLE_ALREADY_EXISTS 专门文案与 400/401/403/404 分类、路由构造', () => {
  assert.equal(listHelpers.isArticleExistsConflict(409, 'ARTICLE_ALREADY_EXISTS'), true);
  assert.equal(listHelpers.isArticleExistsConflict(409, 'OTHER'), false);
  assert.equal(listHelpers.isArticleExistsConflict(400, 'ARTICLE_ALREADY_EXISTS'), false);

  assert.match(listHelpers.createErrorMessage(409, 'ARTICLE_ALREADY_EXISTS', 'x'), /该疾病文章已存在/);
  assert.match(listHelpers.createErrorMessage(400, 'VALIDATION_ERROR', '字段错'), /请求无效（400）：字段错/);
  assert.match(listHelpers.createErrorMessage(401, 'UNAUTHORIZED', 'x'), /登录状态已失效/);
  assert.match(listHelpers.createErrorMessage(403, 'FORBIDDEN', 'x'), /无权限创建文章/);
  assert.match(listHelpers.createErrorMessage(404, 'NOT_FOUND', 'x'), /疾病目录中不存在/);
  assert.equal(listHelpers.createErrorMessage(500, 'INTERNAL_ERROR', '服务异常'), '服务异常');

  assert.equal(listHelpers.draftVersionRoute(ID, 1), `/knowledge/${ID}/versions/1`);
  assert.equal(listHelpers.draftVersionRoute('a/b c', 2), '/knowledge/a%2Fb%20c/versions/2');
});

test('版本详情纯函数：终态判定与 409 INVALID_STATE_TRANSITION 已有草稿文案', () => {
  for (const state of ['PUBLISHED', 'SUPERSEDED', 'WITHDRAWN']) {
    assert.equal(versionHelpers.isTerminalState(state), true, `${state} is terminal`);
  }
  for (const state of ['DRAFT', 'IN_REVIEW']) {
    assert.equal(versionHelpers.isTerminalState(state), false, `${state} is not terminal`);
  }

  assert.match(
    versionHelpers.createVersionErrorMessage(409, 'INVALID_STATE_TRANSITION', 'x'),
    /已存在未发布草稿/,
  );
  assert.match(versionHelpers.createVersionErrorMessage(409, 'INVALID_STATE_TRANSITION', 'x'), /本地状态未改变/);
  assert.match(versionHelpers.createVersionErrorMessage(409, 'OPTIMISTIC_LOCK_CONFLICT', 'x'), /版本冲突/);
  assert.match(versionHelpers.createVersionErrorMessage(403, 'FORBIDDEN', 'x'), /无权限新建草稿版本/);
  assert.match(versionHelpers.createVersionErrorMessage(400, 'VALIDATION_ERROR', '字段错'), /请求无效（400）：字段错/);
  assert.match(versionHelpers.createVersionErrorMessage(404, 'ARTICLE_NOT_FOUND', 'x'), /文章不存在/);
  assert.match(versionHelpers.createVersionErrorMessage(401, 'UNAUTHORIZED', 'x'), /登录状态已失效/);
  assert.equal(versionHelpers.createVersionErrorMessage(500, 'INTERNAL_ERROR', '服务异常'), '服务异常');
});

// ---- Runtime harness: vue/vue-router stub + mock fetch ---------------------

let envCounter = 0;

function vueStubUrl() {
  return dataUrl([
    'export const ref = (v) => ({ value: v });',
    'export const computed = (f) => ({ get value() { return f(); } });',
    'export const nextTick = (f) => Promise.resolve().then(f);',
    'export const onMounted = () => {};',
    'export const onUnmounted = () => {};',
    'export const onActivated = () => {};',
  ].join('\n'));
}

function routerStubUrl() {
  return dataUrl([
    'export const useRoute = () => ({ params: globalThis.__params || {} });',
    'export const useRouter = () => ({',
    '  push: async (p) => { globalThis.__pushes = (globalThis.__pushes || []).concat(p); },',
    '  replace: async (p) => { globalThis.__routes = (globalThis.__routes || []).concat(p); },',
    '});',
  ].join('\n'));
}

function installGlobals(fetchImpl) {
  const prev = {
    fetch: globalThis.fetch,
    sessionStorage: globalThis.sessionStorage,
    window: globalThis.window,
    params: globalThis.__params,
    pushes: globalThis.__pushes,
    routes: globalThis.__routes,
  };
  const store = new Map();
  globalThis.fetch = fetchImpl;
  globalThis.__params = { articleId: ID, version: '3' };
  globalThis.__pushes = [];
  globalThis.__routes = [];
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { addEventListener: () => {}, removeEventListener: () => {}, scrollY: 0, scrollTo: () => {} },
    configurable: true,
  });
  return {
    store,
    restore() {
      globalThis.fetch = prev.fetch;
      globalThis.__params = prev.params;
      globalThis.__pushes = prev.pushes;
      globalThis.__routes = prev.routes;
      if (prev.sessionStorage === undefined) delete globalThis.sessionStorage;
      else Object.defineProperty(globalThis, 'sessionStorage', { value: prev.sessionStorage, configurable: true });
      if (prev.window === undefined) delete globalThis.window;
      else Object.defineProperty(globalThis, 'window', { value: prev.window, configurable: true });
    },
  };
}

const apiRuntime = strip(apiSource, apiPath);
const clientRuntime = strip(clientSource, clientPath)
  .replace("from './apiClient'", `from '${dataUrl(apiRuntime)}'`);

async function loadListView({ fetchImpl }) {
  const globals = installGlobals(fetchImpl);
  let setupRuntime = strip(
    listView.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1],
    listViewPath,
  );
  setupRuntime = setupRuntime
    .replace("from 'vue'", `from '${vueStubUrl()}'`)
    .replace("from 'vue-router'", `from '${routerStubUrl()}'`)
    .replace("from '../admin/knowledgeClient'", `from '${dataUrl(clientRuntime)}'`);
  const merged = listHelperRuntime.replace(/^\s*import[^;]+;/m, '') + '\n' + setupRuntime;
  const instrumented = merged + `
export const __test = {
  createDiseaseCode, creating, createError, submitCreateArticle,
  loadedItems, pageError, blockingCode, loadList,
};
`;
  const mod = await import(dataUrl(`${instrumented}\n// env ${envCounter += 1}`));
  return { t: mod.__test, store: globals.store, restore: globals.restore };
}

async function loadVersionView({ fetchImpl }) {
  const globals = installGlobals(fetchImpl);
  let setupRuntime = strip(
    versionView.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1],
    versionViewPath,
  );
  setupRuntime = setupRuntime
    .replace("from 'vue'", `from '${vueStubUrl()}'`)
    .replace("from 'vue-router'", `from '${routerStubUrl()}'`)
    .replace("from '../admin/knowledgeClient'", `from '${dataUrl(clientRuntime)}'`);
  const merged = versionHelperRuntime.replace(/^\s*import[^;]+;/m, '') + '\n' + setupRuntime;
  const instrumented = merged + `
export const __test = {
  detail, loading, loadError, creatingVersion, versionError,
  canCreateNewVersion, createNewVersion, loadDetail,
};
`;
  const mod = await import(dataUrl(`${instrumented}\n// env ${envCounter += 1}`));
  return { t: mod.__test, store: globals.store, restore: globals.restore };
}

// ---- Runtime: list create article -----------------------------------------

test('创建成功：201 后导航到 /knowledge/{articleId}/versions/{draftVersion} 编辑器', async () => {
  const calls = [];
  const runtimeToken = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const env = await loadListView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(201, { articleId: ID, diseaseCode: 'DENGUE', draftVersion: 1, nextVersion: 2 });
    },
  });
  try {
    env.store.set('adminAccessToken', runtimeToken);
    env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
    const t = env.t;
    t.createDiseaseCode.value = 'DENGUE';
    await t.submitCreateArticle();

    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, ARTICLES, 'POST /admin/knowledge/articles');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.get('Content-Type'), 'application/json');
    assert.equal(calls[0].init.headers.get('Authorization'), `Bearer ${runtimeToken}`, '运行时令牌注入 Bearer');
    assert.deepEqual(JSON.parse(calls[0].init.body), { diseaseCode: 'DENGUE' });
    assert.deepEqual(globalThis.__pushes, [`/knowledge/${ID}/versions/1`], '201 后导航到草稿版本编辑器');
    assert.deepEqual(globalThis.__routes, []);
    assert.equal(t.createError.value, '');
    assert.equal(t.creating.value, false);
    assert.equal(env.store.get('adminAccessToken'), runtimeToken, '成功请求不清理令牌');
  } finally {
    env.restore();
  }
});

test('提交中禁用：创建请求未完成时 creating=true 且重复提交不重复发请求', async () => {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const env = await loadListView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      await gate;
      return response(201, { articleId: ID, diseaseCode: 'DENGUE', draftVersion: 1, nextVersion: 2 });
    },
  });
  try {
    const t = env.t;
    t.createDiseaseCode.value = 'DENGUE';
    const first = t.submitCreateArticle();
    assert.equal(t.creating.value, true, '请求进行中必须处于提交中状态');
    assert.equal(calls.length, 1);
    const second = t.submitCreateArticle();
    assert.equal(calls.length, 1, '提交中重复点击不得再次发请求');
    release();
    await first;
    await second;
    assert.equal(t.creating.value, false);
    assert.deepEqual(globalThis.__pushes, [`/knowledge/${ID}/versions/1`]);
  } finally {
    env.restore();
  }
});

test('非法编码：buildCreateArticleBody 校验失败不发请求、不导航并给出错误', async () => {
  const calls = [];
  const env = await loadListView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(201, { articleId: ID, diseaseCode: 'DENGUE', draftVersion: 1, nextVersion: 2 });
    },
  });
  try {
    const t = env.t;
    for (const bad of ['', '   ', 'dengue', 'A'.repeat(65), 'DE NGUE', null]) {
      t.createError.value = '';
      t.createDiseaseCode.value = bad;
      await t.submitCreateArticle();
      assert.match(t.createError.value, /疾病编码/, `非法编码 ${String(bad)} 必须报错`);
      assert.equal(calls.length, 0, '非法编码不得发请求');
      assert.deepEqual(globalThis.__pushes, []);
      assert.deepEqual(globalThis.__routes, []);
      assert.equal(t.creating.value, false);
    }
  } finally {
    env.restore();
  }
});

test('409 ARTICLE_ALREADY_EXISTS：给出专门文案，不导航且不改变列表状态', async () => {
  const calls = [];
  const env = await loadListView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(409, errorEnvelope(409, 'ARTICLE_ALREADY_EXISTS', '该疾病文章已存在'));
    },
  });
  try {
    const t = env.t;
    t.createDiseaseCode.value = 'DENGUE';
    await t.submitCreateArticle();
    assert.equal(calls.length, 1);
    assert.match(t.createError.value, /该疾病文章已存在/);
    assert.deepEqual(globalThis.__pushes, [], '冲突时不得导航');
    assert.deepEqual(globalThis.__routes, []);
    assert.deepEqual(t.loadedItems.value, [], '列表状态未被改动');
    assert.equal(t.creating.value, false);
  } finally {
    env.restore();
  }
});

test('400/403/404 分类提示：不导航且保留输入以便重试', async () => {
  const cases = [
    { status: 400, expect: /请求无效（400）：字段校验失败/ },
    { status: 403, expect: /无权限创建文章/ },
    { status: 404, expect: /疾病目录中不存在/ },
  ];
  for (const { status, expect } of cases) {
    const calls = [];
    const env = await loadListView({
      fetchImpl: async (input, init) => {
        calls.push({ input, init });
        return response(status, errorEnvelope(status));
      },
    });
    try {
      const t = env.t;
      t.createDiseaseCode.value = 'DENGUE';
      await t.submitCreateArticle();
      assert.equal(calls.length, 1, `${status} 仅发一次请求`);
      assert.match(t.createError.value, expect);
      assert.deepEqual(globalThis.__pushes, []);
      assert.deepEqual(globalThis.__routes, []);
      assert.equal(t.createDiseaseCode.value, 'DENGUE', `${status} 保留输入以便重试`);
      assert.equal(t.creating.value, false);
    } finally {
      env.restore();
    }
  }
});

test('401：adminFetch 清令牌后跳转 /login，不导航到草稿版本', async () => {
  const runtimeToken = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const env = await loadListView({
    fetchImpl: async () => response(401, errorEnvelope(401)),
  });
  try {
    env.store.set('adminAccessToken', runtimeToken);
    env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
    const t = env.t;
    t.createDiseaseCode.value = 'DENGUE';
    await t.submitCreateArticle();
    assert.match(t.createError.value, /登录状态已失效/);
    assert.deepEqual(globalThis.__routes, ['/login'], '401 跳转登录页');
    assert.deepEqual(globalThis.__pushes, []);
    assert.equal(env.store.has('adminAccessToken'), false, '401 清除令牌');
    assert.equal(env.store.has('adminAccessTokenExpiresAt'), false, '401 清除令牌过期时间');
    assert.equal(t.creating.value, false);
  } finally {
    env.restore();
  }
});

// ---- Runtime: version new draft version -----------------------------------

test('终态才显示新建版本：PUBLISHED/SUPERSEDED/WITHDRAWN 可见，DRAFT/IN_REVIEW 不可见且不发请求', async () => {
  const calls = [];
  let currentState = 'DRAFT';
  const env = await loadVersionView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') return response(201, newDraftDetail());
      return response(200, detailBody({ state: currentState, publishedVersion: currentState === 'DRAFT' || currentState === 'IN_REVIEW' ? null : 3 }));
    },
  });
  try {
    const t = env.t;
    for (const state of ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN']) {
      currentState = state;
      await t.loadDetail();
      const expected = state === 'PUBLISHED' || state === 'SUPERSEDED' || state === 'WITHDRAWN';
      assert.equal(t.canCreateNewVersion.value, expected, `${state} 新建版本可见性`);
    }

    currentState = 'DRAFT';
    await t.loadDetail();
    const before = calls.length;
    await t.createNewVersion();
    assert.equal(calls.length, before, '非终态不得发新建版本请求');
    assert.deepEqual(globalThis.__pushes, []);
    assert.equal(t.versionError.value, '');
  } finally {
    env.restore();
  }
});

test('新建成功：POST 版本路径后导航到返回 detail 的版本路由，已发布详情与内容保持不变', async () => {
  const calls = [];
  const env = await loadVersionView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') return response(201, newDraftDetail());
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    assert.equal(t.detail.value.state, 'PUBLISHED');
    assert.equal(t.canCreateNewVersion.value, true);
    await t.createNewVersion();

    const post = calls.find((c) => c.init?.method === 'POST');
    assert.ok(post, '必须调用 POST 新建版本');
    assert.equal(post.input, `${ARTICLES}/${ID}/versions`);
    assert.ok(!('body' in post.init), '新建版本请求不带请求体');
    assert.deepEqual(globalThis.__pushes, [`/knowledge/${ID}/versions/4`], '导航到返回的新版本');
    assert.deepEqual(globalThis.__routes, []);
    assert.equal(t.versionError.value, '');
    assert.equal(t.creatingVersion.value, false);
    assert.equal(t.detail.value.state, 'PUBLISHED', '已发布状态不被本地改写');
    assert.equal(t.detail.value.version, 3);
    assert.equal(t.detail.value.lockVersion, 9);
    assert.equal(t.detail.value.title, '登革热科普');
    assert.equal(t.detail.value.content.sections.length, 1, '已发布内容不被改动');
    assert.equal(env.store.size, 0, '草稿不得落入本地存储');
  } finally {
    env.restore();
  }
});

test('409 INVALID_STATE_TRANSITION：提示已有草稿，保留当前详情且不导航', async () => {
  const calls = [];
  const env = await loadVersionView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') {
        return response(409, errorEnvelope(409, 'INVALID_STATE_TRANSITION', '已存在未发布草稿'));
      }
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    await t.createNewVersion();
    assert.equal(calls.filter((c) => c.init?.method === 'POST').length, 1);
    assert.match(t.versionError.value, /已存在未发布草稿/);
    assert.match(t.versionError.value, /本地状态未改变/);
    assert.deepEqual(globalThis.__pushes, [], '409 不得导航');
    assert.deepEqual(globalThis.__routes, []);
    assert.equal(t.detail.value.state, 'PUBLISHED', '保留当前详情');
    assert.equal(t.detail.value.version, 3);
    assert.equal(t.detail.value.lockVersion, 9);
    assert.equal(t.detail.value.title, '登革热科普');
    assert.equal(t.detail.value.content.sections.length, 1);
    assert.equal(t.creatingVersion.value, false);
  } finally {
    env.restore();
  }
});

test('403/400/404 与通用 409 分类提示：保留当前详情且不导航', async () => {
  const cases = [
    { status: 403, code: 'FORBIDDEN', expect: /无权限新建草稿版本/ },
    { status: 400, code: 'VALIDATION_ERROR', expect: /请求无效（400）/ },
    { status: 404, code: 'ARTICLE_NOT_FOUND', expect: /文章不存在/ },
    { status: 409, code: 'OPTIMISTIC_LOCK_CONFLICT', expect: /版本冲突/ },
  ];
  for (const { status, code, expect } of cases) {
    const env = await loadVersionView({
      fetchImpl: async (input, init) => {
        if (init?.method === 'POST') return response(status, errorEnvelope(status, code));
        return response(200, detailBody());
      },
    });
    try {
      const t = env.t;
      await t.loadDetail();
      await t.createNewVersion();
      assert.match(t.versionError.value, expect, `${status} ${code} 分类提示`);
      assert.deepEqual(globalThis.__pushes, []);
      assert.deepEqual(globalThis.__routes, []);
      assert.equal(t.detail.value.state, 'PUBLISHED', `${status} 保留当前详情`);
      assert.equal(t.detail.value.lockVersion, 9);
      assert.equal(t.detail.value.content.sections.length, 1);
      assert.equal(t.creatingVersion.value, false);
    } finally {
      env.restore();
    }
  }
});

test('401：清令牌跳 /login，保留当前详情且不导航到新版本', async () => {
  const runtimeToken = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const env = await loadVersionView({
    fetchImpl: async (input, init) => {
      if (init?.method === 'POST') return response(401, errorEnvelope(401));
      return response(200, detailBody());
    },
  });
  try {
    env.store.set('adminAccessToken', runtimeToken);
    env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
    const t = env.t;
    await t.loadDetail();
    await t.createNewVersion();
    assert.match(t.versionError.value, /登录状态已失效/);
    assert.deepEqual(globalThis.__routes, ['/login']);
    assert.deepEqual(globalThis.__pushes, []);
    assert.equal(env.store.has('adminAccessToken'), false, '401 清除令牌');
    assert.equal(t.detail.value.state, 'PUBLISHED');
    assert.equal(t.detail.value.lockVersion, 9);
    assert.equal(t.creatingVersion.value, false);
  } finally {
    env.restore();
  }
});
